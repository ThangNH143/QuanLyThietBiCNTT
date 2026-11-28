/**
 * server/src/modules/core/settings/settings.validators.js
 * Zod validation schemas for `/api/v1/core/settings`.
 * Reference: docs/API-CONTRACTS.md Section 2.2 & db/sql/procedures/06_sp_auth_audit_dash.sql.
 */

import { z } from 'zod';

export const getSettingsQuerySchema = z.object({
  appCode: z.string().trim().max(30).optional()
});

export const updateSettingsSchema = z.object({
  settings: z
    .array(
      z.object({
        key: z
          .string({ required_error: 'Mã khóa cấu hình không được để trống.' })
          .trim()
          .min(1, 'Mã khóa cấu hình không được để trống.')
          .max(100, 'Mã khóa cấu hình tối đa 100 ký tự.'),
        value: z
          .union([z.string(), z.number(), z.boolean(), z.null()])
          .transform((val) => (val === null ? '' : String(val))),
        appCode: z.string().trim().max(30).optional()
      })
    )
    .min(1, 'Danh sách cấu hình cần lưu không được để trống.')
    .max(100, 'Tối đa 100 cấu hình mỗi lần lưu.')
});

export default {
  getSettingsQuerySchema,
  updateSettingsSchema
};
