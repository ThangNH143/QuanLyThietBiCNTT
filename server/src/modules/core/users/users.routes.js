/**
 * server/src/modules/core/users/users.routes.js
 * Express 5 Router for `/api/v1/core/users/*`.
 * Reference: docs/API-CONTRACTS.md Section 2.2 (GET: viewer, Write: admin).
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireRole } from '../../../middleware/authMiddleware.js';
import {
  createUserSchema,
  dropdownUsersQuerySchema,
  listUsersQuerySchema,
  updateUserSchema,
  userIdParamsSchema
} from './users.validators.js';
import {
  createUserHandler,
  deleteUserHandler,
  dropdownUsers,
  getUserDetail,
  listUsers,
  toggleUserHandler,
  updateUserHandler
} from './users.controller.js';

const router = Router();

// Static routes MUST be registered before /:id
router.get(
  '/dropdown',
  requireRole('viewer'),
  validate({ query: dropdownUsersQuerySchema }),
  asyncHandler(dropdownUsers)
);

router.get(
  '/',
  requireRole('viewer'),
  validate({ query: listUsersQuerySchema }),
  asyncHandler(listUsers)
);

router.get(
  '/:id',
  requireRole('viewer'),
  validate({ params: userIdParamsSchema }),
  asyncHandler(getUserDetail)
);

router.post(
  '/',
  requireRole('admin'),
  validate({ body: createUserSchema }),
  asyncHandler(createUserHandler)
);

router.put(
  '/:id',
  requireRole('admin'),
  validate({ params: userIdParamsSchema, body: updateUserSchema }),
  asyncHandler(updateUserHandler)
);

router.patch(
  '/:id/toggle',
  requireRole('admin'),
  validate({ params: userIdParamsSchema }),
  asyncHandler(toggleUserHandler)
);

router.delete(
  '/:id',
  requireRole('admin'),
  validate({ params: userIdParamsSchema }),
  asyncHandler(deleteUserHandler)
);

export default router;
