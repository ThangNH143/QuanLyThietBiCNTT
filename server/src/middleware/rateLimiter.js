/**
 * server/src/middleware/rateLimiter.js
 * Real-IP rate limiting middleware behind IIS Reverse Proxy (`trust proxy`).
 * Reference: docs/API-CONTRACTS.md Section 1.3 & 2.1, docs/PROJECT-RULES.md Section 4.4.
 */

import rateLimit from 'express-rate-limit';
import apiResponse from '../shared/apiResponse.js';

/**
 * Extracts normalized client IP address, stripping `:port` if IIS ARR passes `ip:port`
 * in `X-Forwarded-For`.
 *
 * @param {import('express').Request} req
 * @returns {string}
 */
export function extractClientIp(req) {
  const rawIp = String(req.ip || req.socket?.remoteAddress || '127.0.0.1').trim();
  // Strip IPv4 port suffix e.g. "<ipv4>:<port>" -> "<ipv4>"
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(rawIp)) {
    return rawIp.split(':')[0];
  }
  return rawIp;
}

/**
 * Creates an express-rate-limit middleware returning the standard v3.0 429 JSON envelope.
 *
 * @param {object} [options={}]
 * @param {number} [options.windowMs=900000]
 * @param {number} [options.max=300]
 * @param {string} [options.message='Quá nhiều yêu cầu từ địa chỉ IP này. Vui lòng thử lại sau.']
 */
export function createRateLimiter(options = {}) {
  const windowMs = options.windowMs ?? 15 * 60 * 1000;
  const max = options.max ?? 300;
  const message =
    options.message ||
    'Quá nhiều yêu cầu từ địa chỉ IP này. Vui lòng thử lại sau ít phút.';

  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => extractClientIp(req),
    validate: false,
    handler: (req, res) => {
      return apiResponse.error(res, {
        statusCode: 429,
        code: 'TOO_MANY_REQUESTS',
        message,
        requestId: req?.requestId || null
      });
    }
  });
}

/**
 * Strict rate limiter for `POST /api/v1/core/auth/login` (20 attempts per 15 minutes per IP).
 */
export const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Quá nhiều lần thử đăng nhập từ địa chỉ IP này. Vui lòng thử lại sau 15 phút.'
});

/**
 * General API rate limiter for `/api/v1/*` (600 requests per minute per IP for 200 CCU LAN).
 */
export const apiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 600,
  message: 'Hệ thống nhận quá nhiều yêu cầu liên tiếp. Vui lòng thử lại sau.'
});

export default {
  extractClientIp,
  createRateLimiter,
  loginRateLimiter,
  apiRateLimiter
};
