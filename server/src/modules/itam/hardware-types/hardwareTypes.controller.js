/**
 * server/src/modules/itam/hardware-types/hardwareTypes.controller.js
 * Thin HTTP Controllers for `/api/v1/itam/hardware-types/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.2.
 */

import apiResponse from '../../../shared/apiResponse.js';
import auditLogService from '../../core/audit-logs/auditLog.service.js';
import {
  createHardwareType,
  deleteHardwareType,
  getHardwareTypeById,
  getHardwareTypesDropdown,
  getHardwareTypesPaged,
  toggleHardwareTypeStatus,
  updateHardwareType
} from './hardwareTypes.service.js';

export async function listHardwareTypes(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getHardwareTypesPaged(query, { pool: customPool });
  return apiResponse.paginated(res, items, pagination, query);
}

export async function dropdownHardwareTypes(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const items = await getHardwareTypesDropdown(query, { pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export async function getHardwareTypeDetail(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const item = await getHardwareTypeById(id, { pool: customPool });
  return apiResponse.success(res, item, 'OK');
}

export async function createHardwareTypeHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const body = req.validated.body;
  const created = await createHardwareType(body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'CREATE_HARDWARE_TYPE',
      entityType: 'HardwareTypes',
      entityId: created?.id,
      summary: `Tạo loại phần cứng "${created?.code} - ${created?.name}"`,
      payload: created,
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, created, 'Tạo loại phần cứng thành công.', null, 201);
}

export async function updateHardwareTypeHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const body = req.validated.body;
  const updated = await updateHardwareType(id, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'UPDATE_HARDWARE_TYPE',
      entityType: 'HardwareTypes',
      entityId: updated?.id ?? id,
      summary: `Cập nhật loại phần cứng "${updated?.code} - ${updated?.name}"`,
      payload: updated,
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, updated, 'Cập nhật loại phần cứng thành công.');
}

export async function toggleHardwareTypeHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const updated = await toggleHardwareTypeStatus(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'TOGGLE_HARDWARE_TYPE_STATUS',
      entityType: 'HardwareTypes',
      entityId: updated?.id ?? id,
      summary: `${updated?.isInactive ? 'Tạm ngưng' : 'Kích hoạt'} loại phần cứng "${updated?.code}"`,
      payload: { isInactive: updated?.isInactive },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    updated,
    updated?.isInactive ? 'Đã tạm ngưng loại phần cứng.' : 'Đã kích hoạt lại loại phần cứng.'
  );
}

export async function deleteHardwareTypeHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  await deleteHardwareType(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'DELETE_HARDWARE_TYPE',
      entityType: 'HardwareTypes',
      entityId: id,
      summary: `Xóa loại phần cứng ID=${id}`,
      payload: { id },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, { id }, 'Đã xóa loại phần cứng thành công.');
}

export default {
  listHardwareTypes,
  dropdownHardwareTypes,
  getHardwareTypeDetail,
  createHardwareTypeHandler,
  updateHardwareTypeHandler,
  toggleHardwareTypeHandler,
  deleteHardwareTypeHandler
};
