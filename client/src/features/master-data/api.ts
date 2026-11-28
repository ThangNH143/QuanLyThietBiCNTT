/**
 * client/src/features/master-data/api.ts
 * Typed REST API functions for Phase 4 T4.1 Master Data modules:
 *  - `/api/v1/core/departments`
 *  - `/api/v1/core/users`
 *  - `/api/v1/itam/device-types`
 * Reference: docs/API-CONTRACTS.md Section 2.2 & 3.2.
 */

import apiClient from '../../shared/apiClient';
import type { ApiPaginationMeta } from '../../shared/types';

export interface DepartmentRow {
  id: number;
  code: string;
  name: string;
  note: string | null;
  isInactive: boolean;
}

export interface DepartmentDropdownItem {
  id: number;
  code: string;
  name: string;
  isInactive?: boolean;
}

export interface StaffUserRow {
  id: number;
  code: string;
  name: string;
  deptId: number | null;
  deptCode: string | null;
  deptName: string | null;
  isInactive: boolean;
  accountId: number | null;
  accountUsername: string | null;
}

export interface DeviceTypeRow {
  id: number;
  code: string;
  name: string;
  note: string | null;
  isInactive: boolean;
  isPrinter: boolean;
}

export interface PagedResult<T> {
  items: T[];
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

// ---------- Departments ----------
export async function fetchDepartmentsPaged(params: {
  page?: number;
  limit?: number;
  code?: string;
  name?: string;
  note?: string;
  status?: string;
}): Promise<PagedResult<DepartmentRow>> {
  const res = await apiClient.getPaged<DepartmentRow[]>('/api/v1/core/departments', params);
  return {
    items: res.data || [],
    pagination: normalizePagination(res.meta)
  };
}

export async function fetchDepartmentsDropdown(includeId?: number | null): Promise<DepartmentDropdownItem[]> {
  return apiClient.get<DepartmentDropdownItem[]>('/api/v1/core/departments/dropdown', {
    includeId: includeId ?? undefined
  });
}

export async function createDepartmentApi(payload: {
  code: string;
  name: string;
  note?: string | null;
}): Promise<DepartmentRow> {
  return apiClient.post<DepartmentRow>('/api/v1/core/departments', payload);
}

export async function updateDepartmentApi(
  id: number,
  payload: { code: string; name: string; note?: string | null }
): Promise<DepartmentRow> {
  return apiClient.put<DepartmentRow>(`/api/v1/core/departments/${id}`, payload);
}

export async function toggleDepartmentApi(id: number): Promise<DepartmentRow> {
  return apiClient.patch<DepartmentRow>(`/api/v1/core/departments/${id}/toggle`);
}

export async function deleteDepartmentApi(id: number): Promise<{ id: number }> {
  return apiClient.delete<{ id: number }>(`/api/v1/core/departments/${id}`);
}

// ---------- Users (HR Staff Directory) ----------
export async function fetchUsersPaged(params: {
  page?: number;
  limit?: number;
  deptId?: number | string | null;
  search?: string;
  status?: string;
}): Promise<PagedResult<StaffUserRow>> {
  const res = await apiClient.getPaged<StaffUserRow[]>('/api/v1/core/users', params);
  return {
    items: res.data || [],
    pagination: normalizePagination(res.meta)
  };
}

export async function createUserApi(payload: {
  id?: number | null;
  code: string;
  name: string;
  deptId?: number | null;
}): Promise<StaffUserRow> {
  return apiClient.post<StaffUserRow>('/api/v1/core/users', payload);
}

export async function updateUserApi(
  id: number,
  payload: { code: string; name: string; deptId: number }
): Promise<StaffUserRow> {
  return apiClient.put<StaffUserRow>(`/api/v1/core/users/${id}`, payload);
}

export async function toggleUserApi(id: number): Promise<StaffUserRow> {
  return apiClient.patch<StaffUserRow>(`/api/v1/core/users/${id}/toggle`);
}

export async function deleteUserApi(id: number): Promise<{ id: number }> {
  return apiClient.delete<{ id: number }>(`/api/v1/core/users/${id}`);
}

// ---------- Device Types ----------
export async function fetchDeviceTypesPaged(params: {
  page?: number;
  limit?: number;
  code?: string;
  name?: string;
  status?: string;
  isPrinter?: string;
}): Promise<PagedResult<DeviceTypeRow>> {
  const res = await apiClient.getPaged<DeviceTypeRow[]>('/api/v1/itam/device-types', params);
  return {
    items: res.data || [],
    pagination: normalizePagination(res.meta)
  };
}

export async function createDeviceTypeApi(payload: {
  code: string;
  name: string;
  note?: string | null;
  isPrinter: boolean;
}): Promise<DeviceTypeRow> {
  return apiClient.post<DeviceTypeRow>('/api/v1/itam/device-types', payload);
}

export async function updateDeviceTypeApi(
  id: number,
  payload: { code: string; name: string; note?: string | null; isPrinter: boolean }
): Promise<DeviceTypeRow> {
  return apiClient.put<DeviceTypeRow>(`/api/v1/itam/device-types/${id}`, payload);
}

export async function toggleDeviceTypeApi(id: number): Promise<DeviceTypeRow> {
  return apiClient.patch<DeviceTypeRow>(`/api/v1/itam/device-types/${id}/toggle`);
}

export async function deleteDeviceTypeApi(id: number): Promise<{ id: number }> {
  return apiClient.delete<{ id: number }>(`/api/v1/itam/device-types/${id}`);
}
