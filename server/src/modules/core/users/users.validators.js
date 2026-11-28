/**
 * server/src/modules/core/users/users.validators.js
 * Zod validation schemas for `/api/v1/core/users/*` (HR Staff Directory `dbo.Users`).
 * Reference: docs/API-CONTRACTS.md Section 2.2 & db/sql/procedures/02_sp_master_data.sql.
 */

import { z } from 'zod';

export const userIdParamsSchema = z.object({
  id: z.coerce
    .number({ invalid_type_error: 'Mã nhân sự phải là số nguyên dương.' })
    .int('Mã nhân sự phải là số nguyên dương.')
    .positive('Mã nhân sự phải là số nguyên dương.')
});

export const dropdownUsersQuerySchema = z.object({
  deptCode: z.string().trim().max(20).optional(),
  includeId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null)),
  allDepartments: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0', ''])])
    .optional()
    .transform((val) => val === true || val === 'true' || val === '1')
});

export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  deptId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null)),
  search: z.string().trim().max(100).optional(),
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

export const createUserSchema = z.object({
  id: z
    .union([z.coerce.number().int().positive('Id nhân sự phải là số nguyên dương.'), z.literal(''), z.null()])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null)),
  code: z
    .string({ required_error: 'Mã nhân sự không được để trống.' })
    .trim()
    .min(1, 'Mã nhân sự không được để trống.')
    .max(10, 'Mã nhân sự tối đa 10 ký tự.'),
  name: z
    .string({ required_error: 'Họ tên nhân sự không được để trống.' })
    .trim()
    .min(1, 'Họ tên nhân sự không được để trống.')
    .max(50, 'Họ tên nhân sự tối đa 50 ký tự.'),
  deptId: z
    .union([z.coerce.number().int().positive('Khoa/Phòng không hợp lệ.'), z.literal(''), z.null()])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null))
});

export const updateUserSchema = z.object({
  code: z
    .string({ required_error: 'Mã nhân sự không được để trống.' })
    .trim()
    .min(1, 'Mã nhân sự không được để trống.')
    .max(10, 'Mã nhân sự tối đa 10 ký tự.'),
  name: z
    .string({ required_error: 'Họ tên nhân sự không được để trống.' })
    .trim()
    .min(1, 'Họ tên nhân sự không được để trống.')
    .max(50, 'Họ tên nhân sự tối đa 50 ký tự.'),
  deptId: z.coerce
    .number({ required_error: 'Vui lòng chọn Khoa/Phòng.' })
    .int('Khoa/Phòng không hợp lệ.')
    .positive('Khoa/Phòng không hợp lệ.')
});

export default {
  userIdParamsSchema,
  dropdownUsersQuerySchema,
  listUsersQuerySchema,
  createUserSchema,
  updateUserSchema
};
