/**
 * server/src/modules/core/departments/departments.service.js
 * Core Platform Departments Service (`dbo.sp_Departments_*`).
 * Reference: docs/API-CONTRACTS.md Section 2.2 & db/sql/procedures/02_sp_master_data.sql.
 */

import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';
import AppError from '../../../shared/AppError.js';
import { extractPagedRecordsets, parsePagination } from '../../../shared/pagination.js';

function mapDepartmentRow(row) {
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

export async function getDepartmentsPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const { page, limit, offset } = parsePagination(query);
  const filterStatus = resolveFilterStatus(query);
  const code = query.code ? String(query.code).trim() : null;
  const name = query.name ? String(query.name).trim() : null;
  const note = query.note ? String(query.note).trim() : null;

  const result = await pool
    .request()
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .input('pFilterStatus', sqlLib.VarChar(10), filterStatus)
    .input('pNameSearch', sqlLib.NVarChar(100), name)
    .input('pNoteSearch', sqlLib.NVarChar(100), note)
    .input('pCodeSearch', sqlLib.VarChar(50), code)
    .execute('dbo.sp_Departments_GetPaged');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'countFirst' });
  return {
    items: extracted.items.map(mapDepartmentRow),
    pagination: extracted.pagination
  };
}

export async function getDepartmentsDropdown(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const includeId = Number.isInteger(query.includeId) ? query.includeId : null;
  const result = await pool
    .request()
    .input('pIncludeId', sqlLib.Int, includeId)
    .execute('dbo.sp_Departments_GetDropdown');

  return (result?.recordset || []).map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    isInactive: Boolean(row.isInactive)
  }));
}

export async function getDepartmentById(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Departments_GetById');

  const row = result?.recordset?.[0] || null;
  if (!row) {
    throw new AppError('Không tìm thấy khoa/phòng.', 404, 'NOT_FOUND');
  }
  return mapDepartmentRow(row);
}

export async function createDepartment({ code, name, note = null }, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pCode', sqlLib.VarChar(10), code)
    .input('pName', sqlLib.NVarChar(200), name)
    .input('pNote', sqlLib.NVarChar(200), note)
    .execute('dbo.sp_Departments_Create');

  return mapDepartmentRow(result?.recordset?.[0]);
}

export async function updateDepartment(id, { code, name, note = null }, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pCode', sqlLib.VarChar(10), code)
    .input('pName', sqlLib.NVarChar(200), name)
    .input('pNote', sqlLib.NVarChar(200), note)
    .execute('dbo.sp_Departments_Update');

  return mapDepartmentRow(result?.recordset?.[0]);
}

export async function toggleDepartmentStatus(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Departments_ToggleStatus');

  return mapDepartmentRow(result?.recordset?.[0]);
}

export async function deleteDepartment(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Departments_Delete');

  return { id };
}

export default {
  getDepartmentsPaged,
  getDepartmentsDropdown,
  getDepartmentById,
  createDepartment,
  updateDepartment,
  toggleDepartmentStatus,
  deleteDepartment
};
