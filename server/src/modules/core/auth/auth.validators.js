/**
 * server/src/modules/core/auth/auth.validators.js
 * Zod validation schemas for `/api/v1/core/auth/*`.
 * Reference: docs/API-CONTRACTS.md Section 2.1 & docs/PROJECT-RULES.md Section 4.4.
 */

import { z } from 'zod';

export const loginSchema = z.object({
  username: z
    .string({ required_error: 'Tên đăng nhập không được để trống.' })
    .trim()
    .min(1, 'Tên đăng nhập không được để trống.')
    .max(50, 'Tên đăng nhập không được vượt quá 50 ký tự.'),
  password: z
    .string({ required_error: 'Mật khẩu không được để trống.' })
    .min(1, 'Mật khẩu không được để trống.')
    .max(200, 'Mật khẩu không hợp lệ.')
});

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string({ required_error: 'Mật khẩu hiện tại không được để trống.' })
      .min(1, 'Mật khẩu hiện tại không được để trống.')
      .max(200, 'Mật khẩu hiện tại không hợp lệ.'),
    newPassword: z
      .string({ required_error: 'Mật khẩu mới không được để trống.' })
      .min(8, 'Mật khẩu mới phải có tối thiểu 8 ký tự.')
      .max(200, 'Mật khẩu mới không được vượt quá 200 ký tự.')
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    path: ['newPassword'],
    message: 'Mật khẩu mới phải khác mật khẩu hiện tại.'
  });

export default {
  loginSchema,
  changePasswordSchema
};
