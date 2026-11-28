/**
 * server/src/modules/itam/hardware-types/hardwareTypes.service.js
 * ITAM HardwareTypes Service (`dbo.sp_HardwareTypes_*`).
 * Reference: docs/API-CONTRACTS.md Section 3.2 & db/sql/procedures/02_sp_master_data.sql.
 */

import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';
import AppError from '../../../shared/AppError.js';
import { extractPagedRecordsets, parsePagination } from '../../../shared/pagination.js';

function mapHardwareTypeRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    name: row.name,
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

export async function getHardwareTypesPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const { page, limit, offset } = parsePagination(query);
  const filter = resolveFilterStatus(query);
  const code = query.code ? String(query.code).trim() : null;
  const name = query.name ? String(query.name).trim() : null;

  const result = await pool
    .request()
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .input('pCode', sqlLib.VarChar(50), code)
    .input('pName', sqlLib.NVarChar(100), name)
    .input('pFilter', sqlLib.VarChar(20), filter)
    .execute('dbo.sp_HardwareTypes_GetAll');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'countFirst' });
  return {
    items: extracted.items.map(mapHardwareTypeRow),
    pagination: extracted.pagination
  };
}

export async function getHardwareTypesDropdown(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const includeId = Number.isInteger(query.includeId) ? query.includeId : null;
  const result = await pool
    .request()
    .input('pIncludeId', sqlLib.Int, includeId)
    .execute('dbo.sp_HardwareTypes_GetDropdown');

  return (result?.recordset || []).map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    isInactive: Boolean(row.isInactive)
  }));
}

export async function getHardwareTypeById(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_HardwareTypes_GetById');

  const row = result?.recordset?.[0] || null;
  if (!row) {
    throw new AppError('Không tìm thấy loại phần cứng.', 404, 'NOT_FOUND');
  }
  return mapHardwareTypeRow(row);
}

export async function createHardwareType({ code, name, note = null }, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pCode', sqlLib.VarChar(10), code)
    .input('pName', sqlLib.NVarChar(200), name)
    .input('pNote', sqlLib.NVarChar(200), note)
    .execute('dbo.sp_HardwareTypes_Create');

  return mapHardwareTypeRow(result?.recordset?.[0]);
}

export async function updateHardwareType(id, { code, name, note = null }, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pCode', sqlLib.VarChar(10), code)
    .input('pName', sqlLib.NVarChar(200), name)
    .input('pNote', sqlLib.NVarChar(200), note)
    .execute('dbo.sp_HardwareTypes_Update');

  return mapHardwareTypeRow(result?.recordset?.[0]);
}

export async function toggleHardwareTypeStatus(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_HardwareTypes_ToggleStatus');

  return mapHardwareTypeRow(result?.recordset?.[0]);
}

export async function deleteHardwareType(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_HardwareTypes_Delete');

  return { id };
}

export default {
  getHardwareTypesPaged,
  getHardwareTypesDropdown,
  getHardwareTypeById,
  createHardwareType,
  updateHardwareType,
  toggleHardwareTypeStatus,
  deleteHardwareType
};
