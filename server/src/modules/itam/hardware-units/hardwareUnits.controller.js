/**
 * server/src/modules/itam/hardware-units/hardwareUnits.controller.js
 * Thin HTTP Controllers for `/api/v1/itam/hardware-units/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.2.
 */

import apiResponse from '../../../shared/apiResponse.js';
import auditLogService from '../../core/audit-logs/auditLog.service.js';
import {
  createHardwareUnit,
  deleteHardwareUnit,
  getHardwareUnitById,
  getHardwareUnitsDropdown,
  getHardwareUnitsPaged,
  toggleHardwareUnitStatus,
  updateHardwareUnit
} from './hardwareUnits.service.js';

export async function listHardwareUnits(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getHardwareUnitsPaged(query, { pool: customPool });
  return apiResponse.paginated(res, items, pagination, query);
}

export async function dropdownHardwareUnits(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const items = await getHardwareUnitsDropdown(query, { pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export async function getHardwareUnitDetail(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const item = await getHardwareUnitById(id, { pool: customPool });
  return apiResponse.success(res, item, 'OK');
}

export async function createHardwareUnitHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const body = req.validated.body;
  const created = await createHardwareUnit(body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'CREATE_HARDWARE_UNIT',
      entityType: 'HardwareUnits',
      entityId: created?.id,
      summary: `Tạo cá thể linh kiện "${created?.code}" (hardwareId=${created?.hardwareId})`,
      payload: created,
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, created, 'Tạo cá thể linh kiện thành công.', null, 201);
}

export async function updateHardwareUnitHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const body = req.validated.body;
  const updated = await updateHardwareUnit(id, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'UPDATE_HARDWARE_UNIT',
      entityType: 'HardwareUnits',
      entityId: updated?.id ?? id,
      summary: `Cập nhật cá thể linh kiện "${updated?.code}"`,
      payload: updated,
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, updated, 'Cập nhật cá thể linh kiện thành công.');
}

export async function toggleHardwareUnitHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const updated = await toggleHardwareUnitStatus(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'TOGGLE_HARDWARE_UNIT_STATUS',
      entityType: 'HardwareUnits',
      entityId: updated?.id ?? id,
      summary: `${updated?.isInactive ? 'Tạm ngưng' : 'Kích hoạt'} cá thể linh kiện "${updated?.code}"`,
      payload: { isInactive: updated?.isInactive },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    updated,
    updated?.isInactive ? 'Đã tạm ngưng cá thể linh kiện.' : 'Đã kích hoạt lại cá thể linh kiện.'
  );
}

export async function deleteHardwareUnitHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  await deleteHardwareUnit(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'DELETE_HARDWARE_UNIT',
      entityType: 'HardwareUnits',
      entityId: id,
      summary: `Xóa cá thể linh kiện ID=${id}`,
      payload: { id },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, { id }, 'Đã xóa cá thể linh kiện thành công.');
}

export default {
  listHardwareUnits,
  dropdownHardwareUnits,
  getHardwareUnitDetail,
  createHardwareUnitHandler,
  updateHardwareUnitHandler,
  toggleHardwareUnitHandler,
  deleteHardwareUnitHandler
};
