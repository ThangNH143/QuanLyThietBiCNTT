/**
 * server/src/modules/core/accounts/accounts.controller.js
 * Thin HTTP Controllers for `/api/v1/core/accounts/*` (Admin only).
 * Reference: docs/API-CONTRACTS.md Section 2.2.
 */

import apiResponse from '../../../shared/apiResponse.js';
import auditLogService from '../audit-logs/auditLog.service.js';
import {
  createAccount,
  getAccountsPaged,
  resetAccountPassword,
  toggleAccountLock,
  unlockAccount,
  updateAccount
} from './accounts.service.js';

export async function listAccounts(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getAccountsPaged(query, { pool: customPool });

  return apiResponse.paginated(res, items, pagination, query);
}

export async function createAccountHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const body = req.validated.body;

  const { account, temporaryPassword } = await createAccount(body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'core',
      action: 'CREATE_ACCOUNT',
      entityType: 'Accounts',
      entityId: account.id,
      summary: `Tạo tài khoản "${account.username}" (${account.role})`,
      payload: {
        username: account.username,
        fullName: account.fullName,
        role: account.role,
        userId: account.userId
      },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    { account, temporaryPassword },
    'Tạo tài khoản thành công. Mật khẩu tạm chỉ hiển thị 1 lần duy nhất.',
    null,
    201
  );
}

export async function updateAccountHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const body = req.validated.body;

  const account = await updateAccount(id, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'core',
      action: 'UPDATE_ACCOUNT',
      entityType: 'Accounts',
      entityId: account.id,
      summary: `Cập nhật tài khoản "${account.username}" (vai trò: ${account.role})`,
      payload: {
        fullName: account.fullName,
        role: account.role,
        userId: account.userId
      },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, { account }, 'Cập nhật tài khoản thành công.');
}

export async function toggleLockAccountHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;

  const account = await toggleAccountLock(id, req.user?.id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'core',
      action: account.isLocked ? 'LOCK_ACCOUNT' : 'UNLOCK_ACCOUNT',
      entityType: 'Accounts',
      entityId: account.id,
      summary: `${account.isLocked ? 'Khóa' : 'Mở khóa'} tài khoản "${account.username}"`,
      payload: { isLocked: account.isLocked },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    { account },
    account.isLocked ? 'Đã khóa tài khoản thành công.' : 'Đã mở khóa tài khoản thành công.'
  );
}

export async function unlockAccountHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;

  const account = await unlockAccount(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'core',
      action: 'UNLOCK_TEMP_LOCK',
      entityType: 'Accounts',
      entityId: account.id,
      summary: `Gỡ khóa tạm thời cho tài khoản "${account.username}"`,
      payload: { failedLoginAttempts: 0, lockedUntil: null },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, { account }, 'Đã gỡ khóa tài khoản thành công.');
}

export async function resetPasswordHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;

  const { account, temporaryPassword } = await resetAccountPassword(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'core',
      action: 'RESET_PASSWORD',
      entityType: 'Accounts',
      entityId: account.id,
      summary: `Đặt lại mật khẩu tạm cho tài khoản "${account.username}"`,
      payload: { mustChangePassword: true },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    { account, temporaryPassword },
    'Đã đặt lại mật khẩu tạm thành công (chỉ hiển thị 1 lần duy nhất).'
  );
}

export default {
  listAccounts,
  createAccountHandler,
  updateAccountHandler,
  toggleLockAccountHandler,
  unlockAccountHandler,
  resetPasswordHandler
};
