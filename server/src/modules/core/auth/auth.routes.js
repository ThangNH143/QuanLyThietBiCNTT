/**
 * server/src/modules/core/auth/auth.routes.js
 * Express 5 Router for `/api/v1/core/auth/*`.
 * Reference: docs/API-CONTRACTS.md Section 2.1.
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireAuth } from '../../../middleware/authMiddleware.js';
import { csrfTokenHandler } from '../../../middleware/csrfMiddleware.js';
import { loginRateLimiter } from '../../../middleware/rateLimiter.js';
import { changePasswordSchema, loginSchema } from './auth.validators.js';
import { changePassword, getMe, login, logout } from './auth.controller.js';

const router = Router();

// Conditional rate limiter wrapper so integration tests can verify 6 failed attempts without IP rate-limit interference if configured
function applyLoginRateLimit(req, res, next) {
  if (req.app?.locals?.disableLoginRateLimit) {
    return next();
  }
  return loginRateLimiter(req, res, next);
}

// Public routes
router.get('/csrf', csrfTokenHandler);
router.post('/login', applyLoginRateLimit, validate(loginSchema), asyncHandler(login));

// Authenticated routes (exempt from mustChangePassword guard per authMiddleware.js)
router.get('/me', requireAuth, asyncHandler(getMe));
router.post('/logout', requireAuth, asyncHandler(logout));
router.post(
  '/change-password',
  requireAuth,
  validate(changePasswordSchema),
  asyncHandler(changePassword)
);

export default router;
