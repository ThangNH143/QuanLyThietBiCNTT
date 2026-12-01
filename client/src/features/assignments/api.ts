/**
 * client/src/features/assignments/api.ts
 * Typed REST API functions for Phase 6 T6.2 Device Assignments (`/api/v1/itam/assignments/*`):
 *  - Paged list, detail, create, update (`rowVersion`), revoke, 1-step transfer (1 Transaction), delete (admin)
 *  - Handover & Revoke PDF URL builders (`apiClient.buildApiUrl`)
 * Reference: docs/API-CONTRACTS.md Section 3.4.
 */

import apiClient from '../../shared/apiClient';
import type { ApiPaginationMeta } from '../../shared/types';

export interface AssignmentRow {
  id: number;
  deviceId: number;
  deptId: number;
  startDate: string | null;
  endDate: string | null;
  note: string | null;
  isInactive: boolean;
  isActive: boolean;
  rowVersion: string | null;
  deviceCode: string | null;
  deviceName: string | null;
  deptCode: string | null;
  deptName: string | null;
  deviceType: string | null;
  deviceTypeCode: string | null;
  isPrinter: boolean;
  isUnderRepair: boolean;
}

export interface AssignmentTransferResult extends AssignmentRow {
  oldAssignmentId: number;
  newAssignmentId: number;
  oldDeptId: number | null;
  newDeptId: number;
  assignment: AssignmentRow;
}

export interface AssignableDeviceOption {
  id: number;
  code: string;
  name: string;
  deviceTypeName: string | null;
  usageStatus: string;
}

export interface DepartmentOptionItem {
  id: number;
  code: string;
  name: string;
}

export interface PagedAssignmentsResult {
  items: AssignmentRow[];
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

export async function fetchAssignmentsPaged(params: {
  page?: number;
  limit?: number;
  status?: 'active' | 'revoked' | 'all' | string;
  deviceName?: string;
  deptId?: number | string | null;
  deviceId?: number | string | null;
}): Promise<PagedAssignmentsResult> {
  const res = await apiClient.getPaged<AssignmentRow[]>('/api/v1/itam/assignments', params);
  return {
    items: res.data || [],
    pagination: normalizePagination(res.meta)
  };
}

export async function fetchAssignmentById(id: number): Promise<AssignmentRow> {
  return apiClient.get<AssignmentRow>(`/api/v1/itam/assignments/${id}`);
}

export async function createAssignmentApi(payload: {
  deviceId: number;
  deptId: number;
  startDate: string;
  note?: string | null;
}): Promise<AssignmentRow> {
  return apiClient.post<AssignmentRow>('/api/v1/itam/assignments', payload);
}

export async function updateAssignmentApi(
  id: number,
  payload: {
    deptId: number;
    startDate: string;
    endDate?: string | null;
    note?: string | null;
    rowVersion?: string | null;
  }
): Promise<AssignmentRow> {
  return apiClient.put<AssignmentRow>(`/api/v1/itam/assignments/${id}`, payload);
}

export async function revokeAssignmentApi(
  id: number,
  payload: {
    endDate?: string | null;
    note?: string | null;
    rowVersion?: string | null;
  }
): Promise<AssignmentRow> {
  return apiClient.patch<AssignmentRow>(`/api/v1/itam/assignments/${id}/revoke`, payload);
}

export async function transferAssignmentApi(
  id: number,
  payload: {
    newDeptId: number;
    transferDate?: string | null;
    note?: string | null;
    rowVersion?: string | null;
  }
): Promise<AssignmentTransferResult> {
  return apiClient.post<AssignmentTransferResult>(
    `/api/v1/itam/assignments/${id}/transfer`,
    payload
  );
}

export async function deleteAssignmentApi(id: number): Promise<{ id: number }> {
  return apiClient.delete<{ id: number }>(`/api/v1/itam/assignments/${id}`);
}

export async function fetchAssignableDevicesDropdown(
  includeId?: number | null
): Promise<AssignableDeviceOption[]> {
  return apiClient.get<AssignableDeviceOption[]>('/api/v1/itam/devices/dropdown', {
    availableForAssign: true,
    includeId: includeId ?? undefined
  });
}

export async function fetchDepartmentsDropdown(
  includeId?: number | null
): Promise<DepartmentOptionItem[]> {
  return apiClient.get<DepartmentOptionItem[]>('/api/v1/core/departments/dropdown', {
    includeId: includeId ?? undefined
  });
}

export function getAssignmentPdfUrl(
  assignmentId: number,
  kind: 'handover' | 'revoke',
  deptRepName?: string
): string {
  return apiClient.buildApiUrl(
    `/api/v1/itam/assignments/${assignmentId}/reports/${kind}/pdf`,
    deptRepName && deptRepName.trim() ? { deptRepName: deptRepName.trim() } : undefined
  );
}
