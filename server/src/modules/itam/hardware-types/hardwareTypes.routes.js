/**
 * server/src/modules/itam/hardware-types/hardwareTypes.routes.js
 * Express 5 Router for `/api/v1/itam/hardware-types/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.2 (GET: viewer, POST/PUT/PATCH: technician, DELETE: admin).
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireRole } from '../../../middleware/authMiddleware.js';
import {
  createHardwareTypeSchema,
  dropdownHardwareTypesQuerySchema,
  hardwareTypeIdParamsSchema,
  listHardwareTypesQuerySchema,
  updateHardwareTypeSchema
} from './hardwareTypes.validators.js';
import {
  createHardwareTypeHandler,
  deleteHardwareTypeHandler,
  dropdownHardwareTypes,
  getHardwareTypeDetail,
  listHardwareTypes,
  toggleHardwareTypeHandler,
  updateHardwareTypeHandler
} from './hardwareTypes.controller.js';

const router = Router();

router.get(
  '/dropdown',
  requireRole('viewer'),
  validate({ query: dropdownHardwareTypesQuerySchema }),
  asyncHandler(dropdownHardwareTypes)
);

router.get(
  '/',
  requireRole('viewer'),
  validate({ query: listHardwareTypesQuerySchema }),
  asyncHandler(listHardwareTypes)
);

router.get(
  '/:id',
  requireRole('viewer'),
  validate({ params: hardwareTypeIdParamsSchema }),
  asyncHandler(getHardwareTypeDetail)
);

router.post(
  '/',
  requireRole('technician'),
  validate({ body: createHardwareTypeSchema }),
  asyncHandler(createHardwareTypeHandler)
);

router.put(
  '/:id',
  requireRole('technician'),
  validate({ params: hardwareTypeIdParamsSchema, body: updateHardwareTypeSchema }),
  asyncHandler(updateHardwareTypeHandler)
);

router.patch(
  '/:id/toggle',
  requireRole('technician'),
  validate({ params: hardwareTypeIdParamsSchema }),
  asyncHandler(toggleHardwareTypeHandler)
);

router.delete(
  '/:id',
  requireRole('admin'),
  validate({ params: hardwareTypeIdParamsSchema }),
  asyncHandler(deleteHardwareTypeHandler)
);

export default router;
