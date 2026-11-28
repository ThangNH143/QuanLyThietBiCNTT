/**
 * server/src/modules/itam/device-hardware/deviceHardware.service.js
 * ITAM Device-Hardware Attach/Detach Service (`dbo.sp_DeviceHardwareUnits_*`).
 * Uses TVP `dbo.tt_IdList` for Diff-based updates preserving `attachedDate`,
 * and soft-detach blocking units under open repair (`THROW 50009 -> 409`).
 * Reference: docs/API-CONTRACTS.md Section 3.2 & db/sql/procedures/03_sp_devices_units.sql.
 */

import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';
import { extractPagedRecordsets, parsePagination } from '../../../shared/pagination.js';

function sanitizeDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() <= 1900) {
    return null;
  }
  return d.toISOString();
}

export async function getDeviceHardwarePaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const { page, limit } = parsePagination(query);
  const deviceName = query.deviceName ? String(query.deviceName).trim() : null;
  const hardwareKeyword = query.hardwareKeyword ? String(query.hardwareKeyword).trim() : null;

  const result = await pool
    .request()
    .input('pDeviceName', sqlLib.NVarChar(100), deviceName)
    .input('pHardwareKeyword', sqlLib.NVarChar(100), hardwareKeyword)
    .input('pPage', sqlLib.Int, page)
    .input('pLimit', sqlLib.Int, limit)
    .execute('dbo.sp_DeviceHardwareUnits_GetDevicesWithHardware_Paged');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'countFirst' });

  // Group flat rows by deviceId while preserving SQL ORDER BY D.id ASC, HU.id ASC
  const groupedMap = new Map();
  for (const row of extracted.items) {
    let deviceGroup = groupedMap.get(row.deviceId);
    if (!deviceGroup) {
      deviceGroup = {
        deviceId: row.deviceId,
        deviceCode: row.deviceCode,
        deviceName: row.deviceName,
        deviceType: row.deviceType ?? null,
        hardwareUnits: []
      };
      groupedMap.set(row.deviceId, deviceGroup);
    }

    if (row.hwId !== null && row.hwId !== undefined) {
      deviceGroup.hardwareUnits.push({
        id: row.hwId,
        code: row.hardwareUnitCode ?? null,
        hardwareName: row.hardwareName ?? null,
        serialNumber: row.serialNumber ?? null,
        attachedDate: sanitizeDate(row.attachedDate),
        warrantyDate: sanitizeDate(row.warrantyDate),
        isUnderRepair: Boolean(row.isUnderRepair)
      });
    }
  }

  return {
    items: Array.from(groupedMap.values()),
    pagination: extracted.pagination
  };
}

export async function getUngroupedDevices(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const includeId = Number.isInteger(query.includeId) ? query.includeId : null;
  const result = await pool
    .request()
    .input('pIncludeId', sqlLib.Int, includeId)
    .execute('dbo.sp_DeviceHardwareUnits_GetDevicesWithoutHardware');

  return (result?.recordset || []).map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    deviceType: row.deviceType ?? null
  }));
}

export async function getAvailableHardwareUnits(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  let result;
  if (Number.isInteger(query.deviceId)) {
    result = await pool
      .request()
      .input('pDeviceId', sqlLib.Int, query.deviceId)
      .input('pIncludeIds', sqlLib.VarChar(sqlLib.MAX), query.includeIds || null)
      .execute('dbo.sp_DeviceHardwareUnits_GetForEdit');
  } else {
    result = await pool.request().execute('dbo.sp_DeviceHardwareUnits_GetForCreate');
  }

  return (result?.recordset || []).map((row) => ({
    id: row.id,
    code: row.code ?? null,
    hardwareName: row.hardwareName ?? null,
    serialNumber: row.serialNumber ?? null,
    warrantyDate: sanitizeDate(row.warrantyDate),
    isUnderRepair: Boolean(row.isUnderRepair)
  }));
}

export async function getAssignedHardwareByDevice(deviceId, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pDeviceId', sqlLib.Int, deviceId)
    .execute('dbo.sp_DeviceHardwareUnits_GetAssigned');

  return (result?.recordset || []).map((row) => ({
    id: row.id,
    code: row.code ?? null,
    hardwareId: row.hardwareId,
    hardwareCode: row.hardwareCode ?? null,
    hardwareName: row.hardwareName ?? null,
    serialNumber: row.serialNumber ?? null,
    purchaseDate: sanitizeDate(row.purchaseDate),
    warrantyDate: sanitizeDate(row.warrantyDate),
    attachedDate: sanitizeDate(row.attachedDate),
    isUnderRepair: Boolean(row.isUnderRepair)
  }));
}

export async function updateAssignedHardware(deviceId, hardwareUnitIds = [], options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const tvp = new sqlLib.Table('dbo.tt_IdList');
  tvp.columns.add('id', sqlLib.Int, { nullable: false });
  for (const unitId of hardwareUnitIds) {
    tvp.rows.add(unitId);
  }

  await pool
    .request()
    .input('pDeviceId', sqlLib.Int, deviceId)
    .input('pHardwareUnitIds', sqlLib.VarChar(sqlLib.MAX), null)
    .input('pUnitIdList', tvp)
    .execute('dbo.sp_DeviceHardwareUnits_UpdateAssigned');

  return getAssignedHardwareByDevice(deviceId, options);
}

export async function detachHardwareUnit(deviceId, hardwareUnitId, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pDeviceId', sqlLib.Int, deviceId)
    .input('pHardwareUnitId', sqlLib.Int, hardwareUnitId)
    .execute('dbo.sp_DeviceHardwareUnits_Detach');

  return { deviceId, hardwareUnitId };
}

export default {
  getDeviceHardwarePaged,
  getUngroupedDevices,
  getAvailableHardwareUnits,
  getAssignedHardwareByDevice,
  updateAssignedHardware,
  detachHardwareUnit
};
