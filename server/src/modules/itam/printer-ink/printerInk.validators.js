/**
 * server/src/modules/itam/printer-ink/printerInk.validators.js
 * Zod validation schemas for `/api/v1/itam/printer-ink/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.6 & db/sql/procedures/08_printer_ink.sql.
 */

import { z } from 'zod';

const SUPPLY_TYPES = ['toner', 'cartridge', 'drum', 'fuser', 'roller', 'other'];
const CONNECTION_TYPES = ['LAN', 'USB', 'WIFI', 'SHARED'];
const ACTION_TYPES = ['refill', 'replace_cartridge', 'replace_drum', 'replace_part', 'maintenance'];
const MOVEMENT_TYPES = ['receipt', 'service_out', 'cancel_receipt', 'cancel_service', 'adjust'];

function parseFlexibleDateInput(raw) {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed.startsWith('1900-01-01')) return null;

  const viMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (viMatch) {
    const day = Number.parseInt(viMatch[1], 10);
    const month = Number.parseInt(viMatch[2], 10);
    const year = Number.parseInt(viMatch[3], 10);
    if (year <= 1900 || month < 1 || month > 12 || day < 1 || day > 31) return '__INVALID_DATE__';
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
    if (year <= 1900 || month < 1 || month > 12 || day < 1 || day > 31) return '__INVALID_DATE__';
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

const optionalPositiveInt = z.preprocess(
  (val) => {
    if (val === null || val === undefined || val === '' || val === 'all') return null;
    if (typeof val === 'boolean') return '__INVALID_INT__';
    const trimmed = String(val).trim();
    if (!trimmed || trimmed === 'all') return null;
    const num = Number(trimmed);
    return Number.isInteger(num) ? num : '__INVALID_INT__';
  },
  z
    .number({ invalid_type_error: 'Giá trị ID phải là số nguyên dương.' })
    .int('Giá trị ID phải là số nguyên dương.')
    .positive('Giá trị ID phải là số nguyên dương.')
    .nullable()
    .optional()
    .transform((v) => (typeof v === 'number' ? v : null))
);

const optionalNonNegativeInt = z.preprocess(
  (val) => {
    if (val === null || val === undefined) return null;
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
    .number({ invalid_type_error: 'Giá trị phải là số nguyên >= 0.' })
    .int('Giá trị phải là số nguyên >= 0.')
    .min(0, 'Giá trị phải là số nguyên >= 0.')
    .nullable()
    .optional()
    .transform((v) => (typeof v === 'number' ? v : null))
);

const optionalIsoDate = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val ? val : null))
  .refine(
    (val) => val === null || /^\d{4}-\d{2}-\d{2}$/.test(val),
    'Ngày lọc phải theo định dạng yyyy-MM-dd.'
  );

const optionalBool = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0', ''])])
  .optional()
  .transform((val) => {
    if (val === undefined || val === '') return undefined;
    if (typeof val === 'boolean') return val;
    return val === 'true' || val === '1';
  });

const requiredDateSchema = z
  .union([z.string().trim().min(1, 'Ngày thực hiện là bắt buộc.'), z.date()])
  .transform((val) => {
    if (val instanceof Date) {
      return Number.isNaN(val.getTime()) || val.getUTCFullYear() <= 1900 ? '__INVALID_DATE__' : val;
    }
    return parseFlexibleDateInput(val);
  })
  .refine((val) => val instanceof Date, {
    message: 'Định dạng ngày tháng không hợp lệ (dd/MM/yyyy hoặc yyyy-MM-dd).'
  });

const optionalShortString = (maxLen, label) =>
  z
    .string()
    .trim()
    .max(maxLen, `${label} tối đa ${maxLen} ký tự.`)
    .nullish()
    .transform((val) => (val && val.length > 0 ? val : null));

const supplyQtyItemSchema = z.object({
  supplyId: z.coerce
    .number({ required_error: 'Vui lòng chọn vật tư.' })
    .int('Mã vật tư phải là số nguyên dương.')
    .positive('Mã vật tư phải là số nguyên dương.'),
  quantity: z.coerce
    .number({ required_error: 'Số lượng là bắt buộc.' })
    .int('Số lượng phải là số nguyên dương.')
    .positive('Số lượng phải lớn hơn 0.')
    .max(10000, 'Số lượng tối đa 10.000 mỗi dòng.'),
  note: optionalShortString(200, 'Ghi chú dòng vật tư')
});

export const idParamsSchema = z.object({
  id: z.coerce
    .number({ invalid_type_error: 'Mã bản ghi phải là số nguyên dương.' })
    .int('Mã bản ghi phải là số nguyên dương.')
    .positive('Mã bản ghi phải là số nguyên dương.')
});

export const deviceIdParamsSchema = z.object({
  deviceId: z.coerce
    .number({ invalid_type_error: 'Mã thiết bị máy in phải là số nguyên dương.' })
    .int('Mã thiết bị máy in phải là số nguyên dương.')
    .positive('Mã thiết bị máy in phải là số nguyên dương.')
});

// ---- 1. Printers & Profiles ----
export const listPrintersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().max(100).optional(),
  deptId: optionalPositiveInt,
  warningType: z
    .enum(['all', 'warning', 'replace_cartridge', 'check_drum', 'normal', ''])
    .optional()
    .transform((v) => (!v || v === 'all' ? null : v)),
  includeInactive: optionalBool
});

export const upsertPrinterProfileSchema = z.object({
  cartridgeSupplyId: optionalPositiveInt,
  ipAddress: optionalShortString(45, 'Địa chỉ IP máy in'),
  connectionType: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => CONNECTION_TYPES.includes(v), {
      message: 'Kiểu kết nối không hợp lệ (LAN, USB, WIFI, SHARED).'
    })
    .optional()
    .default('LAN'),
  note: optionalShortString(200, 'Ghi chú hồ sơ máy in')
});

// ---- 2. Supplies ----
export const listSuppliesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().max(100).optional(),
  supplyType: z
    .enum(['all', ...SUPPLY_TYPES, ''])
    .optional()
    .transform((v) => (!v || v === 'all' ? null : v)),
  stockStatus: z
    .enum(['all', 'negative', 'low', 'normal', ''])
    .optional()
    .transform((v) => (!v || v === 'all' ? null : v)),
  isInactive: optionalBool
});

export const dropdownSuppliesQuerySchema = z.object({
  supplyType: z
    .enum(['all', ...SUPPLY_TYPES, ''])
    .optional()
    .transform((v) => (!v || v === 'all' ? null : v)),
  includeId: optionalPositiveInt
});

export const createSupplySchema = z.object({
  code: z
    .string({ required_error: 'Mã vật tư là bắt buộc.' })
    .trim()
    .min(1, 'Mã vật tư không được để trống.')
    .max(30, 'Mã vật tư tối đa 30 ký tự.')
    .transform((v) => v.toUpperCase()),
  name: z
    .string({ required_error: 'Tên vật tư là bắt buộc.' })
    .trim()
    .min(1, 'Tên vật tư không được để trống.')
    .max(200, 'Tên vật tư tối đa 200 ký tự.'),
  supplyType: z.enum(SUPPLY_TYPES, {
    errorMap: () => ({ message: 'Loại vật tư không hợp lệ.' })
  }),
  unit: z
    .string()
    .trim()
    .min(1, 'Đơn vị tính không được để trống.')
    .max(30, 'Đơn vị tính tối đa 30 ký tự.')
    .optional()
    .default('Cái'),
  compatibleModels: optionalShortString(300, 'Dòng máy tương thích'),
  minStockThreshold: optionalNonNegativeInt.transform((v) => (v === null ? 2 : v)),
  note: optionalShortString(200, 'Ghi chú')
});

// Explicitly strips any `stockQuantity` — stock can only change via Receipts / Service Logs ledger
export const updateSupplySchema = createSupplySchema;

// ---- 3. Stock Receipts & Movements ----
export const listReceiptsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().max(100).optional(),
  startDate: optionalIsoDate,
  endDate: optionalIsoDate,
  includeCanceled: optionalBool
});

export const createReceiptSchema = z
  .object({
    receiptCode: z
      .string({ required_error: 'Mã phiếu nhập kho là bắt buộc.' })
      .trim()
      .min(1, 'Mã phiếu nhập kho không được để trống.')
      .max(50, 'Mã phiếu nhập kho tối đa 50 ký tự.')
      .transform((v) => v.toUpperCase()),
    receiptDate: requiredDateSchema,
    supplierOrSource: optionalShortString(200, 'Nguồn nhập / Nhà cung cấp'),
    note: optionalShortString(300, 'Ghi chú phiếu nhập'),
    items: z
      .array(supplyQtyItemSchema)
      .min(1, 'Phiếu nhập kho phải có ít nhất 1 dòng vật tư.')
      .max(50, 'Một phiếu nhập tối đa 50 dòng vật tư.')
  })
  .superRefine((data, ctx) => {
    const seen = new Set();
    for (let i = 0; i < data.items.length; i += 1) {
      const sid = data.items[i].supplyId;
      if (seen.has(sid)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', i, 'supplyId'],
          message: 'Không được trùng cùng một vật tư trên nhiều dòng của phiếu nhập.'
        });
      }
      seen.add(sid);
    }
  });

export const cancelWithReasonSchema = z.object({
  reason: z
    .string({ required_error: 'Lý do hủy là bắt buộc.' })
    .trim()
    .min(3, 'Vui lòng nhập lý do hủy rõ ràng (tối thiểu 3 ký tự).')
    .max(300, 'Lý do hủy tối đa 300 ký tự.')
});

export const listMovementsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  supplyId: optionalPositiveInt,
  movementType: z
    .enum(['all', ...MOVEMENT_TYPES, ''])
    .optional()
    .transform((v) => (!v || v === 'all' ? null : v))
});

// ---- 4. Printer Service Logs & Stats ----
export const listLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().max(100).optional(),
  deviceId: optionalPositiveInt,
  deptId: optionalPositiveInt,
  actionType: z
    .enum(['all', ...ACTION_TYPES, ''])
    .optional()
    .transform((v) => (!v || v === 'all' ? null : v)),
  startDate: optionalIsoDate,
  endDate: optionalIsoDate,
  includeCanceled: optionalBool
});

export const createServiceLogSchema = z
  .object({
    deviceId: z.coerce
      .number({ required_error: 'Vui lòng chọn máy in.' })
      .int('Mã máy in không hợp lệ.')
      .positive('Mã máy in không hợp lệ.'),
    deptId: optionalPositiveInt,
    serviceDate: requiredDateSchema,
    actionType: z.enum(ACTION_TYPES, {
      errorMap: () => ({ message: 'Loại thao tác dịch vụ máy in không hợp lệ.' })
    }),
    pageCounter: optionalNonNegativeInt,
    senderName: optionalShortString(100, 'Người bàn giao / đề nghị'),
    technicianId: optionalPositiveInt,
    note: optionalShortString(300, 'Ghi chú'),
    items: z
      .array(supplyQtyItemSchema)
      .max(20, 'Mỗi lượt dịch vụ máy in tối đa 20 dòng vật tư.')
      .optional()
      .default([])
  })
  .superRefine((data, ctx) => {
    const seen = new Set();
    for (let i = 0; i < data.items.length; i += 1) {
      const sid = data.items[i].supplyId;
      if (seen.has(sid)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', i, 'supplyId'],
          message: 'Không được chọn trùng cùng một vật tư trong cùng lượt dịch vụ.'
        });
      }
      seen.add(sid);
    }
  });

export const statsByDeptQuerySchema = z.object({
  startDate: optionalIsoDate,
  endDate: optionalIsoDate
});

export default {
  idParamsSchema,
  deviceIdParamsSchema,
  listPrintersQuerySchema,
  upsertPrinterProfileSchema,
  listSuppliesQuerySchema,
  dropdownSuppliesQuerySchema,
  createSupplySchema,
  updateSupplySchema,
  listReceiptsQuerySchema,
  createReceiptSchema,
  cancelWithReasonSchema,
  listMovementsQuerySchema,
  listLogsQuerySchema,
  createServiceLogSchema,
  statsByDeptQuerySchema
};
