/**
 * server/src/modules/itam/dashboard/dashboard.validators.js
 * Zod validation schemas for `/api/v1/itam/dashboard/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.1 & db/sql/procedures/06_sp_auth_audit_dash.sql.
 */

import { z } from 'zod';

const optionalPositiveInt = z
  .union([z.number(), z.string()])
  .optional()
  .transform((val) => {
    if (val === undefined || val === null || String(val).trim() === '' || val === 'all') {
      return null;
    }
    const n = Number.parseInt(String(val), 10);
    return Number.isInteger(n) && n > 0 ? n : NaN;
  })
  .refine((val) => val === null || !Number.isNaN(val), 'Tham số ID phải là số nguyên dương.');

const optionalIsoDate = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val ? val : null))
  .refine((val) => val === null || /^\d{4}-\d{2}-\d{2}$/.test(val), 'Ngày lọc phải theo định dạng yyyy-MM-dd.');

const optionalDelimiter = z.enum(['comma', 'semicolon', ',', ';', '']).optional();

export const deviceUsageReportQuerySchema = z.object({
  deptId: optionalPositiveInt,
  deviceTypeId: optionalPositiveInt,
  usageStatus: z
    .enum(['all', 'in_use', 'in_stock', 'under_repair', 'inactive', ''])
    .optional()
    .transform((val) => (!val || val === 'all' ? null : val)),
  startDate: optionalIsoDate,
  endDate: optionalIsoDate,
  delimiter: optionalDelimiter
});

export const repairReportQuerySchema = z.object({
  startDate: optionalIsoDate,
  endDate: optionalIsoDate,
  deviceTypeId: optionalPositiveInt,
  deptId: optionalPositiveInt,
  status: z
    .enum(['all', 'opened', 'in-progress', 'completed', 'canceled', ''])
    .optional()
    .transform((val) => (!val || val === 'all' ? null : val)),
  technicianId: optionalPositiveInt,
  delimiter: optionalDelimiter
});

export const printerInkReportQuerySchema = z.object({
  startDate: optionalIsoDate,
  endDate: optionalIsoDate,
  deptId: optionalPositiveInt,
  supplyType: z
    .enum(['all', 'toner', 'cartridge', 'drum', 'fuser', 'roller', 'other', ''])
    .optional()
    .transform((val) => (!val || val === 'all' ? null : val)),
  delimiter: optionalDelimiter
});

export default {
  deviceUsageReportQuerySchema,
  repairReportQuerySchema,
  printerInkReportQuerySchema
};
