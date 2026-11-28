/**
 * server/src/middleware/csrfMiddleware.js
 * Session-bound CSRF Token generation and verification middleware (`X-CSRF-Token`).
 * Reference: docs/ARCHITECTURE.md Section 2.2, docs/API-CONTRACTS.md Section 1.3, 1.4, 2.1,
 *            docs/PROJECT-RULES.md Section 4.3.
 */

import crypto from 'node:crypto';
import AppError from '../shared/AppError.js';
import apiResponse from '../shared/apiResponse.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Ensures the current session has a 32-byte hex CSRF token and returns it.
 * If no session object is attached yet, throws 500 or initializes a fallback container.
 *
 * @param {import('express').Request} req
 * @param {{ rotate?: boolean }} [options={}]
 * @returns {string}
 */
export function ensureCsrfToken(req, options = {}) {
  if (!req.session) {
    throw new AppError(
      'Không thể khởi tạo phiên bảo mật CSRF.',
      500,
      'INTERNAL_ERROR'
    );
  }

  if (options.rotate || typeof req.session.csrfToken !== 'string' || req.session.csrfToken.length < 32) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }

  return req.session.csrfToken;
}

/**
 * Constant-time comparison between expected session CSRF token and client header token.
 * @param {string | undefined} expectedToken
 * @param {string | undefined} providedToken
 * @returns {boolean}
 */
export function verifyCsrfTokenValue(expectedToken, providedToken) {
  if (
    typeof expectedToken !== 'string' ||
    typeof providedToken !== 'string' ||
    expectedToken.length === 0 ||
    providedToken.length === 0
  ) {
    return false;
  }

  const expectedBuf = Buffer.from(expectedToken, 'utf8');
  const providedBuf = Buffer.from(providedToken, 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Route handler for `GET /api/v1/core/auth/csrf`.
 * Initializes `req.session.csrfToken` and returns `{ csrfToken }` in the standard JSON envelope.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
export function csrfTokenHandler(req, res, next) {
  try {
    const csrfToken = ensureCsrfToken(req);
    return apiResponse.success(res, { csrfToken }, 'OK');
  } catch (err) {
    return next(err);
  }
}

/**
 * Express middleware enforcing `X-CSRF-Token` validation on all state-changing requests
 * (`POST`, `PUT`, `PATCH`, `DELETE`).
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} _res
 * @param {import('express').NextFunction} next
 */
export function csrfProtection(req, _res, next) {
  const method = String(req.method || 'GET').toUpperCase();
  if (SAFE_METHODS.has(method)) {
    return next();
  }

  const expectedToken = req.session?.csrfToken;
  const headerVal =
    req.headers?.['x-csrf-token'] ??
    req.get?.('X-CSRF-Token');
  const providedToken = Array.isArray(headerVal) ? headerVal[0] : headerVal;

  if (!verifyCsrfTokenValue(expectedToken, providedToken)) {
    return next(
      new AppError(
        'Mã bảo mật CSRF không hợp lệ hoặc bị thiếu (X-CSRF-Token).',
        403,
        'FORBIDDEN'
      )
    );
  }

  return next();
}

export default csrfProtection;
