/**
 * server/src/modules/itam/hardwares/hardwares.controller.js
 * Thin HTTP Controllers for `/api/v1/itam/hardwares/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.2.
 */

import apiResponse from '../../../shared/apiResponse.js';
import auditLogService from '../../core/audit-logs/auditLog.service.js';
import {
  createHardware,
  deleteHardware,
  getHardwareById,
  getHardwaresDropdown,
  getHardwaresPaged,
  toggleHardwareStatus,
  updateHardware
} from './hardwares.service.js';

export async function listHardwares(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getHardwaresPaged(query, { pool: customPool });
  return apiResponse.paginated(res, items, pagination, query);
}

export async function dropdownHardwares(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const items = await getHardwaresDropdown(query, { pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export async function getHardwareDetail(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const item = await getHardwareById(id, { pool: customPool });
  return apiResponse.success(res, item, 'OK');
}

export async function createHardwareHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const body = req.validated.body;
  const created = await createHardware(body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'CREATE_HARDWARE',
      entityType: 'Hardwares',
      entityId: created?.id,
      summary: `Tạo mẫu phần cứng "${created?.code} - ${created?.name}" (typeId=${created?.hardwareTypeId})`,
      payload: created,
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, created, 'Tạo mẫu phần cứng thành công.', null, 201);
}

export async function updateHardwareHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const body = req.validated.body;
  const updated = await updateHardware(id, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'UPDATE_HARDWARE',
      entityType: 'Hardwares',
      entityId: updated?.id ?? id,
      summary: `Cập nhật mẫu phần cứng "${updated?.code} - ${updated?.name}" (typeId=${updated?.hardwareTypeId})`,
      payload: updated,
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, updated, 'Cập nhật mẫu phần cứng thành công.');
}

export async function toggleHardwareHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const updated = await toggleHardwareStatus(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'TOGGLE_HARDWARE_STATUS',
      entityType: 'Hardwares',
      entityId: updated?.id ?? id,
      summary: `${updated?.isInactive ? 'Tạm ngưng' : 'Kích hoạt'} mẫu phần cứng "${updated?.code}"`,
      payload: { isInactive: updated?.isInactive },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    updated,
    updated?.isInactive ? 'Đã tạm ngưng mẫu phần cứng.' : 'Đã kích hoạt lại mẫu phần cứng.'
  );
}

export async function deleteHardwareHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  await deleteHardware(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'DELETE_HARDWARE',
      entityType: 'Hardwares',
      entityId: id,
      summary: `Xóa mẫu phần cứng ID=${id}`,
      payload: { id },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, { id }, 'Đã xóa mẫu phần cứng thành công.');
}

export default {
  listHardwares,
  dropdownHardwares,
  getHardwareDetail,
  createHardwareHandler,
  updateHardwareHandler,
  toggleHardwareHandler,
  deleteHardwareHandler
};
