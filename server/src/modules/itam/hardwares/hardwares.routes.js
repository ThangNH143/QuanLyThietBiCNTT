/**
 * server/src/modules/itam/hardwares/hardwares.routes.js
 * Express 5 Router for `/api/v1/itam/hardwares/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.2 (GET: viewer, POST/PUT/PATCH: technician, DELETE: admin).
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireRole } from '../../../middleware/authMiddleware.js';
import {
  createHardwareSchema,
  dropdownHardwaresQuerySchema,
  hardwareIdParamsSchema,
  listHardwaresQuerySchema,
  updateHardwareSchema
} from './hardwares.validators.js';
import {
  createHardwareHandler,
  deleteHardwareHandler,
  dropdownHardwares,
  getHardwareDetail,
  listHardwares,
  toggleHardwareHandler,
  updateHardwareHandler
} from './hardwares.controller.js';

const router = Router();

router.get(
  '/dropdown',
  requireRole('viewer'),
  validate({ query: dropdownHardwaresQuerySchema }),
  asyncHandler(dropdownHardwares)
);

router.get(
  '/',
  requireRole('viewer'),
  validate({ query: listHardwaresQuerySchema }),
  asyncHandler(listHardwares)
);

router.get(
  '/:id',
  requireRole('viewer'),
  validate({ params: hardwareIdParamsSchema }),
  asyncHandler(getHardwareDetail)
);

router.post(
  '/',
  requireRole('technician'),
  validate({ body: createHardwareSchema }),
  asyncHandler(createHardwareHandler)
);

router.put(
  '/:id',
  requireRole('technician'),
  validate({ params: hardwareIdParamsSchema, body: updateHardwareSchema }),
  asyncHandler(updateHardwareHandler)
);

router.patch(
  '/:id/toggle',
  requireRole('technician'),
  validate({ params: hardwareIdParamsSchema }),
  asyncHandler(toggleHardwareHandler)
);

router.delete(
  '/:id',
  requireRole('admin'),
  validate({ params: hardwareIdParamsSchema }),
  asyncHandler(deleteHardwareHandler)
);

export default router;
