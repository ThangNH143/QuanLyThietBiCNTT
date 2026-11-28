/**
 * server/src/config/env.js
 * Fail-fast environment configuration loader for QuanLyThietBiCNTT v3.0 API Server.
 * Reference: docs/ARCHITECTURE.md Section 3.3 & Section 5.1 (22 standard variables).
 */

import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_ENV_PATH = path.resolve(__dirname, '../../../.env');

dotenv.config({ path: ROOT_ENV_PATH });

/**
 * Normalizes an IIS sub-path (e.g. "/QuanLyThietBiCNTT") so it always starts with "/"
 * and never ends with a trailing "/" (unless empty string for root mount).
 * @param {string} rawPath
 * @returns {string}
 */
export function normalizeBasePath(rawPath) {
  const trimmed = String(rawPath ?? '').trim();
  if (!trimmed || trimmed === '/') {
    return '';
  }
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeadingSlash.replace(/\/+$/, '');
}

/**
 * Parses and validates environment variables with fail-fast checks on required keys.
 * Supports backward-compatible fallback `APP_BASE_PATH ?? App_Base_Path` and `DB_HOST ?? DB_SERVER`.
 *
 * @param {Record<string, string | undefined>} [rawEnv=process.env]
 * @returns {Readonly<{
 *   NODE_ENV: string,
 *   PORT: number,
 *   APP_BASE_PATH: string,
 *   VITE_BASE_PATH: string,
 *   DB_HOST: string,
 *   DB_PORT: number,
 *   DB_DATABASE: string,
 *   DB_USER: string,
 *   DB_PASSWORD: string,
 *   DB_ENCRYPT: boolean,
 *   DB_POOL_MIN: number,
 *   DB_POOL_MAX: number,
 *   SESSION_SECRET: string,
 *   SESSION_COOKIE_NAME: string,
 *   SESSION_COOKIE_PATH: string,
 *   SESSION_TTL_HOURS: number,
 *   COOKIE_SECURE: boolean,
 *   CORS_ORIGINS: string[],
 *   LIBREOFFICE_PATH: string,
 *   PDF_MAX_CONCURRENT: number,
 *   PDF_QUEUE_LIMIT: number,
 *   PDF_TIMEOUT_MS: number
 * }>}
 */
export function loadEnv(rawEnv = process.env) {
  const nodeEnv = String(rawEnv.NODE_ENV || 'development').trim();
  const port = Number.parseInt(String(rawEnv.PORT || '3000').trim(), 10);

  // Dual-Path Tolerant fallback: APP_BASE_PATH ?? App_Base_Path ?? '/QuanLyThietBiCNTT'
  const rawBasePath =
    rawEnv.APP_BASE_PATH !== undefined
      ? rawEnv.APP_BASE_PATH
      : rawEnv.App_Base_Path !== undefined
        ? rawEnv.App_Base_Path
        : '/QuanLyThietBiCNTT';
  const appBasePath = normalizeBasePath(rawBasePath);

  const viteBasePath = String(rawEnv.VITE_BASE_PATH || `${appBasePath || ''}/`).trim();

  const dbHost = String(rawEnv.DB_HOST ?? rawEnv.DB_SERVER ?? '').trim();
  const dbPort = Number.parseInt(String(rawEnv.DB_PORT || '1433').trim(), 10);
  const dbDatabase = String(rawEnv.DB_DATABASE ?? rawEnv.DB_NAME ?? '').trim();
  const dbUser = String(rawEnv.DB_USER ?? '').trim();
  const dbPassword = String(rawEnv.DB_PASSWORD ?? '');
  const dbEncrypt = String(rawEnv.DB_ENCRYPT || 'false').trim().toLowerCase() === 'true';
  const dbPoolMin = Number.parseInt(String(rawEnv.DB_POOL_MIN || '5').trim(), 10);
  const dbPoolMax = Number.parseInt(String(rawEnv.DB_POOL_MAX || '50').trim(), 10);

  const sessionSecret = String(rawEnv.SESSION_SECRET ?? '').trim();
  const sessionCookieName = String(rawEnv.SESSION_COOKIE_NAME || 'bv_lk.sid').trim();
  const sessionCookiePath = String(rawEnv.SESSION_COOKIE_PATH || '/').trim();
  const sessionTtlHours = Number.parseInt(String(rawEnv.SESSION_TTL_HOURS || '8').trim(), 10);
  const cookieSecure = String(rawEnv.COOKIE_SECURE || 'false').trim().toLowerCase() === 'true';

  const corsOrigins = String(rawEnv.CORS_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const libreOfficePath = String(
    rawEnv.LIBREOFFICE_PATH || 'C:\\Program Files\\LibreOffice\\program\\soffice.exe'
  ).trim();
  const pdfMaxConcurrent = Number.parseInt(String(rawEnv.PDF_MAX_CONCURRENT || '2').trim(), 10);
  const pdfQueueLimit = Number.parseInt(String(rawEnv.PDF_QUEUE_LIMIT || '20').trim(), 10);
  const pdfTimeoutMs = Number.parseInt(String(rawEnv.PDF_TIMEOUT_MS || '60000').trim(), 10);

  const missing = [];
  if (!dbHost) missing.push('DB_HOST');
  if (!dbDatabase) missing.push('DB_DATABASE');
  if (!dbUser) missing.push('DB_USER');
  if (!dbPassword) missing.push('DB_PASSWORD');
  if (!sessionSecret) missing.push('SESSION_SECRET');

  if (missing.length > 0) {
    throw new Error(
      `[ENV FAIL-FAST] Missing required environment variable(s): ${missing.join(', ')}`
    );
  }

  if (
    sessionSecret.length < 16 ||
    sessionSecret.startsWith('<change_me') ||
    sessionSecret === 'bv!kCntt13579'
  ) {
    throw new Error(
      '[ENV FAIL-FAST] SESSION_SECRET must be at least 16 characters and not a placeholder or legacy secret.'
    );
  }

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`[ENV FAIL-FAST] Invalid PORT value: ${rawEnv.PORT}`);
  }

  if (!Number.isInteger(dbPoolMin) || dbPoolMin < 0 || !Number.isInteger(dbPoolMax) || dbPoolMax < 1 || dbPoolMin > dbPoolMax) {
    throw new Error(
      `[ENV FAIL-FAST] Invalid DB pool bounds: DB_POOL_MIN=${rawEnv.DB_POOL_MIN}, DB_POOL_MAX=${rawEnv.DB_POOL_MAX}`
    );
  }

  return Object.freeze({
    NODE_ENV: nodeEnv,
    PORT: port,
    APP_BASE_PATH: appBasePath,
    VITE_BASE_PATH: viteBasePath,
    DB_HOST: dbHost,
    DB_PORT: dbPort,
    DB_DATABASE: dbDatabase,
    DB_USER: dbUser,
    DB_PASSWORD: dbPassword,
    DB_ENCRYPT: dbEncrypt,
    DB_POOL_MIN: dbPoolMin,
    DB_POOL_MAX: dbPoolMax,
    SESSION_SECRET: sessionSecret,
    SESSION_COOKIE_NAME: sessionCookieName,
    SESSION_COOKIE_PATH: sessionCookiePath,
    SESSION_TTL_HOURS: sessionTtlHours,
    COOKIE_SECURE: cookieSecure,
    CORS_ORIGINS: corsOrigins,
    LIBREOFFICE_PATH: libreOfficePath,
    PDF_MAX_CONCURRENT: pdfMaxConcurrent,
    PDF_QUEUE_LIMIT: pdfQueueLimit,
    PDF_TIMEOUT_MS: pdfTimeoutMs
  });
}

const env = loadEnv(process.env);

export { env };
export default env;
