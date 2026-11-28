/**
 * server/src/modules/itam/device-types/deviceTypes.service.js
 * ITAM DeviceTypes Service (`dbo.sp_DeviceTypes_*`, including `isPrinter` flag).
 * Reference: docs/API-CONTRACTS.md Section 3.2 & db/sql/procedures/02_sp_master_data.sql.
 */

import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';
import AppError from '../../../shared/AppError.js';
import { extractPagedRecordsets, parsePagination } from '../../../shared/pagination.js';

function mapDeviceTypeRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    note: row.note ?? null,
    isInactive: Boolean(row.isInactive),
    isPrinter: Boolean(row.isPrinter)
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

export async function getDeviceTypesPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const { page, limit, offset } = parsePagination(query);
  const filter = resolveFilterStatus(query);
  const code = query.code ? String(query.code).trim() : null;
  const name = query.name ? String(query.name).trim() : null;
  const isPrinter = typeof query.isPrinter === 'boolean' ? query.isPrinter : null;

  const result = await pool
    .request()
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .input('pCode', sqlLib.VarChar(50), code)
    .input('pName', sqlLib.NVarChar(100), name)
    .input('pFilter', sqlLib.VarChar(20), filter)
    .input('pIsPrinter', sqlLib.Bit, isPrinter)
    .execute('dbo.sp_DeviceTypes_GetAll');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'countFirst' });
  return {
    items: extracted.items.map(mapDeviceTypeRow),
    pagination: extracted.pagination
  };
}

export async function getDeviceTypesDropdown(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const includeId = Number.isInteger(query.includeId) ? query.includeId : null;
  const result = await pool
    .request()
    .input('pIncludeId', sqlLib.Int, includeId)
    .execute('dbo.sp_DeviceTypes_GetDropdown');

  return (result?.recordset || []).map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    isPrinter: Boolean(row.isPrinter),
    isInactive: Boolean(row.isInactive)
  }));
}

export async function getDeviceTypeById(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_DeviceTypes_GetById');

  const row = result?.recordset?.[0] || null;
  if (!row) {
    throw new AppError('Không tìm thấy loại thiết bị.', 404, 'NOT_FOUND');
  }
  return mapDeviceTypeRow(row);
}

export async function createDeviceType({ code, name, note = null, isPrinter = false }, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pCode', sqlLib.VarChar(10), code)
    .input('pName', sqlLib.NVarChar(200), name)
    .input('pNote', sqlLib.NVarChar(200), note)
    .input('pIsPrinter', sqlLib.Bit, isPrinter ? 1 : 0)
    .execute('dbo.sp_DeviceTypes_Create');

  return mapDeviceTypeRow(result?.recordset?.[0]);
}

export async function updateDeviceType(id, { code, name, note = null, isPrinter = null }, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pCode', sqlLib.VarChar(10), code)
    .input('pName', sqlLib.NVarChar(200), name)
    .input('pNote', sqlLib.NVarChar(200), note)
    .input('pIsPrinter', sqlLib.Bit, isPrinter === null ? null : isPrinter ? 1 : 0)
    .execute('dbo.sp_DeviceTypes_Update');

  return mapDeviceTypeRow(result?.recordset?.[0]);
}

export async function toggleDeviceTypeStatus(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_DeviceTypes_ToggleStatus');

  return mapDeviceTypeRow(result?.recordset?.[0]);
}

export async function deleteDeviceType(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_DeviceTypes_Delete');

  return { id };
}

export default {
  getDeviceTypesPaged,
  getDeviceTypesDropdown,
  getDeviceTypeById,
  createDeviceType,
  updateDeviceType,
  toggleDeviceTypeStatus,
  deleteDeviceType
};
