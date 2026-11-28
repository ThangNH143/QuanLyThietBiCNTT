/**
 * server/src/modules/itam/device-hardware/deviceHardware.validators.js
 * Zod validation schemas for `/api/v1/itam/device-hardware/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.2 & db/sql/procedures/03_sp_devices_units.sql.
 */

import { z } from 'zod';

export const deviceIdParamsSchema = z.object({
  deviceId: z.coerce
    .number({ invalid_type_error: 'Mã thiết bị phải là số nguyên dương.' })
    .int('Mã thiết bị phải là số nguyên dương.')
    .positive('Mã thiết bị phải là số nguyên dương.')
});

export const detachUnitParamsSchema = z.object({
  deviceId: z.coerce
    .number({ invalid_type_error: 'Mã thiết bị phải là số nguyên dương.' })
    .int('Mã thiết bị phải là số nguyên dương.')
    .positive('Mã thiết bị phải là số nguyên dương.'),
  hardwareUnitId: z.coerce
    .number({ invalid_type_error: 'Mã cá thể linh kiện phải là số nguyên dương.' })
    .int('Mã cá thể linh kiện phải là số nguyên dương.')
    .positive('Mã cá thể linh kiện phải là số nguyên dương.')
});

export const listDeviceHardwareQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  deviceName: z.string().trim().max(100).optional(),
  hardwareKeyword: z.string().trim().max(100).optional()
});

export const ungroupedDevicesQuerySchema = z.object({
  includeId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null))
});

export const availableUnitsQuerySchema = z.object({
  deviceId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null)),
  includeIds: z.string().trim().max(1000).optional()
});

export const updateAssignedHardwareSchema = z.object({
  hardwareUnitIds: z
    .array(
      z.coerce
        .number({ invalid_type_error: 'Mã cá thể linh kiện phải là số nguyên dương.' })
        .int('Mã cá thể linh kiện phải là số nguyên dương.')
        .positive('Mã cá thể linh kiện phải là số nguyên dương.')
    )
    .max(50, 'Tối đa 50 linh kiện gắn trên một thiết bị.')
    .transform((arr) => [...new Set(arr)])
});

export default {
  deviceIdParamsSchema,
  detachUnitParamsSchema,
  listDeviceHardwareQuerySchema,
  ungroupedDevicesQuerySchema,
  availableUnitsQuerySchema,
  updateAssignedHardwareSchema
};
