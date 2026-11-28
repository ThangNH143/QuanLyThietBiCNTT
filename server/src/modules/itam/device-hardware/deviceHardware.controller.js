/**
 * server/src/modules/itam/device-hardware/deviceHardware.controller.js
 * Thin HTTP Controllers for `/api/v1/itam/device-hardware/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.2.
 */

import apiResponse from '../../../shared/apiResponse.js';
import auditLogService from '../../core/audit-logs/auditLog.service.js';
import {
  detachHardwareUnit,
  getAssignedHardwareByDevice,
  getAvailableHardwareUnits,
  getDeviceHardwarePaged,
  getUngroupedDevices,
  updateAssignedHardware
} from './deviceHardware.service.js';

export async function listDeviceHardware(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getDeviceHardwarePaged(query, { pool: customPool });
  return apiResponse.paginated(res, items, pagination, query);
}

export async function listUngroupedDevices(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const items = await getUngroupedDevices(query, { pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export async function listAvailableHardwareUnits(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const items = await getAvailableHardwareUnits(query, { pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export async function listAssignedHardware(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { deviceId } = req.validated.params;
  const items = await getAssignedHardwareByDevice(deviceId, { pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export async function updateAssignedHardwareHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { deviceId } = req.validated.params;
  const { hardwareUnitIds } = req.validated.body;

  const assigned = await updateAssignedHardware(deviceId, hardwareUnitIds, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'UPDATE_DEVICE_HARDWARE',
      entityType: 'Devices_HardwareUnits',
      entityId: deviceId,
      summary: `Cập nhật cấu hình gắn linh kiện cho thiết bị ID=${deviceId} (${hardwareUnitIds.length} linh kiện)`,
      payload: { deviceId, hardwareUnitIds },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, assigned, 'Cập nhật gắn/gỡ linh kiện thành công.');
}

export async function detachHardwareUnitHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { deviceId, hardwareUnitId } = req.validated.params;

  const detached = await detachHardwareUnit(deviceId, hardwareUnitId, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'DETACH_HARDWARE_UNIT',
      entityType: 'Devices_HardwareUnits',
      entityId: deviceId,
      summary: `Gỡ mềm linh kiện ID=${hardwareUnitId} khỏi thiết bị ID=${deviceId}`,
      payload: detached,
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, detached, 'Đã gỡ linh kiện khỏi thiết bị (lưu giữ lịch sử).');
}

export default {
  listDeviceHardware,
  listUngroupedDevices,
  listAvailableHardwareUnits,
  listAssignedHardware,
  updateAssignedHardwareHandler,
  detachHardwareUnitHandler
};
