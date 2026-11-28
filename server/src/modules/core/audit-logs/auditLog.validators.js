/**
 * server/src/modules/core/audit-logs/auditLog.validators.js
 * Zod validation schemas for `GET /api/v1/core/audit-logs`.
 * Reference: docs/API-CONTRACTS.md Section 2.2 & db/sql/procedures/06_sp_auth_audit_dash.sql.
 */

import { z } from 'zod';

const optionalIsoDate = z
  .string()
  .trim()
  .optional()
  .refine(
    (val) => !val || /^\d{4}-\d{2}-\d{2}$/.test(val),
    'Định dạng ngày lọc phải là yyyy-MM-dd.'
  );

export const listAuditLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  appCode: z.string().trim().max(30).optional(),
  username: z.string().trim().max(50).optional(),
  action: z.string().trim().max(50).optional(),
  entityType: z.string().trim().max(50).optional(),
  startDate: optionalIsoDate,
  endDate: optionalIsoDate,
  search: z.string().trim().max(100).optional()
});

export default {
  listAuditLogsQuerySchema
};
