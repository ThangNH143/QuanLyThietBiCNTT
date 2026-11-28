/**
 * server/src/modules/itam/hardware-units/hardwareUnits.validators.js
 * Zod validation schemas for `/api/v1/itam/hardware-units/*`.
 * `code` is optional (max 60, auto-generated when omitted) and `serialNumber` is optional (max 100).
 * Reference: docs/API-CONTRACTS.md Section 3.2 & db/sql/procedures/03_sp_devices_units.sql.
 */

import { z } from 'zod';

const optionalIsoDateSchema = z
  .union([z.string().trim(), z.null()])
  .optional()
  .transform((val) => {
    if (!val || val === '') return null;
    if (val.startsWith('1900-01-01')) return null;
    const d = new Date(val);
    if (Number.isNaN(d.getTime()) || d.getUTCFullYear() <= 1900) {
      return '__INVALID_DATE__';
    }
    return d;
  })
  .refine((val) => val !== '__INVALID_DATE__', {
    message: 'Định dạng ngày tháng không hợp lệ (yyyy-MM-dd).'
  });

export const hardwareUnitIdParamsSchema = z.object({
  id: z.coerce
    .number({ invalid_type_error: 'Mã cá thể linh kiện phải là số nguyên dương.' })
    .int('Mã cá thể linh kiện phải là số nguyên dương.')
    .positive('Mã cá thể linh kiện phải là số nguyên dương.')
});

export const dropdownHardwareUnitsQuerySchema = z.object({
  availableOnly: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0', ''])])
    .optional()
    .transform((val) => {
      if (val === false || val === 'false' || val === '0') return false;
      return true;
    }),
  includeDeviceId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null))
});

export const listHardwareUnitsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  code: z.string().trim().max(60).optional(),
  serialNumber: z.string().trim().max(100).optional(),
  hardwareName: z.string().trim().max(100).optional(),
  startDate: optionalIsoDateSchema,
  endDate: optionalIsoDateSchema,
  status: z.enum(['all', 'active', 'inactive', '']).optional(),
  isInactive: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0', 'all', ''])])
    .optional()
    .transform((val) => {
      if (val === true || val === 'true' || val === '1') return true;
      if (val === false || val === 'false' || val === '0') return false;
      return null;
    }),
  hardwareId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null)),
  hardwareTypeId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null)),
  warrantyStatus: z.enum(['all', 'valid', 'expiring', 'expired', 'none', '']).optional()
});

export const createHardwareUnitSchema = z.object({
  code: z
    .string()
    .trim()
    .max(60, 'Mã cá thể linh kiện tối đa 60 ký tự.')
    .nullish()
    .transform((val) => (val && val.length > 0 ? val : null)),
  serialNumber: z
    .string()
    .trim()
    .max(100, 'Số Serial tối đa 100 ký tự.')
    .nullish()
    .transform((val) => (val && val.length > 0 ? val : null)),
  hardwareId: z.coerce
    .number({ required_error: 'Vui lòng chọn mẫu phần cứng.' })
    .int('Mẫu phần cứng không hợp lệ.')
    .positive('Mẫu phần cứng không hợp lệ.'),
  purchaseDate: optionalIsoDateSchema,
  warrantyDate: optionalIsoDateSchema,
  note: z
    .string()
    .trim()
    .max(200, 'Ghi chú tối đa 200 ký tự.')
    .nullish()
    .transform((val) => (val && val.length > 0 ? val : null)),
  deviceId: z
    .union([z.coerce.number().int().positive(), z.literal(''), z.null()])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null))
});

export const updateHardwareUnitSchema = createHardwareUnitSchema;

export default {
  hardwareUnitIdParamsSchema,
  dropdownHardwareUnitsQuerySchema,
  listHardwareUnitsQuerySchema,
  createHardwareUnitSchema,
  updateHardwareUnitSchema
};
