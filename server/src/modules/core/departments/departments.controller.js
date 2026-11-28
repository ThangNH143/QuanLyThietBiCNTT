/**
 * server/src/modules/core/departments/departments.controller.js
 * Thin HTTP Controllers for `/api/v1/core/departments/*`.
 * Reference: docs/API-CONTRACTS.md Section 2.2.
 */

import apiResponse from '../../../shared/apiResponse.js';
import auditLogService from '../audit-logs/auditLog.service.js';
import {
  createDepartment,
  deleteDepartment,
  getDepartmentById,
  getDepartmentsDropdown,
  getDepartmentsPaged,
  toggleDepartmentStatus,
  updateDepartment
} from './departments.service.js';

export async function listDepartments(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getDepartmentsPaged(query, { pool: customPool });
  return apiResponse.paginated(res, items, pagination, query);
}

export async function dropdownDepartments(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const items = await getDepartmentsDropdown(query, { pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export async function getDepartmentDetail(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const item = await getDepartmentById(id, { pool: customPool });
  return apiResponse.success(res, item, 'OK');
}

export async function createDepartmentHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const body = req.validated.body;
  const created = await createDepartment(body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'core',
      action: 'CREATE_DEPARTMENT',
      entityType: 'Departments',
      entityId: created?.id,
      summary: `Tạo khoa/phòng "${created?.code} - ${created?.name}"`,
      payload: created,
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, created, 'Tạo khoa/phòng thành công.', null, 201);
}

export async function updateDepartmentHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const body = req.validated.body;
  const updated = await updateDepartment(id, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'core',
      action: 'UPDATE_DEPARTMENT',
      entityType: 'Departments',
      entityId: updated?.id ?? id,
      summary: `Cập nhật khoa/phòng "${updated?.code} - ${updated?.name}"`,
      payload: updated,
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, updated, 'Cập nhật khoa/phòng thành công.');
}

export async function toggleDepartmentHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const updated = await toggleDepartmentStatus(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'core',
      action: 'TOGGLE_DEPARTMENT_STATUS',
      entityType: 'Departments',
      entityId: updated?.id ?? id,
      summary: `${updated?.isInactive ? 'Tạm ngưng' : 'Kích hoạt'} khoa/phòng "${updated?.code}"`,
      payload: { isInactive: updated?.isInactive },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    updated,
    updated?.isInactive ? 'Đã tạm ngưng khoa/phòng.' : 'Đã kích hoạt lại khoa/phòng.'
  );
}

export async function deleteDepartmentHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  await deleteDepartment(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'core',
      action: 'DELETE_DEPARTMENT',
      entityType: 'Departments',
      entityId: id,
      summary: `Xóa khoa/phòng ID=${id}`,
      payload: { id },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, { id }, 'Đã xóa khoa/phòng thành công.');
}

export default {
  listDepartments,
  dropdownDepartments,
  getDepartmentDetail,
  createDepartmentHandler,
  updateDepartmentHandler,
  toggleDepartmentHandler,
  deleteDepartmentHandler
};
