/**
 * server/src/middleware/errorHandler.js
 * Global Express 5 Error Handling Middleware.
 * Reference: docs/API-CONTRACTS.md Section 1.2 & 1.3, docs/PROJECT-RULES.md Section 3.5 & 4.6.
 *
 * Key guarantees:
 *  1. Maps SQL Server THROW codes:
 *     - 50001 -> 400 VALIDATION_ERROR
 *     - 50004 -> 404 NOT_FOUND
 *     - 50009 -> 409 BUSINESS_RULE_VIOLATION
 *     - 50010 -> 409 CONCURRENT_MODIFICATION
 *     - 2627 / 2601 -> 409 BUSINESS_RULE_VIOLATION (Unique constraint)
 *     - 547 -> 409 BUSINESS_RULE_VIOLATION (Foreign key / Check constraint)
 *  2. Maps ZodError -> 400 VALIDATION_ERROR with `{ field, message }[]` details.
 *  3. Maps AppError -> exact statusCode, code, message, details.
 *  4. Hides 100% of `err.stack` and raw SQL internal messages on 500 errors (`INTERNAL_ERROR`).
 */

import apiResponse from '../shared/apiResponse.js';
import { formatZodIssues } from './validate.js';

/**
 * Extracts a numeric SQL Server error code from an mssql / tedious Error object.
 * @param {any} err
 * @returns {number | null}
 */
export function extractSqlErrorNumber(err) {
  if (!err || typeof err !== 'object') {
    return null;
  }
  const candidates = [
    err.number,
    err.originalError?.number,
    err.originalError?.info?.number,
    err.info?.number
  ];
  for (const num of candidates) {
    if (typeof num === 'number' && Number.isInteger(num)) {
      return num;
    }
  }
  return null;
}

/**
 * Global Express 4-argument error middleware.
 * @param {any} err
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} _next
 */
export function errorHandler(err, req, res, _next) {
  const requestId = req?.requestId || req?.id || null;

  // 1. ZodError thrown directly
  if (err?.name === 'ZodError' || Array.isArray(err?.issues)) {
    return apiResponse.error(res, {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Dữ liệu đầu vào không hợp lệ.',
      details: formatZodIssues(err),
      requestId
    });
  }

  // 2. Malformed JSON payload from express.json()
  if (err instanceof SyntaxError && (err.status === 400 || err.statusCode === 400) && 'body' in err) {
    return apiResponse.error(res, {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Định dạng dữ liệu JSON không hợp lệ.',
      requestId
    });
  }

  // 3. SQL Server custom THROW (50001, 50004, 50009, 50010) & constraint numbers (2627, 2601, 547)
  const sqlNumber = extractSqlErrorNumber(err);
  if (sqlNumber !== null) {
    const sqlMessage =
      err.originalError?.info?.message ||
      err.message ||
      'Lỗi xử lý dữ liệu.';

    if (sqlNumber === 50001) {
      return apiResponse.error(res, {
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: sqlMessage,
        requestId
      });
    }

    if (sqlNumber === 50004) {
      return apiResponse.error(res, {
        statusCode: 404,
        code: 'NOT_FOUND',
        message: sqlMessage,
        requestId
      });
    }

    if (sqlNumber === 50009) {
      return apiResponse.error(res, {
        statusCode: 409,
        code: 'BUSINESS_RULE_VIOLATION',
        message: sqlMessage,
        requestId
      });
    }

    if (sqlNumber === 50010) {
      return apiResponse.error(res, {
        statusCode: 409,
        code: 'CONCURRENT_MODIFICATION',
        message: sqlMessage,
        requestId
      });
    }

    if (sqlNumber === 2627 || sqlNumber === 2601) {
      return apiResponse.error(res, {
        statusCode: 409,
        code: 'BUSINESS_RULE_VIOLATION',
        message: 'Dữ liệu bị trùng lặp với bản ghi đã tồn tại trong hệ thống.',
        requestId
      });
    }

    if (sqlNumber === 547) {
      return apiResponse.error(res, {
        statusCode: 409,
        code: 'BUSINESS_RULE_VIOLATION',
        message: 'Không thể thực hiện thao tác do ràng buộc dữ liệu liên kết.',
        requestId
      });
    }
  }

  // 4. Operational AppError (400, 401, 403, 404, 409, 429, etc.)
  if (err?.isOperational || err?.name === 'AppError') {
    const statusCode =
      typeof err.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
        ? err.statusCode
        : 500;

    if (statusCode < 500) {
      return apiResponse.error(res, {
        statusCode,
        code: err.code || 'BAD_REQUEST',
        message: err.message || 'Yêu cầu không hợp lệ.',
        details: err.details ?? null,
        requestId
      });
    }
  }

  // 5. Unexpected 500 Internal Error — NEVER expose err.stack or internal SQL messages to client
  if (process.env.NODE_ENV !== 'test') {
    console.error('[INTERNAL_ERROR]', {
      requestId,
      method: req?.method,
      url: req?.originalUrl || req?.url,
      name: err?.name,
      message: err?.message
    });
  }

  return apiResponse.error(res, {
    statusCode: 500,
    code: 'INTERNAL_ERROR',
    message: 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.',
    requestId
  });
}

export default errorHandler;
