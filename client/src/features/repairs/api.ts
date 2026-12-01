/**
 * client/src/features/repairs/api.ts
 * Typed REST API functions for Phase 6 T6.3 Repairs & 2-Template PDF (`/api/v1/itam/repairs/*`).
 * Reference: docs/API-CONTRACTS.md Section 3.5.
 */

import apiClient from '../../shared/apiClient';
import type { ApiPaginationMeta } from '../../shared/types';
import type { WarrantyStatusValue } from '../../design-system';

export type RepairStatus = 'opened' | 'in-progress' | 'completed' | 'canceled';

export interface RepairHardwareUnitItem {
  repairHardwareUnitId?: number | null;
  id: number;
  hardwareUnitId: number;
  code: string | null;
  serialNumber: string | null;
  hardwareId: number | null;
  hardwareCode: string | null;
  hardwareName: string | null;
  warrantyDate: string | null;
  warrantyStatus: WarrantyStatusValue;
  isInactive: boolean;
  isLocked: boolean;
}

export interface RepairRow {
  id: number;
  deviceId: number;
  deviceCode: string | null;
  deviceName: string | null;
  deviceType: string | null;
  deptId: number | null;
  deptName: string | null;
  hardwareUnitId: number | null;
  hardwareUnitIds: number[];
  hardwareUnitsCount: number;
  hardwareCode: string | null;
  serialNumber: string | null;
  hardwareName: string | null;
  hardwareSummary: string;
  brokenDate: string | null;
  repairDate: string | null;
  status: RepairStatus;
  note: string;
  userCreateName: string | null;
  userResolveId: number | null;
  userResolveName: string | null;
  deviceWarrantyDate: string | null;
  estimatedCost: number | null;
  repairHours: number | null;
  rowVersion: string | null;
}

export interface RepairDetail {
  id: number;
  deviceId: number;
  deviceCode: string | null;
  deviceName: string | null;
  deviceType: string | null;
  deviceWarrantyDate: string | null;
  deptId: number | null;
  deptName: string | null;
  hardwareUnitId: number | null;
  hardwareUnitIds: number[];
  hardwareUnits: RepairHardwareUnitItem[];
  hardwareSummary: string;
  brokenDate: string | null;
  repairDate: string | null;
  status: RepairStatus;
  note: string;
  isInactive: boolean;
  userCreateName: string | null;
  userResolveId: number | null;
  userResolveName: string | null;
  rowVersion: string | null;
  detachedAndDeactivatedUnits?: boolean;
}

export interface RepairReportDetail {
  id: number | null;
  repairId: number;
  isSaved: boolean;
  isDefaultPrefilled: boolean;
  deviceUseDate: string | null;
  damageDescription: string;
  surveyResult: string;
  surveyPerson1Name: string;
  surveyPerson1Date: string | null;
  surveyPerson2Name: string;
  surveyPerson2Date: string | null;
  surveyPerson3Name: string;
  surveyPerson3Date: string | null;
  repairMethod: '' | 'internal' | 'external';
  expectedRepairHours: number | null;
  expectedStartTime: string;
  expectedEndTime: string;
  estimatedCost: number | null;
  actualRepairHours: number | null;
  actualStartTime: string;
  actualEndTime: string;
  repairResult: '' | 'passed' | 'failed' | 'other';
  repairResultOther: string;
  repairContent: string;
  operationStatus: '' | 'passed' | 'failed';
  acceptanceResult: '' | 'passed' | 'failed';
  acceptanceNote: string;
  departmentRepresentativeName: string;
  financeDeptHeadName: string;
  adminDeptHeadName: string;
  directorName: string;
  repairTechnicianName: string;
  itRepresentativeName: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AvailableRepairDevice {
  id: number;
  code: string;
  name: string;
  deviceType: string | null;
  warrantyDate: string | null;
}

export interface TechnicianOption {
  id: number;
  code: string | null;
  name: string;
  deptId: number | null;
  deptCode: string | null;
  deptName: string | null;
}

export interface DepartmentOption {
  id: number;
  code: string;
  name: string;
}

export interface PagedRepairsResult {
  items: RepairRow[];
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

export async function fetchRepairsPaged(params: {
  page?: number;
  limit?: number;
  deviceKeyword?: string;
  hardwareKeyword?: string;
  status?: string;
  deptId?: number | string | null;
  startDate?: string;
  endDate?: string;
}): Promise<PagedRepairsResult> {
  const res = await apiClient.getPaged<RepairRow[]>('/api/v1/itam/repairs', params);
  return {
    items: res.data || [],
    pagination: normalizePagination(res.meta)
  };
}

export async function fetchRepairById(id: number): Promise<RepairDetail> {
  return apiClient.get<RepairDetail>(`/api/v1/itam/repairs/${id}`);
}

export async function createRepairApi(payload: {
  deviceId: number;
  hardwareUnitIds: number[];
  brokenDate: string;
  repairDate?: string | null;
  status: RepairStatus;
  note?: string;
  userCreateName?: string | null;
  userResolveId?: number | null;
}): Promise<RepairDetail> {
  return apiClient.post<RepairDetail>('/api/v1/itam/repairs', payload);
}

export async function updateRepairApi(
  id: number,
  payload: {
    deviceId: number;
    hardwareUnitIds: number[];
    brokenDate: string;
    repairDate?: string | null;
    status: RepairStatus;
    note?: string;
    userCreateName?: string | null;
    userResolveId?: number | null;
    rowVersion?: string | null;
    detachAndDeactivateUnits?: boolean;
  }
): Promise<RepairDetail> {
  return apiClient.put<RepairDetail>(`/api/v1/itam/repairs/${id}`, payload);
}

export async function deleteRepairApi(id: number): Promise<{ id: number }> {
  return apiClient.delete<{ id: number }>(`/api/v1/itam/repairs/${id}`);
}

export async function fetchAvailableDevicesForRepair(): Promise<AvailableRepairDevice[]> {
  return apiClient.get<AvailableRepairDevice[]>('/api/v1/itam/repairs/available-devices');
}

export async function fetchRepairTechnicians(): Promise<TechnicianOption[]> {
  return apiClient.get<TechnicianOption[]>('/api/v1/itam/repairs/technicians');
}

export async function fetchSurveyUsers(): Promise<TechnicianOption[]> {
  return apiClient.get<TechnicianOption[]>('/api/v1/itam/repairs/survey-users');
}

export async function fetchHardwareUnitsForRepair(
  deviceId: number,
  repairId?: number | null
): Promise<RepairHardwareUnitItem[]> {
  return apiClient.get<RepairHardwareUnitItem[]>(
    `/api/v1/itam/repairs/devices/${deviceId}/hardware-units`,
    repairId ? { repairId } : undefined
  );
}

export async function fetchRepairReportDetail(repairId: number): Promise<RepairReportDetail> {
  return apiClient.get<RepairReportDetail>(`/api/v1/itam/repairs/${repairId}/report-detail`);
}

export async function upsertRepairReportDetailApi(
  repairId: number,
  payload: Record<string, string | number | null>
): Promise<RepairReportDetail> {
  return apiClient.put<RepairReportDetail>(
    `/api/v1/itam/repairs/${repairId}/report-detail`,
    payload
  );
}

export async function fetchDepartmentsDropdown(): Promise<DepartmentOption[]> {
  return apiClient.get<DepartmentOption[]>('/api/v1/core/departments/dropdown');
}

export function getRepairPdfUrl(repairId: number, kind: 'request' | 'inspection'): string {
  return apiClient.buildApiUrl(`/api/v1/itam/repairs/${repairId}/reports/${kind}/pdf`);
}
