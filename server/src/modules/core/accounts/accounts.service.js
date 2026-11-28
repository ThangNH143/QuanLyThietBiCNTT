/**
 * server/src/modules/core/accounts/accounts.service.js
 * Core Platform Accounts Management Service (`dbo.sp_Accounts_*`).
 * Reference: docs/API-CONTRACTS.md Section 2.2 & db/sql/procedures/06_sp_auth_audit_dash.sql.
 */

import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';
import AppError from '../../../shared/AppError.js';
import { extractPagedRecordsets, parsePagination } from '../../../shared/pagination.js';
import { generateTemporaryPassword, hashPassword } from '../../../shared/passwordHash.js';

/**
 * Normalizes a raw `dbo.Accounts` row for API JSON response (never returns `passwordHash`).
 * @param {Record<string, any> | null | undefined} row
 */
function mapAccountRow(row) {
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
    deptName: row.deptName ?? null,
    isLocked: Boolean(row.isLocked),
    failedLoginAttempts: Number(row.failedLoginAttempts ?? 0),
    lockedUntil: row.lockedUntil ?? null,
    mustChangePassword: Boolean(row.mustChangePassword),
    passwordChangedAt: row.passwordChangedAt ?? null,
    lastLoginAt: row.lastLoginAt ?? null,
    createdAt: row.createdAt ?? null,
    updatedAt: row.updatedAt ?? null
  };
}

/**
 * Invalidates any active sessions in `dbo.Sessions` belonging to `accountId`
 * so locking an account or resetting password takes effect immediately.
 *
 * @param {any} pool
 * @param {typeof defaultSql} sqlLib
 * @param {number} accountId
 */
async function purgeAccountSessions(pool, sqlLib, accountId) {
  try {
    await pool
      .request()
      .input('pPattern', sqlLib.NVarChar(200), `%"id":${Number(accountId)},%`)
      .query('DELETE FROM dbo.Sessions WHERE sess LIKE @pPattern');
  } catch {
    // Best-effort cleanup if running with restricted session store or mock pool
  }
}

export async function getAccountsPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const { page, limit, offset } = parsePagination(query);
  const search = query.search ? String(query.search).trim() : null;
  const role = query.role && query.role !== 'all' ? String(query.role).trim() : null;
  const isLocked = typeof query.isLocked === 'boolean' ? query.isLocked : null;

  const result = await pool
    .request()
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .input('pSearch', sqlLib.NVarChar(100), search)
    .input('pRole', sqlLib.VarChar(20), role)
    .input('pIsLocked', sqlLib.Bit, isLocked)
    .execute('dbo.sp_Accounts_GetPaged');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'dataFirst' });
  return {
    items: extracted.items.map(mapAccountRow),
    pagination: extracted.pagination
  };
}

export async function getAccountDetailById(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Accounts_GetById');

  const row = result?.recordset?.[0] || null;
  if (!row) {
    throw new AppError('Không tìm thấy tài khoản.', 404, 'NOT_FOUND');
  }
  return mapAccountRow(row);
}

/**
 * Creates a new account with a generated strong temporary password (`mustChangePassword = 1`).
 * The plaintext `temporaryPassword` is returned ONCE to the admin and NEVER stored in DB or AuditLogs.
 */
export async function createAccount({ username, fullName, role, userId = null }, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const temporaryPassword = generateTemporaryPassword(14);
  const passwordHash = await hashPassword(temporaryPassword);

  const result = await pool
    .request()
    .input('pUsername', sqlLib.VarChar(50), username)
    .input('pPasswordHash', sqlLib.VarChar(255), passwordHash)
    .input('pFullName', sqlLib.NVarChar(150), fullName)
    .input('pRole', sqlLib.VarChar(20), role)
    .input('pUserId', sqlLib.Int, userId)
    .input('pMustChangePassword', sqlLib.Bit, 1)
    .execute('dbo.sp_Accounts_Create');

  const createdRow = result?.recordset?.[0];
  const fullDetail = createdRow?.id
    ? await getAccountDetailById(createdRow.id, options)
    : mapAccountRow(createdRow);

  return {
    account: fullDetail,
    temporaryPassword
  };
}

export async function updateAccount(id, { fullName, role, userId = null }, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pFullName', sqlLib.NVarChar(150), fullName)
    .input('pRole', sqlLib.VarChar(20), role)
    .input('pUserId', sqlLib.Int, userId)
    .execute('dbo.sp_Accounts_Update');

  return getAccountDetailById(id, options);
}

export async function toggleAccountLock(id, actorAccountId, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pActorAccountId', sqlLib.Int, actorAccountId ?? null)
    .execute('dbo.sp_Accounts_ToggleLock');

  const updated = result?.recordset?.[0];
  if (updated?.isLocked === true || updated?.isLocked === 1) {
    await purgeAccountSessions(pool, sqlLib, id);
  }

  return getAccountDetailById(id, options);
}

export async function unlockAccount(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Accounts_Unlock');

  return getAccountDetailById(id, options);
}

/**
 * Resets an account's password to a freshly generated one-time temporary password
 * and forces password change on next login (`mustChangePassword = 1`).
 */
export async function resetAccountPassword(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const temporaryPassword = generateTemporaryPassword(14);
  const newPasswordHash = await hashPassword(temporaryPassword);

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pNewPasswordHash', sqlLib.VarChar(255), newPasswordHash)
    .execute('dbo.sp_Accounts_ResetPassword');

  await purgeAccountSessions(pool, sqlLib, id);
  const account = await getAccountDetailById(id, options);

  return {
    account,
    temporaryPassword
  };
}

export default {
  getAccountsPaged,
  getAccountDetailById,
  createAccount,
  updateAccount,
  toggleAccountLock,
  unlockAccount,
  resetAccountPassword
};
