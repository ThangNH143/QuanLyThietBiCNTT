/**
 * server/src/shared/AppError.js
 * Standardized operational error class for QuanLyThietBiCNTT v3.0 REST API Server.
 * Reference: docs/API-CONTRACTS.md Section 1.2 & Section 1.3.
 */

export class AppError extends Error {
  /**
   * @param {string} message - Human-readable Vietnamese error message for the client
   * @param {number} [statusCode=500] - HTTP status code (400, 401, 403, 404, 409, 429, 500)
   * @param {string} [code='INTERNAL_ERROR'] - Machine-readable error code per API-CONTRACTS.md 1.3
   * @param {Array<{ field?: string, message: string }> | Record<string, unknown> | null} [details=null]
   */
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

export default AppError;
