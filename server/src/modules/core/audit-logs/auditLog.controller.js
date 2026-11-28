/**
 * server/src/modules/core/audit-logs/auditLog.controller.js
 * Thin HTTP Controller for `GET /api/v1/core/audit-logs` (Admin only).
 * Reference: docs/API-CONTRACTS.md Section 2.2.
 */

import apiResponse from '../../../shared/apiResponse.js';
import { getAuditLogsPaged } from './auditLog.service.js';

export async function listAuditLogs(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getAuditLogsPaged(query, { pool: customPool });

  return apiResponse.paginated(res, items, pagination, query);
}

export default {
  listAuditLogs
};
