/**
 * server/src/middleware/authMiddleware.js
 * Authentication Strategy Adapter (Session Cookie `bv_lk.sid` + extensible Bearer token adapter),
 * Forced First-Login Password Change Guard (`enforcePasswordChange`), and RBAC Guard (`requireRole`).
 * Reference: docs/ARCHITECTURE.md Section 2.2, docs/API-CONTRACTS.md Section 1.3 & 2.1,
 *            docs/PROJECT-RULES.md Section 2.2 & 4.3.
 */

import AppError from '../shared/AppError.js';

export const ROLE_WEIGHTS = Object.freeze({
  viewer: 1,
  technician: 2,
  admin: 3
});

const PASSWORD_CHANGE_EXEMPT_PATHS = [
  '/api/v1/core/auth/change-password',
  '/api/v1/core/auth/logout',
  '/api/v1/core/auth/me',
  '/api/v1/core/auth/csrf',
  '/core/auth/change-password',
  '/core/auth/logout',
  '/core/auth/me',
  '/core/auth/csrf'
];

/**
 * Optional pluggable Bearer token verifier for future Mobile / External API clients.
 * @type {((token: string, req: import('express').Request) => Promise<any> | any) | null}
 */
let bearerTokenVerifier = null;

/**
 * Registers an optional Bearer token verifier function (Auth Strategy Adapter pattern).
 * @param {((token: string, req: import('express').Request) => Promise<any> | any) | null} verifierFn
 */
export function registerBearerVerifier(verifierFn) {
  bearerTokenVerifier = typeof verifierFn === 'function' ? verifierFn : null;
}

/**
 * Checks whether the current request URL is exempt from `mustChangePassword = 1` blocking.
 * @param {import('express').Request} req
 * @returns {boolean}
 */
export function isExemptFromPasswordChange(req) {
  const fullPath = String(req.originalUrl || req.url || '').split('?')[0];
  const subPath = String(req.path || '').split('?')[0];
  return PASSWORD_CHANGE_EXEMPT_PATHS.some(
    (exempt) => fullPath.endsWith(exempt) || subPath.endsWith(exempt)
  );
}

/**
 * Resolves the authenticated user context from either:
 *  1. `req.session.user` (default Browser SPA Cookie SSO `bv_lk.sid`), or
 *  2. `Authorization: Bearer <token>` if a bearer verifier is registered.
 *
 * @param {import('express').Request} req
 * @returns {Promise<any | null>}
 */
export async function resolveAuthContext(req) {
  if (req.user) {
    return req.user;
  }

  // Strategy 1: Session Cookie SSO (`bv_lk.sid`)
  const sessionUser = req.session?.user || req.session?.account || null;
  if (sessionUser) {
    return sessionUser;
  }

  // Strategy 2: Optional Bearer Token Adapter (for future mobile/external integration)
  const authHeader = req.headers?.authorization || req.get?.('Authorization');
  if (
    typeof authHeader === 'string' &&
    authHeader.startsWith('Bearer ') &&
    bearerTokenVerifier
  ) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      return await bearerTokenVerifier(token, req);
    }
  }

  return null;
}

/**
 * Enforces that accounts with `mustChangePassword = 1` cannot call any API endpoint
 * other than `/core/auth/change-password`, `/core/auth/logout`, `/core/auth/me`, `/core/auth/csrf`.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} _res
 * @param {import('express').NextFunction} next
 */
export function enforcePasswordChange(req, _res, next) {
  const user = req.user || req.session?.user;
  if (!user) {
    return next(
      new AppError(
        'Phiên đăng nhập đã hết hạn hoặc bạn chưa đăng nhập.',
        401,
        'UNAUTHENTICATED'
      )
    );
  }

  const mustChange =
    user.mustChangePassword === true ||
    user.mustChangePassword === 1;

  if (mustChange && !isExemptFromPasswordChange(req)) {
    return next(
      new AppError(
        'Tài khoản của bạn đang dùng mật khẩu tạm. Vui lòng đổi mật khẩu trước khi tiếp tục.',
        403,
        'PASSWORD_CHANGE_REQUIRED'
      )
    );
  }

  return next();
}

/**
 * Middleware requiring a valid authenticated session (or Bearer token) and active account.
 * Also enforces `mustChangePassword` guard on non-exempt endpoints.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
export async function requireAuth(req, res, next) {
  try {
    const user = await resolveAuthContext(req);
    if (!user || !user.id) {
      return next(
        new AppError(
          'Phiên đăng nhập đã hết hạn hoặc bạn chưa đăng nhập.',
          401,
          'UNAUTHENTICATED'
        )
      );
    }

    if (user.isLocked === true || user.isLocked === 1) {
      if (req.session && typeof req.session.destroy === 'function') {
        req.session.destroy(() => {});
      }
      return next(
        new AppError(
          'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ Quản trị viên.',
          401,
          'UNAUTHENTICATED'
        )
      );
    }

    req.user = user;
    return enforcePasswordChange(req, res, next);
  } catch (err) {
    return next(err);
  }
}

/**
 * Role-Based Access Control (RBAC) middleware factory.
 * Supports hierarchical roles (`admin` >= `technician` >= `viewer`) as well as explicit role lists.
 * E.g.:
 *  - `requireRole('viewer')` -> allows `viewer`, `technician`, `admin`
 *  - `requireRole('technician')` -> allows `technician`, `admin`
 *  - `requireRole('admin')` -> allows `admin` only
 *  - `requireRole('technician', 'admin')` -> allows `technician`, `admin`
 *
 * @param {...(string | string[])} allowedRoles
 * @returns {import('express').RequestHandler}
 */
export function requireRole(...allowedRoles) {
  const flatRoles = allowedRoles
    .flat()
    .map((r) => String(r || '').trim().toLowerCase())
    .filter(Boolean);

  const minRequiredWeight =
    flatRoles.length > 0
      ? Math.min(...flatRoles.map((r) => ROLE_WEIGHTS[r] ?? 999))
      : 1;

  return function rbacGuardMiddleware(req, res, next) {
    requireAuth(req, res, (authErr) => {
      if (authErr) {
        return next(authErr);
      }

      const userRole = String(req.user?.role || '').trim().toLowerCase();
      const userWeight = ROLE_WEIGHTS[userRole] ?? 0;

      const isExplicitlyAllowed = flatRoles.includes(userRole);
      const isHierarchicallyAllowed = userWeight >= minRequiredWeight && userWeight > 0;

      if (!isExplicitlyAllowed && !isHierarchicallyAllowed) {
        return next(
          new AppError(
            'Bạn không có quyền thực hiện thao tác này.',
            403,
            'FORBIDDEN'
          )
        );
      }

      return next();
    });
  };
}

export default {
  ROLE_WEIGHTS,
  registerBearerVerifier,
  resolveAuthContext,
  requireAuth,
  enforcePasswordChange,
  requireRole
};
