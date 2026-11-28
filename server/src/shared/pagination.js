/**
 * server/src/shared/pagination.js
 * Pagination parameter parser and dual-order SQL Server recordset extractor.
 * Reference: docs/DATA-SCHEMA.md Section 4.1 (Group A vs Group B/C recordsets[] mapping)
 *            and docs/API-CONTRACTS.md Section 1.2.
 */

const COUNT_KEY_NAMES = new Set(['total', 'totalItems', 'totalCount', 'totalRecords']);

/**
 * Checks whether a single row object is a count-only recordset row
 * (e.g. `{ total: 410 }`, `{ totalItems: 11, total: 11 }`, `{ totalRecords: 50 }`).
 * @param {unknown} row
 * @returns {boolean}
 */
export function isCountRow(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    return false;
  }
  const keys = Object.keys(row);
  if (keys.length === 0 || keys.length > 4) {
    return false;
  }
  return keys.every((k) => COUNT_KEY_NAMES.has(k));
}

/**
 * Extracts a numeric total count from a count row.
 * @param {Record<string, any> | undefined} row
 * @returns {number}
 */
function parseCountValue(row) {
  if (!row || typeof row !== 'object') {
    return 0;
  }
  const raw =
    row.totalItems ??
    row.total ??
    row.totalCount ??
    row.totalRecords ??
    0;
  const parsed = Number.parseInt(String(raw), 10);
  return Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;
}

/**
 * Parses and clamps `page` and `limit` pagination parameters.
 * Default limit is 20, maximum limit is 100 per API-CONTRACTS.md Section 1.2.
 *
 * @param {Record<string, any>} [query={}]
 * @param {{ defaultLimit?: number, maxLimit?: number }} [options={}]
 * @returns {{ page: number, limit: number, offset: number }}
 */
export function parsePagination(query = {}, options = {}) {
  const defaultLimit = options.defaultLimit ?? 20;
  const maxLimit = options.maxLimit ?? 100;

  const rawPage = Number.parseInt(String(query.page ?? '1'), 10);
  const rawLimit = Number.parseInt(String(query.limit ?? String(defaultLimit)), 10);

  const page = Number.isNaN(rawPage) || rawPage < 1 ? 1 : rawPage;
  const unclampedLimit = Number.isNaN(rawLimit) || rawLimit < 1 ? defaultLimit : rawLimit;
  const limit = Math.min(unclampedLimit, maxLimit);
  const offset = (page - 1) * limit;

  return { page, limit, offset };
}

/**
 * Builds pagination metadata object `{ page, limit, totalItems, totalPages }`.
 * @param {number} totalItems
 * @param {number} [page=1]
 * @param {number} [limit=20]
 */
export function buildPaginationMeta(totalItems, page = 1, limit = 20) {
  const safeTotal = Math.max(0, Number.parseInt(String(totalItems ?? 0), 10) || 0);
  const safeLimit = Math.max(1, Number.parseInt(String(limit ?? 20), 10) || 20);
  const safePage = Math.max(1, Number.parseInt(String(page ?? 1), 10) || 1);
  const totalPages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / safeLimit);

  return {
    page: safePage,
    limit: safeLimit,
    totalItems: safeTotal,
    totalPages
  };
}

/**
 * Unified extractor for SQL Server paginated Stored Procedure results (`DATA-SCHEMA.md` 4.1):
 * - Group A (7 legacy SPs: `sp_Departments_GetPaged`, `sp_DeviceTypes_GetAll`, `sp_Devices_GetPaged`,
 *   `sp_HardwareTypes_GetAll`, `sp_Hardwares_GetAll`, `sp_HardwareUnits_GetAll`,
 *   `sp_DeviceHardwareUnits_GetDevicesWithHardware_Paged`):
 *   `recordsets[0] = [{ total }]`, `recordsets[1] = data`
 * - Group B & Group C (`sp_DeviceAssignments_Get_Paged`, `sp_Repairs_GetAll_Paged`,
 *   `sp_Users_GetPaged`, `sp_Accounts_GetPaged`, `sp_AuditLogs_GetPaged`, `sp_Printers_*`):
 *   `recordsets[0] = data`, `recordsets[1] = [{ totalItems }]`
 *
 * @param {{ recordsets?: any[][], recordset?: any[] } | any[][]} result
 * @param {{ page?: number, limit?: number, order?: 'auto' | 'countFirst' | 'dataFirst' }} [options={}]
 * @returns {{ items: any[], totalItems: number, pagination: { page: number, limit: number, totalItems: number, totalPages: number } }}
 */
export function extractPagedRecordsets(result, options = {}) {
  const page = options.page ?? 1;
  const limit = options.limit ?? 20;
  const order = options.order ?? 'auto';

  const recordsets = Array.isArray(result)
    ? result
    : Array.isArray(result?.recordsets)
      ? result.recordsets
      : Array.isArray(result?.recordset)
        ? [result.recordset]
        : [];

  if (recordsets.length === 0) {
    return {
      items: [],
      totalItems: 0,
      pagination: buildPaginationMeta(0, page, limit)
    };
  }

  if (recordsets.length === 1) {
    const onlySet = Array.isArray(recordsets[0]) ? recordsets[0] : [];
    if (onlySet.length === 1 && isCountRow(onlySet[0])) {
      const totalItems = parseCountValue(onlySet[0]);
      return {
        items: [],
        totalItems,
        pagination: buildPaginationMeta(totalItems, page, limit)
      };
    }
    return {
      items: onlySet,
      totalItems: onlySet.length,
      pagination: buildPaginationMeta(onlySet.length, page, limit)
    };
  }

  const rs0 = Array.isArray(recordsets[0]) ? recordsets[0] : [];
  const rs1 = Array.isArray(recordsets[1]) ? recordsets[1] : [];

  let countFirst = false;
  if (order === 'countFirst') {
    countFirst = true;
  } else if (order === 'dataFirst') {
    countFirst = false;
  } else {
    const rs0IsCount = rs0.length === 1 && isCountRow(rs0[0]);
    const rs1IsCount = rs1.length === 1 && isCountRow(rs1[0]);

    if (rs0IsCount && !rs1IsCount) {
      countFirst = true;
    } else if (rs1IsCount && !rs0IsCount) {
      countFirst = false;
    } else {
      countFirst = rs0IsCount;
    }
  }

  const countRecordset = countFirst ? rs0 : rs1;
  const dataRecordset = countFirst ? rs1 : rs0;
  const totalItems = parseCountValue(countRecordset[0]);

  return {
    items: dataRecordset,
    totalItems,
    pagination: buildPaginationMeta(totalItems, page, limit)
  };
}

export default {
  isCountRow,
  parsePagination,
  buildPaginationMeta,
  extractPagedRecordsets
};
