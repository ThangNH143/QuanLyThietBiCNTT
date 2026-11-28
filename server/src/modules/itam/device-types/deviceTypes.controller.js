/**
 * server/src/modules/itam/device-types/deviceTypes.controller.js
 * Thin HTTP Controllers for `/api/v1/itam/device-types/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.2.
 */

import apiResponse from '../../../shared/apiResponse.js';
import auditLogService from '../../core/audit-logs/auditLog.service.js';
import {
  createDeviceType,
  deleteDeviceType,
  getDeviceTypeById,
  getDeviceTypesDropdown,
  getDeviceTypesPaged,
  toggleDeviceTypeStatus,
  updateDeviceType
} from './deviceTypes.service.js';

export async function listDeviceTypes(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getDeviceTypesPaged(query, { pool: customPool });
  return apiResponse.paginated(res, items, pagination, query);
}

export async function dropdownDeviceTypes(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const items = await getDeviceTypesDropdown(query, { pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export async function getDeviceTypeDetail(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const item = await getDeviceTypeById(id, { pool: customPool });
  return apiResponse.success(res, item, 'OK');
}

export async function createDeviceTypeHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const body = req.validated.body;
  const created = await createDeviceType(body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'CREATE_DEVICE_TYPE',
      entityType: 'DeviceTypes',
      entityId: created?.id,
      summary: `Tạo loại thiết bị "${created?.code} - ${created?.name}" (isPrinter=${created?.isPrinter ? 1 : 0})`,
      payload: created,
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, created, 'Tạo loại thiết bị thành công.', null, 201);
}

export async function updateDeviceTypeHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const body = req.validated.body;
  const updated = await updateDeviceType(id, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'UPDATE_DEVICE_TYPE',
      entityType: 'DeviceTypes',
      entityId: updated?.id ?? id,
      summary: `Cập nhật loại thiết bị "${updated?.code} - ${updated?.name}" (isPrinter=${updated?.isPrinter ? 1 : 0})`,
      payload: updated,
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, updated, 'Cập nhật loại thiết bị thành công.');
}

export async function toggleDeviceTypeHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const updated = await toggleDeviceTypeStatus(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'TOGGLE_DEVICE_TYPE_STATUS',
      entityType: 'DeviceTypes',
      entityId: updated?.id ?? id,
      summary: `${updated?.isInactive ? 'Tạm ngưng' : 'Kích hoạt'} loại thiết bị "${updated?.code}"`,
      payload: { isInactive: updated?.isInactive },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    updated,
    updated?.isInactive ? 'Đã tạm ngưng loại thiết bị.' : 'Đã kích hoạt lại loại thiết bị.'
  );
}

export async function deleteDeviceTypeHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  await deleteDeviceType(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'DELETE_DEVICE_TYPE',
      entityType: 'DeviceTypes',
      entityId: id,
      summary: `Xóa loại thiết bị ID=${id}`,
      payload: { id },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, { id }, 'Đã xóa loại thiết bị thành công.');
}

export default {
  listDeviceTypes,
  dropdownDeviceTypes,
  getDeviceTypeDetail,
  createDeviceTypeHandler,
  updateDeviceTypeHandler,
  toggleDeviceTypeHandler,
  deleteDeviceTypeHandler
};
