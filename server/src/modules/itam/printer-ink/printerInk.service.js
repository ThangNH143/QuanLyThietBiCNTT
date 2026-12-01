/**
 * server/src/modules/itam/printer-ink/printerInk.service.js
 * ITAM Printer, Ink Stock Receipts & Service Logs Service (`/api/v1/itam/printer-ink/*`).
 * Implements:
 *  - Printers list (DeviceTypes.isPrinter = 1) & Profile upsert
 *  - Supplies catalog (strictly NO direct stockQuantity overwrite)
 *  - Stock Receipts with mandatory `Idempotency-Key` (5-min TTL), unique active `receiptCode`,
 *    immutable `PrinterStockMovements` ledger & admin-only soft cancel
 *  - Service Logs (1-click Refill / Replace Drum / Replace Cartridge) with mandatory `Idempotency-Key`,
 *    soft stock deduction allowing negative stock, counter recalculation & soft cancel refund
 * Reference: docs/API-CONTRACTS.md Section 3.6 & db/sql/procedures/08_printer_ink.sql.
 */

import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';
import AppError from '../../../shared/AppError.js';
import { extractPagedRecordsets, parsePagination } from '../../../shared/pagination.js';

const IDEMPOTENCY_TTL_MS = 5 * 60 * 1000; // 5 minutes per API-CONTRACTS.md 1.4
/** @type {Map<string, { expiresAt: number, result: any }>} */
const idempotencyCache = new Map();

function cleanupExpiredIdempotency() {
  const now = Date.now();
  for (const [k, entry] of idempotencyCache.entries()) {
    if (entry.expiresAt <= now) {
      idempotencyCache.delete(k);
    }
  }
}

export function clearPrinterInkIdempotencyCache() {
  idempotencyCache.clear();
}

function assertIdempotencyKey(rawKey, scope, accountId) {
  const cleanKey = String(rawKey ?? '').trim();
  if (!cleanKey) {
    throw new AppError(
      'Thiếu Header bắt buộc Idempotency-Key để chống bấm đúp khi ghi biến động kho mực.',
      400,
      'VALIDATION_ERROR'
    );
  }
  if (cleanKey.length > 128) {
    throw new AppError('Header Idempotency-Key tối đa 128 ký tự.', 400, 'VALIDATION_ERROR');
  }
  return `${scope}:${accountId || 0}:${cleanKey}`;
}

function sanitizeDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() <= 1900) {
    return null;
  }
  return d.toISOString();
}

function toSqlDate(isoDateStr) {
  if (!isoDateStr) return null;
  return new Date(`${isoDateStr}T00:00:00Z`);
}

function buildSupplyQtyTvp(sqlLib, items = []) {
  const tvp = new sqlLib.Table('dbo.tt_SupplyQty');
  tvp.columns.add('supplyId', sqlLib.Int, { nullable: false });
  tvp.columns.add('quantity', sqlLib.Int, { nullable: false });
  tvp.columns.add('note', sqlLib.NVarChar(200), { nullable: true });

  for (const item of items) {
    tvp.rows.add(item.supplyId, item.quantity, item.note ?? null);
  }
  return tvp;
}

// ============================================================================
// 1. PRINTERS & PROFILES
// ============================================================================

export async function getPrintersPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;
  const { page, limit, offset } = parsePagination(query);

  const result = await pool
    .request()
    .input('pSearch', sqlLib.NVarChar(100), query.search || null)
    .input('pDeptId', sqlLib.Int, query.deptId ?? null)
    .input('pWarningType', sqlLib.VarChar(30), query.warningType ?? null)
    .input('pIncludeInactive', sqlLib.Bit, query.includeInactive ? 1 : 0)
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .execute('dbo.sp_Printers_GetPaged');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'dataFirst' });
  const items = extracted.items.map((row) => ({
    deviceId: row.deviceId,
    deviceCode: row.deviceCode,
    deviceName: row.deviceName,
    deviceTypeId: row.deviceTypeId,
    deviceTypeCode: row.deviceTypeCode,
    deviceTypeName: row.deviceTypeName,
    deptId: row.deptId ?? null,
    deptCode: row.deptCode ?? null,
    deptName: row.deptName ?? null,
    usageStatus: row.usageStatus,
    warrantyDate: sanitizeDate(row.warrantyDate),
    warrantyStatus: row.warrantyStatus || 'none',
    isInactive: Boolean(row.isInactive),
    cartridgeSupplyId: row.cartridgeSupplyId ?? null,
    cartridgeSupplyCode: row.cartridgeSupplyCode ?? null,
    cartridgeSupplyName: row.cartridgeSupplyName ?? null,
    cartridgeStockQuantity:
      row.cartridgeStockQuantity !== null && row.cartridgeStockQuantity !== undefined
        ? Number(row.cartridgeStockQuantity)
        : null,
    ipAddress: row.ipAddress ?? null,
    connectionType: row.connectionType || 'LAN',
    refillCountSinceNewCartridge: Number(row.refillCountSinceNewCartridge ?? 0),
    refillCountSinceNewDrum: Number(row.refillCountSinceNewDrum ?? 0),
    drumThreshold: Number(row.drumThreshold ?? 3),
    cartridgeThreshold: Number(row.cartridgeThreshold ?? 5),
    lastRefillDate: sanitizeDate(row.lastRefillDate),
    lastDrumReplaceDate: sanitizeDate(row.lastDrumReplaceDate),
    lastCartridgeReplaceDate: sanitizeDate(row.lastCartridgeReplaceDate),
    profileNote: row.profileNote ?? null,
    profileUpdatedAt: sanitizeDate(row.profileUpdatedAt),
    warningType: row.warningType || 'normal',
    latestPageCounter:
      row.latestPageCounter !== null && row.latestPageCounter !== undefined
        ? Number(row.latestPageCounter)
        : null,
    totalRefills: Number(row.totalRefills ?? 0),
    totalServices: Number(row.totalServices ?? 0)
  }));

  return { items, pagination: extracted.pagination };
}

export async function upsertPrinterProfile(deviceId, data, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pDeviceId', sqlLib.Int, deviceId)
    .input('pCartridgeSupplyId', sqlLib.Int, data.cartridgeSupplyId ?? null)
    .input('pIpAddress', sqlLib.VarChar(45), data.ipAddress ?? null)
    .input('pConnectionType', sqlLib.VarChar(20), data.connectionType || 'LAN')
    .input('pNote', sqlLib.NVarChar(200), data.note ?? null)
    .execute('dbo.sp_Printers_UpsertProfile');

  const row = result?.recordset?.[0];
  if (!row) {
    throw new AppError('Không thể cập nhật hồ sơ máy in.', 500, 'INTERNAL_ERROR');
  }
  return {
    deviceId: row.deviceId,
    deviceCode: row.deviceCode,
    deviceName: row.deviceName,
    cartridgeSupplyId: row.cartridgeSupplyId ?? null,
    cartridgeSupplyCode: row.cartridgeSupplyCode ?? null,
    cartridgeSupplyName: row.cartridgeSupplyName ?? null,
    ipAddress: row.ipAddress ?? null,
    connectionType: row.connectionType || 'LAN',
    refillCountSinceNewCartridge: Number(row.refillCountSinceNewCartridge ?? 0),
    refillCountSinceNewDrum: Number(row.refillCountSinceNewDrum ?? 0),
    lastRefillDate: sanitizeDate(row.lastRefillDate),
    lastDrumReplaceDate: sanitizeDate(row.lastDrumReplaceDate),
    lastCartridgeReplaceDate: sanitizeDate(row.lastCartridgeReplaceDate),
    note: row.note ?? null,
    updatedAt: sanitizeDate(row.updatedAt)
  };
}

// ============================================================================
// 2. PRINTER SUPPLIES CATALOG
// ============================================================================

function mapSupplyRow(row) {
  const stockQty = Number(row.stockQuantity ?? 0);
  const minThreshold = Number(row.minStockThreshold ?? 2);
  const stockStatus =
    row.stockStatus ||
    (stockQty < 0 ? 'negative_stock' : stockQty <= minThreshold ? 'low_stock' : 'normal');

  return {
    id: row.id,
    code: row.code,
    name: row.name,
    supplyType: row.supplyType,
    unit: row.unit,
    compatibleModels: row.compatibleModels ?? null,
    stockQuantity: stockQty,
    minStockThreshold: minThreshold,
    stockStatus,
    note: row.note ?? null,
    isInactive: Boolean(row.isInactive),
    createdAt: sanitizeDate(row.createdAt)
  };
}

export async function getSuppliesPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;
  const { page, limit, offset } = parsePagination(query);

  const result = await pool
    .request()
    .input('pSearch', sqlLib.NVarChar(100), query.search || null)
    .input('pSupplyType', sqlLib.VarChar(30), query.supplyType ?? null)
    .input('pStockStatus', sqlLib.VarChar(20), query.stockStatus ?? null)
    .input(
      'pIsInactive',
      sqlLib.Bit,
      query.isInactive === undefined ? null : query.isInactive ? 1 : 0
    )
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .execute('dbo.sp_PrinterSupplies_GetPaged');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'dataFirst' });
  return {
    items: extracted.items.map(mapSupplyRow),
    pagination: extracted.pagination
  };
}

export async function getSuppliesDropdown(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pSupplyType', sqlLib.VarChar(30), query.supplyType ?? null)
    .input('pIncludeId', sqlLib.Int, query.includeId ?? null)
    .execute('dbo.sp_PrinterSupplies_GetDropdown');

  return (result?.recordset || []).map(mapSupplyRow);
}

export async function createSupply(data, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pCode', sqlLib.VarChar(30), data.code)
    .input('pName', sqlLib.NVarChar(200), data.name)
    .input('pSupplyType', sqlLib.VarChar(30), data.supplyType)
    .input('pUnit', sqlLib.NVarChar(30), data.unit || 'Cái')
    .input('pCompatibleModels', sqlLib.NVarChar(300), data.compatibleModels ?? null)
    .input('pMinStockThreshold', sqlLib.Int, data.minStockThreshold ?? 2)
    .input('pNote', sqlLib.NVarChar(200), data.note ?? null)
    .execute('dbo.sp_PrinterSupplies_Create');

  const row = result?.recordset?.[0];
  if (!row) {
    throw new AppError('Không thể tạo vật tư máy in mới.', 500, 'INTERNAL_ERROR');
  }
  return mapSupplyRow(row);
}

export async function updateSupply(id, data, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pCode', sqlLib.VarChar(30), data.code)
    .input('pName', sqlLib.NVarChar(200), data.name)
    .input('pSupplyType', sqlLib.VarChar(30), data.supplyType)
    .input('pUnit', sqlLib.NVarChar(30), data.unit || 'Cái')
    .input('pCompatibleModels', sqlLib.NVarChar(300), data.compatibleModels ?? null)
    .input('pMinStockThreshold', sqlLib.Int, data.minStockThreshold ?? 2)
    .input('pNote', sqlLib.NVarChar(200), data.note ?? null)
    .execute('dbo.sp_PrinterSupplies_Update');

  const row = result?.recordset?.[0];
  if (!row) {
    throw new AppError('Không tìm thấy vật tư máy in.', 404, 'NOT_FOUND');
  }
  return mapSupplyRow(row);
}

export async function toggleSupplyStatus(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_PrinterSupplies_ToggleStatus');

  const row = result?.recordset?.[0];
  if (!row) {
    throw new AppError('Không tìm thấy vật tư máy in.', 404, 'NOT_FOUND');
  }
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    isInactive: Boolean(row.isInactive),
    stockQuantity: Number(row.stockQuantity ?? 0)
  };
}

// ============================================================================
// 3. STOCK RECEIPTS & LEDGER MOVEMENTS
// ============================================================================

function mapReceiptHeader(row) {
  return {
    id: row.id,
    receiptCode: row.receiptCode,
    receiptDate: sanitizeDate(row.receiptDate),
    supplierOrSource: row.supplierOrSource ?? null,
    note: row.note ?? null,
    createdByAccountId: row.createdByAccountId,
    createdByUsername: row.createdByUsername ?? null,
    createdByFullName: row.createdByFullName ?? null,
    createdAt: sanitizeDate(row.createdAt),
    isCanceled: Boolean(row.isCanceled),
    canceledAt: sanitizeDate(row.canceledAt),
    canceledByAccountId: row.canceledByAccountId ?? null,
    canceledByUsername: row.canceledByUsername ?? null,
    cancelReason: row.cancelReason ?? null,
    itemsCount: row.itemsCount !== undefined ? Number(row.itemsCount) : undefined,
    totalQuantity: row.totalQuantity !== undefined ? Number(row.totalQuantity) : undefined,
    itemsSummary: row.itemsSummary ?? undefined
  };
}

export async function getReceiptsPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;
  const { page, limit, offset } = parsePagination(query);

  const result = await pool
    .request()
    .input('pSearch', sqlLib.NVarChar(100), query.search || null)
    .input('pStartDate', sqlLib.Date, toSqlDate(query.startDate))
    .input('pEndDate', sqlLib.Date, toSqlDate(query.endDate))
    .input('pIncludeCanceled', sqlLib.Bit, query.includeCanceled === false ? 0 : 1)
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .execute('dbo.sp_PrinterStockReceipts_GetPaged');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'dataFirst' });
  return {
    items: extracted.items.map(mapReceiptHeader),
    pagination: extracted.pagination
  };
}

export async function getReceiptById(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_PrinterStockReceipts_GetById');

  const header = result?.recordsets?.[0]?.[0];
  if (!header) {
    throw new AppError('Không tìm thấy phiếu nhập kho vật tư mực.', 404, 'NOT_FOUND');
  }
  const items = (result?.recordsets?.[1] || []).map((i) => ({
    id: i.id,
    receiptId: i.receiptId,
    supplyId: i.supplyId,
    supplyCode: i.supplyCode,
    supplyName: i.supplyName,
    supplyType: i.supplyType,
    unit: i.unit,
    quantity: Number(i.quantity),
    note: i.note ?? null
  }));

  return {
    ...mapReceiptHeader(header),
    itemsCount: items.length,
    totalQuantity: items.reduce((sum, x) => sum + x.quantity, 0),
    items
  };
}

export async function createStockReceipt(data, accountId, idempotencyKey, options = {}) {
  const cacheKey = assertIdempotencyKey(idempotencyKey, 'receipt', accountId);
  cleanupExpiredIdempotency();
  const cached = idempotencyCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      ...cached.result,
      idempotentReplay: true
    };
  }

  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;
  const tvp = buildSupplyQtyTvp(sqlLib, data.items);

  const result = await pool
    .request()
    .input('pReceiptCode', sqlLib.VarChar(50), data.receiptCode)
    .input('pReceiptDate', sqlLib.DateTime, data.receiptDate)
    .input('pSupplierOrSource', sqlLib.NVarChar(200), data.supplierOrSource ?? null)
    .input('pNote', sqlLib.NVarChar(300), data.note ?? null)
    .input('pCreatedByAccountId', sqlLib.Int, accountId)
    .input('pItems', tvp)
    .execute('dbo.sp_PrinterStockReceipts_Create');

  const header = result?.recordsets?.[0]?.[0];
  if (!header) {
    throw new AppError('Không thể tạo phiếu nhập kho mới.', 500, 'INTERNAL_ERROR');
  }
  const items = (result?.recordsets?.[1] || []).map((i) => ({
    id: i.id,
    receiptId: i.receiptId,
    supplyId: i.supplyId,
    supplyCode: i.supplyCode,
    supplyName: i.supplyName,
    supplyType: i.supplyType,
    unit: i.unit,
    quantity: Number(i.quantity),
    note: i.note ?? null
  }));

  const created = {
    ...mapReceiptHeader(header),
    itemsCount: items.length,
    totalQuantity: items.reduce((sum, x) => sum + x.quantity, 0),
    items,
    idempotentReplay: false
  };

  idempotencyCache.set(cacheKey, {
    expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
    result: created
  });

  return created;
}

export async function cancelStockReceipt(id, reason, accountId, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pCanceledByAccountId', sqlLib.Int, accountId)
    .input('pCancelReason', sqlLib.NVarChar(300), reason)
    .execute('dbo.sp_PrinterStockReceipts_Cancel');

  const header = result?.recordsets?.[0]?.[0];
  if (!header) {
    throw new AppError('Không tìm thấy phiếu nhập kho.', 404, 'NOT_FOUND');
  }
  const items = (result?.recordsets?.[1] || []).map((i) => ({
    id: i.id,
    receiptId: i.receiptId,
    supplyId: i.supplyId,
    supplyCode: i.supplyCode,
    supplyName: i.supplyName,
    supplyType: i.supplyType,
    unit: i.unit,
    quantity: Number(i.quantity),
    note: i.note ?? null
  }));

  return {
    ...mapReceiptHeader(header),
    itemsCount: items.length,
    totalQuantity: items.reduce((sum, x) => sum + x.quantity, 0),
    items
  };
}

export async function getStockMovementsPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;
  const { page, limit, offset } = parsePagination(query);

  const result = await pool
    .request()
    .input('pSupplyId', sqlLib.Int, query.supplyId ?? null)
    .input('pMovementType', sqlLib.VarChar(30), query.movementType ?? null)
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .execute('dbo.sp_PrinterStockMovements_GetPaged');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'dataFirst' });
  const items = extracted.items.map((row) => ({
    id: Number(row.id),
    supplyId: row.supplyId,
    supplyCode: row.supplyCode,
    supplyName: row.supplyName,
    unit: row.unit,
    movementType: row.movementType,
    quantityDelta: Number(row.quantityDelta),
    refType: row.refType,
    refId: row.refId ?? null,
    note: row.note ?? null,
    createdByAccountId: row.createdByAccountId,
    createdByUsername: row.createdByUsername ?? null,
    createdAt: sanitizeDate(row.createdAt)
  }));
  return { items, pagination: extracted.pagination };
}

// ============================================================================
// 4. PRINTER SERVICE LOGS & STATS
// ============================================================================

function mapServiceLogRow(row) {
  return {
    id: row.id,
    deviceId: row.deviceId,
    deviceCode: row.deviceCode,
    deviceName: row.deviceName,
    deptId: row.deptId,
    deptCode: row.deptCode ?? null,
    deptName: row.deptName ?? null,
    serviceDate: sanitizeDate(row.serviceDate),
    actionType: row.actionType,
    pageCounter:
      row.pageCounter !== null && row.pageCounter !== undefined ? Number(row.pageCounter) : null,
    senderName: row.senderName ?? null,
    technicianId: row.technicianId ?? null,
    technicianName: row.technicianName ?? null,
    note: row.note ?? null,
    createdByAccountId: row.createdByAccountId,
    createdByUsername: row.createdByUsername ?? null,
    createdAt: sanitizeDate(row.createdAt),
    isCanceled: Boolean(row.isCanceled),
    canceledAt: sanitizeDate(row.canceledAt),
    canceledByAccountId: row.canceledByAccountId ?? null,
    canceledByUsername: row.canceledByUsername ?? null,
    cancelReason: row.cancelReason ?? null,
    totalSupplyQty: row.totalSupplyQty !== undefined ? Number(row.totalSupplyQty) : undefined,
    itemsSummary: row.itemsSummary ?? undefined,
    refillCountSinceNewCartridge:
      row.refillCountSinceNewCartridge !== undefined && row.refillCountSinceNewCartridge !== null
        ? Number(row.refillCountSinceNewCartridge)
        : undefined,
    refillCountSinceNewDrum:
      row.refillCountSinceNewDrum !== undefined && row.refillCountSinceNewDrum !== null
        ? Number(row.refillCountSinceNewDrum)
        : undefined
  };
}

export async function getServiceLogsPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;
  const { page, limit, offset } = parsePagination(query);

  const result = await pool
    .request()
    .input('pSearch', sqlLib.NVarChar(100), query.search || null)
    .input('pDeviceId', sqlLib.Int, query.deviceId ?? null)
    .input('pDeptId', sqlLib.Int, query.deptId ?? null)
    .input('pActionType', sqlLib.VarChar(30), query.actionType ?? null)
    .input('pStartDate', sqlLib.Date, toSqlDate(query.startDate))
    .input('pEndDate', sqlLib.Date, toSqlDate(query.endDate))
    .input('pIncludeCanceled', sqlLib.Bit, query.includeCanceled === false ? 0 : 1)
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .execute('dbo.sp_PrinterServiceLogs_GetPaged');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'dataFirst' });
  return {
    items: extracted.items.map(mapServiceLogRow),
    pagination: extracted.pagination
  };
}

export async function getServiceLogById(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_PrinterServiceLogs_GetById');

  const header = result?.recordsets?.[0]?.[0];
  if (!header) {
    throw new AppError('Không tìm thấy bản ghi nhật ký bơm mực / dịch vụ máy in.', 404, 'NOT_FOUND');
  }
  const items = (result?.recordsets?.[1] || []).map((i) => ({
    id: i.id,
    serviceLogId: i.serviceLogId,
    supplyId: i.supplyId,
    supplyCode: i.supplyCode,
    supplyName: i.supplyName,
    supplyType: i.supplyType,
    unit: i.unit,
    quantity: Number(i.quantity),
    currentStockAfter:
      i.currentStockAfter !== undefined && i.currentStockAfter !== null
        ? Number(i.currentStockAfter)
        : undefined
  }));

  return {
    ...mapServiceLogRow(header),
    totalSupplyQty: items.reduce((sum, x) => sum + x.quantity, 0),
    items
  };
}

export async function createServiceLog(data, accountId, idempotencyKey, options = {}) {
  const cacheKey = assertIdempotencyKey(idempotencyKey, 'service_log', accountId);
  cleanupExpiredIdempotency();
  const cached = idempotencyCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      ...cached.result,
      idempotentReplay: true
    };
  }

  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;
  const tvp = buildSupplyQtyTvp(sqlLib, data.items || []);

  const result = await pool
    .request()
    .input('pDeviceId', sqlLib.Int, data.deviceId)
    .input('pDeptId', sqlLib.Int, data.deptId ?? null)
    .input('pServiceDate', sqlLib.DateTime, data.serviceDate)
    .input('pActionType', sqlLib.VarChar(30), data.actionType)
    .input('pPageCounter', sqlLib.Int, data.pageCounter ?? null)
    .input('pSenderName', sqlLib.NVarChar(100), data.senderName ?? null)
    .input('pTechnicianId', sqlLib.Int, data.technicianId ?? null)
    .input('pNote', sqlLib.NVarChar(300), data.note ?? null)
    .input('pCreatedByAccountId', sqlLib.Int, accountId)
    .input('pItems', tvp)
    .execute('dbo.sp_PrinterServiceLogs_Create');

  const header = result?.recordsets?.[0]?.[0];
  if (!header) {
    throw new AppError('Không thể ghi nhận nhật ký bơm mực / dịch vụ máy in.', 500, 'INTERNAL_ERROR');
  }
  const items = (result?.recordsets?.[1] || []).map((i) => ({
    id: i.id,
    serviceLogId: i.serviceLogId,
    supplyId: i.supplyId,
    supplyCode: i.supplyCode,
    supplyName: i.supplyName,
    supplyType: i.supplyType,
    unit: i.unit,
    quantity: Number(i.quantity),
    currentStockAfter:
      i.currentStockAfter !== undefined && i.currentStockAfter !== null
        ? Number(i.currentStockAfter)
        : undefined
  }));

  const created = {
    ...mapServiceLogRow(header),
    totalSupplyQty: items.reduce((sum, x) => sum + x.quantity, 0),
    items,
    idempotentReplay: false
  };

  idempotencyCache.set(cacheKey, {
    expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
    result: created
  });

  return created;
}

export async function cancelServiceLog(id, reason, accountId, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pCanceledByAccountId', sqlLib.Int, accountId)
    .input('pCancelReason', sqlLib.NVarChar(300), reason)
    .execute('dbo.sp_PrinterServiceLogs_Cancel');

  const header = result?.recordsets?.[0]?.[0];
  if (!header) {
    throw new AppError('Không tìm thấy nhật ký dịch vụ máy in.', 404, 'NOT_FOUND');
  }
  const items = (result?.recordsets?.[1] || []).map((i) => ({
    id: i.id,
    serviceLogId: i.serviceLogId,
    supplyId: i.supplyId,
    supplyCode: i.supplyCode,
    supplyName: i.supplyName,
    supplyType: i.supplyType,
    unit: i.unit,
    quantity: Number(i.quantity),
    currentStockAfter:
      i.currentStockAfter !== undefined && i.currentStockAfter !== null
        ? Number(i.currentStockAfter)
        : undefined
  }));

  return {
    ...mapServiceLogRow(header),
    totalSupplyQty: items.reduce((sum, x) => sum + x.quantity, 0),
    items
  };
}

export async function getStatsByDepartment(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pStartDate', sqlLib.Date, toSqlDate(query.startDate))
    .input('pEndDate', sqlLib.Date, toSqlDate(query.endDate))
    .execute('dbo.sp_PrinterServiceLogs_GetStatsByDepartment');

  return (result?.recordset || []).map((row) => ({
    deptId: row.deptId,
    deptCode: row.deptCode,
    deptName: row.deptName,
    totalServices: Number(row.totalServices ?? 0),
    refillCount: Number(row.refillCount ?? 0),
    replaceDrumCount: Number(row.replaceDrumCount ?? 0),
    replaceCartridgeCount: Number(row.replaceCartridgeCount ?? 0),
    otherServiceCount: Number(row.otherServiceCount ?? 0),
    totalSuppliesConsumed: Number(row.totalSuppliesConsumed ?? 0)
  }));
}

export default {
  clearPrinterInkIdempotencyCache,
  getPrintersPaged,
  upsertPrinterProfile,
  getSuppliesPaged,
  getSuppliesDropdown,
  createSupply,
  updateSupply,
  toggleSupplyStatus,
  getReceiptsPaged,
  getReceiptById,
  createStockReceipt,
  cancelStockReceipt,
  getStockMovementsPaged,
  getServiceLogsPaged,
  getServiceLogById,
  createServiceLog,
  cancelServiceLog,
  getStatsByDepartment
};
