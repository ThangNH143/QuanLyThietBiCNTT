/**
 * client/src/features/devices/api.ts
 * Typed REST API functions for Phase 5 Devices (`/api/v1/itam/devices/*`):
 *  - Multi-dimensional list, Quick Config 1-Step Create/Update, rowVersion Toggle, Safe Delete
 *  - 360° Device Profile (5 recordsets)
 *  - Bulk CSV Import (Template, Dry-run Preview, Transactional Commit with Idempotency-Key)
 * Reference: docs/API-CONTRACTS.md Section 3.3.
 */

import apiClient from '../../shared/apiClient';
import type { ApiPaginationMeta } from '../../shared/types';

export type DeviceUsageStatus = 'in_use' | 'in_stock' | 'under_repair' | 'inactive';
export type DeviceWarrantyStatus = 'valid' | 'expiring' | 'expired' | 'none';

export interface DeviceRow {
  id: number;
  code: string;
  name: string;
  deviceTypeId: number;
  deviceTypeCode: string | null;
  deviceTypeName: string | null;
  isPrinter: boolean;
  purchaseDate: string | null;
  warrantyDate: string | null;
  warrantyStatus: DeviceWarrantyStatus;
  note: string | null;
  isInactive: boolean;
  rowVersion: string | null;
  currentAssignmentId: number | null;
  currentDeptId: number | null;
  currentDeptCode: string | null;
  currentDeptName: string | null;
  currentAssignmentStartDate: string | null;
  isUnderRepair: boolean;
  usageStatus: DeviceUsageStatus;
  hardwareSummary: string;
  hardwareCount: number;
}

export interface QuickConfigHardwareItemInput {
  hardwareId: number;
  qty: number;
}

export interface ActiveHardwareItemSummary {
  hardwareId: number;
  hardwareCode: string | null;
  hardwareName: string | null;
  hardwareTypeName: string | null;
  qty: number;
  unitCodes: string[];
}

export interface QuickConfigSavePayload {
  code: string;
  name: string;
  deviceTypeId: number;
  purchaseDate: string;
  warrantyDate?: string | null;
  note?: string | null;
  deptId?: number | null;
  hardwareItems: QuickConfigHardwareItemInput[];
  rowVersion?: string | null;
}

export interface QuickConfigWarning {
  id: number;
  warningCode: string;
  hardwareId: number | null;
  message: string;
}

export interface QuickConfigSaveResult extends DeviceRow {
  device: DeviceRow;
  createdUnits: Array<{
    id: number;
    code: string;
    hardwareId: number;
    hardwareCode: string;
    hardwareName: string;
    purchaseDate: string | null;
    warrantyDate: string | null;
  }>;
  createdUnitsCount: number;
  warnings: QuickConfigWarning[];
}

export interface Profile360HardwareUnit {
  linkId: number;
  deviceId: number;
  id: number;
  hardwareUnitId: number;
  code: string;
  serialNumber: string | null;
  hardwareId: number;
  hardwareCode: string | null;
  hardwareName: string | null;
  hardwareTypeId: number | null;
  hardwareTypeCode: string | null;
  hardwareTypeName: string | null;
  purchaseDate: string | null;
  warrantyDate: string | null;
  warrantyStatus: DeviceWarrantyStatus;
  note: string | null;
  unitIsInactive: boolean;
  isDetached: boolean;
  attachedDate: string | null;
  detachedDate: string | null;
  isUnderRepair: boolean;
}

export interface Profile360Assignment {
  id: number;
  deviceId: number;
  deptId: number;
  deptCode: string | null;
  deptName: string | null;
  startDate: string | null;
  endDate: string | null;
  note: string | null;
  isInactive: boolean;
  isActive: boolean;
  rowVersion: string | null;
}

export interface Profile360Repair {
  id: number;
  deviceId: number;
  brokenDate: string | null;
  repairDate: string | null;
  status: 'opened' | 'in-progress' | 'completed' | 'canceled' | string;
  note: string | null;
  userCreateName: string | null;
  userResolveId: number | null;
  userResolveName: string | null;
  rowVersion: string | null;
  hardwareSummary: string;
  damageDescription: string | null;
  repairContent: string | null;
  repairMethod: string | null;
  estimatedCost: number | null;
  expectedRepairHours: number | null;
  actualRepairHours: number | null;
}

export interface Profile360PrinterLog {
  id: number;
  deviceId: number;
  deptId: number | null;
  deptCode: string | null;
  deptName: string | null;
  serviceDate: string | null;
  actionType: string;
  pageCounter: number | null;
  senderName: string | null;
  technicianId: number | null;
  technicianName: string | null;
  note: string | null;
  isCanceled: boolean;
  cancelReason: string | null;
  suppliesSummary: string;
}

export interface DeviceProfile360Data {
  device: DeviceRow & {
    activeHardwareItems: ActiveHardwareItemSummary[];
    printerProfile: {
      cartridgeSupplyId: number | null;
      cartridgeSupplyCode: string | null;
      cartridgeSupplyName: string | null;
      ipAddress: string | null;
      connectionType: string | null;
      refillCountSinceNewCartridge: number;
      refillCountSinceNewDrum: number;
      lastRefillDate: string | null;
      lastDrumReplaceDate: string | null;
      lastCartridgeReplaceDate: string | null;
      note: string | null;
    } | null;
  };
  hardwareUnits: Profile360HardwareUnit[];
  activeHardwareItems: ActiveHardwareItemSummary[];
  assignments: Profile360Assignment[];
  repairs: Profile360Repair[];
  printerLogs: Profile360PrinterLog[];
}

export interface BulkImportValidRow {
  rowNumber: number;
  isValid: true;
  code: string;
  name: string;
  deviceTypeId: number;
  deviceTypeCode: string;
  deviceTypeName: string;
  purchaseDate: string;
  warrantyDate: string | null;
  deptId: number | null;
  deptCode: string | null;
  deptName: string | null;
  hardwareSpec: string | null;
  hardwareItems: Array<{
    hardwareId: number;
    hardwareCode: string;
    hardwareName: string;
    qty: number;
  }>;
  note: string | null;
  fieldErrors: Record<string, string>;
  errors: string[];
}

export interface BulkImportErrorRow {
  rowNumber: number;
  isValid: false;
  raw: {
    code: string;
    name: string;
    deviceTypeCode: string;
    purchaseDate: string;
    warrantyDate: string;
    deptCode: string;
    hardwareSpec: string;
    note: string;
  };
  fieldErrors: Record<string, string>;
  errors: string[];
}

export type BulkImportPreviewRow =
  | BulkImportValidRow
  | (BulkImportErrorRow & {
      code: string;
      name: string;
      deviceTypeCode: string;
      purchaseDate: string;
      warrantyDate: string;
      deptCode: string;
      hardwareSpec: string;
      note: string;
    });

export interface BulkImportPreviewResult {
  totalRows: number;
  validCount: number;
  errorCount: number;
  validRows: BulkImportValidRow[];
  errorRows: BulkImportErrorRow[];
  rows: BulkImportPreviewRow[];
}

export interface BulkImportCommitResult {
  importedCount: number;
  totalCreatedHardwareUnits: number;
  importedDevices: Array<{
    id: number;
    code: string;
    name: string;
    deviceTypeId: number;
    currentDeptId: number | null;
    createdUnitsCount: number;
  }>;
  idempotentReplay: boolean;
}

export interface DropdownOptionItem {
  id: number;
  code: string;
  name: string;
  isPrinter?: boolean;
  hardwareTypeId?: number;
  hardwareTypeName?: string | null;
}

export interface PagedDevicesResult {
  items: DeviceRow[];
  pagination: ApiPaginationMeta;
}

function normalizePagination(meta?: { pagination?: ApiPaginationMeta }): ApiPaginationMeta {
  return (
    meta?.pagination || {
      page: 1,
      limit: 20,
      totalItems: 0,
      totalPages: 0
    }
  );
}

export async function fetchDevicesPaged(params: {
  page?: number;
  limit?: number;
  code?: string;
  name?: string;
  deviceTypeId?: number | string | null;
  deptId?: number | string | null;
  usageStatus?: string;
  warrantyStatus?: string;
  startDate?: string;
  endDate?: string;
}): Promise<PagedDevicesResult> {
  const res = await apiClient.getPaged<DeviceRow[]>('/api/v1/itam/devices', params);
  return {
    items: res.data || [],
    pagination: normalizePagination(res.meta)
  };
}

export async function fetchDeviceProfile360(deviceId: number): Promise<DeviceProfile360Data> {
  return apiClient.get<DeviceProfile360Data>(`/api/v1/itam/devices/${deviceId}/profile-360`);
}

export async function createDeviceQuickConfigApi(
  payload: QuickConfigSavePayload
): Promise<QuickConfigSaveResult> {
  return apiClient.post<QuickConfigSaveResult>('/api/v1/itam/devices', payload);
}

export async function updateDeviceQuickConfigApi(
  id: number,
  payload: QuickConfigSavePayload
): Promise<QuickConfigSaveResult> {
  return apiClient.put<QuickConfigSaveResult>(`/api/v1/itam/devices/${id}`, payload);
}

export async function toggleDeviceApi(
  id: number,
  rowVersion?: string | null
): Promise<DeviceRow> {
  return apiClient.patch<DeviceRow>(`/api/v1/itam/devices/${id}/toggle`, {
    rowVersion: rowVersion ?? null
  });
}

export async function deleteDeviceApi(id: number): Promise<{ id: number }> {
  return apiClient.delete<{ id: number }>(`/api/v1/itam/devices/${id}`);
}

export function getDevicesImportTemplateUrl(delimiter: 'comma' | 'semicolon' = 'comma'): string {
  return apiClient.buildApiUrl(
    '/api/v1/itam/devices/import/template',
    delimiter === 'semicolon' ? { delimiter: 'semicolon' } : undefined
  );
}

export async function previewDevicesCsvApi(csvText: string): Promise<BulkImportPreviewResult> {
  return apiClient.post<BulkImportPreviewResult>('/api/v1/itam/devices/import/preview', {
    csvText
  });
}

export async function commitDevicesCsvApi(
  rows: BulkImportValidRow[],
  idempotencyKey: string
): Promise<BulkImportCommitResult> {
  return apiClient.post<BulkImportCommitResult>(
    '/api/v1/itam/devices/import/commit',
    { rows },
    { idempotencyKey }
  );
}

export async function fetchDeviceTypesDropdown(includeId?: number | null): Promise<DropdownOptionItem[]> {
  return apiClient.get<DropdownOptionItem[]>('/api/v1/itam/device-types/dropdown', {
    includeId: includeId ?? undefined
  });
}

export async function fetchDepartmentsDropdown(includeId?: number | null): Promise<DropdownOptionItem[]> {
  return apiClient.get<DropdownOptionItem[]>('/api/v1/core/departments/dropdown', {
    includeId: includeId ?? undefined
  });
}

export async function fetchHardwaresDropdown(): Promise<DropdownOptionItem[]> {
  return apiClient.get<DropdownOptionItem[]>('/api/v1/itam/hardwares/dropdown');
}

export async function fetchHardwareTypesDropdown(): Promise<DropdownOptionItem[]> {
  return apiClient.get<DropdownOptionItem[]>('/api/v1/itam/hardware-types/dropdown');
}

export async function createHardwareQuickApi(payload: {
  code: string;
  name: string;
  hardwareTypeId: number;
}): Promise<DropdownOptionItem> {
  return apiClient.post<DropdownOptionItem>('/api/v1/itam/hardwares', payload);
}
