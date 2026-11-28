/**
 * client/src/shared/types.ts
 * Core TypeScript interfaces and types for QuanLyThietBiCNTT v3.0 SPA.
 * Matches 100% with docs/API-CONTRACTS.md Section 1.2, 1.3, 2.1 & docs/UI-DESIGN.md Section 1.2.
 */

export type UserRole = 'admin' | 'technician' | 'viewer';

export type AppCode = 'global' | 'itam' | 'reports' | 'helpdesk' | (string & {});

export interface AuthAccount {
  id: number;
  username: string;
  fullName: string;
  role: UserRole;
  deptName?: string | null;
  userId?: number | null;
  mustChangePassword: boolean;
  apps: AppCode[];
}

export interface ApiPaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface ApiMeta {
  pagination?: ApiPaginationMeta;
  filters?: Record<string, unknown>;
  truncated?: boolean;
  [key: string]: unknown;
}

export interface ApiFieldError {
  field: string;
  message: string;
}

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'PASSWORD_CHANGE_REQUIRED'
  | 'NOT_FOUND'
  | 'BUSINESS_RULE_VIOLATION'
  | 'CONCURRENT_MODIFICATION'
  | 'TOO_MANY_REQUESTS'
  | 'INTERNAL_ERROR'
  | 'BAD_REQUEST';

export interface ApiErrorPayload {
  code: ApiErrorCode | (string & {});
  message: string;
  details?: ApiFieldError[] | null;
  requestId?: string | null;
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  message: string;
  data: T;
  meta?: ApiMeta;
}

export interface ApiErrorEnvelope {
  success: false;
  error: ApiErrorPayload;
}

export type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;

/**
 * Standard Status Values (docs/UI-DESIGN.md Section 1.2)
 */
export type DeviceUsageStatus = 'in_use' | 'in_stock' | 'under_repair' | 'inactive';

export type WarrantyStatus = 'valid' | 'expiring' | 'expired' | 'none';

export type RepairStatus = 'opened' | 'in-progress' | 'completed' | 'canceled';

export type InkAlertStatus =
  | 'negative_stock'
  | 'replace_cartridge'
  | 'low_stock'
  | 'check_drum'
  | 'normal';
