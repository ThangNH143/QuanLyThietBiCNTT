/**
 * client/src/features/admin/api.ts
 * Typed API hooks & fetchers for Core Administration (`/api/v1/core/{accounts,settings,audit-logs,users/dropdown}`).
 * Reference: docs/API-CONTRACTS.md Section 2.2.
 */

import { apiClient } from '../../shared/apiClient';
import type { ApiMeta, UserRole } from '../../shared/types';

export interface AdminAccountRow {
  id: number;
  username: string;
  fullName: string;
  role: UserRole;
  userId: number | null;
  userCode: string | null;
  userName: string | null;
  deptId: number | null;
  deptCode: string | null;
  deptName: string | null;
  isLocked: boolean;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  mustChangePassword: boolean;
  passwordChangedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface SystemSettingRow {
  settingKey: string;
  settingValue: string;
  appCode: string;
  groupName: string;
  label: string;
  description: string | null;
  valueType: 'string' | 'int' | 'bool' | string;
  updatedByAccountId: number | null;
  updatedByUsername: string | null;
  updatedAt: string | null;
}

export interface AuditLogRow {
  id: number;
  appCode: string;
  accountId: number | null;
  username: string | null;
  accountFullName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  payloadJson: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface UserDropdownOption {
  id: number;
  code: string;
  name: string;
  deptId: number;
  deptName?: string;
}

export function fetchAccountsPaged(params: {
  page: number;
  limit: number;
  search?: string;
  role?: string;
  isLocked?: string;
}): Promise<{ data: AdminAccountRow[]; meta?: ApiMeta }> {
  return apiClient.getPaged<AdminAccountRow[]>('/api/v1/core/accounts', params);
}

export function createAccountApi(payload: {
  username: string;
  fullName: string;
  role: UserRole;
  userId?: number | null;
}): Promise<{ account: AdminAccountRow; temporaryPassword: string }> {
  return apiClient.post<{ account: AdminAccountRow; temporaryPassword: string }>(
    '/api/v1/core/accounts',
    payload
  );
}

export function updateAccountApi(
  id: number,
  payload: { fullName: string; role: UserRole; userId?: number | null }
): Promise<{ account: AdminAccountRow }> {
  return apiClient.put<{ account: AdminAccountRow }>(`/api/v1/core/accounts/${id}`, payload);
}

export function toggleLockAccountApi(id: number): Promise<{ account: AdminAccountRow }> {
  return apiClient.patch<{ account: AdminAccountRow }>(`/api/v1/core/accounts/${id}/toggle-lock`);
}

export function unlockAccountApi(id: number): Promise<{ account: AdminAccountRow }> {
  return apiClient.patch<{ account: AdminAccountRow }>(`/api/v1/core/accounts/${id}/unlock`);
}

export function resetAccountPasswordApi(
  id: number
): Promise<{ account: AdminAccountRow; temporaryPassword: string }> {
  return apiClient.post<{ account: AdminAccountRow; temporaryPassword: string }>(
    `/api/v1/core/accounts/${id}/reset-password`
  );
}

export function fetchUsersDropdown(): Promise<UserDropdownOption[]> {
  return apiClient.get<UserDropdownOption[]>('/api/v1/core/users/dropdown', {
    allDepartments: 'true'
  });
}

export function fetchSettings(appCode?: string): Promise<SystemSettingRow[]> {
  return apiClient.get<SystemSettingRow[]>('/api/v1/core/settings', {
    appCode: appCode && appCode !== 'all' ? appCode : undefined
  });
}

export function saveSettingsBatchApi(
  settings: Array<{ key: string; value: string }>
): Promise<SystemSettingRow[]> {
  return apiClient.put<SystemSettingRow[]>('/api/v1/core/settings', { settings });
}

export function fetchAuditLogsPaged(params: {
  page: number;
  limit: number;
  appCode?: string;
  username?: string;
  action?: string;
  entityType?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
}): Promise<{ data: AuditLogRow[]; meta?: ApiMeta }> {
  return apiClient.getPaged<AuditLogRow[]>('/api/v1/core/audit-logs', params);
}
