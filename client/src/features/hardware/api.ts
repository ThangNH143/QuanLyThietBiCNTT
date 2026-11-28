/**
 * client/src/features/hardware/api.ts
 * Typed REST API functions for Phase 4 T4.2 Hardware Hub (4 Tabs):
 *  - `/api/v1/itam/hardware-types`
 *  - `/api/v1/itam/hardwares`
 *  - `/api/v1/itam/hardware-units`
 *  - `/api/v1/itam/device-hardware`
 * Reference: docs/API-CONTRACTS.md Section 3.2.
 */

import apiClient from '../../shared/apiClient';
import type { ApiPaginationMeta } from '../../shared/types';

export interface HardwareTypeRow {
  id: number;
  code: string;
  name: string;
  note: string | null;
  isInactive: boolean;
}

export interface HardwareModelRow {
  id: number;
  code: string;
  name: string;
  hardwareTypeId: number;
  hardwareTypeCode: string | null;
  hardwareTypeName: string | null;
  note: string | null;
  isInactive: boolean;
}

export interface HardwareUnitRow {
  id: number;
  code: string;
  hardwareId: number;
  hardwareCode: string | null;
  hardwareName: string | null;
  hardwareTypeId: number | null;
  hardwareTypeCode: string | null;
  hardwareTypeName: string | null;
  serialNumber: string | null;
  purchaseDate: string | null;
  warrantyDate: string | null;
  warrantyStatus: 'valid' | 'expiring' | 'expired' | 'none';
  note: string | null;
  isInactive: boolean;
  assignedDeviceId: number | null;
  assignedDeviceCode: string | null;
  assignedDeviceName: string | null;
  attachedDate: string | null;
  isUnderRepair: boolean;
}

export interface DeviceHardwareUnitItem {
  id: number;
  code: string | null;
  hardwareName: string | null;
  serialNumber: string | null;
  attachedDate: string | null;
  warrantyDate: string | null;
  isUnderRepair: boolean;
}

export interface DeviceHardwareGroupRow {
  deviceId: number;
  deviceCode: string;
  deviceName: string;
  deviceType: string | null;
  hardwareUnits: DeviceHardwareUnitItem[];
}

export interface UngroupedDeviceItem {
  id: number;
  code: string;
  name: string;
  deviceType: string | null;
}

export interface AvailableHardwareUnitItem {
  id: number;
  code: string | null;
  hardwareName: string | null;
  serialNumber: string | null;
  warrantyDate: string | null;
  isUnderRepair: boolean;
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

// ---------- Hardware Types ----------
export async function fetchHardwareTypesPaged(params: {
  page?: number;
  limit?: number;
  code?: string;
  name?: string;
  status?: string;
}): Promise<PagedResult<HardwareTypeRow>> {
  const res = await apiClient.getPaged<HardwareTypeRow[]>('/api/v1/itam/hardware-types', params);
  return { items: res.data || [], pagination: normalizePagination(res.meta) };
}

export async function fetchHardwareTypesDropdown(includeId?: number | null): Promise<HardwareTypeRow[]> {
  return apiClient.get<HardwareTypeRow[]>('/api/v1/itam/hardware-types/dropdown', {
    includeId: includeId ?? undefined
  });
}

export async function createHardwareTypeApi(payload: {
  code: string;
  name: string;
  note?: string | null;
}): Promise<HardwareTypeRow> {
  return apiClient.post<HardwareTypeRow>('/api/v1/itam/hardware-types', payload);
}

export async function updateHardwareTypeApi(
  id: number,
  payload: { code: string; name: string; note?: string | null }
): Promise<HardwareTypeRow> {
  return apiClient.put<HardwareTypeRow>(`/api/v1/itam/hardware-types/${id}`, payload);
}

export async function toggleHardwareTypeApi(id: number): Promise<HardwareTypeRow> {
  return apiClient.patch<HardwareTypeRow>(`/api/v1/itam/hardware-types/${id}/toggle`);
}

export async function deleteHardwareTypeApi(id: number): Promise<{ id: number }> {
  return apiClient.delete<{ id: number }>(`/api/v1/itam/hardware-types/${id}`);
}

// ---------- Hardwares (Models) ----------
export async function fetchHardwaresPaged(params: {
  page?: number;
  limit?: number;
  code?: string;
  name?: string;
  hardwareTypeId?: number | string | null;
  status?: string;
}): Promise<PagedResult<HardwareModelRow>> {
  const res = await apiClient.getPaged<HardwareModelRow[]>('/api/v1/itam/hardwares', params);
  return { items: res.data || [], pagination: normalizePagination(res.meta) };
}

export async function fetchHardwaresDropdown(params?: {
  includeId?: number | null;
  hardwareTypeId?: number | null;
}): Promise<HardwareModelRow[]> {
  return apiClient.get<HardwareModelRow[]>('/api/v1/itam/hardwares/dropdown', {
    includeId: params?.includeId ?? undefined,
    hardwareTypeId: params?.hardwareTypeId ?? undefined
  });
}

export async function createHardwareApi(payload: {
  code: string;
  name: string;
  hardwareTypeId: number;
  note?: string | null;
}): Promise<HardwareModelRow> {
  return apiClient.post<HardwareModelRow>('/api/v1/itam/hardwares', payload);
}

export async function updateHardwareApi(
  id: number,
  payload: { code: string; name: string; hardwareTypeId: number; note?: string | null }
): Promise<HardwareModelRow> {
  return apiClient.put<HardwareModelRow>(`/api/v1/itam/hardwares/${id}`, payload);
}

export async function toggleHardwareApi(id: number): Promise<HardwareModelRow> {
  return apiClient.patch<HardwareModelRow>(`/api/v1/itam/hardwares/${id}/toggle`);
}

export async function deleteHardwareApi(id: number): Promise<{ id: number }> {
  return apiClient.delete<{ id: number }>(`/api/v1/itam/hardwares/${id}`);
}

// ---------- Hardware Units ----------
export async function fetchHardwareUnitsPaged(params: {
  page?: number;
  limit?: number;
  code?: string;
  serialNumber?: string;
  hardwareName?: string;
  hardwareTypeId?: number | string | null;
  warrantyStatus?: string;
  status?: string;
}): Promise<PagedResult<HardwareUnitRow>> {
  const res = await apiClient.getPaged<HardwareUnitRow[]>('/api/v1/itam/hardware-units', params);
  return { items: res.data || [], pagination: normalizePagination(res.meta) };
}

export async function createHardwareUnitApi(payload: {
  code?: string | null;
  serialNumber?: string | null;
  hardwareId: number;
  purchaseDate?: string | null;
  warrantyDate?: string | null;
  note?: string | null;
}): Promise<HardwareUnitRow> {
  return apiClient.post<HardwareUnitRow>('/api/v1/itam/hardware-units', payload);
}

export async function updateHardwareUnitApi(
  id: number,
  payload: {
    code?: string | null;
    serialNumber?: string | null;
    hardwareId: number;
    purchaseDate?: string | null;
    warrantyDate?: string | null;
    note?: string | null;
  }
): Promise<HardwareUnitRow> {
  return apiClient.put<HardwareUnitRow>(`/api/v1/itam/hardware-units/${id}`, payload);
}

export async function toggleHardwareUnitApi(id: number): Promise<HardwareUnitRow> {
  return apiClient.patch<HardwareUnitRow>(`/api/v1/itam/hardware-units/${id}/toggle`);
}

export async function deleteHardwareUnitApi(id: number): Promise<{ id: number }> {
  return apiClient.delete<{ id: number }>(`/api/v1/itam/hardware-units/${id}`);
}

// ---------- Device-Hardware Attach/Detach ----------
export async function fetchDeviceHardwarePaged(params: {
  page?: number;
  limit?: number;
  deviceName?: string;
  hardwareKeyword?: string;
}): Promise<PagedResult<DeviceHardwareGroupRow>> {
  const res = await apiClient.getPaged<DeviceHardwareGroupRow[]>(
    '/api/v1/itam/device-hardware',
    params
  );
  return { items: res.data || [], pagination: normalizePagination(res.meta) };
}

export async function fetchUngroupedDevices(includeId?: number | null): Promise<UngroupedDeviceItem[]> {
  return apiClient.get<UngroupedDeviceItem[]>('/api/v1/itam/device-hardware/devices/ungrouped', {
    includeId: includeId ?? undefined
  });
}

export async function fetchAvailableHardwareUnits(params?: {
  deviceId?: number | null;
}): Promise<AvailableHardwareUnitItem[]> {
  return apiClient.get<AvailableHardwareUnitItem[]>(
    '/api/v1/itam/device-hardware/hardware-units/available',
    { deviceId: params?.deviceId ?? undefined }
  );
}

export async function fetchAssignedHardwareByDevice(
  deviceId: number
): Promise<DeviceHardwareUnitItem[]> {
  return apiClient.get<DeviceHardwareUnitItem[]>(
    `/api/v1/itam/device-hardware/${deviceId}/assigned`
  );
}

export async function updateAssignedHardwareApi(
  deviceId: number,
  hardwareUnitIds: number[]
): Promise<DeviceHardwareUnitItem[]> {
  return apiClient.put<DeviceHardwareUnitItem[]>(`/api/v1/itam/device-hardware/${deviceId}`, {
    hardwareUnitIds
  });
}

export async function detachHardwareUnitApi(
  deviceId: number,
  hardwareUnitId: number
): Promise<{ deviceId: number; hardwareUnitId: number }> {
  return apiClient.delete<{ deviceId: number; hardwareUnitId: number }>(
    `/api/v1/itam/device-hardware/${deviceId}/units/${hardwareUnitId}`
  );
}
