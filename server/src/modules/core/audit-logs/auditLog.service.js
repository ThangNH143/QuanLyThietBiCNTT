/**
 * server/src/modules/core/audit-logs/auditLog.service.js
 * Multi-WebApp Audit Logging Service (`dbo.sp_AuditLogs_Create`).
 * Reference: docs/DATA-SCHEMA.md Section 2.1 #5 & Section 4,
 *            docs/PROJECT-RULES.md Section 2.4 & Section 4.1.
 *
 * Key guarantees:
 *  1. Supports `@pAppCode` (defaults to `'itam'`, extensible to `'core'`, `'reports'`, `'helpdesk'`, etc.).
 *  2. Recursively strips sensitive fields (`password`, `passwordHash`, `token`, `csrfToken`, `secret`, `sid`)
 *     before serializing `payloadJson`.
 *  3. Never throws or breaks the main business flow if audit insertion fails.
 */

import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';
import { extractClientIp } from '../../../middleware/rateLimiter.js';
import { extractPagedRecordsets, parsePagination } from '../../../shared/pagination.js';

const SENSITIVE_KEY_PATTERN =
  /^(password|newpassword|currentpassword|oldpassword|temporarypassword|temppassword|passwordhash|hash|token|csrftoken|xcsrftoken|accesstoken|refreshtoken|secret|sessionsecret|sid|cookie|authorization)$/i;

/**
 * Recursively clones and strips sensitive keys (passwords, hashes, tokens, session IDs)
 * from an audit payload object.
 *
 * @param {any} input
 * @param {number} [depth=0]
 * @returns {any}
 */
export function sanitizeAuditPayload(input, depth = 0) {
  if (input === null || input === undefined) {
    return null;
  }

  if (depth > 6) {
    return '[MaxDepth]';
  }

  if (typeof input !== 'object') {
    return input;
  }

  if (input instanceof Date) {
    return input.toISOString();
  }

  if (Buffer.isBuffer(input)) {
    return input.toString('base64');
  }

  if (Array.isArray(input)) {
    return input.map((item) => sanitizeAuditPayload(item, depth + 1));
  }

  /** @type {Record<string, any>} */
  const cleaned = {};
  for (const [key, value] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }
    cleaned[key] = sanitizeAuditPayload(value, depth + 1);
  }
  return cleaned;
}

/**
 * Writes an audit log entry via `dbo.sp_AuditLogs_Create`.
 * Swallows any database error after logging a warning so the caller's main transaction/response never fails.
 *
 * @param {object} entry
 * @param {string} [entry.appCode='itam'] - Application code (`'itam'`, `'core'`, `'reports'`, etc.)
 * @param {number | null} [entry.accountId=null]
 * @param {string | null} [entry.username=null]
 * @param {string} entry.action - Action code (e.g. `'CREATE_DEVICE'`, `'LOGIN'`, `'UPDATE_SETTING'`)
 * @param {string} entry.entityType - Entity type (e.g. `'Devices'`, `'Accounts'`, `'SystemSettings'`)
 * @param {string | number | null} [entry.entityId=null]
 * @param {string} entry.summary - Vietnamese human-readable summary
 * @param {Record<string, any> | null} [entry.payload=null] - Payload object (sensitive keys will be stripped)
 * @param {string | null} [entry.ipAddress=null]
 * @param {import('express').Request} [entry.req] - Optional Express req to infer user & IP automatically
 * @param {{ pool?: PromiseLike<any>, sql?: typeof defaultSql }} [options={}]
 * @returns {Promise<Record<string, any> | null>}
 */
export async function logAudit(entry = {}, options = {}) {
  try {
    const req = entry.req;
    const user = req?.user || req?.session?.user || null;

    const appCode = String(entry.appCode || 'itam').trim() || 'itam';
    const accountId =
      entry.accountId !== undefined
        ? entry.accountId
        : user?.id ?? null;
    const username =
      entry.username !== undefined
        ? entry.username
        : user?.username ?? null;
    const action = String(entry.action || '').trim();
    const entityType = String(entry.entityType || '').trim();
    const entityId =
      entry.entityId !== null && entry.entityId !== undefined
        ? String(entry.entityId)
        : null;
    const summary = String(entry.summary || '').trim();
    const ipAddress =
      entry.ipAddress ||
      (req ? extractClientIp(req) : null);

    if (!action || !entityType || !summary) {
      return null;
    }

    let payloadJson = null;
    if (entry.payload !== null && entry.payload !== undefined) {
      const sanitized = sanitizeAuditPayload(entry.payload);
      payloadJson = JSON.stringify(sanitized);
    }

    const pool = await (options.pool || defaultPoolPromise);
    const sqlLib = options.sql || defaultSql;

    const result = await pool
      .request()
      .input('pAccountId', sqlLib.Int, accountId)
      .input('pUsername', sqlLib.VarChar(50), username)
      .input('pAction', sqlLib.VarChar(50), action)
      .input('pEntityType', sqlLib.VarChar(50), entityType)
      .input('pEntityId', sqlLib.VarChar(50), entityId)
      .input('pSummary', sqlLib.NVarChar(500), summary)
      .input('pPayloadJson', sqlLib.NVarChar(sqlLib.MAX), payloadJson)
      .input('pIpAddress', sqlLib.VarChar(45), ipAddress)
      .input('pAppCode', sqlLib.VarChar(30), appCode)
      .execute('dbo.sp_AuditLogs_Create');

    return result?.recordset?.[0] || null;
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn('[AuditLog Warning] Failed to record audit log (main flow unaffected):', err.message);
    }
    return null;
  }
}

/**
 * Retrieves paginated AuditLogs filtered by `appCode`, `username`, `action`, `entityType`,
 * `startDate`, `endDate`, and `search` via `dbo.sp_AuditLogs_GetPaged`.
 *
 * @param {Record<string, any>} [query={}]
 * @param {{ pool?: PromiseLike<any>, sql?: typeof defaultSql }} [options={}]
 */
export async function getAuditLogsPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const { page, limit, offset } = parsePagination(query);
  const appCode = query.appCode && query.appCode !== 'all' ? String(query.appCode).trim() : null;
  const username = query.username ? String(query.username).trim() : null;
  const action = query.action && query.action !== 'all' ? String(query.action).trim() : null;
  const entityType =
    query.entityType && query.entityType !== 'all' ? String(query.entityType).trim() : null;
  const startDate = query.startDate ? new Date(`${query.startDate}T00:00:00`) : null;
  const endDate = query.endDate ? new Date(`${query.endDate}T00:00:00`) : null;
  const search = query.search ? String(query.search).trim() : null;

  const result = await pool
    .request()
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .input('pAppCode', sqlLib.VarChar(30), appCode)
    .input('pUsername', sqlLib.VarChar(50), username)
    .input('pAction', sqlLib.VarChar(50), action)
    .input('pEntityType', sqlLib.VarChar(50), entityType)
    .input('pStartDate', sqlLib.DateTime, startDate)
    .input('pEndDate', sqlLib.DateTime, endDate)
    .input('pSearch', sqlLib.NVarChar(100), search)
    .execute('dbo.sp_AuditLogs_GetPaged');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'dataFirst' });
  return {
    items: extracted.items,
    pagination: extracted.pagination
  };
}

export const auditLogService = {
  sanitizeAuditPayload,
  log: logAudit,
  logAudit,
  getAuditLogsPaged
};

export default auditLogService;
