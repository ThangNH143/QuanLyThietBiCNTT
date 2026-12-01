/**
 * server/src/modules/itam/assignments/assignments.validators.js
 * Zod validation schemas for `/api/v1/itam/assignments/*`:
 *  - Paged list filtering (`status`, `deviceName`, `deptName`, `deptId`, `deviceId`)
 *  - Create assignment (`deviceId`, `deptId`, `startDate`, `note`)
 *  - Update assignment (`deptId`, `startDate`, `endDate`, `note`, `rowVersion`)
 *  - Revoke assignment (`endDate?`, `note?`, `rowVersion?`)
 *  - 1-Step Transfer (`newDeptId`, `transferDate?`, `note?`, `rowVersion?`)
 *  - Handover / Revoke PDF query (`deptRepName?`)
 * Reference: docs/API-CONTRACTS.md Section 3.4 & db/sql/procedures/04_sp_assignments.sql.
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

const requiredStartDateSchema = z
  .union([
    z.string({ required_error: 'Ngày bàn giao là bắt buộc.' }).trim().min(1, 'Ngày bàn giao là bắt buộc.'),
    z.date()
  ])
  .transform((val) => {
    if (val instanceof Date) {
      return Number.isNaN(val.getTime()) || val.getUTCFullYear() <= 1900 ? '__INVALID_DATE__' : val;
    }
    return parseFlexibleDateInput(val);
  })
  .refine((val) => val instanceof Date, {
    message: 'Ngày bàn giao không hợp lệ (dd/MM/yyyy hoặc yyyy-MM-dd).'
  });

const optionalRowVersionSchema = z
  .string()
  .trim()
  .nullish()
  .transform((val) => (val && val.length > 0 ? val : null));

const optionalNoteSchema = z
  .string()
  .trim()
  .max(200, 'Ghi chú tối đa 200 ký tự.')
  .nullish()
  .transform((val) => (val && val.length > 0 ? val : null));

export const assignmentIdParamsSchema = z.object({
  id: z.coerce
    .number({ invalid_type_error: 'Mã bản ghi bàn giao phải là số nguyên dương.' })
    .int('Mã bản ghi bàn giao phải là số nguyên dương.')
    .positive('Mã bản ghi bàn giao phải là số nguyên dương.')
});

export const listAssignmentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  status: z.enum(['active', 'revoked', 'all', '']).optional(),
  deviceName: z.string().trim().max(100).optional(),
  deptName: z.string().trim().max(100).optional(),
  deptId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null)),
  deviceId: z
    .union([z.coerce.number().int().positive(), z.literal('')])
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null))
});

export const createAssignmentSchema = z.object({
  deviceId: z.coerce
    .number({ required_error: 'Vui lòng chọn thiết bị cần bàn giao.' })
    .int('Mã thiết bị không hợp lệ.')
    .positive('Mã thiết bị không hợp lệ.'),
  deptId: z.coerce
    .number({ required_error: 'Vui lòng chọn Khoa/Phòng tiếp nhận.' })
    .int('Khoa/Phòng không hợp lệ.')
    .positive('Khoa/Phòng không hợp lệ.'),
  startDate: requiredStartDateSchema,
  note: optionalNoteSchema
});

export const updateAssignmentSchema = z
  .object({
    deptId: z.coerce
      .number({ required_error: 'Vui lòng chọn Khoa/Phòng.' })
      .int('Khoa/Phòng không hợp lệ.')
      .positive('Khoa/Phòng không hợp lệ.'),
    startDate: requiredStartDateSchema,
    endDate: optionalDateSchema,
    note: optionalNoteSchema,
    rowVersion: optionalRowVersionSchema
  })
  .superRefine((data, ctx) => {
    if (
      data.startDate instanceof Date &&
      data.endDate instanceof Date &&
      data.endDate.getTime() < data.startDate.getTime()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'Ngày kết thúc không được nhỏ hơn ngày bàn giao.'
      });
    }
  });

export const revokeAssignmentSchema = z
  .object({
    endDate: optionalDateSchema,
    note: optionalNoteSchema,
    rowVersion: optionalRowVersionSchema
  })
  .optional()
  .default({});

export const transferAssignmentSchema = z.object({
  newDeptId: z.coerce
    .number({ required_error: 'Vui lòng chọn Khoa/Phòng nhận luân chuyển.' })
    .int('Khoa/Phòng nhận mới không hợp lệ.')
    .positive('Khoa/Phòng nhận mới không hợp lệ.'),
  transferDate: optionalDateSchema,
  note: optionalNoteSchema,
  rowVersion: optionalRowVersionSchema
});

export const assignmentPdfQuerySchema = z.object({
  deptRepName: z
    .string()
    .trim()
    .max(100, 'Tên đại diện Khoa/Phòng tối đa 100 ký tự.')
    .optional()
});

export default {
  assignmentIdParamsSchema,
  listAssignmentsQuerySchema,
  createAssignmentSchema,
  updateAssignmentSchema,
  revokeAssignmentSchema,
  transferAssignmentSchema,
  assignmentPdfQuerySchema
};
