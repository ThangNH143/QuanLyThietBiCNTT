/**
 * server/src/modules/itam/hardwares/hardwares.service.js
 * ITAM Hardwares (Hardware Models) Service (`dbo.sp_Hardwares_*`).
 * Reference: docs/API-CONTRACTS.md Section 3.2 & db/sql/procedures/02_sp_master_data.sql.
 */

import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';
import AppError from '../../../shared/AppError.js';
import { extractPagedRecordsets, parsePagination } from '../../../shared/pagination.js';

function mapHardwareRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    hardwareTypeId: row.hardwareTypeId,
    hardwareTypeCode: row.hardwareTypeCode ?? null,
    hardwareTypeName: row.hardwareTypeName ?? null,
    note: row.note ?? null,
    isInactive: Boolean(row.isInactive)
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

export async function getHardwaresPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const { page, limit, offset } = parsePagination(query);
  const filter = resolveFilterStatus(query);
  const code = query.code ? String(query.code).trim() : null;
  const name = query.name ? String(query.name).trim() : null;
  const hardwareTypeId = Number.isInteger(query.hardwareTypeId) ? query.hardwareTypeId : null;

  const result = await pool
    .request()
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .input('pCode', sqlLib.VarChar(50), code)
    .input('pName', sqlLib.NVarChar(100), name)
    .input('pHardwareTypeId', sqlLib.Int, hardwareTypeId)
    .input('pFilter', sqlLib.VarChar(20), filter)
    .execute('dbo.sp_Hardwares_GetAll');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'countFirst' });
  return {
    items: extracted.items.map(mapHardwareRow),
    pagination: extracted.pagination
  };
}

export async function getHardwaresDropdown(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const includeId = Number.isInteger(query.includeId) ? query.includeId : null;
  const hardwareTypeId = Number.isInteger(query.hardwareTypeId) ? query.hardwareTypeId : null;

  const result = await pool
    .request()
    .input('pIncludeId', sqlLib.Int, includeId)
    .input('pHardwareTypeId', sqlLib.Int, hardwareTypeId)
    .execute('dbo.sp_Hardwares_GetDropdown');

  return (result?.recordset || []).map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    hardwareTypeId: row.hardwareTypeId,
    hardwareTypeName: row.hardwareTypeName ?? null,
    isInactive: Boolean(row.isInactive)
  }));
}

export async function getHardwareById(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Hardwares_GetById');

  const row = result?.recordset?.[0] || null;
  if (!row) {
    throw new AppError('Không tìm thấy mẫu phần cứng.', 404, 'NOT_FOUND');
  }
  return mapHardwareRow(row);
}

export async function createHardware({ code, name, hardwareTypeId, note = null }, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pCode', sqlLib.VarChar(10), code)
    .input('pName', sqlLib.NVarChar(200), name)
    .input('pHardwareTypeId', sqlLib.Int, hardwareTypeId)
    .input('pNote', sqlLib.NVarChar(200), note)
    .execute('dbo.sp_Hardwares_Create');

  const created = result?.recordset?.[0];
  return created?.id ? getHardwareById(created.id, options) : mapHardwareRow(created);
}

export async function updateHardware(id, { code, name, hardwareTypeId, note = null }, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pCode', sqlLib.VarChar(10), code)
    .input('pName', sqlLib.NVarChar(200), name)
    .input('pHardwareTypeId', sqlLib.Int, hardwareTypeId)
    .input('pNote', sqlLib.NVarChar(200), note)
    .execute('dbo.sp_Hardwares_Update');

  return getHardwareById(id, options);
}

export async function toggleHardwareStatus(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Hardwares_ToggleStatus');

  return getHardwareById(id, options);
}

export async function deleteHardware(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Hardwares_Delete');

  return { id };
}

export default {
  getHardwaresPaged,
  getHardwaresDropdown,
  getHardwareById,
  createHardware,
  updateHardware,
  toggleHardwareStatus,
  deleteHardware
};
