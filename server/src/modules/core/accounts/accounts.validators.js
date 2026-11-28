/**
 * server/src/modules/core/accounts/accounts.validators.js
 * Zod validation schemas for `/api/v1/core/accounts/*`.
 * Reference: docs/API-CONTRACTS.md Section 2.2 & db/sql/procedures/06_sp_auth_audit_dash.sql.
 */

import { z } from 'zod';

const roleEnum = z.enum(['admin', 'technician', 'viewer'], {
  errorMap: () => ({ message: 'Vai trò chỉ nhận admin, technician hoặc viewer.' })
});

export const accountIdParamsSchema = z.object({
  id: z.coerce
    .number({ invalid_type_error: 'Mã tài khoản phải là số nguyên dương.' })
    .int('Mã tài khoản phải là số nguyên dương.')
    .positive('Mã tài khoản phải là số nguyên dương.')
});

export const listAccountsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().max(100).optional(),
  role: z.enum(['all', 'admin', 'technician', 'viewer', '']).optional(),
  isLocked: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0', 'all', ''])])
    .optional()
    .transform((val) => {
      if (val === true || val === 'true' || val === '1') return true;
      if (val === false || val === 'false' || val === '0') return false;
      return null;
    })
});

export const createAccountSchema = z.object({
  username: z
    .string({ required_error: 'Tên đăng nhập không được để trống.' })
    .trim()
    .min(3, 'Tên đăng nhập phải có ít nhất 3 ký tự.')
    .max(50, 'Tên đăng nhập tối đa 50 ký tự.')
    .regex(
      /^[a-zA-Z0-9._-]+$/,
      'Tên đăng nhập chỉ được chứa chữ cái, chữ số và ký tự ., _, -.'
    ),
  fullName: z
    .string({ required_error: 'Họ và tên không được để trống.' })
    .trim()
    .min(2, 'Họ và tên phải có ít nhất 2 ký tự.')
    .max(150, 'Họ và tên tối đa 150 ký tự.'),
  role: roleEnum,
  userId: z
    .union([z.number().int().positive(), z.string().trim(), z.null()])
    .optional()
    .transform((val) => {
      if (val === null || val === undefined || val === '') return null;
      const n = Number(val);
      return Number.isInteger(n) && n > 0 ? n : null;
    })
});

export const updateAccountSchema = z.object({
  fullName: z
    .string({ required_error: 'Họ và tên không được để trống.' })
    .trim()
    .min(2, 'Họ và tên phải có ít nhất 2 ký tự.')
    .max(150, 'Họ và tên tối đa 150 ký tự.'),
  role: roleEnum,
  userId: z
    .union([z.number().int().positive(), z.string().trim(), z.null()])
    .optional()
    .transform((val) => {
      if (val === null || val === undefined || val === '') return null;
      const n = Number(val);
      return Number.isInteger(n) && n > 0 ? n : null;
    })
});

export default {
  accountIdParamsSchema,
  listAccountsQuerySchema,
  createAccountSchema,
  updateAccountSchema
};
