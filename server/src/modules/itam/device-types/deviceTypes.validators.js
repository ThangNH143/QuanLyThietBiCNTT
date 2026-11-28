/**
 * server/src/modules/itam/device-types/deviceTypes.validators.js
 * Zod validation schemas for `/api/v1/itam/device-types/*` (including `isPrinter`).
 * Reference: docs/API-CONTRACTS.md Section 3.2 & db/sql/procedures/02_sp_master_data.sql.
 */

import { z } from 'zod';

export const deviceTypeIdParamsSchema = z.object({
  id: z.coerce
    .number({ invalid_type_error: 'Mã loại thiết bị phải là số nguyên dương.' })
    .int('Mã loại thiết bị phải là số nguyên dương.')
    .positive('Mã loại thiết bị phải là số nguyên dương.')
});

export const dropdownDeviceTypesQuerySchema = z.object({
  includeId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null))
});

export const listDeviceTypesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  code: z.string().trim().max(50).optional(),
  name: z.string().trim().max(100).optional(),
  status: z.enum(['all', 'active', 'inactive', '']).optional(),
  isInactive: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0', 'all', ''])])
    .optional()
    .transform((val) => {
      if (val === true || val === 'true' || val === '1') return true;
      if (val === false || val === 'false' || val === '0') return false;
      return null;
    }),
  isPrinter: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0', 'all', ''])])
    .optional()
    .transform((val) => {
      if (val === true || val === 'true' || val === '1') return true;
      if (val === false || val === 'false' || val === '0') return false;
      return null;
    })
});

export const createDeviceTypeSchema = z.object({
  code: z
    .string({ required_error: 'Mã loại thiết bị không được để trống.' })
    .trim()
    .min(1, 'Mã loại thiết bị không được để trống.')
    .max(10, 'Mã loại thiết bị tối đa 10 ký tự.'),
  name: z
    .string({ required_error: 'Tên loại thiết bị không được để trống.' })
    .trim()
    .min(1, 'Tên loại thiết bị không được để trống.')
    .max(200, 'Tên loại thiết bị tối đa 200 ký tự.'),
  note: z
    .string()
    .trim()
    .max(200, 'Ghi chú tối đa 200 ký tự.')
    .nullish()
    .transform((val) => (val && val.length > 0 ? val : null)),
  isPrinter: z
    .union([z.boolean(), z.number().int().min(0).max(1)])
    .optional()
    .transform((val) => Boolean(val))
});

export const updateDeviceTypeSchema = z.object({
  code: z
    .string({ required_error: 'Mã loại thiết bị không được để trống.' })
    .trim()
    .min(1, 'Mã loại thiết bị không được để trống.')
    .max(10, 'Mã loại thiết bị tối đa 10 ký tự.'),
  name: z
    .string({ required_error: 'Tên loại thiết bị không được để trống.' })
    .trim()
    .min(1, 'Tên loại thiết bị không được để trống.')
    .max(200, 'Tên loại thiết bị tối đa 200 ký tự.'),
  note: z
    .string()
    .trim()
    .max(200, 'Ghi chú tối đa 200 ký tự.')
    .nullish()
    .transform((val) => (val && val.length > 0 ? val : null)),
  isPrinter: z
    .union([z.boolean(), z.number().int().min(0).max(1)])
    .optional()
    .transform((val) => (val === undefined ? null : Boolean(val)))
});

export default {
  deviceTypeIdParamsSchema,
  dropdownDeviceTypesQuerySchema,
  listDeviceTypesQuerySchema,
  createDeviceTypeSchema,
  updateDeviceTypeSchema
};
