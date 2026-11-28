/**
 * server/src/config/cors.js
 * Explicit CORS configuration for DEV allowlist (Vite dev server) & Same-Origin IIS ARR in Production.
 * Reference: docs/ARCHITECTURE.md Section 2.1, 3.3, 5.1 & docs/PROJECT-RULES.md Section 4.5.
 *
 * Allows:
 *  1. Requests without an `Origin` header (standard navigation, server-to-server).
 *  2. Same-Origin requests where `Origin` matches the server's own `Host` / `X-Forwarded-Host`
 *     or `http(s)://localhost:<PORT>` / `127.0.0.1:<PORT>` (e.g. Vite `<script type="module" crossorigin>`,
 *     `<link rel="stylesheet" crossorigin>`, local WOFF2 fonts, and Same-Origin POST/PUT/DELETE).
 *  3. Explicitly whitelisted origins in `CORS_ORIGINS` (e.g. `http://localhost:5173` in DEV).
 */

import cors from 'cors';
import env from './env.js';
import AppError from '../shared/AppError.js';

/**
 * Normalizes an origin string by stripping any trailing slash.
 * @param {string} rawOrigin
 * @returns {string}
 */
function normalizeOrigin(rawOrigin) {
  return String(rawOrigin || '').trim().replace(/\/+$/, '');
}

/**
 * Checks if `requestOrigin` matches the active request's own Host / X-Forwarded-Host (Same-Origin).
 * @param {string} normalizedOrigin
 * @param {import('express').Request} [req]
 * @returns {boolean}
 */
function isSameOriginRequest(normalizedOrigin, req) {
  if (!req || !normalizedOrigin) {
    return false;
  }
  try {
    const parsedOrigin = new URL(normalizedOrigin);
    const originHost = parsedOrigin.host.toLowerCase();
    const rawForwardedHost = req.headers?.['x-forwarded-host'];
    const forwardedHost = Array.isArray(rawForwardedHost)
      ? rawForwardedHost[0]
      : rawForwardedHost;
    const reqHost = String(forwardedHost || req.headers?.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();

    return Boolean(reqHost && originHost === reqHost);
  } catch {
    return false;
  }
}

/**
 * Builds the set of explicitly allowed origins from `customEnv`.
 * Always includes the server's own localhost/127.0.0.1 port in addition to `CORS_ORIGINS`.
 * @param {typeof env} [customEnv=env]
 * @returns {Set<string>}
 */
export function buildAllowedOriginsSet(customEnv = env) {
  const port = customEnv.PORT || 3000;
  const origins = [
    ...(customEnv.CORS_ORIGINS || []),
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
    `https://localhost:${port}`,
    `https://127.0.0.1:${port}`
  ];
  return new Set(origins.map(normalizeOrigin).filter(Boolean));
}

/**
 * Creates CORS options or delegate for `cors()` middleware.
 * Supports both Same-Origin (`Origin` matching `Host` or `localhost:<PORT>`) and `CORS_ORIGINS`.
 *
 * @param {typeof env} [customEnv=env]
 * @returns {cors.CorsOptionsDelegate<import('express').Request>}
 */
export function createCorsOptions(customEnv = env) {
  const allowedOrigins = buildAllowedOriginsSet(customEnv);

  return function corsOptionsDelegate(req, callback) {
    const rawOrigin = req?.headers?.origin;
    const normalized = normalizeOrigin(rawOrigin);

    if (
      !normalized ||
      allowedOrigins.has(normalized) ||
      isSameOriginRequest(normalized, req)
    ) {
      return callback(null, {
        origin: true,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: [
          'Content-Type',
          'Authorization',
          'X-CSRF-Token',
          'Idempotency-Key',
          'X-Requested-With'
        ],
        exposedHeaders: ['Content-Disposition', 'X-Request-Id'],
        maxAge: 600
      });
    }

    return callback(
      new AppError(
        `Origin "${rawOrigin}" is not permitted by CORS policy.`,
        403,
        'FORBIDDEN'
      )
    );
  };
}

export const corsMiddleware = cors(createCorsOptions(env));
export default corsMiddleware;
