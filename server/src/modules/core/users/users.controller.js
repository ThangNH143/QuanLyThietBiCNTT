/**
 * server/src/modules/core/users/users.controller.js
 * Thin HTTP Controllers for `/api/v1/core/users/*`.
 * Reference: docs/API-CONTRACTS.md Section 2.2.
 */

import apiResponse from '../../../shared/apiResponse.js';
import auditLogService from '../audit-logs/auditLog.service.js';
import {
  createUser,
  deleteUser,
  getUserById,
  getUsersDropdown,
  getUsersPaged,
  toggleUserStatus,
  updateUser
} from './users.service.js';

export async function listUsers(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getUsersPaged(query, { pool: customPool });
  return apiResponse.paginated(res, items, pagination, query);
}

export async function dropdownUsers(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const items = await getUsersDropdown(query, { pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export async function getUserDetail(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const item = await getUserById(id, { pool: customPool });
  return apiResponse.success(res, item, 'OK');
}

export async function createUserHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const body = req.validated.body;
  const created = await createUser(body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'core',
      action: 'CREATE_USER',
      entityType: 'Users',
      entityId: created?.id,
      summary: `Tạo nhân sự "${created?.code} - ${created?.name}" (ID=${created?.id})`,
      payload: created,
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, created, 'Thêm nhân sự thành công.', null, 201);
}

export async function updateUserHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const body = req.validated.body;
  const updated = await updateUser(id, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'core',
      action: 'UPDATE_USER',
      entityType: 'Users',
      entityId: updated?.id ?? id,
      summary: `Cập nhật nhân sự "${updated?.code} - ${updated?.name}"`,
      payload: updated,
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, updated, 'Cập nhật nhân sự thành công.');
}

export async function toggleUserHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const updated = await toggleUserStatus(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'core',
      action: 'TOGGLE_USER_STATUS',
      entityType: 'Users',
      entityId: updated?.id ?? id,
      summary: `${updated?.isInactive ? 'Tạm ngưng' : 'Kích hoạt'} nhân sự "${updated?.code}"`,
      payload: { isInactive: updated?.isInactive },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    updated,
    updated?.isInactive ? 'Đã tạm ngưng nhân sự.' : 'Đã kích hoạt lại nhân sự.'
  );
}

export async function deleteUserHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  await deleteUser(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'core',
      action: 'DELETE_USER',
      entityType: 'Users',
      entityId: id,
      summary: `Xóa nhân sự ID=${id}`,
      payload: { id },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, { id }, 'Đã xóa nhân sự thành công.');
}

export default {
  listUsers,
  dropdownUsers,
  getUserDetail,
  createUserHandler,
  updateUserHandler,
  toggleUserHandler,
  deleteUserHandler
};
