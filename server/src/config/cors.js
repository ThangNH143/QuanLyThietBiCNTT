/**
 * server/src/config/cors.js
 * Explicit CORS configuration for DEV allowlist (Vite dev server) & Same-Origin IIS ARR in Production.
 * Reference: docs/ARCHITECTURE.md Section 2.1, 3.3, 5.1 & docs/PROJECT-RULES.md Section 4.5.
 */

import cors from 'cors';
import env from './env.js';
import AppError from '../shared/AppError.js';

/**
 * Creates CORS options allowing Same-Origin requests (no Origin header)
 * and explicitly whitelisted origins from CORS_ORIGINS in development/test.
 *
 * @param {typeof env} [customEnv=env]
 * @returns {cors.CorsOptions}
 */
export function createCorsOptions(customEnv = env) {
  const allowedOrigins = new Set(customEnv.CORS_ORIGINS || []);

  return {
    origin(requestOrigin, callback) {
      // Requests without Origin header (Same-Origin navigation, IIS proxy, server-to-server)
      if (!requestOrigin) {
        return callback(null, true);
      }

      if (allowedOrigins.has(requestOrigin)) {
        return callback(null, true);
      }

      return callback(
        new AppError(
          `Origin "${requestOrigin}" is not permitted by CORS policy.`,
          403,
          'FORBIDDEN'
        )
      );
    },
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
  };
}

export const corsMiddleware = cors(createCorsOptions(env));
export default corsMiddleware;
