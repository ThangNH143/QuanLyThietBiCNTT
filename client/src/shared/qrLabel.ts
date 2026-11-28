/**
 * client/src/shared/qrLabel.ts
 * 100% Offline LAN QR Code URL builder and SVG/DataURL generator for IT Asset tags.
 * Reference: docs/ARCHITECTURE.md Section 4, docs/API-CONTRACTS.md Section 3.3,
 *            docs/UI-DESIGN.md Section 3 & 4.3.
 */

import QRCode from 'qrcode';

export type QrPrintLayoutMode = 'a4-grid' | 'thermal-50x30';

export interface QrLabelDeviceItem {
  id: number;
  code: string;
  name: string;
  deviceTypeName?: string | null;
  deptName?: string | null;
  purchaseDate?: string | null;
}

export interface BuildDeviceQrUrlOptions {
  origin?: string;
  baseUrl?: string;
}

/**
 * Normalizes a Vite `BASE_URL` so it always starts and ends with `/`.
 */
export function normalizeSpaBaseUrl(rawBaseUrl?: string): string {
  const raw = String(rawBaseUrl ?? '/QuanLyThietBiCNTT/').trim();
  if (!raw || raw === '/') {
    return '/';
  }
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

/**
 * Builds the deep-link URL encoded inside every Asset QR label:
 * `${origin}${BASE_URL}devices?profileId=${deviceId}`
 * When scanned on a phone in the hospital LAN, opens the 360° Device Profile directly.
 */
export function buildDeviceQrUrl(
  deviceId: number | string,
  options: BuildDeviceQrUrlOptions = {}
): string {
  const defaultOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:3000';
  const defaultBaseUrl =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : '/QuanLyThietBiCNTT/';

  const origin = String(options.origin ?? defaultOrigin).replace(/\/+$/, '');
  const baseUrl = normalizeSpaBaseUrl(options.baseUrl ?? defaultBaseUrl);

  return `${origin}${baseUrl}devices?profileId=${encodeURIComponent(String(deviceId))}`;
}

/**
 * Generates an offline PNG Data URL (`data:image/png;base64,...`) for a QR payload using bundled `qrcode`.
 * Performs zero external network calls.
 */
export async function generateQrDataUrl(
  payload: string,
  options: { width?: number; margin?: number } = {}
): Promise<string> {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'M',
    width: options.width ?? 148,
    margin: options.margin ?? 1,
    color: {
      dark: '#0F172A',
      light: '#FFFFFF'
    }
  });
}

/**
 * Generates an offline SVG string for crisp thermal/laser printing without canvas dependency in Node/Vitest.
 */
export async function generateQrSvgString(
  payload: string,
  options: { width?: number; margin?: number } = {}
): Promise<string> {
  return QRCode.toString(payload, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    width: options.width ?? 128,
    margin: options.margin ?? 1,
    color: {
      dark: '#0F172A',
      light: '#FFFFFF'
    }
  });
}
