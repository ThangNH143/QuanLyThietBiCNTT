/**
 * server/src/modules/core/health/health.routes.js
 * Express 5 Router for `/api/v1/healthz`.
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import { getHealthStatus } from './health.controller.js';

const router = Router();

router.get('/', asyncHandler(getHealthStatus));

export default router;
