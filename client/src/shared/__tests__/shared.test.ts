/**
 * client/src/shared/__tests__/shared.test.ts
 * Unit test suite (Vitest) for Phase 2B Task T2.8:
 *  - `apiClient.ts` (BASE_URL concatenation, RAM CSRF token injection, Idempotency-Key,
 *    401 UNAUTHENTICATED with `?next=` mobile QR preservation, 403 PASSWORD_CHANGE_REQUIRED,
 *    409 CONCURRENT_MODIFICATION, 400 VALIDATION_ERROR fieldErrors)
 *  - `formatters.ts` (dd/MM/yyyy, sentinel 1900-01-01 cleanup, 1.500.000 đ currency, removeVietnameseTones)
 *  - `qrLabel.ts` (100% offline LAN QR deep-link URL & SVG/DataURL generation)
 *  - `RequireRole.tsx` (`hasRequiredRole` for admin / technician / viewer)
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiClient,
  ApiClientError,
  buildApiUrl,
  buildLoginRedirectUrl,
  clearCsrfToken,
  getCsrfToken,
  registerApiClientHandlers,
  setCsrfToken
} from '../apiClient';
import {
  formatCurrencyVnd,
  formatDateVi,
  formatMonthYearVi,
  formatNumberVi,
  isValidBusinessDate,
  parseViDateToIso,
  removeVietnameseTones
} from '../formatters';
import { buildDeviceQrUrl, generateQrDataUrl, generateQrSvgString } from '../qrLabel';
import { hasRequiredRole } from '../../design-system/components/RequireRole';

describe('T2.8 — client/src/shared/apiClient.ts', () => {
  beforeEach(() => {
    clearCsrfToken();
    registerApiClientHandlers({});
  });

  it('automatically prefixes BASE_URL (/QuanLyThietBiCNTT/) and serializes query params cleanly', () => {
    expect(buildApiUrl('/api/v1/healthz', undefined, '/QuanLyThietBiCNTT/')).toBe(
      '/QuanLyThietBiCNTT/api/v1/healthz'
    );

    expect(
      buildApiUrl(
        'itam/devices',
        { page: 2, limit: 20, usageStatus: 'in_use', emptyVal: '', nullVal: null },
        '/QuanLyThietBiCNTT/'
      )
    ).toBe('/QuanLyThietBiCNTT/api/v1/itam/devices?page=2&limit=20&usageStatus=in_use');

    expect(buildApiUrl('/api/v1/core/auth/csrf', undefined, '/')).toBe('/api/v1/core/auth/csrf');
  });

  it('fetches CSRF token into RAM and attaches X-CSRF-Token & Idempotency-Key on state-changing POST', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];

    const mockFetch: typeof fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });

      if (url.endsWith('/api/v1/core/auth/csrf')) {
        return new Response(
          JSON.stringify({
            success: true,
            message: 'OK',
            data: { csrfToken: 'ram-csrf-token-1234567890abcdef' }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          message: 'Created',
          data: { id: 411, code: 'MT-KNOI-10' }
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    expect(getCsrfToken()).toBeNull();

    const created = await apiClient.post<{ id: number; code: string }>(
      '/api/v1/itam/devices',
      { code: 'MT-KNOI-10', name: 'Máy tính Khoa Nội 10' },
      {
        baseUrl: '/QuanLyThietBiCNTT/',
        fetchImpl: mockFetch,
        idempotencyKey: 'idem-uuid-001'
      }
    );

    expect(created).toEqual({ id: 411, code: 'MT-KNOI-10' });
    expect(getCsrfToken()).toBe('ram-csrf-token-1234567890abcdef');
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe('/QuanLyThietBiCNTT/api/v1/core/auth/csrf');
    expect(calls[1].url).toBe('/QuanLyThietBiCNTT/api/v1/itam/devices');

    const postHeaders = new Headers(calls[1].init?.headers);
    expect(postHeaders.get('X-CSRF-Token')).toBe('ram-csrf-token-1234567890abcdef');
    expect(postHeaders.get('Idempotency-Key')).toBe('idem-uuid-001');
    expect(calls[1].init?.credentials).toBe('include');
  });

  it('handles 401 UNAUTHENTICATED by clearing RAM CSRF and building ?next= redirect for mobile QR deep-links', async () => {
    setCsrfToken('existing-csrf-token');

    let capturedRedirect = '';
    registerApiClientHandlers({
      onUnauthorized: ({ loginRedirectUrl }) => {
        capturedRedirect = loginRedirectUrl;
      }
    });

    const mockFetch: typeof fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          success: false,
          error: {
            code: 'UNAUTHENTICATED',
            message: 'Phiên đăng nhập đã hết hạn.'
          }
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    await expect(
      apiClient.get('/api/v1/itam/devices/101/profile-360', undefined, {
        baseUrl: '/QuanLyThietBiCNTT/',
        currentPath: '/QuanLyThietBiCNTT/devices?profileId=101',
        fetchImpl: mockFetch
      })
    ).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED'
    });

    expect(getCsrfToken()).toBeNull();
    expect(capturedRedirect).toBe(
      '/QuanLyThietBiCNTT/login?next=%2Fdevices%3FprofileId%3D101'
    );
    expect(
      buildLoginRedirectUrl('/QuanLyThietBiCNTT/devices?profileId=42', '/QuanLyThietBiCNTT/')
    ).toBe('/QuanLyThietBiCNTT/login?next=%2Fdevices%3FprofileId%3D42');
  });

  it('handles 403 PASSWORD_CHANGE_REQUIRED and triggers mandatory password change callback', async () => {
    let passwordChangeTriggered = false;
    registerApiClientHandlers({
      onPasswordChangeRequired: () => {
        passwordChangeTriggered = true;
      }
    });

    const mockFetch: typeof fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          success: false,
          error: {
            code: 'PASSWORD_CHANGE_REQUIRED',
            message: 'Vui lòng đổi mật khẩu tạm ở lần đăng nhập đầu tiên.'
          }
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    await expect(
      apiClient.get('/api/v1/itam/devices', undefined, {
        baseUrl: '/QuanLyThietBiCNTT/',
        fetchImpl: mockFetch
      })
    ).rejects.toMatchObject({
      status: 403,
      code: 'PASSWORD_CHANGE_REQUIRED'
    });

    expect(passwordChangeTriggered).toBe(true);
  });

  it('handles 409 CONCURRENT_MODIFICATION (rowVersion mismatch) and triggers reload prompt handler', async () => {
    setCsrfToken('active-csrf-token');
    let conflictMessage = '';

    registerApiClientHandlers({
      onConcurrentModification: (err) => {
        conflictMessage = err.message;
      }
    });

    const mockFetch: typeof fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          success: false,
          error: {
            code: 'CONCURRENT_MODIFICATION',
            message: 'Bản ghi vừa được người khác cập nhật (lệch rowVersion).'
          }
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    await expect(
      apiClient.put(
        '/api/v1/itam/devices/101',
        { name: 'Updated', rowVersion: 'AAAAAAAAB9E=' },
        { baseUrl: '/QuanLyThietBiCNTT/', fetchImpl: mockFetch }
      )
    ).rejects.toMatchObject({
      status: 409,
      code: 'CONCURRENT_MODIFICATION'
    });

    expect(conflictMessage).toContain('rowVersion');
  });

  it('maps 400 VALIDATION_ERROR details array into fieldErrors dictionary for inline form errors', async () => {
    setCsrfToken('active-csrf-token');

    const mockFetch: typeof fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Dữ liệu đầu vào không hợp lệ',
            details: [
              { field: 'code', message: 'Mã thiết bị không được để trống' },
              { field: 'purchaseDate', message: 'Ngày mua không hợp lệ' }
            ]
          }
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    try {
      await apiClient.post(
        '/api/v1/itam/devices',
        {},
        { baseUrl: '/QuanLyThietBiCNTT/', fetchImpl: mockFetch }
      );
      expect.unreachable('Should have thrown ApiClientError');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      const apiErr = err as ApiClientError;
      expect(apiErr.status).toBe(400);
      expect(apiErr.code).toBe('VALIDATION_ERROR');
      expect(apiErr.fieldErrors).toEqual({
        code: 'Mã thiết bị không được để trống',
        purchaseDate: 'Ngày mua không hợp lệ'
      });
    }
  });
});

describe('T2.8 — client/src/shared/formatters.ts', () => {
  it('formats Vietnamese dates (dd/MM/yyyy) and suppresses sentinel 1900-01-01', () => {
    expect(formatDateVi('2026-11-28')).toBe('28/11/2026');
    expect(formatDateVi('1900-01-01')).toBe('—');
    expect(formatDateVi('1900-01-01T00:00:00.000Z')).toBe('—');
    expect(formatDateVi(null)).toBe('—');
    expect(isValidBusinessDate('1900-01-01')).toBe(false);
    expect(isValidBusinessDate('2026-11-28')).toBe(true);
    expect(formatMonthYearVi('2027-11-15')).toBe('11/2027');
    expect(parseViDateToIso('28/11/2026')).toBe('2026-11-28');
  });

  it('formats Vietnamese currency (1.500.000 đ) and numbers (2.154)', () => {
    expect(formatCurrencyVnd(1500000)).toBe('1.500.000 đ');
    expect(formatCurrencyVnd(0)).toBe('0 đ');
    expect(formatNumberVi(2154)).toBe('2.154');
    expect(formatNumberVi(410)).toBe('410');
  });

  it('normalizes Vietnamese tones for accent-insensitive search', () => {
    expect(removeVietnameseTones('Bệnh viện Đa khoa Khu vực Long Khánh')).toBe(
      'benh vien da khoa khu vuc long khanh'
    );
    expect(removeVietnameseTones('Phòng Chẩn Đoán Hình Ảnh')).toBe('phong chan doan hinh anh');
  });
});

describe('T2.8 — client/src/shared/qrLabel.ts & RequireRole', () => {
  it('builds offline LAN QR deep-links and generates QR DataURL / SVG offline', async () => {
    const url = buildDeviceQrUrl(101, {
      origin: 'http://localhost:3000',
      baseUrl: '/QuanLyThietBiCNTT/'
    });
    expect(url).toBe('http://localhost:3000/QuanLyThietBiCNTT/devices?profileId=101');

    const svg = await generateQrSvgString(url);
    expect(svg).toContain('<svg');

    const dataUrl = await generateQrDataUrl(url);
    expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('evaluates RBAC role permissions accurately for admin, technician, and viewer', () => {
    expect(hasRequiredRole('admin', ['admin'])).toBe(true);
    expect(hasRequiredRole('technician', ['admin'])).toBe(false);
    expect(hasRequiredRole('viewer', ['admin', 'technician'])).toBe(false);
    expect(hasRequiredRole('technician', ['admin', 'technician'])).toBe(true);
    expect(hasRequiredRole('admin', undefined, 'technician')).toBe(true);
    expect(hasRequiredRole('viewer', undefined, 'technician')).toBe(false);
  });
});
