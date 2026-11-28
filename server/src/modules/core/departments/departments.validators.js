/**
 * server/src/modules/core/departments/departments.validators.js
 * Zod validation schemas for `/api/v1/core/departments/*`.
 * Reference: docs/API-CONTRACTS.md Section 2.2 & db/sql/procedures/02_sp_master_data.sql.
 */

import { z } from 'zod';

export const departmentIdParamsSchema = z.object({
  id: z.coerce
    .number({ invalid_type_error: 'Mã khoa/phòng phải là số nguyên dương.' })
    .int('Mã khoa/phòng phải là số nguyên dương.')
    .positive('Mã khoa/phòng phải là số nguyên dương.')
});

export const dropdownDepartmentQuerySchema = z.object({
  includeId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null))
});

export const listDepartmentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  code: z.string().trim().max(50).optional(),
  name: z.string().trim().max(100).optional(),
  note: z.string().trim().max(100).optional(),
  status: z.enum(['all', 'active', 'inactive', '']).optional(),
  isInactive: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0', 'all', ''])])
    .optional()
    .transform((val) => {
      if (val === true || val === 'true' || val === '1') return true;
      if (val === false || val === 'false' || val === '0') return false;
      return null;
    })
});

export const createDepartmentSchema = z.object({
  code: z
    .string({ required_error: 'Mã khoa/phòng không được để trống.' })
    .trim()
    .min(1, 'Mã khoa/phòng không được để trống.')
    .max(10, 'Mã khoa/phòng tối đa 10 ký tự.'),
  name: z
    .string({ required_error: 'Tên khoa/phòng không được để trống.' })
    .trim()
    .min(1, 'Tên khoa/phòng không được để trống.')
    .max(200, 'Tên khoa/phòng tối đa 200 ký tự.'),
  note: z
    .string()
    .trim()
    .max(200, 'Ghi chú tối đa 200 ký tự.')
    .nullish()
    .transform((val) => (val && val.length > 0 ? val : null))
});

export const updateDepartmentSchema = createDepartmentSchema;

export default {
  departmentIdParamsSchema,
  dropdownDepartmentQuerySchema,
  listDepartmentsQuerySchema,
  createDepartmentSchema,
  updateDepartmentSchema
};
