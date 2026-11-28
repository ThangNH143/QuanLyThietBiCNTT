/**
 * server/src/modules/core/settings/settings.routes.js
 * Express 5 Router for `/api/v1/core/settings` (Admin only).
 * Reference: docs/API-CONTRACTS.md Section 2.2.
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireRole } from '../../../middleware/authMiddleware.js';
import { getSettingsQuerySchema, updateSettingsSchema } from './settings.validators.js';
import { listSettings, saveSettings } from './settings.controller.js';

const router = Router();

router.use(requireRole('admin'));

router.get('/', validate({ query: getSettingsQuerySchema }), asyncHandler(listSettings));
router.put('/', validate({ body: updateSettingsSchema }), asyncHandler(saveSettings));

export default router;
