/**
 * server/src/app.js
 * Express 5 Modular REST API Server Application Factory.
 * Reference: docs/ARCHITECTURE.md Section 1, 2, 3.3, 5 & docs/PROJECT-RULES.md Section 4.5, 7.
 *
 * Mandatory Express 5 Middleware Pipeline Order (PROJECT-RULES.md Section 7):
 *  1. `trust proxy` (1 hop for IIS Reverse Proxy ARR)
 *  2. Helmet (100% Offline LAN Content-Security-Policy; conditional HSTS/upgrade-insecure-requests via COOKIE_SECURE)
 *  3. Request ID & Request Logger
 *  4. CORS (explicit DEV allowlist / Same-Origin in Production)
 *  5. BasePath Stripper (Dual-Path Tolerant for `/QuanLyThietBiCNTT` sub-path behind IIS ARR)
 *  6. Body Parsers (`express.json()`, `express.urlencoded()`)
 *  7. Session (`MSSQLStore` -> `bv_lk.sid` HttpOnly cookie)
 *  8. CSRF Protection (`X-CSRF-Token` verification on state-changing `/api` requests)
 *  9. Routes: `/api/v1/healthz`, `/api/v1/core/*`, `/api/v1/itam/*`
 * 10. API 404 JSON Handler (`/api/*splat`)
 * 11. Static `client/dist/` + SPA History Fallback (`GET /*splat` -> `client/dist/index.html`)
 * 12. Global `errorHandler`
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';

import env from './config/env.js';
import { createCorsOptions } from './config/cors.js';
import cors from 'cors';
import sessionMiddlewareDefault from './config/session.js';
import { csrfProtection } from './middleware/csrfMiddleware.js';
import { apiRateLimiter } from './middleware/rateLimiter.js';
import errorHandler from './middleware/errorHandler.js';
import AppError from './shared/AppError.js';
import healthRoutes from './modules/core/health/health.routes.js';
import coreRouter from './modules/core/index.js';
import itamRouter from './modules/itam/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CLIENT_DIST_DIR = path.resolve(__dirname, '../../client/dist');

/**
 * Builds Helmet security headers options tailored for 100% Offline LAN operation.
 * Disables HSTS and `upgrade-insecure-requests` when `COOKIE_SECURE=false` (HTTP LAN Phase 1),
 * and automatically enables them when `COOKIE_SECURE=true` (HTTPS CA Phase 2).
 *
 * @param {typeof env} [customEnv=env]
 */
export function buildHelmetOptions(customEnv = env) {
  /** @type {Record<string, any>} */
  const directives = {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    fontSrc: ["'self'", 'data:'],
    imgSrc: ["'self'", 'data:', 'blob:'],
    connectSrc: ["'self'"],
    frameAncestors: ["'self'"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    upgradeInsecureRequests: customEnv.COOKIE_SECURE ? [] : null
  };

  return {
    contentSecurityPolicy: {
      useDefaults: false,
      directives
    },
    hsts: customEnv.COOKIE_SECURE
      ? {
          maxAge: 31536000,
          includeSubDomains: true
        }
      : false,
    crossOriginEmbedderPolicy: false
  };
}

/**
 * Dual-Path Tolerant BasePath Stripper middleware (`ARCHITECTURE.md` Section 3.3).
 * Allows Express to accept both `/QuanLyThietBiCNTT/api/v1/...` and `/api/v1/...` seamlessly.
 *
 * @param {string} basePath - Normalized base path (e.g. `"/QuanLyThietBiCNTT"`)
 * @returns {import('express').RequestHandler}
 */
export function createBasePathStripper(basePath = env.APP_BASE_PATH) {
  return function basePathStripperMiddleware(req, res, next) {
    res.locals.basePath = basePath;

    if (basePath && req.url.startsWith(basePath)) {
      const nextChar = req.url.charAt(basePath.length);
      if (nextChar === '' || nextChar === '/' || nextChar === '?') {
        const stripped = req.url.slice(basePath.length);
        req.url = stripped.startsWith('/')
          ? stripped
          : stripped.startsWith('?')
            ? `/${stripped}`
            : stripped || '/';
      }
    }

    return next();
  };
}

/**
 * Creates and configures the Express 5 application instance.
 *
 * @param {object} [options={}]
 * @param {typeof env} [options.env=env]
 * @param {import('express').RequestHandler} [options.sessionMiddleware]
 * @param {PromiseLike<any>} [options.dbPool]
 * @param {boolean} [options.enableRateLimit=true]
 * @param {boolean} [options.enableRequestLog]
 * @param {string} [options.clientDistDir]
 * @param {(app: import('express').Express) => void} [options.extendRoutes]
 * @returns {import('express').Express}
 */
export function createApp(options = {}) {
  const activeEnv = options.env || env;
  const app = express();

  if (options.dbPool) {
    app.locals.dbPool = options.dbPool;
  }

  // 1. Trust proxy (1 hop behind IIS ARR Reverse Proxy so req.ip uses X-Forwarded-For)
  app.set('trust proxy', 1);

  // 2. Helmet security headers (Offline LAN CSP)
  app.use(helmet(buildHelmetOptions(activeEnv)));

  // 3. Request ID & Request Logger
  const shouldLog =
    options.enableRequestLog !== undefined
      ? options.enableRequestLog
      : activeEnv.NODE_ENV !== 'test';

  app.use((req, res, next) => {
    const incomingId = req.headers['x-request-id'];
    const requestId =
      typeof incomingId === 'string' && incomingId.trim().length > 0
        ? incomingId.trim()
        : crypto.randomUUID();

    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    if (shouldLog) {
      const startMs = Date.now();
      res.on('finish', () => {
        const elapsedMs = Date.now() - startMs;
        console.log(
          `[HTTP] ${req.method} ${req.originalUrl || req.url} -> ${res.statusCode} (${elapsedMs}ms) [${req.ip}]`
        );
      });
    }

    return next();
  });

  // 4. CORS (explicit DEV allowlist / Same-Origin behind IIS ARR)
  app.use(cors(createCorsOptions(activeEnv)));

  // 5. Dual-Path Tolerant BasePath Stripper (`/QuanLyThietBiCNTT/api/v1/*` -> `/api/v1/*`)
  app.use(createBasePathStripper(activeEnv.APP_BASE_PATH));

  // 6. Body Parsers
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));

  // 7. Session Middleware (`MSSQLStore` -> `bv_lk.sid` HttpOnly)
  app.use(options.sessionMiddleware || sessionMiddlewareDefault);

  // 8. CSRF Protection on `/api/*` state-changing requests
  app.use('/api', csrfProtection);

  // 9. API Rate Limiter & Modular Domain Routes (`/api/v1/*`)
  if (options.enableRateLimit !== false) {
    app.use('/api/v1', apiRateLimiter);
  }

  app.use('/api/v1/healthz', healthRoutes);
  app.use('/api/v1/core', coreRouter);
  app.use('/api/v1/itam', itamRouter);

  if (typeof options.extendRoutes === 'function') {
    options.extendRoutes(app);
  }

  // 10. API 404 JSON Handler (Express 5 `/*splat` wildcard syntax)
  app.all('/api/*splat', (req, _res, next) => {
    return next(
      new AppError(
        `Không tìm thấy đường dẫn API: ${req.method} ${req.originalUrl || req.url}`,
        404,
        'NOT_FOUND'
      )
    );
  });

  app.all('/api', (req, _res, next) => {
    return next(
      new AppError(
        `Không tìm thấy đường dẫn API: ${req.method} ${req.originalUrl || req.url}`,
        404,
        'NOT_FOUND'
      )
    );
  });

  // 11. Static React SPA (`client/dist/`) & SPA History Fallback (`GET /*splat`)
  const clientDistDir = options.clientDistDir || DEFAULT_CLIENT_DIST_DIR;
  const clientIndexHtml = path.join(clientDistDir, 'index.html');

  if (fs.existsSync(clientDistDir)) {
    app.use(
      express.static(clientDistDir, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        }
      })
    );
  }

  app.get(['/', '/*splat'], (req, res, next) => {
    if (fs.existsSync(clientIndexHtml)) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.sendFile(clientIndexHtml);
    }

    return next(
      new AppError(
        `Không tìm thấy tài nguyên: ${req.method} ${req.originalUrl || req.url}`,
        404,
        'NOT_FOUND'
      )
    );
  });

  // 12. Global Error Handler (hides 500 stack traces, maps SQL THROW & AppError to JSON envelope)
  app.use(errorHandler);

  return app;
}

export const app = createApp();
export default app;
