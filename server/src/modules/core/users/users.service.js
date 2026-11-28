/**
 * server/src/modules/core/users/users.service.js
 * Core Platform HR Staff Directory Service (`dbo.sp_Users_*`).
 * Supports safe auto-Id generation with UPDLOCK/HOLDLOCK in SQL when `id` is omitted.
 * Reference: docs/API-CONTRACTS.md Section 2.2 & db/sql/procedures/02_sp_master_data.sql.
 */

import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';
import AppError from '../../../shared/AppError.js';
import { extractPagedRecordsets, parsePagination } from '../../../shared/pagination.js';

function mapUserRow(row) {
  if (!row) return null;
  return {
    id: row.id ?? row.Id,
    code: row.code,
    name: row.name,
    deptId: row.deptId ?? null,
    deptCode: row.deptCode ?? null,
    deptName: row.deptName ?? null,
    isInactive: Boolean(row.isInactive ?? row.IsInactive),
    accountId: row.accountId ?? null,
    accountUsername: row.accountUsername ?? null
  };
}

export async function getUsersPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const { page, limit, offset } = parsePagination(query);
  const deptId = Number.isInteger(query.deptId) ? query.deptId : null;
  const search = query.search ? String(query.search).trim() : null;
  const isInactive = typeof query.isInactive === 'boolean' ? query.isInactive : null;
  const filterStatus =
    query.status === 'active' || query.status === 'inactive' ? query.status : 'all';

  const result = await pool
    .request()
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .input('pDeptId', sqlLib.Int, deptId)
    .input('pSearch', sqlLib.NVarChar(100), search)
    .input('pIsInactive', sqlLib.Bit, isInactive)
    .input('pFilterStatus', sqlLib.VarChar(20), filterStatus)
    .execute('dbo.sp_Users_GetPaged');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'dataFirst' });
  return {
    items: extracted.items.map(mapUserRow),
    pagination: extracted.pagination
  };
}

export async function getUsersDropdown(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const deptCode = query.deptCode ? String(query.deptCode).trim() : null;
  const includeId = Number.isInteger(query.includeId) ? query.includeId : null;
  const allDepartments = query.allDepartments ? 1 : 0;

  const result = await pool
    .request()
    .input('pDeptCode', sqlLib.VarChar(20), deptCode)
    .input('pIncludeId', sqlLib.Int, includeId)
    .input('pAllDepartments', sqlLib.Bit, allDepartments)
    .execute('dbo.sp_Users_GetDropdown');

  return (result?.recordset || []).map((row) => ({
    id: row.id ?? row.Id,
    code: row.code,
    name: row.name,
    deptId: row.deptId ?? null,
    deptCode: row.deptCode ?? null,
    deptName: row.deptName ?? null,
    isInactive: Boolean(row.isInactive)
  }));
}

export async function getUserById(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Users_GetById');

  const row = result?.recordset?.[0] || null;
  if (!row) {
    throw new AppError('Không tìm thấy nhân sự.', 404, 'NOT_FOUND');
  }
  return mapUserRow(row);
}

export async function createUser({ id = null, code, name, deptId = null }, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pCode', sqlLib.VarChar(10), code)
    .input('pName', sqlLib.NVarChar(50), name)
    .input('pDeptId', sqlLib.Int, deptId)
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Users_Create');

  return mapUserRow(result?.recordset?.[0]);
}

export async function updateUser(id, { code, name, deptId }, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pCode', sqlLib.VarChar(10), code)
    .input('pName', sqlLib.NVarChar(50), name)
    .input('pDeptId', sqlLib.Int, deptId)
    .execute('dbo.sp_Users_Update');

  return mapUserRow(result?.recordset?.[0]);
}

export async function toggleUserStatus(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Users_ToggleStatus');

  return mapUserRow(result?.recordset?.[0]);
}

export async function deleteUser(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Users_Delete');

  return { id };
}

export default {
  getUsersPaged,
  getUsersDropdown,
  getUserById,
  createUser,
  updateUser,
  toggleUserStatus,
  deleteUser
};
