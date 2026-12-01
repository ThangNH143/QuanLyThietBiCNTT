/**
 * server/src/modules/itam/devices/devices.service.js
 * ITAM Devices Service (`/api/v1/itam/devices/*`):
 *  - Multi-dimensional paged list (`dbo.sp_Devices_GetPaged`) & dropdown (`dbo.sp_Devices_GetDropdown`)
 *  - 1-Step Quick Hardware Config Create/Update (`dbo.sp_Devices_SaveWithQuickConfig`) with `rowVersion` -> 409
 *  - 360° Device Profile (`dbo.sp_Devices_GetProfile360` — 5 recordsets)
 *  - Toggle status (`dbo.sp_Devices_ToggleInactive`) & Safe Delete (`dbo.sp_Devices_Delete`)
 *  - Bulk CSV Import Template (8 UTF-8 BOM columns), Dry-run Preview (<= 500 rows) & Transactional Commit (`Idempotency-Key`)
 * Reference: docs/API-CONTRACTS.md Section 3.3 & db/sql/procedures/03_sp_devices_units.sql.
 */

import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';
import AppError from '../../../shared/AppError.js';
import { extractPagedRecordsets, parsePagination } from '../../../shared/pagination.js';

export const BULK_IMPORT_COLUMNS = [
  'code',
  'name',
  'deviceTypeCode',
  'purchaseDate',
  'warrantyDate',
  'deptCode',
  'hardwareSpec',
  'note'
];

export const BULK_IMPORT_SAMPLE_ROWS = [
  {
    code: 'IN-KHOANOI-01',
    name: 'Máy in Canon LBP 2900',
    deviceTypeCode: 'IN',
    purchaseDate: '20/11/2026',
    warrantyDate: '20/11/2027',
    deptCode: 'KNOI',
    hardwareSpec: '',
    note: 'Nhập lô máy in mới 2026'
  },
  {
    code: 'MT-PCNTT-01',
    name: 'Máy tính để bàn Văn phòng',
    deviceTypeCode: 'MT',
    purchaseDate: '20/11/2026',
    warrantyDate: '20/11/2028',
    deptCode: 'PCNTT',
    hardwareSpec: 'CPU-I3:1;RAM-8G:2;SSD-256:1',
    note: 'Máy bộ cấu hình nhanh'
  }
];

const IDEMPOTENCY_TTL_MS = 5 * 60 * 1000;
const importCommitIdempotencyCache = new Map();

function cleanupExpiredIdempotencyKeys() {
  const now = Date.now();
  for (const [key, entry] of importCommitIdempotencyCache.entries()) {
    if (entry.expiresAt <= now) {
      importCommitIdempotencyCache.delete(key);
    }
  }
}

export function clearImportIdempotencyCache() {
  importCommitIdempotencyCache.clear();
}

function sanitizeDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() <= 1900) {
    return null;
  }
  return d.toISOString();
}

function toIsoDateOnly(value) {
  const iso = sanitizeDate(value);
  return iso ? iso.slice(0, 10) : null;
}

export function serializeRowVersion(rv) {
  if (!rv) return null;
  if (Buffer.isBuffer(rv)) {
    return rv.toString('base64');
  }
  if (typeof rv === 'string') {
    return rv;
  }
  return null;
}

export function parseRowVersionBuffer(raw) {
  if (raw === null || raw === undefined || raw === '') {
    return null;
  }
  if (Buffer.isBuffer(raw)) {
    if (raw.length !== 8) {
      throw new AppError('Giá trị rowVersion phải đúng 8 byte.', 400, 'VALIDATION_ERROR');
    }
    return raw;
  }
  const trimmed = String(raw).trim();
  if (!trimmed) {
    return null;
  }
  if (/^0x[0-9a-fA-F]{16}$/.test(trimmed)) {
    return Buffer.from(trimmed.slice(2), 'hex');
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) {
    throw new AppError('Định dạng rowVersion (base64) không hợp lệ.', 400, 'VALIDATION_ERROR');
  }
  const buf = Buffer.from(trimmed, 'base64');
  if (buf.length !== 8) {
    throw new AppError('Giá trị rowVersion phải đúng 8 byte.', 400, 'VALIDATION_ERROR');
  }
  return buf;
}

function mapDeviceRow(row) {
  if (!row) return null;
  const cleanWarrantyDate = sanitizeDate(row.warrantyDate);
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    deviceTypeId: row.deviceTypeId,
    deviceTypeCode: row.deviceTypeCode ?? null,
    deviceTypeName: row.deviceTypeName ?? null,
    isPrinter: Boolean(row.isPrinter),
    purchaseDate: sanitizeDate(row.purchaseDate),
    warrantyDate: cleanWarrantyDate,
    warrantyStatus: cleanWarrantyDate ? row.warrantyStatus || 'none' : 'none',
    note: row.note ?? null,
    isInactive: Boolean(row.isInactive),
    rowVersion: serializeRowVersion(row.rowVersion),
    currentAssignmentId: row.currentAssignmentId ?? null,
    currentDeptId: row.currentDeptId ?? null,
    currentDeptCode: row.currentDeptCode ?? null,
    currentDeptName: row.currentDeptName ?? null,
    currentAssignmentStartDate: sanitizeDate(row.currentAssignmentStartDate),
    isUnderRepair: Boolean(row.isUnderRepair),
    usageStatus: row.usageStatus || (row.isInactive ? 'inactive' : 'in_stock'),
    hardwareSummary: row.hardwareSummary ? String(row.hardwareSummary) : '',
    hardwareCount: Number(row.hardwareCount ?? 0)
  };
}

function resolveFilterStatus(query = {}) {
  if (typeof query.isInactive === 'boolean') {
    return query.isInactive ? 'inactive' : 'active';
  }
  if (query.status === 'active' || query.status === 'inactive') {
    return query.status;
  }
  if (query.usageStatus === 'inactive') {
    return 'inactive';
  }
  return 'all';
}

/**
 * Merges duplicate `hardwareId` entries and validates that each combined quantity is 1..20.
 */
function normalizeHardwareItems(hardwareItems = []) {
  if (!Array.isArray(hardwareItems) || hardwareItems.length === 0) {
    return [];
  }
  const qtyByHwId = new Map();
  for (const item of hardwareItems) {
    const hwId = Number(item?.hardwareId);
    const qty = Number(item?.qty);
    if (!Number.isInteger(hwId) || hwId <= 0 || !Number.isInteger(qty) || qty < 1) {
      throw new AppError(
        'Danh sách mẫu linh kiện cấu hình nhanh không hợp lệ.',
        400,
        'VALIDATION_ERROR'
      );
    }
    const nextQty = (qtyByHwId.get(hwId) || 0) + qty;
    if (nextQty > 20) {
      throw new AppError(
        `Tổng số lượng cho một mẫu linh kiện (ID=${hwId}) không được vượt quá 20.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    qtyByHwId.set(hwId, nextQty);
  }
  return Array.from(qtyByHwId.entries()).map(([hardwareId, qty]) => ({ hardwareId, qty }));
}

export async function getDevicesPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const { page, limit, offset } = parsePagination(query);
  const filterStatus = resolveFilterStatus(query);

  const code = query.code ? String(query.code).trim() : null;
  const name = query.name
    ? String(query.name).trim()
    : query.search
      ? String(query.search).trim()
      : null;
  const deviceTypeId = Number.isInteger(query.deviceTypeId) ? query.deviceTypeId : null;
  const deptId = Number.isInteger(query.deptId) ? query.deptId : null;
  const usageStatus =
    query.usageStatus && query.usageStatus !== 'all' ? String(query.usageStatus).trim() : null;
  const warrantyStatus =
    query.warrantyStatus && query.warrantyStatus !== 'all'
      ? String(query.warrantyStatus).trim()
      : null;
  const startDate = query.startDate instanceof Date ? query.startDate : null;
  const endDate = query.endDate instanceof Date ? query.endDate : null;

  const result = await pool
    .request()
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .input('pFilterStatus', sqlLib.VarChar(10), filterStatus)
    .input('pCode', sqlLib.NVarChar(50), code)
    .input('pName', sqlLib.NVarChar(100), name)
    .input('pDeviceTypeId', sqlLib.Int, deviceTypeId)
    .input('pStartDate', sqlLib.Date, startDate)
    .input('pEndDate', sqlLib.Date, endDate)
    .input('pDeptId', sqlLib.Int, deptId)
    .input('pUsageStatus', sqlLib.VarChar(20), usageStatus)
    .input('pWarrantyStatus', sqlLib.VarChar(20), warrantyStatus)
    .execute('dbo.sp_Devices_GetPaged');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'countFirst' });
  return {
    items: extracted.items.map(mapDeviceRow),
    pagination: extracted.pagination
  };
}

export async function getDevicesDropdown(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const availableForAssign = query.availableForAssign ? 1 : 0;
  const includeId = Number.isInteger(query.includeId) ? query.includeId : null;

  const result = await pool
    .request()
    .input('pAvailableForAssign', sqlLib.Bit, availableForAssign)
    .input('pIncludeId', sqlLib.Int, includeId)
    .execute('dbo.sp_Devices_GetDropdown');

  return (result?.recordset || []).map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    deviceTypeId: row.deviceTypeId,
    deviceTypeCode: row.deviceTypeCode ?? null,
    deviceTypeName: row.deviceTypeName ?? null,
    isPrinter: Boolean(row.isPrinter),
    currentDeptId: row.currentDeptId ?? null,
    currentDeptName: row.currentDeptName ?? null,
    usageStatus: row.usageStatus || 'in_stock',
    warrantyStatus: row.warrantyStatus || 'none'
  }));
}

export async function getDeviceById(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Devices_GetById');

  const row = result?.recordset?.[0] || null;
  if (!row) {
    throw new AppError('Không tìm thấy thiết bị.', 404, 'NOT_FOUND');
  }
  return mapDeviceRow(row);
}

/**
 * Fetches all 5 data groups for the 360° Device Profile Modal, Mobile QR Deep-link, and 1-Click Clone.
 */
export async function getDeviceProfile360(deviceId, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pDeviceId', sqlLib.Int, deviceId)
    .execute('dbo.sp_Devices_GetProfile360');

  const recordsets = result?.recordsets || [];
  const rawDevice = recordsets[0]?.[0] || null;
  if (!rawDevice) {
    throw new AppError('Không tìm thấy thiết bị.', 404, 'NOT_FOUND');
  }

  const baseDevice = mapDeviceRow(rawDevice);
  const device = {
    ...baseDevice,
    printerProfile: rawDevice.isPrinter
      ? {
          cartridgeSupplyId: rawDevice.cartridgeSupplyId ?? null,
          cartridgeSupplyCode: rawDevice.cartridgeSupplyCode ?? null,
          cartridgeSupplyName: rawDevice.cartridgeSupplyName ?? null,
          ipAddress: rawDevice.printerIpAddress ?? null,
          connectionType: rawDevice.printerConnectionType ?? null,
          refillCountSinceNewCartridge: Number(rawDevice.refillCountSinceNewCartridge ?? 0),
          refillCountSinceNewDrum: Number(rawDevice.refillCountSinceNewDrum ?? 0),
          lastRefillDate: sanitizeDate(rawDevice.lastRefillDate),
          lastDrumReplaceDate: sanitizeDate(rawDevice.lastDrumReplaceDate),
          lastCartridgeReplaceDate: sanitizeDate(rawDevice.lastCartridgeReplaceDate),
          note: rawDevice.printerProfileNote ?? null
        }
      : null
  };

  const hardwareUnits = (recordsets[1] || []).map((row) => {
    const cleanWarranty = sanitizeDate(row.warrantyDate);
    return {
      linkId: row.linkId,
      deviceId: row.deviceId,
      id: row.hardwareUnitId ?? row.id,
      hardwareUnitId: row.hardwareUnitId ?? row.id,
      code: row.code,
      serialNumber: row.serialNumber ?? null,
      hardwareId: row.hardwareId,
      hardwareCode: row.hardwareCode ?? null,
      hardwareName: row.hardwareName ?? null,
      hardwareTypeId: row.hardwareTypeId ?? null,
      hardwareTypeCode: row.hardwareTypeCode ?? null,
      hardwareTypeName: row.hardwareTypeName ?? null,
      purchaseDate: sanitizeDate(row.purchaseDate),
      warrantyDate: cleanWarranty,
      warrantyStatus: cleanWarranty ? row.warrantyStatus || 'none' : 'none',
      note: row.note ?? null,
      unitIsInactive: Boolean(row.unitIsInactive),
      isDetached: Boolean(row.isDetached),
      attachedDate: sanitizeDate(row.attachedDate),
      detachedDate: sanitizeDate(row.detachedDate),
      isUnderRepair: Boolean(row.isUnderRepair)
    };
  });

  // Aggregate currently attached hardware models + counts for 1-Click Clone & Quick Config Edit view
  const activeHwMap = new Map();
  for (const unit of hardwareUnits) {
    if (!unit.isDetached && unit.hardwareId) {
      const existing = activeHwMap.get(unit.hardwareId);
      if (existing) {
        existing.qty += 1;
        existing.unitCodes.push(unit.code);
      } else {
        activeHwMap.set(unit.hardwareId, {
          hardwareId: unit.hardwareId,
          hardwareCode: unit.hardwareCode,
          hardwareName: unit.hardwareName,
          hardwareTypeName: unit.hardwareTypeName,
          qty: 1,
          unitCodes: [unit.code]
        });
      }
    }
  }
  const activeHardwareItems = Array.from(activeHwMap.values());

  const assignments = (recordsets[2] || []).map((row) => ({
    id: row.id,
    deviceId: row.deviceId,
    deptId: row.deptId,
    deptCode: row.deptCode ?? null,
    deptName: row.deptName ?? null,
    startDate: sanitizeDate(row.startDate),
    endDate: sanitizeDate(row.endDate),
    note: row.note ?? null,
    isInactive: Boolean(row.isInactive),
    isActive: !row.isInactive && !row.endDate,
    rowVersion: serializeRowVersion(row.rowVersion)
  }));

  const repairs = (recordsets[3] || []).map((row) => ({
    id: row.id,
    deviceId: row.deviceId,
    brokenDate: sanitizeDate(row.brokenDate),
    repairDate: sanitizeDate(row.repairDate),
    status: row.status,
    note: row.note ?? null,
    userCreateName: row.userCreateName ?? null,
    userResolveId: row.userResolveId ?? null,
    userResolveName: row.userResolveName ?? null,
    rowVersion: serializeRowVersion(row.rowVersion),
    hardwareSummary: row.hardwareSummary || 'Toàn bộ thiết bị',
    damageDescription: row.damageDescription ?? null,
    repairContent: row.repairContent ?? null,
    repairMethod: row.repairMethod ?? null,
    estimatedCost: row.estimatedCost !== null && row.estimatedCost !== undefined ? Number(row.estimatedCost) : null,
    expectedRepairHours:
      row.expectedRepairHours !== null && row.expectedRepairHours !== undefined
        ? Number(row.expectedRepairHours)
        : null,
    actualRepairHours:
      row.actualRepairHours !== null && row.actualRepairHours !== undefined
        ? Number(row.actualRepairHours)
        : null
  }));

  const printerLogs = (recordsets[4] || []).map((row) => ({
    id: row.id,
    deviceId: row.deviceId,
    deptId: row.deptId,
    deptCode: row.deptCode ?? null,
    deptName: row.deptName ?? null,
    serviceDate: sanitizeDate(row.serviceDate),
    actionType: row.actionType,
    pageCounter: row.pageCounter !== null && row.pageCounter !== undefined ? Number(row.pageCounter) : null,
    senderName: row.senderName ?? null,
    technicianId: row.technicianId ?? null,
    technicianName: row.technicianName ?? null,
    note: row.note ?? null,
    createdByAccountId: row.createdByAccountId ?? null,
    createdAt: sanitizeDate(row.createdAt),
    isCanceled: Boolean(row.isCanceled),
    canceledAt: sanitizeDate(row.canceledAt),
    cancelReason: row.cancelReason ?? null,
    suppliesSummary: row.suppliesSummary || ''
  }));

  return {
    device: {
      ...device,
      activeHardwareItems
    },
    hardwareUnits,
    activeHardwareItems,
    assignments,
    repairs,
    printerLogs
  };
}

/**
 * Executes `dbo.sp_Devices_SaveWithQuickConfig` (Create when `id === null`, Update when `id` is provided).
 */
export async function saveDeviceWithQuickConfig(
  id,
  {
    code,
    name,
    deviceTypeId,
    purchaseDate,
    warrantyDate = null,
    note = null,
    deptId = null,
    hardwareItems = [],
    rowVersion = null
  },
  options = {}
) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;
  const requestTarget = options.transaction ? new sqlLib.Request(options.transaction) : pool.request();

  const normalizedItems = normalizeHardwareItems(hardwareItems);
  const rowVersionBuf = id !== null && id !== undefined ? parseRowVersionBuffer(rowVersion) : null;

  const tvp = new sqlLib.Table('dbo.tt_HardwareItem');
  tvp.columns.add('hardwareId', sqlLib.Int, { nullable: false });
  tvp.columns.add('qty', sqlLib.Int, { nullable: false });
  for (const item of normalizedItems) {
    tvp.rows.add(item.hardwareId, item.qty);
  }

  const result = await requestTarget
    .input('pId', sqlLib.Int, id ?? null)
    .input('pCode', sqlLib.VarChar(50), code)
    .input('pName', sqlLib.NVarChar(200), name)
    .input('pDeviceTypeId', sqlLib.Int, deviceTypeId)
    .input('pPurchaseDate', sqlLib.DateTime, purchaseDate)
    .input('pWarrantyDate', sqlLib.DateTime, warrantyDate)
    .input('pNote', sqlLib.NVarChar(200), note)
    .input('pDeptId', sqlLib.Int, deptId)
    .input('pHardwareItems', tvp)
    .input('pRowVersion', sqlLib.Binary(8), rowVersionBuf)
    .execute('dbo.sp_Devices_SaveWithQuickConfig');

  const recordsets = result?.recordsets || [];
  const rawDevice = recordsets[0]?.[0] || null;
  const device = mapDeviceRow(rawDevice);

  const createdUnits = (recordsets[1] || []).map((u) => ({
    id: u.id,
    code: u.code,
    hardwareId: u.hardwareId,
    hardwareCode: u.hardwareCode,
    hardwareName: u.hardwareName,
    purchaseDate: sanitizeDate(u.purchaseDate),
    warrantyDate: sanitizeDate(u.warrantyDate)
  }));

  const warnings = (recordsets[2] || []).map((w) => ({
    id: w.id,
    warningCode: w.warningCode,
    hardwareId: w.hardwareId,
    message: w.message
  }));

  return {
    ...device,
    device,
    createdUnits,
    createdUnitsCount: createdUnits.length,
    warnings
  };
}

export async function toggleDeviceInactive(id, { rowVersion = null } = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;
  const rowVersionBuf = parseRowVersionBuffer(rowVersion);

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pRowVersion', sqlLib.Binary(8), rowVersionBuf)
    .execute('dbo.sp_Devices_ToggleInactive');

  return getDeviceById(id, options);
}

export async function deleteDevice(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Devices_Delete');

  return { id };
}

// ============================================================================
// BULK CSV IMPORT (DRY-RUN PREVIEW & TRANSACTIONAL COMMIT WITH IDEMPOTENCY-KEY)
// ============================================================================

/**
 * RFC-4180 compliant CSV parser supporting both `,` and `;` column delimiters
 * and UTF-8 BOM stripping.
 */
export function parseCsvMatrix(csvText) {
  const cleaned = String(csvText || '').replace(/^\uFEFF/, '');
  if (!cleaned.trim()) {
    return { delimiter: ',', rows: [] };
  }

  // Detect column delimiter from the first line outside quotes
  const firstLineEnd = cleaned.search(/\r?\n/);
  const headerSlice = firstLineEnd >= 0 ? cleaned.slice(0, firstLineEnd) : cleaned;
  const commaCount = (headerSlice.match(/,/g) || []).length;
  const semiCount = (headerSlice.match(/;/g) || []).length;
  const delimiter = semiCount >= 7 && commaCount < 7 ? ';' : ',';

  const rows = [];
  let currentRow = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    const nextCh = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && nextCh === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' && nextCh === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  // Filter out trailing completely blank rows
  const nonEmptyRows = rows.filter((r) => r.some((cell) => String(cell || '').trim().length > 0));
  return { delimiter, rows: nonEmptyRows };
}

function parseImportDateString(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;

  const viMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (viMatch) {
    const day = Number.parseInt(viMatch[1], 10);
    const month = Number.parseInt(viMatch[2], 10);
    const year = Number.parseInt(viMatch[3], 10);
    if (year <= 1900 || month < 1 || month > 12 || day < 1 || day > 31) return null;
    const d = new Date(Date.UTC(year, month - 1, day));
    if (
      d.getUTCFullYear() !== year ||
      d.getUTCMonth() !== month - 1 ||
      d.getUTCDate() !== day
    ) {
      return null;
    }
    return d;
  }

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number.parseInt(isoMatch[1], 10);
    const month = Number.parseInt(isoMatch[2], 10);
    const day = Number.parseInt(isoMatch[3], 10);
    if (year <= 1900 || month < 1 || month > 12 || day < 1 || day > 31) return null;
    const d = new Date(Date.UTC(year, month - 1, day));
    if (
      d.getUTCFullYear() !== year ||
      d.getUTCMonth() !== month - 1 ||
      d.getUTCDate() !== day
    ) {
      return null;
    }
    return d;
  }

  return null;
}

/**
 * Loads active catalogs & existing device codes using Stored Procedures ONLY
 * (respecting `qltb_app` EXECUTE-only database permissions).
 */
async function loadBulkImportCatalogs(pool, sqlLib) {
  const [dtRes, deptRes, hwRes, devRes] = await Promise.all([
    pool
      .request()
      .input('pOffset', sqlLib.Int, 0)
      .input('pLimit', sqlLib.Int, 1000)
      .input('pFilter', sqlLib.VarChar(10), 'active')
      .execute('dbo.sp_DeviceTypes_GetAll'),
    pool
      .request()
      .input('pOffset', sqlLib.Int, 0)
      .input('pLimit', sqlLib.Int, 1000)
      .input('pFilterStatus', sqlLib.VarChar(10), 'active')
      .execute('dbo.sp_Departments_GetPaged'),
    pool
      .request()
      .input('pOffset', sqlLib.Int, 0)
      .input('pLimit', sqlLib.Int, 5000)
      .input('pFilter', sqlLib.VarChar(10), 'active')
      .execute('dbo.sp_Hardwares_GetAll'),
    pool
      .request()
      .input('pOffset', sqlLib.Int, 0)
      .input('pLimit', sqlLib.Int, 100000)
      .input('pFilterStatus', sqlLib.VarChar(10), 'all')
      .execute('dbo.sp_Devices_GetPaged')
  ]);

  const dtRows = dtRes?.recordsets?.[1] || [];
  const deptRows = deptRes?.recordsets?.[1] || [];
  const hwRows = hwRes?.recordsets?.[1] || [];
  const devRows = devRes?.recordsets?.[1] || [];

  const deviceTypesByCode = new Map();
  for (const dt of dtRows) {
    if (dt.code && !dt.isInactive) {
      deviceTypesByCode.set(String(dt.code).trim().toUpperCase(), {
        id: dt.id,
        code: String(dt.code).trim(),
        name: dt.name,
        isPrinter: Boolean(dt.isPrinter)
      });
    }
  }

  const departmentsByCode = new Map();
  for (const dp of deptRows) {
    if (dp.code && !dp.isInactive) {
      departmentsByCode.set(String(dp.code).trim().toUpperCase(), {
        id: dp.id,
        code: String(dp.code).trim(),
        name: dp.name
      });
    }
  }

  const hardwaresByCode = new Map();
  for (const hw of hwRows) {
    if (hw.code && !hw.isInactive) {
      hardwaresByCode.set(String(hw.code).trim().toUpperCase(), {
        id: hw.id,
        code: String(hw.code).trim(),
        name: hw.name
      });
    }
  }

  const existingDeviceCodes = new Set();
  for (const d of devRows) {
    if (d.code) {
      existingDeviceCodes.add(String(d.code).trim().toUpperCase());
    }
  }

  return {
    deviceTypesByCode,
    departmentsByCode,
    hardwaresByCode,
    existingDeviceCodes
  };
}

function parseHardwareSpecString(rawSpec, hardwaresByCode) {
  const trimmed = String(rawSpec ?? '').trim();
  if (!trimmed) {
    return { items: [], errors: [] };
  }

  const segments = trimmed
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  const qtyByHwId = new Map();
  const metaByHwId = new Map();
  const errors = [];

  for (const seg of segments) {
    const parts = seg.split(':');
    if (parts.length !== 2) {
      errors.push(
        `Cấu hình "${seg}" sai cú pháp <HardwareCode>:<Qty> (ví dụ: CPU-I3:1;RAM-8G:2).`
      );
      continue;
    }
    const hwCodeRaw = parts[0].trim();
    const qtyRaw = parts[1].trim();
    const hw = hardwaresByCode.get(hwCodeRaw.toUpperCase());
    if (!hw) {
      errors.push(`Mã mẫu linh kiện "${hwCodeRaw}" không tồn tại hoặc đang tạm ngưng.`);
      continue;
    }
    const qty = Number(qtyRaw);
    if (!/^\d+$/.test(qtyRaw) || !Number.isInteger(qty) || qty < 1 || qty > 20) {
      errors.push(`Số lượng linh kiện "${hwCodeRaw}:${qtyRaw}" phải là số nguyên từ 1 đến 20.`);
      continue;
    }
    const nextQty = (qtyByHwId.get(hw.id) || 0) + qty;
    if (nextQty > 20) {
      errors.push(`Tổng số lượng của mẫu linh kiện "${hw.code}" vượt quá 20.`);
      continue;
    }
    qtyByHwId.set(hw.id, nextQty);
    metaByHwId.set(hw.id, hw);
  }

  const items = Array.from(qtyByHwId.entries()).map(([hardwareId, qty]) => {
    const hw = metaByHwId.get(hardwareId);
    return {
      hardwareId,
      hardwareCode: hw.code,
      hardwareName: hw.name,
      qty
    };
  });

  return { items, errors };
}

/**
 * Dry-run CSV validation for up to 500 device rows (`POST /api/v1/itam/devices/import/preview`).
 */
export async function previewDevicesCsvImport(csvText, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const { rows: matrix } = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    throw new AppError(
      'File CSV phải có dòng tiêu đề 8 cột và ít nhất 1 dòng dữ liệu thiết bị.',
      400,
      'VALIDATION_ERROR'
    );
  }

  const headerRow = matrix[0].map((col) => String(col || '').trim());
  const normalizedHeaders = headerRow.map((h) => h.toLowerCase());
  const expectedLower = BULK_IMPORT_COLUMNS.map((c) => c.toLowerCase());

  const colIndexMap = {};
  for (let idx = 0; idx < expectedLower.length; idx += 1) {
    const colName = BULK_IMPORT_COLUMNS[idx];
    const foundIdx = normalizedHeaders.indexOf(expectedLower[idx]);
    if (foundIdx === -1) {
      throw new AppError(
        `Thiếu cột bắt buộc "${colName}" trên dòng tiêu đề CSV. Mẫu chuẩn 8 cột: ${BULK_IMPORT_COLUMNS.join(',')}`,
        400,
        'VALIDATION_ERROR'
      );
    }
    colIndexMap[colName] = foundIdx;
  }

  const dataMatrix = matrix.slice(1);
  if (dataMatrix.length > 500) {
    throw new AppError(
      `Mỗi lần chỉ được kiểm tra và nhập tối đa 500 dòng thiết bị (file hiện tại có ${dataMatrix.length} dòng).`,
      400,
      'VALIDATION_ERROR'
    );
  }

  const catalogs = await loadBulkImportCatalogs(pool, sqlLib);
  const seenCodesInCsv = new Map();

  const validRows = [];
  const errorRows = [];
  const allRows = [];

  for (let i = 0; i < dataMatrix.length; i += 1) {
    const rowNumber = i + 2; // Line 1 is header
    const cells = dataMatrix[i];

    const raw = {
      code: String(cells[colIndexMap.code] ?? '').trim(),
      name: String(cells[colIndexMap.name] ?? '').trim(),
      deviceTypeCode: String(cells[colIndexMap.deviceTypeCode] ?? '').trim(),
      purchaseDate: String(cells[colIndexMap.purchaseDate] ?? '').trim(),
      warrantyDate: String(cells[colIndexMap.warrantyDate] ?? '').trim(),
      deptCode: String(cells[colIndexMap.deptCode] ?? '').trim(),
      hardwareSpec: String(cells[colIndexMap.hardwareSpec] ?? '').trim(),
      note: String(cells[colIndexMap.note] ?? '').trim()
    };

    const fieldErrors = {};
    const errors = [];
    const addFieldError = (field, msg) => {
      if (!fieldErrors[field]) {
        fieldErrors[field] = msg;
      }
      errors.push(msg);
    };

    // 1. Validate `code`
    if (!raw.code) {
      addFieldError('code', 'Cột code: Mã thiết bị không được để trống.');
    } else if (raw.code.length > 50) {
      addFieldError('code', 'Cột code: Mã thiết bị tối đa 50 ký tự.');
    } else {
      const upperCode = raw.code.toUpperCase();
      if (seenCodesInCsv.has(upperCode)) {
        addFieldError(
          'code',
          `Cột code: Mã thiết bị "${raw.code}" bị trùng với dòng ${seenCodesInCsv.get(upperCode)} trong file CSV.`
        );
      } else {
        seenCodesInCsv.set(upperCode, rowNumber);
        if (catalogs.existingDeviceCodes.has(upperCode)) {
          addFieldError('code', `Cột code: Mã thiết bị "${raw.code}" đã tồn tại trong CSDL.`);
        }
      }
    }

    // 2. Validate `name`
    if (!raw.name) {
      addFieldError('name', 'Cột name: Tên thiết bị không được để trống.');
    } else if (raw.name.length > 200) {
      addFieldError('name', 'Cột name: Tên thiết bị tối đa 200 ký tự.');
    }

    // 3. Validate `deviceTypeCode`
    let matchedDeviceType = null;
    if (!raw.deviceTypeCode) {
      addFieldError('deviceTypeCode', 'Cột deviceTypeCode: Mã loại thiết bị không được để trống.');
    } else {
      matchedDeviceType = catalogs.deviceTypesByCode.get(raw.deviceTypeCode.toUpperCase()) || null;
      if (!matchedDeviceType) {
        addFieldError(
          'deviceTypeCode',
          `Cột deviceTypeCode: Mã loại thiết bị "${raw.deviceTypeCode}" không tồn tại hoặc đang tạm ngưng.`
        );
      }
    }

    // 4. Validate `purchaseDate`
    let parsedPurchaseDate = null;
    if (!raw.purchaseDate) {
      addFieldError('purchaseDate', 'Cột purchaseDate: Ngày mua không được để trống.');
    } else {
      parsedPurchaseDate = parseImportDateString(raw.purchaseDate);
      if (!parsedPurchaseDate) {
        addFieldError(
          'purchaseDate',
          `Cột purchaseDate: Ngày mua "${raw.purchaseDate}" phải có định dạng dd/MM/yyyy hoặc yyyy-MM-dd.`
        );
      }
    }

    // 5. Validate `warrantyDate`
    let parsedWarrantyDate = null;
    if (raw.warrantyDate) {
      parsedWarrantyDate = parseImportDateString(raw.warrantyDate);
      if (!parsedWarrantyDate) {
        addFieldError(
          'warrantyDate',
          `Cột warrantyDate: Hạn bảo hành "${raw.warrantyDate}" phải có định dạng dd/MM/yyyy hoặc yyyy-MM-dd.`
        );
      } else if (
        parsedPurchaseDate &&
        parsedWarrantyDate.getTime() < parsedPurchaseDate.getTime()
      ) {
        addFieldError('warrantyDate', 'Cột warrantyDate: Hạn bảo hành không được nhỏ hơn ngày mua.');
      }
    }

    // 6. Validate `deptCode`
    let matchedDept = null;
    if (raw.deptCode) {
      matchedDept = catalogs.departmentsByCode.get(raw.deptCode.toUpperCase()) || null;
      if (!matchedDept) {
        addFieldError(
          'deptCode',
          `Cột deptCode: Mã Khoa/Phòng "${raw.deptCode}" không tồn tại hoặc đang tạm ngưng.`
        );
      }
    }

    // 7. Validate `hardwareSpec`
    const hwParsed = parseHardwareSpecString(raw.hardwareSpec, catalogs.hardwaresByCode);
    if (hwParsed.errors.length > 0) {
      for (const hwErr of hwParsed.errors) {
        addFieldError('hardwareSpec', `Cột hardwareSpec: ${hwErr}`);
      }
    }

    // 8. Validate `note`
    if (raw.note && raw.note.length > 200) {
      addFieldError('note', 'Cột note: Ghi chú tối đa 200 ký tự.');
    }

    if (errors.length === 0) {
      const validEntry = {
        rowNumber,
        isValid: true,
        code: raw.code,
        name: raw.name,
        deviceTypeId: matchedDeviceType.id,
        deviceTypeCode: matchedDeviceType.code,
        deviceTypeName: matchedDeviceType.name,
        purchaseDate: toIsoDateOnly(parsedPurchaseDate),
        warrantyDate: toIsoDateOnly(parsedWarrantyDate),
        deptId: matchedDept ? matchedDept.id : null,
        deptCode: matchedDept ? matchedDept.code : null,
        deptName: matchedDept ? matchedDept.name : null,
        hardwareSpec: raw.hardwareSpec || null,
        hardwareItems: hwParsed.items,
        note: raw.note || null,
        fieldErrors: {},
        errors: []
      };
      validRows.push(validEntry);
      allRows.push(validEntry);
    } else {
      const errorEntry = {
        rowNumber,
        isValid: false,
        raw,
        fieldErrors,
        errors
      };
      errorRows.push(errorEntry);
      allRows.push({
        rowNumber,
        isValid: false,
        ...raw,
        raw,
        fieldErrors,
        errors
      });
    }
  }

  return {
    totalRows: dataMatrix.length,
    validCount: validRows.length,
    errorCount: errorRows.length,
    validRows,
    errorRows,
    rows: allRows
  };
}

/**
 * Commits a batch of up to 500 validated device rows inside 1 SQL Server Transaction
 * with mandatory `Idempotency-Key` protection (`POST /api/v1/itam/devices/import/commit`).
 */
export async function commitDevicesCsvImport(rows = [], idempotencyKey, options = {}) {
  const cleanIdemKey = String(idempotencyKey ?? '').trim();
  if (!cleanIdemKey) {
    throw new AppError(
      'Thiếu Header bắt buộc Idempotency-Key để chống gửi đúp khi nhập hàng loạt.',
      400,
      'VALIDATION_ERROR'
    );
  }

  cleanupExpiredIdempotencyKeys();
  const cached = importCommitIdempotencyCache.get(cleanIdemKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      ...cached.result,
      idempotentReplay: true
    };
  }

  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;
  const catalogs = await loadBulkImportCatalogs(pool, sqlLib);

  // Resolve and pre-validate every row before opening the SQL Transaction
  const preparedRows = [];
  const seenBatchCodes = new Set();

  for (let idx = 0; idx < rows.length; idx += 1) {
    const r = rows[idx];
    const upperCode = r.code.toUpperCase();
    if (seenBatchCodes.has(upperCode)) {
      throw new AppError(
        `Dòng ${idx + 1}: Mã thiết bị "${r.code}" bị trùng lặp trong lô nhập.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    seenBatchCodes.add(upperCode);

    if (catalogs.existingDeviceCodes.has(upperCode)) {
      throw new AppError(
        `Dòng ${idx + 1}: Mã thiết bị "${r.code}" đã tồn tại trên hệ thống.`,
        409,
        'BUSINESS_RULE_VIOLATION'
      );
    }

    let deviceTypeId = Number.isInteger(r.deviceTypeId) ? r.deviceTypeId : null;
    if (!deviceTypeId && r.deviceTypeCode) {
      const dt = catalogs.deviceTypesByCode.get(String(r.deviceTypeCode).trim().toUpperCase());
      if (dt) deviceTypeId = dt.id;
    }
    if (!deviceTypeId) {
      throw new AppError(
        `Dòng ${idx + 1}: Loại thiết bị không hợp lệ cho mã máy "${r.code}".`,
        400,
        'VALIDATION_ERROR'
      );
    }

    let deptId = Number.isInteger(r.deptId) ? r.deptId : null;
    if (!deptId && r.deptCode) {
      const dp = catalogs.departmentsByCode.get(String(r.deptCode).trim().toUpperCase());
      if (!dp) {
        throw new AppError(
          `Dòng ${idx + 1}: Mã Khoa/Phòng "${r.deptCode}" không hợp lệ.`,
          400,
          'VALIDATION_ERROR'
        );
      }
      deptId = dp.id;
    }

    let hardwareItems = Array.isArray(r.hardwareItems) ? r.hardwareItems : [];
    if (hardwareItems.length === 0 && r.hardwareSpec) {
      const parsedHw = parseHardwareSpecString(r.hardwareSpec, catalogs.hardwaresByCode);
      if (parsedHw.errors.length > 0) {
        throw new AppError(
          `Dòng ${idx + 1}: ${parsedHw.errors.join(' ')}`,
          400,
          'VALIDATION_ERROR'
        );
      }
      hardwareItems = parsedHw.items;
    }

    if (
      r.warrantyDate instanceof Date &&
      r.purchaseDate instanceof Date &&
      r.warrantyDate.getTime() < r.purchaseDate.getTime()
    ) {
      throw new AppError(
        `Dòng ${idx + 1}: Hạn bảo hành không được nhỏ hơn ngày mua.`,
        400,
        'VALIDATION_ERROR'
      );
    }

    preparedRows.push({
      code: r.code,
      name: r.name,
      deviceTypeId,
      purchaseDate: r.purchaseDate,
      warrantyDate: r.warrantyDate || null,
      deptId,
      hardwareItems,
      note: r.note || null
    });
  }

  // Execute all rows inside 1 atomic SQL Server Transaction
  const transaction = new sqlLib.Transaction(pool);
  await transaction.begin();

  const importedDevices = [];
  let totalCreatedHardwareUnits = 0;

  try {
    for (const item of preparedRows) {
      const saved = await saveDeviceWithQuickConfig(null, item, {
        pool,
        sql: sqlLib,
        transaction
      });
      importedDevices.push({
        id: saved.id,
        code: saved.code,
        name: saved.name,
        deviceTypeId: saved.deviceTypeId,
        currentDeptId: saved.currentDeptId,
        createdUnitsCount: saved.createdUnitsCount
      });
      totalCreatedHardwareUnits += saved.createdUnitsCount;
    }

    await transaction.commit();
  } catch (err) {
    try {
      await transaction.rollback();
    } catch {
      // Ignore rollback secondary error if SQL Server already aborted the transaction
    }
    throw err;
  }

  const finalResult = {
    importedCount: importedDevices.length,
    totalCreatedHardwareUnits,
    importedDevices,
    idempotentReplay: false
  };

  importCommitIdempotencyCache.set(cleanIdemKey, {
    expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
    result: finalResult
  });

  return finalResult;
}

export default {
  BULK_IMPORT_COLUMNS,
  BULK_IMPORT_SAMPLE_ROWS,
  clearImportIdempotencyCache,
  serializeRowVersion,
  parseRowVersionBuffer,
  getDevicesPaged,
  getDevicesDropdown,
  getDeviceById,
  getDeviceProfile360,
  saveDeviceWithQuickConfig,
  toggleDeviceInactive,
  deleteDevice,
  parseCsvMatrix,
  previewDevicesCsvImport,
  commitDevicesCsvImport
};
