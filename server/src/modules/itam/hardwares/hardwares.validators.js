/**
 * server/src/modules/itam/hardwares/hardwares.validators.js
 * Zod validation schemas for `/api/v1/itam/hardwares/*` (Hardware Models).
 * Ensures `hardwareTypeId` is strictly required on both Create and Update.
 * Reference: docs/API-CONTRACTS.md Section 3.2 & db/sql/procedures/02_sp_master_data.sql.
 */

import { z } from 'zod';

export const hardwareIdParamsSchema = z.object({
  id: z.coerce
    .number({ invalid_type_error: 'Mã mẫu phần cứng phải là số nguyên dương.' })
    .int('Mã mẫu phần cứng phải là số nguyên dương.')
    .positive('Mã mẫu phần cứng phải là số nguyên dương.')
});

export const dropdownHardwaresQuerySchema = z.object({
  includeId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null)),
  hardwareTypeId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null))
});

export const listHardwaresQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  code: z.string().trim().max(50).optional(),
  name: z.string().trim().max(100).optional(),
  hardwareTypeId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null)),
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

export const createHardwareSchema = z.object({
  code: z
    .string({ required_error: 'Mã mẫu phần cứng không được để trống.' })
    .trim()
    .min(1, 'Mã mẫu phần cứng không được để trống.')
    .max(10, 'Mã mẫu phần cứng tối đa 10 ký tự.'),
  name: z
    .string({ required_error: 'Tên mẫu phần cứng không được để trống.' })
    .trim()
    .min(1, 'Tên mẫu phần cứng không được để trống.')
    .max(200, 'Tên mẫu phần cứng tối đa 200 ký tự.'),
  hardwareTypeId: z.coerce
    .number({ required_error: 'Vui lòng chọn loại phần cứng.' })
    .int('Loại phần cứng không hợp lệ.')
    .positive('Loại phần cứng không hợp lệ.'),
  note: z
    .string()
    .trim()
    .max(200, 'Ghi chú tối đa 200 ký tự.')
    .nullish()
    .transform((val) => (val && val.length > 0 ? val : null))
});

// Update MUST also require hardwareTypeId (fixes legacy bug where hardwareTypeId was omitted)
export const updateHardwareSchema = createHardwareSchema;

export default {
  hardwareIdParamsSchema,
  dropdownHardwaresQuerySchema,
  listHardwaresQuerySchema,
  createHardwareSchema,
  updateHardwareSchema
};
