/**
 * server/src/modules/itam/hardware-types/hardwareTypes.validators.js
 * Zod validation schemas for `/api/v1/itam/hardware-types/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.2 & db/sql/procedures/02_sp_master_data.sql.
 */

import { z } from 'zod';

export const hardwareTypeIdParamsSchema = z.object({
  id: z.coerce
    .number({ invalid_type_error: 'Mã loại phần cứng phải là số nguyên dương.' })
    .int('Mã loại phần cứng phải là số nguyên dương.')
    .positive('Mã loại phần cứng phải là số nguyên dương.')
});

export const dropdownHardwareTypesQuerySchema = z.object({
  includeId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null))
});

export const listHardwareTypesQuerySchema = z.object({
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
    })
});

export const createHardwareTypeSchema = z.object({
  code: z
    .string({ required_error: 'Mã loại phần cứng không được để trống.' })
    .trim()
    .min(1, 'Mã loại phần cứng không được để trống.')
    .max(10, 'Mã loại phần cứng tối đa 10 ký tự.'),
  name: z
    .string({ required_error: 'Tên loại phần cứng không được để trống.' })
    .trim()
    .min(1, 'Tên loại phần cứng không được để trống.')
    .max(200, 'Tên loại phần cứng tối đa 200 ký tự.'),
  note: z
    .string()
    .trim()
    .max(200, 'Ghi chú tối đa 200 ký tự.')
    .nullish()
    .transform((val) => (val && val.length > 0 ? val : null))
});

export const updateHardwareTypeSchema = createHardwareTypeSchema;

export default {
  hardwareTypeIdParamsSchema,
  dropdownHardwareTypesQuerySchema,
  listHardwareTypesQuerySchema,
  createHardwareTypeSchema,
  updateHardwareTypeSchema
};
