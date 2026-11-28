/**
 * server/src/modules/itam/hardware-units/hardwareUnits.routes.js
 * Express 5 Router for `/api/v1/itam/hardware-units/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.2 (GET: viewer, POST/PUT/PATCH: technician, DELETE: admin).
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireRole } from '../../../middleware/authMiddleware.js';
import {
  createHardwareUnitSchema,
  dropdownHardwareUnitsQuerySchema,
  hardwareUnitIdParamsSchema,
  listHardwareUnitsQuerySchema,
  updateHardwareUnitSchema
} from './hardwareUnits.validators.js';
import {
  createHardwareUnitHandler,
  deleteHardwareUnitHandler,
  dropdownHardwareUnits,
  getHardwareUnitDetail,
  listHardwareUnits,
  toggleHardwareUnitHandler,
  updateHardwareUnitHandler
} from './hardwareUnits.controller.js';

const router = Router();

router.get(
  '/dropdown',
  requireRole('viewer'),
  validate({ query: dropdownHardwareUnitsQuerySchema }),
  asyncHandler(dropdownHardwareUnits)
);

router.get(
  '/',
  requireRole('viewer'),
  validate({ query: listHardwareUnitsQuerySchema }),
  asyncHandler(listHardwareUnits)
);

router.get(
  '/:id',
  requireRole('viewer'),
  validate({ params: hardwareUnitIdParamsSchema }),
  asyncHandler(getHardwareUnitDetail)
);

router.post(
  '/',
  requireRole('technician'),
  validate({ body: createHardwareUnitSchema }),
  asyncHandler(createHardwareUnitHandler)
);

router.put(
  '/:id',
  requireRole('technician'),
  validate({ params: hardwareUnitIdParamsSchema, body: updateHardwareUnitSchema }),
  asyncHandler(updateHardwareUnitHandler)
);

router.patch(
  '/:id/toggle',
  requireRole('technician'),
  validate({ params: hardwareUnitIdParamsSchema }),
  asyncHandler(toggleHardwareUnitHandler)
);

router.delete(
  '/:id',
  requireRole('admin'),
  validate({ params: hardwareUnitIdParamsSchema }),
  asyncHandler(deleteHardwareUnitHandler)
);

export default router;
