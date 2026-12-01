/**
 * client/src/features/printer-ink/api.ts
 * Typed API fetchers & mutation helpers for `/api/v1/itam/printer-ink/*`.
 * Automatically attaches `Idempotency-Key` header on `POST /receipts` and `POST /logs`.
 * Reference: docs/API-CONTRACTS.md Section 3.6.
 */

import { apiClient } from '../../shared/apiClient';
import type { ApiPaginationMeta, DeviceUsageStatus, WarrantyStatus } from '../../shared/types';

export type PrinterConnectionType = 'LAN' | 'USB' | 'WIFI' | 'SHARED';
export type PrinterWarningType = 'replace_cartridge' | 'check_drum' | 'normal';
export type SupplyType = 'toner' | 'cartridge' | 'drum' | 'fuser' | 'roller' | 'other';
export type StockStatus = 'negative_stock' | 'low_stock' | 'normal';
export type PrinterActionType =
  | 'refill'
  | 'replace_cartridge'
  | 'replace_drum'
  | 'replace_part'
  | 'maintenance';
export type StockMovementType =
  | 'receipt'
  | 'service_out'
  | 'cancel_receipt'
  | 'cancel_service'
  | 'adjust';

export interface PrinterRow {
  deviceId: number;
  deviceCode: string;
  deviceName: string;
  deviceTypeId: number;
  deviceTypeCode: string;
  deviceTypeName: string;
  deptId: number | null;
  deptCode: string | null;
  deptName: string | null;
  usageStatus: DeviceUsageStatus;
  warrantyDate: string | null;
  warrantyStatus: WarrantyStatus;
  isInactive: boolean;
  cartridgeSupplyId: number | null;
  cartridgeSupplyCode: string | null;
  cartridgeSupplyName: string | null;
  cartridgeStockQuantity: number | null;
  ipAddress: string | null;
  connectionType: PrinterConnectionType;
  refillCountSinceNewCartridge: number;
  refillCountSinceNewDrum: number;
  drumThreshold: number;
  cartridgeThreshold: number;
  lastRefillDate: string | null;
  lastDrumReplaceDate: string | null;
  lastCartridgeReplaceDate: string | null;
  profileNote: string | null;
  profileUpdatedAt: string | null;
  warningType: PrinterWarningType;
  latestPageCounter: number | null;
  totalRefills: number;
  totalServices: number;
}

export interface PrinterSupplyRow {
  id: number;
  code: string;
  name: string;
  supplyType: SupplyType;
  unit: string;
  compatibleModels: string | null;
  stockQuantity: number;
  minStockThreshold: number;
  stockStatus: StockStatus;
  note: string | null;
  isInactive: boolean;
  createdAt: string | null;
}

export interface StockReceiptItemRow {
  id: number;
  receiptId: number;
  supplyId: number;
  supplyCode: string;
  supplyName: string;
  supplyType: SupplyType;
  unit: string;
  quantity: number;
  note: string | null;
}

export interface StockReceiptRow {
  id: number;
  receiptCode: string;
  receiptDate: string;
  supplierOrSource: string | null;
  note: string | null;
  createdByAccountId: number;
  createdByUsername: string | null;
  createdByFullName: string | null;
  createdAt: string | null;
  isCanceled: boolean;
  canceledAt: string | null;
  canceledByAccountId: number | null;
  canceledByUsername: string | null;
  cancelReason: string | null;
  itemsCount?: number;
  totalQuantity?: number;
  itemsSummary?: string;
  items?: StockReceiptItemRow[];
}

export interface StockMovementRow {
  id: number;
  supplyId: number;
  supplyCode: string;
  supplyName: string;
  unit: string;
  movementType: StockMovementType;
  quantityDelta: number;
  refType: string;
  refId: number | null;
  note: string | null;
  createdByAccountId: number;
  createdByUsername: string | null;
  createdAt: string | null;
}

export interface PrinterServiceLogItemRow {
  id: number;
  serviceLogId: number;
  supplyId: number;
  supplyCode: string;
  supplyName: string;
  supplyType: SupplyType;
  unit: string;
  quantity: number;
  currentStockAfter?: number;
}

export interface PrinterServiceLogRow {
  id: number;
  deviceId: number;
  deviceCode: string;
  deviceName: string;
  deptId: number;
  deptCode: string | null;
  deptName: string | null;
  serviceDate: string;
  actionType: PrinterActionType;
  pageCounter: number | null;
  senderName: string | null;
  technicianId: number | null;
  technicianName: string | null;
  note: string | null;
  createdByAccountId: number;
  createdByUsername: string | null;
  createdAt: string | null;
  isCanceled: boolean;
  canceledAt: string | null;
  canceledByAccountId: number | null;
  canceledByUsername: string | null;
  cancelReason: string | null;
  totalSupplyQty?: number;
  itemsSummary?: string;
  items?: PrinterServiceLogItemRow[];
  refillCountSinceNewCartridge?: number;
  refillCountSinceNewDrum?: number;
}

export interface DropdownOption {
  id: number;
  code: string;
  name: string;
}

export interface PagedResult<T> {
  items: T[];
  pagination: ApiPaginationMeta;
}

export const SUPPLY_TYPE_LABELS: Record<SupplyType, string> = {
  toner: 'Mực nạp (Toner)',
  cartridge: 'Hộp mực (Cartridge)',
  drum: 'Trống (Drum)',
  fuser: 'Cụm sấy / Bao lụa',
  roller: 'Quả đào / Rulo',
  other: 'Vật tư khác'
};

export const ACTION_TYPE_LABELS: Record<PrinterActionType, string> = {
  refill: 'Bơm mực',
  replace_drum: 'Thay Drum (Trống)',
  replace_cartridge: 'Thay Hộp mực mới',
  replace_part: 'Thay linh kiện máy in',
  maintenance: 'Bảo trì / Vệ sinh'
};

export const MOVEMENT_TYPE_LABELS: Record<StockMovementType, string> = {
  receipt: 'Nhập kho',
  service_out: 'Xuất bơm/thay mực',
  cancel_receipt: 'Hủy phiếu nhập',
  cancel_service: 'Hoàn kho (hủy nhật ký)',
  adjust: 'Điều chỉnh'
};

function extractPagination(
  meta: { pagination?: ApiPaginationMeta } | undefined,
  fallbackPage: number,
  fallbackLimit: number,
  itemCount: number
): ApiPaginationMeta {
  return (
    meta?.pagination || {
      page: fallbackPage,
      limit: fallbackLimit,
      totalItems: itemCount,
      totalPages: itemCount > 0 ? 1 : 0
    }
  );
}

// ---- Dropdowns ----
export function fetchDepartmentsDropdown(): Promise<DropdownOption[]> {
  return apiClient.get<DropdownOption[]>('/api/v1/core/departments/dropdown');
}

export function fetchTechniciansDropdown(): Promise<DropdownOption[]> {
  return apiClient.get<DropdownOption[]>('/api/v1/core/users/dropdown');
}

export function fetchSuppliesDropdown(params?: {
  supplyType?: string;
  includeId?: number;
}): Promise<PrinterSupplyRow[]> {
  return apiClient.get<PrinterSupplyRow[]>('/api/v1/itam/printer-ink/supplies/dropdown', params);
}

// ---- 1. Printers & Profiles ----
export async function fetchPrintersPaged(params: {
  page?: number;
  limit?: number;
  search?: string;
  deptId?: number;
  warningType?: string;
  includeInactive?: boolean;
}): Promise<PagedResult<PrinterRow>> {
  const { data, meta } = await apiClient.getPaged<PrinterRow[]>(
    '/api/v1/itam/printer-ink/printers',
    params
  );
  return {
    items: data,
    pagination: extractPagination(meta, params.page || 1, params.limit || 20, data.length)
  };
}

export function upsertPrinterProfileApi(
  deviceId: number,
  payload: {
    cartridgeSupplyId?: number | null;
    ipAddress?: string | null;
    connectionType: PrinterConnectionType;
    note?: string | null;
  }
): Promise<PrinterRow> {
  return apiClient.put<PrinterRow>(
    `/api/v1/itam/printer-ink/printers/${deviceId}/profile`,
    payload
  );
}

// ---- 2. Supplies ----
export async function fetchSuppliesPaged(params: {
  page?: number;
  limit?: number;
  search?: string;
  supplyType?: string;
  stockStatus?: string;
  isInactive?: boolean;
}): Promise<PagedResult<PrinterSupplyRow>> {
  const { data, meta } = await apiClient.getPaged<PrinterSupplyRow[]>(
    '/api/v1/itam/printer-ink/supplies',
    params
  );
  return {
    items: data,
    pagination: extractPagination(meta, params.page || 1, params.limit || 20, data.length)
  };
}

export function createSupplyApi(payload: {
  code: string;
  name: string;
  supplyType: SupplyType;
  unit: string;
  compatibleModels?: string | null;
  minStockThreshold: number;
  note?: string | null;
}): Promise<PrinterSupplyRow> {
  return apiClient.post<PrinterSupplyRow>('/api/v1/itam/printer-ink/supplies', payload);
}

export function updateSupplyApi(
  id: number,
  payload: {
    code: string;
    name: string;
    supplyType: SupplyType;
    unit: string;
    compatibleModels?: string | null;
    minStockThreshold: number;
    note?: string | null;
  }
): Promise<PrinterSupplyRow> {
  return apiClient.put<PrinterSupplyRow>(`/api/v1/itam/printer-ink/supplies/${id}`, payload);
}

export function toggleSupplyApi(id: number): Promise<PrinterSupplyRow> {
  return apiClient.patch<PrinterSupplyRow>(`/api/v1/itam/printer-ink/supplies/${id}/toggle`, {});
}

export async function fetchStockMovementsPaged(params: {
  page?: number;
  limit?: number;
  supplyId?: number;
  movementType?: string;
}): Promise<PagedResult<StockMovementRow>> {
  const { data, meta } = await apiClient.getPaged<StockMovementRow[]>(
    '/api/v1/itam/printer-ink/movements',
    params
  );
  return {
    items: data,
    pagination: extractPagination(meta, params.page || 1, params.limit || 20, data.length)
  };
}

// ---- 3. Stock Receipts ----
export async function fetchReceiptsPaged(params: {
  page?: number;
  limit?: number;
  search?: string;
  startDate?: string;
  endDate?: string;
  includeCanceled?: boolean;
}): Promise<PagedResult<StockReceiptRow>> {
  const { data, meta } = await apiClient.getPaged<StockReceiptRow[]>(
    '/api/v1/itam/printer-ink/receipts',
    params
  );
  return {
    items: data,
    pagination: extractPagination(meta, params.page || 1, params.limit || 20, data.length)
  };
}

export function fetchReceiptById(id: number): Promise<StockReceiptRow> {
  return apiClient.get<StockReceiptRow>(`/api/v1/itam/printer-ink/receipts/${id}`);
}

export function createReceiptApi(
  payload: {
    receiptCode: string;
    receiptDate: string;
    supplierOrSource?: string | null;
    note?: string | null;
    items: Array<{ supplyId: number; quantity: number; note?: string | null }>;
  },
  idempotencyKey?: string
): Promise<StockReceiptRow> {
  const key = idempotencyKey || apiClient.generateIdempotencyKey();
  return apiClient.post<StockReceiptRow>('/api/v1/itam/printer-ink/receipts', payload, {
    headers: { 'Idempotency-Key': key }
  });
}

export function cancelReceiptApi(id: number, reason: string): Promise<StockReceiptRow> {
  return apiClient.patch<StockReceiptRow>(`/api/v1/itam/printer-ink/receipts/${id}/cancel`, {
    reason
  });
}

// ---- 4. Printer Service Logs ----
export async function fetchServiceLogsPaged(params: {
  page?: number;
  limit?: number;
  search?: string;
  deviceId?: number;
  deptId?: number;
  actionType?: string;
  startDate?: string;
  endDate?: string;
  includeCanceled?: boolean;
}): Promise<PagedResult<PrinterServiceLogRow>> {
  const { data, meta } = await apiClient.getPaged<PrinterServiceLogRow[]>(
    '/api/v1/itam/printer-ink/logs',
    params
  );
  return {
    items: data,
    pagination: extractPagination(meta, params.page || 1, params.limit || 20, data.length)
  };
}

export function createServiceLogApi(
  payload: {
    deviceId: number;
    deptId?: number | null;
    serviceDate: string;
    actionType: PrinterActionType;
    pageCounter?: number | null;
    senderName?: string | null;
    technicianId?: number | null;
    note?: string | null;
    items: Array<{ supplyId: number; quantity: number; note?: string | null }>;
  },
  idempotencyKey?: string
): Promise<PrinterServiceLogRow> {
  const key = idempotencyKey || apiClient.generateIdempotencyKey();
  return apiClient.post<PrinterServiceLogRow>('/api/v1/itam/printer-ink/logs', payload, {
    headers: { 'Idempotency-Key': key }
  });
}

export function cancelServiceLogApi(id: number, reason: string): Promise<PrinterServiceLogRow> {
  return apiClient.patch<PrinterServiceLogRow>(`/api/v1/itam/printer-ink/logs/${id}/cancel`, {
    reason
  });
}
