/**
 * server/src/modules/itam/repairs/repairs.validators.js
 * Zod validation schemas for `/api/v1/itam/repairs/*`:
 *  - Paged list filtering (`deviceKeyword`, `hardwareKeyword`, `status`, `deptId`, `deviceTypeId`, `userResolveId`, `startDate`, `endDate`)
 *  - Create / Update repair with up to 20 hardwareUnitIds, `rowVersion`, and `detachAndDeactivateUnits`
 *  - Repair Report Detail upsert (all 30 fields of `dbo.RepairReportDetails`)
 * Reference: docs/API-CONTRACTS.md Section 3.5 & db/sql/procedures/05_sp_repairs_print.sql.
 */

import { z } from 'zod';

function parseFlexibleDateInput(raw) {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed.startsWith('1900-01-01')) return null;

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

const requiredBrokenDateSchema = z
  .union([
    z.string({ required_error: 'Ngày hư hỏng là bắt buộc.' }).trim().min(1, 'Ngày hư hỏng là bắt buộc.'),
    z.date()
  ])
  .transform((val) => {
    if (val instanceof Date) {
      return Number.isNaN(val.getTime()) || val.getUTCFullYear() <= 1900 ? '__INVALID_DATE__' : val;
    }
    return parseFlexibleDateInput(val);
  })
  .refine((val) => val instanceof Date, {
    message: 'Ngày hư hỏng không hợp lệ (dd/MM/yyyy hoặc yyyy-MM-dd).'
  });

const optionalPositiveIntSchema = z.preprocess(
  (val) => {
    if (val === null || val === undefined || val === '') return null;
    if (typeof val === 'boolean') return '__INVALID_INT__';
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed === '') return null;
      const num = Number(trimmed);
      return Number.isInteger(num) ? num : '__INVALID_INT__';
    }
    if (typeof val === 'number') {
      return Number.isInteger(val) ? val : '__INVALID_INT__';
    }
    return '__INVALID_INT__';
  },
  z
    .number({ invalid_type_error: 'Giá trị phải là số nguyên dương.' })
    .int('Giá trị phải là số nguyên dương.')
    .positive('Giá trị phải là số nguyên dương.')
    .nullable()
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isInteger(v) ? v : null))
);

const optionalDecimalSchema = z.preprocess(
  (val) => {
    if (val === null || val === undefined) return null;
    if (typeof val === 'boolean') return '__INVALID_DECIMAL__';
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed === '') return null;
      const num = Number(trimmed);
      return Number.isFinite(num) ? num : '__INVALID_DECIMAL__';
    }
    if (typeof val === 'number') {
      return Number.isFinite(val) ? val : '__INVALID_DECIMAL__';
    }
    return '__INVALID_DECIMAL__';
  },
  z
    .number({ invalid_type_error: 'Giá trị phải là số hợp lệ.' })
    .nullable()
    .optional()
    .transform((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null))
);

const optionalShortString = (maxLen, label) =>
  z
    .string()
    .trim()
    .max(maxLen, `${label} tối đa ${maxLen} ký tự.`)
    .nullish()
    .transform((val) => (val && val.length > 0 ? val : null));

export const repairIdParamsSchema = z.object({
  id: z.coerce
    .number({ invalid_type_error: 'Mã phiếu sửa chữa phải là số nguyên dương.' })
    .int('Mã phiếu sửa chữa phải là số nguyên dương.')
    .positive('Mã phiếu sửa chữa phải là số nguyên dương.')
});

export const repairDeviceIdParamsSchema = z.object({
  deviceId: z.coerce
    .number({ invalid_type_error: 'Mã thiết bị phải là số nguyên dương.' })
    .int('Mã thiết bị phải là số nguyên dương.')
    .positive('Mã thiết bị phải là số nguyên dương.')
});

export const hardwareUnitsForRepairQuerySchema = z.object({
  repairId: optionalPositiveIntSchema
});

export const surveyUsersQuerySchema = z.object({
  deptId: optionalPositiveIntSchema,
  deptCode: optionalShortString(20, 'Mã Khoa/Phòng')
});

export const listRepairsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  deviceKeyword: z.string().trim().max(100).optional(),
  hardwareKeyword: z.string().trim().max(100).optional(),
  status: z.enum(['opened', 'in-progress', 'completed', 'canceled', 'all', '']).optional(),
  deptId: optionalPositiveIntSchema,
  deviceTypeId: optionalPositiveIntSchema,
  userResolveId: optionalPositiveIntSchema,
  startDate: optionalDateSchema,
  endDate: optionalDateSchema
});

const repairStatusEnum = z.enum(['opened', 'in-progress', 'completed', 'canceled'], {
  errorMap: () => ({ message: 'Trạng thái sửa chữa không hợp lệ.' })
});

const hardwareUnitIdsSchema = z
  .array(
    z.coerce
      .number({ invalid_type_error: 'Mã cá thể linh kiện phải là số nguyên dương.' })
      .int('Mã cá thể linh kiện phải là số nguyên dương.')
      .positive('Mã cá thể linh kiện phải là số nguyên dương.')
  )
  .max(20, 'Một phiếu sửa chữa chỉ được chọn tối đa 20 linh kiện.')
  .optional()
  .default([])
  .transform((arr) => Array.from(new Set(arr)));

function validateRepairDates(data, ctx) {
  const combinedUnits = new Set(Array.isArray(data.hardwareUnitIds) ? data.hardwareUnitIds : []);
  if (typeof data.hardwareUnitId === 'number' && Number.isInteger(data.hardwareUnitId)) {
    combinedUnits.add(data.hardwareUnitId);
  }
  if (combinedUnits.size > 20) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['hardwareUnitIds'],
      message: 'Một phiếu sửa chữa chỉ được chọn tối đa 20 linh kiện.'
    });
  }
  if (
    (data.status === 'completed' || data.status === 'canceled') &&
    !(data.repairDate instanceof Date)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['repairDate'],
      message: 'Trạng thái hoàn tất hoặc hủy bỏ bắt buộc phải nhập ngày sửa chữa.'
    });
  }
  if (
    data.brokenDate instanceof Date &&
    data.repairDate instanceof Date &&
    data.repairDate.getTime() < data.brokenDate.getTime()
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['repairDate'],
      message: 'Ngày sửa chữa không được nhỏ hơn ngày hư hỏng.'
    });
  }
}

export const createRepairSchema = z
  .object({
    deviceId: z.coerce
      .number({ required_error: 'Vui lòng chọn thiết bị cần sửa chữa.' })
      .int('Mã thiết bị không hợp lệ.')
      .positive('Mã thiết bị không hợp lệ.'),
    hardwareUnitId: optionalPositiveIntSchema,
    hardwareUnitIds: hardwareUnitIdsSchema,
    brokenDate: requiredBrokenDateSchema,
    repairDate: optionalDateSchema,
    status: repairStatusEnum.optional().default('opened'),
    note: z
      .string()
      .trim()
      .max(200, 'Ghi chú tối đa 200 ký tự.')
      .nullish()
      .transform((val) => val || ''),
    userCreateName: optionalShortString(100, 'Người gửi thiết bị'),
    userResolveId: optionalPositiveIntSchema
  })
  .superRefine(validateRepairDates);

export const updateRepairSchema = z
  .object({
    deviceId: z.coerce
      .number({ required_error: 'Vui lòng chọn thiết bị.' })
      .int('Mã thiết bị không hợp lệ.')
      .positive('Mã thiết bị không hợp lệ.'),
    hardwareUnitId: optionalPositiveIntSchema,
    hardwareUnitIds: hardwareUnitIdsSchema,
    brokenDate: requiredBrokenDateSchema,
    repairDate: optionalDateSchema,
    status: repairStatusEnum,
    note: z
      .string()
      .trim()
      .max(200, 'Ghi chú tối đa 200 ký tự.')
      .nullish()
      .transform((val) => val || ''),
    userCreateName: optionalShortString(100, 'Người gửi thiết bị'),
    userResolveId: optionalPositiveIntSchema,
    rowVersion: z
      .string()
      .trim()
      .nullish()
      .transform((val) => (val && val.length > 0 ? val : null)),
    detachAndDeactivateUnits: z.boolean().optional().default(false)
  })
  .superRefine(validateRepairDates);

const optionalEnumField = (values, label) =>
  z
    .union([z.enum(values), z.literal(''), z.null()])
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null))
    .refine((val) => val === null || values.includes(val), {
      message: `${label} không hợp lệ.`
    });

export const upsertRepairReportDetailSchema = z.object({
  deviceUseDate: optionalDateSchema,
  damageDescription: optionalShortString(1000, 'Mô tả tình trạng hư hỏng'),
  surveyResult: optionalShortString(1000, 'Kết quả khảo sát'),
  surveyPerson1Name: optionalShortString(100, 'Người khảo sát 1'),
  surveyPerson1Date: optionalDateSchema,
  surveyPerson2Name: optionalShortString(100, 'Người khảo sát 2'),
  surveyPerson2Date: optionalDateSchema,
  surveyPerson3Name: optionalShortString(100, 'Người khảo sát 3'),
  surveyPerson3Date: optionalDateSchema,
  repairMethod: optionalEnumField(['internal', 'external'], 'Hình thức sửa chữa'),
  expectedRepairHours: optionalDecimalSchema.refine(
    (v) => v === null || (v >= 0 && v <= 9999),
    { message: 'Thời gian dự kiến phải trong khoảng 0 đến 9.999 giờ.' }
  ),
  expectedStartTime: optionalShortString(50, 'Dự kiến từ lúc'),
  expectedEndTime: optionalShortString(50, 'Dự kiến đến lúc'),
  estimatedCost: optionalDecimalSchema.refine(
    (v) => v === null || (v >= 0 && v <= 9_999_999_999),
    { message: 'Chi phí dự kiến phải >= 0.' }
  ),
  actualRepairHours: optionalDecimalSchema.refine(
    (v) => v === null || (v >= 0 && v <= 9999),
    { message: 'Thời gian thực tế phải trong khoảng 0 đến 9.999 giờ.' }
  ),
  actualStartTime: optionalShortString(50, 'Thực tế từ lúc'),
  actualEndTime: optionalShortString(50, 'Thực tế đến lúc'),
  repairResult: optionalEnumField(['passed', 'failed', 'other'], 'Kết quả sửa chữa'),
  repairResultOther: optionalShortString(255, 'Kết quả khác'),
  repairContent: optionalShortString(1000, 'Nội dung sửa chữa cụ thể'),
  operationStatus: optionalEnumField(['passed', 'failed'], 'Tình trạng hoạt động'),
  acceptanceResult: optionalEnumField(['passed', 'failed'], 'Kết quả nghiệm thu'),
  acceptanceNote: optionalShortString(1000, 'Ghi chú nghiệm thu'),
  departmentRepresentativeName: optionalShortString(100, 'Đại diện khoa/phòng'),
  financeDeptHeadName: optionalShortString(100, 'TP.TC-KT'),
  adminDeptHeadName: optionalShortString(100, 'TP.HCQT-TCCB'),
  directorName: optionalShortString(100, 'Giám đốc'),
  repairTechnicianName: optionalShortString(100, 'Người thực hiện sửa chữa'),
  itRepresentativeName: optionalShortString(100, 'Đại diện phòng CNTT')
});

export default {
  repairIdParamsSchema,
  repairDeviceIdParamsSchema,
  hardwareUnitsForRepairQuerySchema,
  surveyUsersQuerySchema,
  listRepairsQuerySchema,
  createRepairSchema,
  updateRepairSchema,
  upsertRepairReportDetailSchema
};
