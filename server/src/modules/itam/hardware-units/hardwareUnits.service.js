/**
 * server/src/modules/itam/hardware-units/hardwareUnits.service.js
 * ITAM HardwareUnits Service (`dbo.sp_HardwareUnits_*`).
 * Guarantees clean `warrantyDate` (never leaks legacy '1900-01-01'), optional `serialNumber`,
 * and auto-generated `code` up to 60 characters when omitted.
 * Reference: docs/API-CONTRACTS.md Section 3.2 & db/sql/procedures/03_sp_devices_units.sql.
 */

import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';
import AppError from '../../../shared/AppError.js';
import { extractPagedRecordsets, parsePagination } from '../../../shared/pagination.js';

function sanitizeDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() <= 1900) {
    return null;
  }
  return d.toISOString();
}

function mapHardwareUnitRow(row) {
  if (!row) return null;
  const cleanWarrantyDate = sanitizeDate(row.warrantyDate);
  return {
    id: row.id,
    code: row.code,
    hardwareId: row.hardwareId,
    hardwareCode: row.hardwareCode ?? null,
    hardwareName: row.hardwareName ?? null,
    hardwareTypeId: row.hardwareTypeId ?? null,
    hardwareTypeCode: row.hardwareTypeCode ?? null,
    hardwareTypeName: row.hardwareTypeName ?? null,
    serialNumber: row.serialNumber ?? null,
    purchaseDate: sanitizeDate(row.purchaseDate),
    warrantyDate: cleanWarrantyDate,
    warrantyStatus: cleanWarrantyDate ? row.warrantyStatus || 'none' : 'none',
    note: row.note ?? null,
    isInactive: Boolean(row.isInactive),
    assignedDeviceId: row.assignedDeviceId ?? null,
    assignedDeviceCode: row.assignedDeviceCode ?? null,
    assignedDeviceName: row.assignedDeviceName ?? null,
    attachedDate: sanitizeDate(row.attachedDate),
    isUnderRepair: Boolean(row.isUnderRepair)
  };
}

function resolveFilterStatus(query = {}) {
  if (typeof query.isInactive === 'boolean') {
    return query.isInactive ? 'inactive' : 'active';
  }
  if (query.status === 'active' || query.status === 'inactive') {
    return query.status;
  }
  return 'all';
}

export async function getHardwareUnitsPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const { page, limit, offset } = parsePagination(query);
  const filter = resolveFilterStatus(query);
  const code = query.code ? String(query.code).trim() : null;
  const serialNumber = query.serialNumber ? String(query.serialNumber).trim() : null;
  const hardwareName = query.hardwareName ? String(query.hardwareName).trim() : null;
  const startDate = query.startDate instanceof Date ? query.startDate : null;
  const endDate = query.endDate instanceof Date ? query.endDate : null;
  const hardwareId = Number.isInteger(query.hardwareId) ? query.hardwareId : null;
  const hardwareTypeId = Number.isInteger(query.hardwareTypeId) ? query.hardwareTypeId : null;
  const warrantyStatus =
    query.warrantyStatus && query.warrantyStatus !== 'all' ? String(query.warrantyStatus) : null;

  const result = await pool
    .request()
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .input('pCode', sqlLib.VarChar(60), code)
    .input('pSerialNumber', sqlLib.VarChar(100), serialNumber)
    .input('pHardwareName', sqlLib.NVarChar(100), hardwareName)
    .input('pStartDate', sqlLib.DateTime, startDate)
    .input('pEndDate', sqlLib.DateTime, endDate)
    .input('pFilter', sqlLib.VarChar(20), filter)
    .input('pHardwareId', sqlLib.Int, hardwareId)
    .input('pHardwareTypeId', sqlLib.Int, hardwareTypeId)
    .input('pWarrantyStatus', sqlLib.VarChar(20), warrantyStatus)
    .execute('dbo.sp_HardwareUnits_GetAll');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'countFirst' });
  return {
    items: extracted.items.map(mapHardwareUnitRow),
    pagination: extracted.pagination
  };
}

export async function getHardwareUnitsDropdown(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const availableOnly = query.availableOnly === false ? 0 : 1;
  const includeDeviceId = Number.isInteger(query.includeDeviceId) ? query.includeDeviceId : null;

  const result = await pool
    .request()
    .input('pAvailableOnly', sqlLib.Bit, availableOnly)
    .input('pIncludeDeviceId', sqlLib.Int, includeDeviceId)
    .execute('dbo.sp_HardwareUnits_GetDropdown');

  return (result?.recordset || []).map((row) => ({
    id: row.id,
    code: row.code,
    serialNumber: row.serialNumber ?? null,
    hardwareId: row.hardwareId,
    hardwareCode: row.hardwareCode ?? null,
    hardwareName: row.hardwareName ?? null,
    warrantyDate: sanitizeDate(row.warrantyDate),
    isInactive: Boolean(row.isInactive)
  }));
}

export async function getHardwareUnitById(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_HardwareUnits_GetById');

  const row = result?.recordset?.[0] || null;
  if (!row) {
    throw new AppError('Không tìm thấy cá thể linh kiện.', 404, 'NOT_FOUND');
  }
  return mapHardwareUnitRow(row);
}

export async function createHardwareUnit(
  {
    code = null,
    serialNumber = null,
    hardwareId,
    purchaseDate = null,
    warrantyDate = null,
    note = null,
    deviceId = null
  },
  options = {}
) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pCode', sqlLib.VarChar(60), code)
    .input('pSerialNumber', sqlLib.VarChar(100), serialNumber)
    .input('pHardwareId', sqlLib.Int, hardwareId)
    .input('pPurchaseDate', sqlLib.DateTime, purchaseDate)
    .input('pNote', sqlLib.NVarChar(200), note)
    .input('pWarrantyDate', sqlLib.DateTime, warrantyDate)
    .input('pDeviceId', sqlLib.Int, deviceId)
    .execute('dbo.sp_HardwareUnits_Create');

  const created = result?.recordset?.[0];
  return created?.id ? getHardwareUnitById(created.id, options) : mapHardwareUnitRow(created);
}

export async function updateHardwareUnit(
  id,
  { code = null, serialNumber = null, hardwareId, purchaseDate = null, warrantyDate = null, note = null },
  options = {}
) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pCode', sqlLib.VarChar(60), code)
    .input('pSerialNumber', sqlLib.VarChar(100), serialNumber)
    .input('pHardwareId', sqlLib.Int, hardwareId)
    .input('pPurchaseDate', sqlLib.DateTime, purchaseDate)
    .input('pNote', sqlLib.NVarChar(200), note)
    .input('pWarrantyDate', sqlLib.DateTime, warrantyDate)
    .execute('dbo.sp_HardwareUnits_Update');

  return getHardwareUnitById(id, options);
}

export async function toggleHardwareUnitStatus(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_HardwareUnits_ToggleStatus');

  return getHardwareUnitById(id, options);
}

export async function deleteHardwareUnit(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_HardwareUnits_Delete');

  return { id };
}

export default {
  getHardwareUnitsPaged,
  getHardwareUnitsDropdown,
  getHardwareUnitById,
  createHardwareUnit,
  updateHardwareUnit,
  toggleHardwareUnitStatus,
  deleteHardwareUnit
};
