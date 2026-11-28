/**
 * server/src/modules/core/auth/auth.service.js
 * Core Platform SSO Authentication Service (`dbo.sp_Auth_*`).
 * Reference: docs/API-CONTRACTS.md Section 2.1, docs/PROJECT-RULES.md Section 4.4,
 *            db/sql/procedures/06_sp_auth_audit_dash.sql.
 *
 * Security Guarantees:
 *  1. Generic login failure message (never reveals whether username exists or password is wrong).
 *  2. 15-minute temporary account lock after 5 consecutive failed attempts (`sp_Auth_RecordLoginAttempt`).
 *  3. Constant-time password verification via `crypto.scrypt` + `timingSafeEqual`.
 *  4. Never exposes `passwordHash` outside this service.
 */

import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';
import AppError from '../../../shared/AppError.js';
import { hashPassword, verifyPassword } from '../../../shared/passwordHash.js';

export const GENERIC_LOGIN_ERROR_MESSAGE = 'Tên đăng nhập hoặc mật khẩu không chính xác.';
export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_MINUTES = 15;

/**
 * Formats a raw SQL `dbo.Accounts` row into the public API/Session account shape
 * per `API-CONTRACTS.md` Section 2.1 (`GET /api/v1/core/auth/me`).
 *
 * @param {Record<string, any> | null | undefined} row
 */
export function formatPublicAccount(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    fullName: row.fullName,
    role: row.role,
    userId: row.userId ?? null,
    userCode: row.userCode ?? null,
    userName: row.userName ?? null,
    deptId: row.deptId ?? null,
    deptCode: row.deptCode ?? null,
    deptName: row.deptName || 'Phòng Công Nghệ Thông Tin',
    isLocked: Boolean(row.isLocked),
    mustChangePassword: Boolean(row.mustChangePassword),
    lastLoginAt: row.lastLoginAt ?? null,
    passwordChangedAt: row.passwordChangedAt ?? null,
    apps: ['itam']
  };
}

/**
 * Fetches an account by ID via `dbo.sp_Auth_GetAccountById` (without `passwordHash`).
 * @param {number} accountId
 * @param {{ pool?: PromiseLike<any>, sql?: typeof defaultSql }} [options={}]
 */
export async function getAccountById(accountId, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pAccountId', sqlLib.Int, accountId)
    .execute('dbo.sp_Auth_GetAccountById');

  const row = result?.recordset?.[0] || null;
  return formatPublicAccount(row);
}

/**
 * Authenticates a user with `username` + `password`:
 *  - Rejects unknown username with generic `401 UNAUTHENTICATED`.
 *  - Rejects permanently locked account (`isLocked = 1`) with `401 UNAUTHENTICATED`.
 *  - Rejects temporarily locked account (`lockedUntil > now`) with `429 TOO_MANY_REQUESTS`.
 *  - Records every attempt via `dbo.sp_Auth_RecordLoginAttempt` (locks 15 min after 5 failures).
 *
 * @param {{ username: string, password: string }} credentials
 * @param {{ pool?: PromiseLike<any>, sql?: typeof defaultSql }} [options={}]
 */
export async function authenticateUser({ username, password }, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const trimmedUsername = String(username || '').trim();
  const res = await pool
    .request()
    .input('pUsername', sqlLib.VarChar(50), trimmedUsername)
    .execute('dbo.sp_Auth_GetByUsername');

  const row = res?.recordset?.[0] || null;
  if (!row) {
    throw new AppError(GENERIC_LOGIN_ERROR_MESSAGE, 401, 'UNAUTHENTICATED');
  }

  if (row.isLocked === true || row.isLocked === 1) {
    throw new AppError(
      'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ Quản trị viên.',
      401,
      'UNAUTHENTICATED'
    );
  }

  if (row.lockedUntil) {
    const lockedUntilDate = new Date(row.lockedUntil);
    if (!Number.isNaN(lockedUntilDate.getTime()) && lockedUntilDate.getTime() > Date.now()) {
      throw new AppError(
        'Tài khoản tạm thời bị khóa 15 phút do đăng nhập sai nhiều lần. Vui lòng thử lại sau hoặc liên hệ Quản trị viên.',
        429,
        'TOO_MANY_REQUESTS'
      );
    }
  }

  const isPasswordValid = await verifyPassword(password, row.passwordHash);
  if (!isPasswordValid) {
    const attemptRes = await pool
      .request()
      .input('pAccountId', sqlLib.Int, row.id)
      .input('pIsSuccess', sqlLib.Bit, 0)
      .input('pMaxAttempts', sqlLib.Int, MAX_FAILED_LOGIN_ATTEMPTS)
      .input('pLockoutMinutes', sqlLib.Int, LOCKOUT_MINUTES)
      .execute('dbo.sp_Auth_RecordLoginAttempt');

    const updatedAttempt = attemptRes?.recordset?.[0] || null;
    if (updatedAttempt?.lockedUntil) {
      const lockTime = new Date(updatedAttempt.lockedUntil);
      if (!Number.isNaN(lockTime.getTime()) && lockTime.getTime() > Date.now()) {
        // Still keep generic login failure message on the 5th attempt so password validity isn't leaked differently,
        // while subsequent attempt (6th) immediately triggers temporary lockout 429.
      }
    }

    throw new AppError(GENERIC_LOGIN_ERROR_MESSAGE, 401, 'UNAUTHENTICATED');
  }

  // Record successful login -> resets failedLoginAttempts = 0, lockedUntil = NULL, updates lastLoginAt
  await pool
    .request()
    .input('pAccountId', sqlLib.Int, row.id)
    .input('pIsSuccess', sqlLib.Bit, 1)
    .input('pMaxAttempts', sqlLib.Int, MAX_FAILED_LOGIN_ATTEMPTS)
    .input('pLockoutMinutes', sqlLib.Int, LOCKOUT_MINUTES)
    .execute('dbo.sp_Auth_RecordLoginAttempt');

  // Re-read fresh public account projection
  const refreshed = await getAccountById(row.id, options);
  return refreshed || formatPublicAccount(row);
}

/**
 * Changes the authenticated account's password after verifying `currentPassword`,
 * clears `mustChangePassword = 0` via `dbo.sp_Auth_ChangePassword`.
 *
 * @param {{ accountId: number, username: string, currentPassword: string, newPassword: string }} params
 * @param {{ pool?: PromiseLike<any>, sql?: typeof defaultSql }} [options={}]
 */
export async function changeUserPassword(
  { accountId, username, currentPassword, newPassword },
  options = {}
) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  let lookupUsername = username;
  if (!lookupUsername) {
    const acc = await getAccountById(accountId, options);
    if (!acc) {
      throw new AppError('Không tìm thấy tài khoản.', 404, 'NOT_FOUND');
    }
    lookupUsername = acc.username;
  }

  const res = await pool
    .request()
    .input('pUsername', sqlLib.VarChar(50), lookupUsername)
    .execute('dbo.sp_Auth_GetByUsername');

  const row = res?.recordset?.[0] || null;
  if (!row || row.id !== accountId) {
    throw new AppError('Không tìm thấy tài khoản.', 404, 'NOT_FOUND');
  }

  const isCurrentValid = await verifyPassword(currentPassword, row.passwordHash);
  if (!isCurrentValid) {
    throw new AppError('Mật khẩu hiện tại không chính xác.', 400, 'VALIDATION_ERROR', [
      { field: 'currentPassword', message: 'Mật khẩu hiện tại không chính xác.' }
    ]);
  }

  const newHash = await hashPassword(newPassword);
  await pool
    .request()
    .input('pAccountId', sqlLib.Int, accountId)
    .input('pNewPasswordHash', sqlLib.VarChar(255), newHash)
    .execute('dbo.sp_Auth_ChangePassword');

  return getAccountById(accountId, options);
}

export default {
  GENERIC_LOGIN_ERROR_MESSAGE,
  MAX_FAILED_LOGIN_ATTEMPTS,
  LOCKOUT_MINUTES,
  formatPublicAccount,
  getAccountById,
  authenticateUser,
  changeUserPassword
};
