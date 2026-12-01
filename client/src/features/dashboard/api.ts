/**
 * client/src/features/dashboard/api.ts
 * Typed API fetchers & CSV URL builders for Dashboard KPI & Multi-Dimensional Reports (`/api/v1/itam/dashboard/*`).
 * Reference: docs/API-CONTRACTS.md Section 3.1.
 */

import { apiClient, buildApiUrl } from '../../shared/apiClient';
import type { ApiMeta, DeviceUsageStatus, RepairStatus, WarrantyStatus } from '../../shared/types';

export interface DashboardKpi {
  totalDevices: number;
  assignedDevices: number;
  availableDevices: number;
  activeRepairs: number;
  underRepairDevices: number;
  inactiveDevices: number;
  monthlyRefills: number;
  expiringWarranties: number;
  expiredWarranties: number;
}

export interface DeviceTypeSummaryRow {
  deviceTypeId: number;
  deviceTypeCode: string;
  deviceTypeName: string;
  isPrinter: boolean;
  totalActive: number;
  inUseCount: number;
  inStockCount: number;
  underRepairCount: number;
  inactiveCount: number;
}

export interface PendingRepairRow {
  id: number;
  deviceId: number;
  deviceCode: string;
  deviceName: string;
  deviceTypeName: string | null;
  deptId: number | null;
  deptName: string | null;
  brokenDate: string;
  status: RepairStatus;
  note: string | null;
  userCreateName: string | null;
  userResolveId: number | null;
  userResolveName: string | null;
  hardwareSummary: string | null;
}

export interface PrinterWarningRow {
  deviceId: number;
  deviceCode: string;
  deviceName: string;
  deptId: number | null;
  deptName: string | null;
  ipAddress: string | null;
  refillCountSinceNewDrum: number;
  refillCountSinceNewCartridge: number;
  drumThreshold: number;
  cartridgeThreshold: number;
  warningType: 'replace_cartridge' | 'check_drum' | 'ok';
}

export interface DashboardSummaryData {
  kpi: DashboardKpi;
  devicesByType: DeviceTypeSummaryRow[];
  pendingRepairs: PendingRepairRow[];
  printerWarnings: PrinterWarningRow[];
}

export interface DeviceUsageMatrixRow {
  deptId: number;
  deptCode: string;
  deptName: string;
  deviceTypeId: number;
  deviceTypeCode: string;
  deviceTypeName: string;
  isPrinter: boolean;
  totalCount: number;
  inUseCount: number;
  inStockCount: number;
  underRepairCount: number;
  inactiveCount: number;
}

export interface DeviceUsageItemRow {
  id: number;
  code: string;
  name: string;
  deviceTypeId: number;
  deviceTypeCode: string;
  deviceTypeName: string;
  deptId: number;
  deptCode: string;
  deptName: string;
  assignedDate: string | null;
  purchaseDate: string | null;
  warrantyDate: string | null;
  warrantyStatus: WarrantyStatus;
  usageStatus: DeviceUsageStatus;
  isUnderRepair: boolean;
  isInactive: boolean;
  note: string | null;
  hardwareSummary: string;
}

export interface DeviceUsageReportData {
  summaryByDeptAndType: DeviceUsageMatrixRow[];
  items: DeviceUsageItemRow[];
}

export interface RepairReportKpi {
  totalTickets: number;
  completedTickets: number;
  openTickets: number;
  canceledTickets: number;
  totalHours: number;
  totalEstimatedCost: number;
}

export interface RepairReportGroupRow {
  deviceTypeId?: number;
  deviceTypeName?: string;
  deptId?: number;
  deptName?: string;
  totalTickets: number;
  completedTickets: number;
  openTickets: number;
  totalHours: number;
  totalEstimatedCost: number;
}

export interface RepairReportItemRow {
  repairId: number;
  deviceId: number;
  deviceCode: string;
  deviceName: string;
  deviceTypeName: string | null;
  deptName: string;
  brokenDate: string;
  repairDate: string | null;
  status: RepairStatus;
  technicianName: string | null;
  hardwareSummary: string;
  repairHours: number;
  estimatedCost: number;
  note: string | null;
}

export interface RepairReportData {
  kpi: RepairReportKpi;
  summaryByType: RepairReportGroupRow[];
  summaryByDept: RepairReportGroupRow[];
  items: RepairReportItemRow[];
}

export interface PrinterInkReportKpi {
  totalServices: number;
  refillCount: number;
  replaceDrumCount: number;
  replaceCartridgeCount: number;
  totalSuppliesConsumed: number;
  negativeStockSuppliesCount: number;
}

export interface PrinterInkDeptSummaryRow {
  deptId: number | null;
  deptCode: string;
  deptName: string;
  totalServices: number;
  refillCount: number;
  replaceDrumCount: number;
  replaceCartridgeCount: number;
  totalSuppliesConsumed: number;
}

export interface PrinterInkSupplySummaryRow {
  supplyId: number;
  supplyCode: string;
  supplyName: string;
  supplyType: string;
  unit: string;
  totalConsumed: number;
  serviceCount: number;
  currentStock: number;
  minStockThreshold: number;
}

export interface PrinterInkReportItemRow {
  logId: number;
  serviceDate: string;
  deviceId: number;
  deviceCode: string;
  deviceName: string;
  deptId: number | null;
  deptCode: string | null;
  deptName: string;
  actionType: 'refill' | 'replace_cartridge' | 'replace_drum' | 'replace_part' | 'maintenance';
  pageCounter: number | null;
  senderName: string | null;
  technicianId: number | null;
  technicianName: string | null;
  itemsSummary: string;
  totalSuppliesConsumed: number;
  note: string | null;
}

export interface PrinterInkReportData {
  kpi: PrinterInkReportKpi;
  summaryByDept: PrinterInkDeptSummaryRow[];
  summaryBySupply: PrinterInkSupplySummaryRow[];
  items: PrinterInkReportItemRow[];
}

export interface PrinterInkReportFilters {
  startDate?: string;
  endDate?: string;
  deptId?: number | null;
  supplyType?: string | null;
}

export interface DropdownOptionItem {
  id: number;
  code: string;
  name: string;
  isPrinter?: boolean;
}

export interface DeviceUsageFilters {
  deptId?: number | null;
  deviceTypeId?: number | null;
  usageStatus?: string | null;
  startDate?: string;
  endDate?: string;
}

export interface RepairReportFilters {
  startDate?: string;
  endDate?: string;
  deviceTypeId?: number | null;
  deptId?: number | null;
  status?: string | null;
  technicianId?: number | null;
}

export function fetchDashboardSummary(): Promise<DashboardSummaryData> {
  return apiClient.get<DashboardSummaryData>('/api/v1/itam/dashboard/summary');
}

export function fetchDeviceUsageReport(
  filters: DeviceUsageFilters
): Promise<{ data: DeviceUsageReportData; meta?: ApiMeta }> {
  return apiClient.getPaged<DeviceUsageReportData>(
    '/api/v1/itam/dashboard/reports/device-usage',
    {
      deptId: filters.deptId ?? undefined,
      deviceTypeId: filters.deviceTypeId ?? undefined,
      usageStatus: filters.usageStatus && filters.usageStatus !== 'all' ? filters.usageStatus : undefined,
      startDate: filters.startDate || undefined,
      endDate: filters.endDate || undefined
    }
  );
}

export function buildDeviceUsageCsvUrl(
  filters: DeviceUsageFilters,
  delimiter: 'comma' | 'semicolon' = 'comma'
): string {
  return buildApiUrl('/api/v1/itam/dashboard/reports/device-usage/export', {
    deptId: filters.deptId ?? undefined,
    deviceTypeId: filters.deviceTypeId ?? undefined,
    usageStatus: filters.usageStatus && filters.usageStatus !== 'all' ? filters.usageStatus : undefined,
    startDate: filters.startDate || undefined,
    endDate: filters.endDate || undefined,
    delimiter: delimiter === 'semicolon' ? 'semicolon' : undefined
  });
}

export function fetchRepairReport(
  filters: RepairReportFilters
): Promise<{ data: RepairReportData; meta?: ApiMeta }> {
  return apiClient.getPaged<RepairReportData>('/api/v1/itam/dashboard/reports/repairs', {
    startDate: filters.startDate || undefined,
    endDate: filters.endDate || undefined,
    deviceTypeId: filters.deviceTypeId ?? undefined,
    deptId: filters.deptId ?? undefined,
    status: filters.status && filters.status !== 'all' ? filters.status : undefined,
    technicianId: filters.technicianId ?? undefined
  });
}

export function buildRepairCsvUrl(
  filters: RepairReportFilters,
  delimiter: 'comma' | 'semicolon' = 'comma'
): string {
  return buildApiUrl('/api/v1/itam/dashboard/reports/repairs/export', {
    startDate: filters.startDate || undefined,
    endDate: filters.endDate || undefined,
    deviceTypeId: filters.deviceTypeId ?? undefined,
    deptId: filters.deptId ?? undefined,
    status: filters.status && filters.status !== 'all' ? filters.status : undefined,
    technicianId: filters.technicianId ?? undefined,
    delimiter: delimiter === 'semicolon' ? 'semicolon' : undefined
  });
}

export function fetchPrinterInkReport(
  filters: PrinterInkReportFilters
): Promise<{ data: PrinterInkReportData; meta?: ApiMeta }> {
  return apiClient.getPaged<PrinterInkReportData>('/api/v1/itam/dashboard/reports/printer-ink', {
    startDate: filters.startDate || undefined,
    endDate: filters.endDate || undefined,
    deptId: filters.deptId ?? undefined,
    supplyType: filters.supplyType && filters.supplyType !== 'all' ? filters.supplyType : undefined
  });
}

export function buildPrinterInkCsvUrl(
  filters: PrinterInkReportFilters,
  delimiter: 'comma' | 'semicolon' = 'comma'
): string {
  return buildApiUrl('/api/v1/itam/dashboard/reports/printer-ink/export', {
    startDate: filters.startDate || undefined,
    endDate: filters.endDate || undefined,
    deptId: filters.deptId ?? undefined,
    supplyType: filters.supplyType && filters.supplyType !== 'all' ? filters.supplyType : undefined,
    delimiter: delimiter === 'semicolon' ? 'semicolon' : undefined
  });
}

export function fetchDepartmentsDropdown(): Promise<DropdownOptionItem[]> {
  return apiClient.get<DropdownOptionItem[]>('/api/v1/core/departments/dropdown');
}

export function fetchDeviceTypesDropdown(): Promise<DropdownOptionItem[]> {
  return apiClient.get<DropdownOptionItem[]>('/api/v1/itam/device-types/dropdown');
}

export function fetchTechniciansDropdown(): Promise<DropdownOptionItem[]> {
  return apiClient.get<DropdownOptionItem[]>('/api/v1/core/users/dropdown');
}
