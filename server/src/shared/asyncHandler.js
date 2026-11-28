/**
 * server/src/shared/asyncHandler.js
 * Wraps async Express route handlers and forwards rejected promises to next(err).
 * Reference: docs/PROJECT-RULES.md Section 2.2 & Section 2.3.
 */

/**
 * @param {(req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) => Promise<any>} fn
 * @returns {import('express').RequestHandler}
 */
export function asyncHandler(fn) {
  return function asyncRouteWrapper(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export default asyncHandler;
