/**
 * server/src/shared/apiResponse.js
 * Standardized JSON Response Envelope for QuanLyThietBiCNTT v3.0 Modular API Server.
 * Reference: docs/API-CONTRACTS.md Section 1.2 & Section 1.3.
 */

/**
 * Sends a 200/201 success JSON response envelope: `{ success: true, message, data, meta? }`.
 * @param {import('express').Response} res
 * @param {any} [data=null]
 * @param {string} [message='OK']
 * @param {Record<string, any> | null} [meta=null]
 * @param {number} [statusCode=200]
 */
export function success(res, data = null, message = 'OK', meta = null, statusCode = 200) {
  const payload = {
    success: true,
    message,
    data
  };
  if (meta !== null && meta !== undefined) {
    payload.meta = meta;
  }
  return res.status(statusCode).json(payload);
}

/**
 * Sends a 201 Created JSON response envelope.
 * @param {import('express').Response} res
 * @param {any} [data=null]
 * @param {string} [message='Tạo mới thành công.']
 * @param {Record<string, any> | null} [meta=null]
 */
export function created(res, data = null, message = 'Tạo mới thành công.', meta = null) {
  return success(res, data, message, meta, 201);
}

/**
 * Sends a standardized paginated list response envelope:
 * `{ success: true, message, data: items, meta: { pagination, filters } }`.
 * @param {import('express').Response} res
 * @param {any[]} [items=[]]
 * @param {{ page: number, limit: number, totalItems: number, totalPages: number }} pagination
 * @param {Record<string, any>} [filters={}]
 * @param {string} [message='OK']
 */
export function paginated(res, items = [], pagination, filters = {}, message = 'OK') {
  return success(
    res,
    items,
    message,
    {
      pagination,
      filters
    },
    200
  );
}

/**
 * Sends a standardized error JSON response envelope:
 * `{ success: false, error: { code, message, details?, requestId? } }`.
 * @param {import('express').Response} res
 * @param {object} options
 * @param {string} [options.code='INTERNAL_ERROR']
 * @param {string} [options.message='Đã xảy ra lỗi hệ thống.']
 * @param {number} [options.statusCode=500]
 * @param {any} [options.details=null]
 * @param {string | null} [options.requestId=null]
 */
export function error(
  res,
  {
    code = 'INTERNAL_ERROR',
    message = 'Đã xảy ra lỗi hệ thống.',
    statusCode = 500,
    details = null,
    requestId = null
  } = {}
) {
  const errObj = {
    code,
    message
  };
  if (details !== null && details !== undefined) {
    errObj.details = details;
  }
  if (requestId) {
    errObj.requestId = requestId;
  }

  return res.status(statusCode).json({
    success: false,
    error: errObj
  });
}

export default {
  success,
  created,
  paginated,
  error
};
