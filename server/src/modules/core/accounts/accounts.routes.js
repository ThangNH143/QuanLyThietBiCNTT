/**
 * server/src/modules/core/accounts/accounts.routes.js
 * Express 5 Router for `/api/v1/core/accounts/*` (Admin only).
 * Reference: docs/API-CONTRACTS.md Section 2.2.
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireRole } from '../../../middleware/authMiddleware.js';
import {
  accountIdParamsSchema,
  createAccountSchema,
  listAccountsQuerySchema,
  updateAccountSchema
} from './accounts.validators.js';
import {
  createAccountHandler,
  listAccounts,
  resetPasswordHandler,
  toggleLockAccountHandler,
  unlockAccountHandler,
  updateAccountHandler
} from './accounts.controller.js';

const router = Router();

// All account administration endpoints are strictly Admin-only
router.use(requireRole('admin'));

router.get('/', validate({ query: listAccountsQuerySchema }), asyncHandler(listAccounts));
router.post('/', validate({ body: createAccountSchema }), asyncHandler(createAccountHandler));
router.put(
  '/:id',
  validate({ params: accountIdParamsSchema, body: updateAccountSchema }),
  asyncHandler(updateAccountHandler)
);
router.patch(
  '/:id/toggle-lock',
  validate({ params: accountIdParamsSchema }),
  asyncHandler(toggleLockAccountHandler)
);
router.patch(
  '/:id/unlock',
  validate({ params: accountIdParamsSchema }),
  asyncHandler(unlockAccountHandler)
);
router.post(
  '/:id/reset-password',
  validate({ params: accountIdParamsSchema }),
  asyncHandler(resetPasswordHandler)
);

export default router;
