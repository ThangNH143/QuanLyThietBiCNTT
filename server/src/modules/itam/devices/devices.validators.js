/**
 * server/src/modules/itam/devices/devices.validators.js
 * Zod validation schemas for `/api/v1/itam/devices/*`:
 *  - Multi-dimensional device list filters (`usageStatus`, `warrantyStatus`, `deptId`, `deviceTypeId`, date range)
 *  - 1-Step Quick Config create/update (`warrantyDate`, `deptId`, `hardwareItems`, `rowVersion`)
 *  - Toggle status (`rowVersion`)
 *  - Bulk CSV Import Dry-run Preview (`csvText`, max 500 rows) & Commit (`rows`, `Idempotency-Key`)
 * Reference: docs/API-CONTRACTS.md Section 3.3 & db/sql/procedures/03_sp_devices_units.sql.
 */

import { z } from 'zod';

function parseFlexibleDateInput(raw) {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed.startsWith('1900-01-01')) return null;

  // Match dd/MM/yyyy
  const viMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (viMatch) {
    const day = Number.parseInt(viMatch[1], 10);
    const month = Number.parseInt(viMatch[2], 10);
    const year = Number.parseInt(viMatch[3], 10);
    if (year <= 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
      return '__INVALID_DATE__';
    }
    const candidate = new Date(Date.UTC(year, month - 1, day));
    if (
      candidate.getUTCFullYear() !== year ||
      candidate.getUTCMonth() !== month - 1 ||
      candidate.getUTCDate() !== day
    ) {
      return '__INVALID_DATE__';
    }
    return candidate;
  }

  // Match yyyy-MM-dd
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number.parseInt(isoMatch[1], 10);
    const month = Number.parseInt(isoMatch[2], 10);
    const day = Number.parseInt(isoMatch[3], 10);
    if (year <= 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
      return '__INVALID_DATE__';
    }
    const candidate = new Date(Date.UTC(year, month - 1, day));
    if (
      candidate.getUTCFullYear() !== year ||
      candidate.getUTCMonth() !== month - 1 ||
      candidate.getUTCDate() !== day
    ) {
      return '__INVALID_DATE__';
    }
    return candidate;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime()) || parsed.getUTCFullYear() <= 1900) {
    return '__INVALID_DATE__';
  }
  return parsed;
}

const optionalDateSchema = z
  .union([z.string().trim(), z.date(), z.null()])
  .optional()
  .transform((val) => {
    if (!val || val === '') return null;
    if (val instanceof Date) {
      return Number.isNaN(val.getTime()) || val.getUTCFullYear() <= 1900 ? '__INVALID_DATE__' : val;
    }
    return parseFlexibleDateInput(val);
  })
  .refine((val) => val !== '__INVALID_DATE__', {
    message: 'Định dạng ngày tháng không hợp lệ (dd/MM/yyyy hoặc yyyy-MM-dd).'
  });

const requiredDateSchema = z
  .union([
    z.string({ required_error: 'Ngày mua là bắt buộc.' }).trim().min(1, 'Ngày mua là bắt buộc.'),
    z.date()
  ])
  .transform((val) => {
    if (val instanceof Date) {
      return Number.isNaN(val.getTime()) || val.getUTCFullYear() <= 1900 ? '__INVALID_DATE__' : val;
    }
    return parseFlexibleDateInput(val);
  })
  .refine((val) => val instanceof Date, {
    message: 'Ngày mua không hợp lệ (dd/MM/yyyy hoặc yyyy-MM-dd).'
  });

export const deviceIdParamsSchema = z.object({
  id: z.coerce
    .number({ invalid_type_error: 'Mã thiết bị phải là số nguyên dương.' })
    .int('Mã thiết bị phải là số nguyên dương.')
    .positive('Mã thiết bị phải là số nguyên dương.')
});

export const dropdownDevicesQuerySchema = z.object({
  availableForAssign: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0', ''])])
    .optional()
    .transform((val) => {
      if (val === true || val === 'true' || val === '1') return true;
      return false;
    }),
  includeId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null))
});

export const listDevicesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().max(100).optional(),
  code: z.string().trim().max(50).optional(),
  name: z.string().trim().max(100).optional(),
  deviceTypeId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null)),
  deptId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null)),
  usageStatus: z
    .enum(['all', 'in_use', 'in_stock', 'under_repair', 'inactive', ''])
    .optional(),
  warrantyStatus: z
    .enum(['all', 'valid', 'expiring', 'expired', 'none', ''])
    .optional(),
  status: z.enum(['all', 'active', 'inactive', '']).optional(),
  isInactive: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0', 'all', ''])])
    .optional()
    .transform((val) => {
      if (val === true || val === 'true' || val === '1') return true;
      if (val === false || val === 'false' || val === '0') return false;
      return null;
    }),
  startDate: optionalDateSchema,
  endDate: optionalDateSchema
});

export const quickConfigHardwareItemSchema = z.object({
  hardwareId: z.coerce
    .number({ required_error: 'Vui lòng chọn mẫu linh kiện.' })
    .int('Mẫu linh kiện không hợp lệ.')
    .positive('Mẫu linh kiện không hợp lệ.'),
  qty: z.coerce
    .number({ required_error: 'Số lượng linh kiện là bắt buộc.' })
    .int('Số lượng linh kiện phải là số nguyên.')
    .min(1, 'Số lượng linh kiện tối thiểu là 1.')
    .max(20, 'Số lượng mỗi mẫu linh kiện tối đa là 20.')
});

const baseDeviceQuickConfigObjectSchema = z.object({
  code: z
    .string({ required_error: 'Mã thiết bị không được để trống.' })
    .trim()
    .min(1, 'Mã thiết bị không được để trống.')
    .max(50, 'Mã thiết bị tối đa 50 ký tự.'),
  name: z
    .string({ required_error: 'Tên thiết bị không được để trống.' })
    .trim()
    .min(1, 'Tên thiết bị không được để trống.')
    .max(200, 'Tên thiết bị tối đa 200 ký tự.'),
  deviceTypeId: z.coerce
    .number({ required_error: 'Vui lòng chọn loại thiết bị.' })
    .int('Loại thiết bị không hợp lệ.')
    .positive('Loại thiết bị không hợp lệ.'),
  purchaseDate: requiredDateSchema,
  warrantyDate: optionalDateSchema,
  note: z
    .string()
    .trim()
    .max(200, 'Ghi chú tối đa 200 ký tự.')
    .nullish()
    .transform((val) => (val && val.length > 0 ? val : null)),
  deptId: z
    .union([z.coerce.number().int().positive(), z.literal(''), z.null()])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null)),
  hardwareItems: z
    .array(quickConfigHardwareItemSchema)
    .max(30, 'Tối đa 30 dòng mẫu linh kiện cấu hình nhanh.')
    .optional()
    .default([]),
  rowVersion: z
    .string()
    .trim()
    .nullish()
    .transform((val) => (val && val.length > 0 ? val : null))
});

function validateWarrantyNotBeforePurchase(data, ctx) {
  if (
    data.purchaseDate instanceof Date &&
    data.warrantyDate instanceof Date &&
    data.warrantyDate.getTime() < data.purchaseDate.getTime()
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['warrantyDate'],
      message: 'Hạn bảo hành không được nhỏ hơn ngày mua.'
    });
  }
}

export const createDeviceQuickConfigSchema = baseDeviceQuickConfigObjectSchema.superRefine(
  validateWarrantyNotBeforePurchase
);

export const updateDeviceQuickConfigSchema = baseDeviceQuickConfigObjectSchema.superRefine(
  validateWarrantyNotBeforePurchase
);

export const toggleDeviceStatusSchema = z
  .object({
    rowVersion: z
      .string()
      .trim()
      .nullish()
      .transform((val) => (val && val.length > 0 ? val : null))
  })
  .optional()
  .default({});

export const importTemplateQuerySchema = z.object({
  delimiter: z.enum(['comma', 'semicolon', ',', ';', '']).optional()
});

export const importPreviewBodySchema = z.object({
  csvText: z
    .string({ required_error: 'Nội dung file CSV không được để trống.' })
    .min(1, 'Nội dung file CSV không được để trống.')
    .max(2_000_000, 'Dung lượng nội dung CSV vượt quá giới hạn cho phép.')
});

export const importCommitRowSchema = z.object({
  code: z
    .string({ required_error: 'Mã thiết bị là bắt buộc.' })
    .trim()
    .min(1, 'Mã thiết bị không được để trống.')
    .max(50, 'Mã thiết bị tối đa 50 ký tự.'),
  name: z
    .string({ required_error: 'Tên thiết bị là bắt buộc.' })
    .trim()
    .min(1, 'Tên thiết bị không được để trống.')
    .max(200, 'Tên thiết bị tối đa 200 ký tự.'),
  deviceTypeId: z.coerce.number().int().positive().nullish(),
  deviceTypeCode: z.string().trim().max(20).nullish(),
  purchaseDate: requiredDateSchema,
  warrantyDate: optionalDateSchema,
  deptId: z
    .union([z.coerce.number().int().positive(), z.literal(''), z.null()])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null)),
  deptCode: z
    .string()
    .trim()
    .max(20)
    .nullish()
    .transform((val) => (val && val.length > 0 ? val : null)),
  hardwareSpec: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((val) => (val && val.length > 0 ? val : null)),
  hardwareItems: z.array(quickConfigHardwareItemSchema).optional(),
  note: z
    .string()
    .trim()
    .max(200, 'Ghi chú tối đa 200 ký tự.')
    .nullish()
    .transform((val) => (val && val.length > 0 ? val : null))
});

export const importCommitBodySchema = z.object({
  rows: z
    .array(importCommitRowSchema, {
      required_error: 'Danh sách dòng nhập không được để trống.'
    })
    .min(1, 'Vui lòng truyền ít nhất 1 dòng hợp lệ để nhập.')
    .max(500, 'Tối đa 500 dòng thiết bị mỗi lần nhập hàng loạt.')
});

export default {
  deviceIdParamsSchema,
  dropdownDevicesQuerySchema,
  listDevicesQuerySchema,
  createDeviceQuickConfigSchema,
  updateDeviceQuickConfigSchema,
  toggleDeviceStatusSchema,
  importTemplateQuerySchema,
  importPreviewBodySchema,
  importCommitBodySchema
};
