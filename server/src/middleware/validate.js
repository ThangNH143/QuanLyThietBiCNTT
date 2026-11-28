/**
 * server/src/middleware/validate.js
 * Express 5 Zod validation middleware.
 * Reference: docs/PROJECT-RULES.md Section 2.5 & Section 7, docs/API-CONTRACTS.md Section 1.2 & 1.3.
 *
 * IMPORTANT (Express 5):
 * `req.query` and `req.params` are read-only getters in Express 5 and MUST NEVER be overwritten.
 * Validated values are always stored on `req.validated = { body, query, params }`.
 */

import AppError from '../shared/AppError.js';

/**
 * Formats Zod validation issues into `{ field, message }[]` per API-CONTRACTS.md Section 1.2.
 * @param {import('zod').ZodError} zodError
 * @param {string} [defaultSource='']
 * @returns {Array<{ field: string, message: string }>}
 */
export function formatZodIssues(zodError, defaultSource = '') {
  const issues = Array.isArray(zodError?.issues) ? zodError.issues : [];
  return issues.map((issue) => {
    const fieldPath = Array.isArray(issue.path) && issue.path.length > 0
      ? issue.path.join('.')
      : defaultSource || 'input';
    return {
      field: fieldPath,
      message: issue.message
    };
  });
}

/**
 * Creates an Express middleware that validates `req.body`, `req.query`, and/or `req.params`
 * using Zod schemas and writes the parsed result to `req.validated`.
 *
 * Accepts either:
 *  - An object `{ body?: ZodSchema, query?: ZodSchema, params?: ZodSchema }`
 *  - Or a single `ZodSchema` (treated as a `body` schema by default).
 *
 * @param {{ body?: any, query?: any, params?: any } | any} schemaOrMap
 * @returns {import('express').RequestHandler}
 */
export function validate(schemaOrMap) {
  const isSingleSchema =
    schemaOrMap && typeof schemaOrMap.safeParse === 'function';

  const schemas = isSingleSchema
    ? { body: schemaOrMap }
    : schemaOrMap || {};

  return function zodValidationMiddleware(req, _res, next) {
    if (!req.validated || typeof req.validated !== 'object') {
      req.validated = {
        body: req.body,
        query: req.query,
        params: req.params
      };
    }

    const details = [];

    for (const key of ['params', 'query', 'body']) {
      const schema = schemas[key];
      if (!schema || typeof schema.safeParse !== 'function') {
        continue;
      }

      const parsed = schema.safeParse(req[key] ?? {});
      if (!parsed.success) {
        details.push(...formatZodIssues(parsed.error, key));
      } else {
        req.validated[key] = parsed.data;
      }
    }

    if (details.length > 0) {
      return next(
        new AppError(
          'Dữ liệu đầu vào không hợp lệ.',
          400,
          'VALIDATION_ERROR',
          details
        )
      );
    }

    return next();
  };
}

export default validate;
