/**
 * server/src/modules/core/auth/auth.controller.js
 * Thin HTTP Controllers for `/api/v1/core/auth/*`.
 * Reference: docs/API-CONTRACTS.md Section 2.1 & docs/PROJECT-RULES.md Section 2.3 & 4.3.
 */

import env from '../../../config/env.js';
import apiResponse from '../../../shared/apiResponse.js';
import AppError from '../../../shared/AppError.js';
import { ensureCsrfToken } from '../../../middleware/csrfMiddleware.js';
import auditLogService from '../audit-logs/auditLog.service.js';
import {
  authenticateUser,
  changeUserPassword,
  getAccountById
} from './auth.service.js';

/**
 * Helper promisifying `req.session.regenerate()`.
 * @param {import('express').Request} req
 */
function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    if (!req.session || typeof req.session.regenerate !== 'function') {
      return resolve();
    }
    req.session.regenerate((err) => {
      if (err) return reject(err);
      return resolve();
    });
  });
}

/**
 * Helper promisifying `req.session.save()`.
 * @param {import('express').Request} req
 */
function saveSession(req) {
  return new Promise((resolve, reject) => {
    if (!req.session || typeof req.session.save !== 'function') {
      return resolve();
    }
    req.session.save((err) => {
      if (err) return reject(err);
      return resolve();
    });
  });
}

/**
 * Helper promisifying `req.session.destroy()`.
 * @param {import('express').Request} req
 */
function destroySession(req) {
  return new Promise((resolve) => {
    if (!req.session || typeof req.session.destroy !== 'function') {
      return resolve();
    }
    req.session.destroy(() => resolve());
  });
}

/**
 * `GET /api/v1/core/auth/me`
 * Re-reads live account state from SQL Server so account lock/role changes apply immediately.
 */
export async function getMe(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const freshAccount = await getAccountById(req.user.id, { pool: customPool });

  if (!freshAccount || freshAccount.isLocked) {
    await destroySession(req);
    res.clearCookie(env.SESSION_COOKIE_NAME, {
      path: env.SESSION_COOKIE_PATH,
      httpOnly: true,
      sameSite: 'lax',
      secure: env.COOKIE_SECURE
    });
    throw new AppError(
      'Phiên đăng nhập không hợp lệ hoặc tài khoản đã bị khóa.',
      401,
      'UNAUTHENTICATED'
    );
  }

  if (req.session) {
    const prev = req.session.user;
    const changed =
      !prev ||
      prev.id !== freshAccount.id ||
      prev.username !== freshAccount.username ||
      prev.fullName !== freshAccount.fullName ||
      prev.role !== freshAccount.role ||
      prev.userId !== freshAccount.userId ||
      prev.deptName !== freshAccount.deptName ||
      Boolean(prev.isLocked) !== Boolean(freshAccount.isLocked) ||
      Boolean(prev.mustChangePassword) !== Boolean(freshAccount.mustChangePassword);

    if (changed) {
      req.session.user = freshAccount;
    }
  }

  const csrfToken = req.session ? ensureCsrfToken(req) : null;
  return apiResponse.success(res, { account: freshAccount, csrfToken }, 'OK');
}

/**
 * `POST /api/v1/core/auth/login`
 * Verifies credentials, regenerates session ID (`req.session.regenerate()`), rotates CSRF token,
 * records audit log, and returns `{ account, csrfToken }`.
 */
export async function login(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { username, password } = req.validated.body;

  let account;
  try {
    account = await authenticateUser({ username, password }, { pool: customPool });
  } catch (err) {
    // Log failed login attempt without password
    await auditLogService.log(
      {
        appCode: 'core',
        accountId: null,
        username,
        action: 'LOGIN_FAILED',
        entityType: 'Accounts',
        entityId: username,
        summary: `Đăng nhập thất bại cho tài khoản "${username}"`,
        payload: { username, code: err.code || 'UNAUTHENTICATED' },
        req
      },
      { pool: customPool }
    );
    throw err;
  }

  await regenerateSession(req);
  req.session.user = account;
  const csrfToken = ensureCsrfToken(req, { rotate: true });
  await saveSession(req);

  await auditLogService.log(
    {
      appCode: 'core',
      accountId: account.id,
      username: account.username,
      action: 'LOGIN',
      entityType: 'Accounts',
      entityId: account.id,
      summary: `Đăng nhập hệ thống thành công (${account.role})`,
      payload: { role: account.role, mustChangePassword: account.mustChangePassword },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, { account, csrfToken }, 'Đăng nhập thành công.');
}

/**
 * `POST /api/v1/core/auth/logout`
 * Destroys `dbo.Sessions` row and clears `bv_lk.sid` cookie.
 */
export async function logout(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const actor = req.user;

  await auditLogService.log(
    {
      appCode: 'core',
      accountId: actor?.id ?? null,
      username: actor?.username ?? null,
      action: 'LOGOUT',
      entityType: 'Accounts',
      entityId: actor?.id ?? null,
      summary: `Đăng xuất khỏi hệ thống`,
      req
    },
    { pool: customPool }
  );

  await destroySession(req);
  res.clearCookie(env.SESSION_COOKIE_NAME, {
    path: env.SESSION_COOKIE_PATH,
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE
  });

  return apiResponse.success(res, { loggedOut: true }, 'Đã đăng xuất khỏi hệ thống.');
}

/**
 * `POST /api/v1/core/auth/change-password`
 * Updates password hash via `sp_Auth_ChangePassword`, clears `mustChangePassword = 0` in DB & session.
 */
export async function changePassword(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { currentPassword, newPassword } = req.validated.body;

  const updatedAccount = await changeUserPassword(
    {
      accountId: req.user.id,
      username: req.user.username,
      currentPassword,
      newPassword
    },
    { pool: customPool }
  );

  if (req.session) {
    req.session.user = updatedAccount;
  }
  const csrfToken = req.session ? ensureCsrfToken(req, { rotate: true }) : null;
  await saveSession(req);

  await auditLogService.log(
    {
      appCode: 'core',
      accountId: updatedAccount.id,
      username: updatedAccount.username,
      action: 'CHANGE_PASSWORD',
      entityType: 'Accounts',
      entityId: updatedAccount.id,
      summary: `Tài khoản "${updatedAccount.username}" đã tự đổi mật khẩu`,
      payload: { mustChangePassword: false },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    { account: updatedAccount, csrfToken },
    'Đổi mật khẩu thành công.'
  );
}

export default {
  getMe,
  login,
  logout,
  changePassword
};
