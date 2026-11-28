/**
 * client/src/shared/apiClient.ts
 * Centralized REST API Client for QuanLyThietBiCNTT v3.0 SPA (BVĐKKV Long Khánh).
 * Reference: docs/ARCHITECTURE.md Section 3.3, docs/API-CONTRACTS.md Section 1.2–1.4,
 *            docs/PROJECT-RULES.md Section 4.2, 4.3, 5.3.
 *
 * Security & Architecture Guarantees:
 *  1. Automatically prefixes `${import.meta.env.BASE_URL}api/v1/...` (Dual-Path IIS ARR compatible).
 *  2. Always sends `credentials: 'include'` for HttpOnly SSO cookie `bv_lk.sid`.
 *  3. Stores CSRF token (`X-CSRF-Token`) ONLY in JS RAM (NEVER in localStorage or sessionStorage).
 *  4. Automatically fetches `/api/v1/core/auth/csrf` before state-changing requests (`POST/PUT/PATCH/DELETE`).
 *  5. Supports `Idempotency-Key` header for double-submit protection.
 *  6. Dispatches standardized events for:
 *     - `401 UNAUTHENTICATED` (with `?next=` preservation for mobile QR deep-links `/devices?profileId=<id>`)
 *     - `403 PASSWORD_CHANGE_REQUIRED` (triggers mandatory non-closable password change modal)
 *     - `409 CONCURRENT_MODIFICATION` (triggers stale `rowVersion` reload prompt)
 */

import type {
  ApiEnvelope,
  ApiErrorCode,
  ApiFieldError,
  ApiMeta,
  ApiSuccessEnvelope
} from './types';
import { normalizeSpaBaseUrl } from './qrLabel';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * In-memory CSRF token holder (RAM only — strictly zero Web Storage usage per PROJECT-RULES.md 4.2 & 4.3).
 */
let csrfTokenInMemory: string | null = null;
let pendingCsrfFetchPromise: Promise<string> | null = null;

export function getCsrfToken(): string | null {
  return csrfTokenInMemory;
}

export function setCsrfToken(token: string | null): void {
  csrfTokenInMemory = token && token.trim().length > 0 ? token.trim() : null;
}

export function clearCsrfToken(): void {
  csrfTokenInMemory = null;
  pendingCsrfFetchPromise = null;
}

/**
 * Standardized API Error thrown by `apiClient` for all 4xx/5xx responses.
 */
export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: ApiErrorCode | (string & {});
  public readonly details: ApiFieldError[];
  public readonly requestId: string | null;
  public readonly fieldErrors: Record<string, string>;

  constructor(params: {
    status: number;
    code: ApiErrorCode | (string & {});
    message: string;
    details?: ApiFieldError[] | null;
    requestId?: string | null;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.code = params.code;
    this.details = Array.isArray(params.details) ? params.details : [];
    this.requestId = params.requestId ?? null;

    const map: Record<string, string> = {};
    for (const item of this.details) {
      if (item && typeof item.field === 'string' && item.field && !map[item.field]) {
        map[item.field] = item.message;
      }
    }
    this.fieldErrors = map;
  }
}

export interface ApiClientEventHandlers {
  onUnauthorized?: (info: { loginRedirectUrl: string; error: ApiClientError }) => void;
  onPasswordChangeRequired?: (error: ApiClientError) => void;
  onConcurrentModification?: (error: ApiClientError) => void;
  onForbidden?: (error: ApiClientError) => void;
}

let eventHandlers: ApiClientEventHandlers = {};

export function registerApiClientHandlers(handlers: ApiClientEventHandlers): () => void {
  eventHandlers = { ...eventHandlers, ...handlers };
  return () => {
    eventHandlers = {};
  };
}

/**
 * Resolves the active SPA `BASE_URL` (defaults to `import.meta.env.BASE_URL` or `'/QuanLyThietBiCNTT/'`).
 */
export function getSpaBaseUrl(overrideBaseUrl?: string): string {
  const raw =
    overrideBaseUrl ??
    (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : '/QuanLyThietBiCNTT/');
  return normalizeSpaBaseUrl(raw);
}

/**
 * Builds a full API URL prefixed with `BASE_URL` (e.g., `/QuanLyThietBiCNTT/api/v1/itam/devices`)
 * and serializes optional query parameters cleanly.
 */
export function buildApiUrl(
  endpoint: string,
  params?: Record<string, string | number | boolean | null | undefined>,
  overrideBaseUrl?: string
): string {
  const baseUrl = getSpaBaseUrl(overrideBaseUrl);
  const trimmed = endpoint.trim();

  let relativeApiPath: string;
  if (trimmed.startsWith(`${baseUrl}api/`)) {
    relativeApiPath = trimmed.slice(baseUrl.length);
  } else if (trimmed.startsWith('/api/')) {
    relativeApiPath = trimmed.slice(1);
  } else if (trimmed.startsWith('api/')) {
    relativeApiPath = trimmed;
  } else if (trimmed.startsWith('/v1/')) {
    relativeApiPath = `api${trimmed}`;
  } else if (trimmed.startsWith('v1/')) {
    relativeApiPath = `api/${trimmed}`;
  } else {
    const cleanResource = trimmed.replace(/^\/+/, '');
    relativeApiPath = `api/v1/${cleanResource}`;
  }

  const fullPath = `${baseUrl}${relativeApiPath}`;

  if (!params) {
    return fullPath;
  }

  const searchParams = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== null && val !== '') {
      searchParams.append(key, String(val));
    }
  }

  const queryString = searchParams.toString();
  if (!queryString) {
    return fullPath;
  }

  return fullPath.includes('?') ? `${fullPath}&${queryString}` : `${fullPath}?${queryString}`;
}

/**
 * Builds the `/login?next=<encodedPath>` redirect URL when a 401 occurs.
 * Preserves deep-links such as `/devices?profileId=42` for mobile QR scanning (`API-CONTRACTS.md` 1.3 & 3.3).
 */
export function buildLoginRedirectUrl(
  currentPathAndSearch?: string,
  overrideBaseUrl?: string
): string {
  const baseUrl = getSpaBaseUrl(overrideBaseUrl);
  const baseWithoutTrailing = baseUrl === '/' ? '' : baseUrl.replace(/\/+$/, '');

  const rawCurrent =
    currentPathAndSearch ??
    (typeof window !== 'undefined' && window.location
      ? `${window.location.pathname}${window.location.search}`
      : '/');

  let appRelativePath = rawCurrent.trim() || '/';
  if (baseWithoutTrailing && appRelativePath.startsWith(baseWithoutTrailing)) {
    appRelativePath = appRelativePath.slice(baseWithoutTrailing.length) || '/';
  }
  if (!appRelativePath.startsWith('/')) {
    appRelativePath = `/${appRelativePath}`;
  }

  // Avoid recursive ?next=/login redirects
  if (appRelativePath === '/login' || appRelativePath.startsWith('/login?')) {
    return `${baseUrl}login`;
  }

  return `${baseUrl}login?next=${encodeURIComponent(appRelativePath)}`;
}

/**
 * Generates a unique `Idempotency-Key` header value for double-submit protection
 * (`POST /devices/import/commit`, `POST /printer-ink/receipts`, `POST /printer-ink/logs`).
 */
export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  params?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  idempotencyKey?: string | boolean;
  skipCsrf?: boolean;
  currentPath?: string;
}

/**
 * Fetches `/api/v1/core/auth/csrf` and stores the token in JS RAM.
 */
export async function fetchCsrfToken(options: {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
} = {}): Promise<string> {
  if (pendingCsrfFetchPromise) {
    return pendingCsrfFetchPromise;
  }

  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const url = buildApiUrl('/api/v1/core/auth/csrf', undefined, options.baseUrl);

  pendingCsrfFetchPromise = (async () => {
    try {
      const response = await fetchFn(url, {
        method: 'GET',
        credentials: 'include',
        headers: {
          Accept: 'application/json'
        }
      });

      const payload = (await response.json()) as ApiEnvelope<{ csrfToken: string }>;
      if (!response.ok || !payload.success || !payload.data?.csrfToken) {
        throw new ApiClientError({
          status: response.status || 500,
          code: !payload.success ? payload.error.code : 'INTERNAL_ERROR',
          message: !payload.success
            ? payload.error.message
            : 'Không thể khởi tạo mã bảo mật CSRF.'
        });
      }

      setCsrfToken(payload.data.csrfToken);
      return payload.data.csrfToken;
    } finally {
      pendingCsrfFetchPromise = null;
    }
  })();

  return pendingCsrfFetchPromise;
}

/**
 * Core typed request function that returns the full `ApiSuccessEnvelope<T>` (`{ success, message, data, meta }`).
 */
export async function apiRequestEnvelope<T>(
  endpoint: string,
  options: ApiRequestOptions = {}
): Promise<ApiSuccessEnvelope<T>> {
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const method = String(options.method || 'GET').toUpperCase();
  const url = buildApiUrl(endpoint, options.params, options.baseUrl);

  const headers = new Headers(options.headers || {});
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  let serializedBody: BodyInit | undefined;
  if (options.body !== undefined && options.body !== null) {
    if (
      typeof options.body === 'string' ||
      options.body instanceof FormData ||
      options.body instanceof URLSearchParams ||
      options.body instanceof Blob
    ) {
      serializedBody = options.body as BodyInit;
    } else {
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      serializedBody = JSON.stringify(options.body);
    }
  }

  // Attach Idempotency-Key when requested
  if (options.idempotencyKey) {
    const keyVal =
      typeof options.idempotencyKey === 'string'
        ? options.idempotencyKey
        : generateIdempotencyKey();
    headers.set('Idempotency-Key', keyVal);
  }

  // Automatically attach X-CSRF-Token from RAM for POST / PUT / PATCH / DELETE
  if (STATE_CHANGING_METHODS.has(method) && !options.skipCsrf) {
    let token = getCsrfToken();
    if (!token) {
      token = await fetchCsrfToken({
        baseUrl: options.baseUrl,
        fetchImpl: fetchFn
      });
    }
    if (token) {
      headers.set('X-CSRF-Token', token);
    }
  }

  const response = await fetchFn(url, {
    ...options,
    method,
    credentials: 'include',
    headers,
    body: serializedBody
  });

  const requestIdHeader = response.headers?.get?.('X-Request-Id') ?? null;

  let parsedJson: ApiEnvelope<T> | null = null;
  try {
    parsedJson = (await response.json()) as ApiEnvelope<T>;
  } catch {
    parsedJson = null;
  }

  // Update CSRF token in RAM if response data includes a freshly rotated csrfToken (e.g. POST /auth/login)
  if (
    parsedJson &&
    parsedJson.success &&
    parsedJson.data &&
    typeof parsedJson.data === 'object' &&
    'csrfToken' in parsedJson.data &&
    typeof (parsedJson.data as { csrfToken?: unknown }).csrfToken === 'string'
  ) {
    setCsrfToken((parsedJson.data as { csrfToken: string }).csrfToken);
  }

  if (!response.ok || !parsedJson || !parsedJson.success) {
    const errorPayload =
      parsedJson && !parsedJson.success
        ? parsedJson.error
        : {
            code: response.status === 401 ? 'UNAUTHENTICATED' : 'INTERNAL_ERROR',
            message: `Yêu cầu thất bại (HTTP ${response.status}).`,
            details: null,
            requestId: requestIdHeader
          };

    const apiError = new ApiClientError({
      status: response.status || 500,
      code: errorPayload.code || 'INTERNAL_ERROR',
      message: errorPayload.message || 'Đã xảy ra lỗi khi kết nối máy chủ.',
      details: errorPayload.details ?? null,
      requestId: errorPayload.requestId ?? requestIdHeader
    });

    if (apiError.status === 401 || apiError.code === 'UNAUTHENTICATED') {
      clearCsrfToken();
      const loginRedirectUrl = buildLoginRedirectUrl(options.currentPath, options.baseUrl);
      eventHandlers.onUnauthorized?.({ loginRedirectUrl, error: apiError });
    } else if (apiError.status === 403 && apiError.code === 'PASSWORD_CHANGE_REQUIRED') {
      eventHandlers.onPasswordChangeRequired?.(apiError);
    } else if (apiError.status === 403) {
      eventHandlers.onForbidden?.(apiError);
    } else if (apiError.status === 409 && apiError.code === 'CONCURRENT_MODIFICATION') {
      eventHandlers.onConcurrentModification?.(apiError);
    }

    throw apiError;
  }

  return parsedJson;
}

/**
 * Convenience typed wrapper returning `data` directly (or `{ data, meta }` for paged calls).
 */
export async function apiRequest<T>(
  endpoint: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const envelope = await apiRequestEnvelope<T>(endpoint, options);
  return envelope.data;
}

export const apiClient = {
  buildApiUrl,
  buildLoginRedirectUrl,
  getCsrfToken,
  setCsrfToken,
  clearCsrfToken,
  fetchCsrfToken,
  generateIdempotencyKey,
  registerApiClientHandlers,
  requestEnvelope: apiRequestEnvelope,
  request: apiRequest,
  get<T>(
    endpoint: string,
    params?: Record<string, string | number | boolean | null | undefined>,
    options: Omit<ApiRequestOptions, 'method' | 'params'> = {}
  ): Promise<T> {
    return apiRequest<T>(endpoint, { ...options, method: 'GET', params });
  },
  getPaged<T>(
    endpoint: string,
    params?: Record<string, string | number | boolean | null | undefined>,
    options: Omit<ApiRequestOptions, 'method' | 'params'> = {}
  ): Promise<{ data: T; meta?: ApiMeta }> {
    return apiRequestEnvelope<T>(endpoint, { ...options, method: 'GET', params }).then((env) => ({
      data: env.data,
      meta: env.meta
    }));
  },
  post<T>(
    endpoint: string,
    body?: unknown,
    options: Omit<ApiRequestOptions, 'method' | 'body'> = {}
  ): Promise<T> {
    return apiRequest<T>(endpoint, { ...options, method: 'POST', body });
  },
  put<T>(
    endpoint: string,
    body?: unknown,
    options: Omit<ApiRequestOptions, 'method' | 'body'> = {}
  ): Promise<T> {
    return apiRequest<T>(endpoint, { ...options, method: 'PUT', body });
  },
  patch<T>(
    endpoint: string,
    body?: unknown,
    options: Omit<ApiRequestOptions, 'method' | 'body'> = {}
  ): Promise<T> {
    return apiRequest<T>(endpoint, { ...options, method: 'PATCH', body });
  },
  delete<T>(
    endpoint: string,
    options: Omit<ApiRequestOptions, 'method'> = {}
  ): Promise<T> {
    return apiRequest<T>(endpoint, { ...options, method: 'DELETE' });
  }
};

export default apiClient;
