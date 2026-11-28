/**
 * server/src/modules/itam/device-types/deviceTypes.routes.js
 * Express 5 Router for `/api/v1/itam/device-types/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.2 (GET: viewer, Write: admin).
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireRole } from '../../../middleware/authMiddleware.js';
import {
  createDeviceTypeSchema,
  deviceTypeIdParamsSchema,
  dropdownDeviceTypesQuerySchema,
  listDeviceTypesQuerySchema,
  updateDeviceTypeSchema
} from './deviceTypes.validators.js';
import {
  createDeviceTypeHandler,
  deleteDeviceTypeHandler,
  dropdownDeviceTypes,
  getDeviceTypeDetail,
  listDeviceTypes,
  toggleDeviceTypeHandler,
  updateDeviceTypeHandler
} from './deviceTypes.controller.js';

const router = Router();

// Static routes MUST be registered before /:id
router.get(
  '/dropdown',
  requireRole('viewer'),
  validate({ query: dropdownDeviceTypesQuerySchema }),
  asyncHandler(dropdownDeviceTypes)
);

router.get(
  '/',
  requireRole('viewer'),
  validate({ query: listDeviceTypesQuerySchema }),
  asyncHandler(listDeviceTypes)
);

router.get(
  '/:id',
  requireRole('viewer'),
  validate({ params: deviceTypeIdParamsSchema }),
  asyncHandler(getDeviceTypeDetail)
);

router.post(
  '/',
  requireRole('admin'),
  validate({ body: createDeviceTypeSchema }),
  asyncHandler(createDeviceTypeHandler)
);

router.put(
  '/:id',
  requireRole('admin'),
  validate({ params: deviceTypeIdParamsSchema, body: updateDeviceTypeSchema }),
  asyncHandler(updateDeviceTypeHandler)
);

router.patch(
  '/:id/toggle',
  requireRole('admin'),
  validate({ params: deviceTypeIdParamsSchema }),
  asyncHandler(toggleDeviceTypeHandler)
);

router.delete(
  '/:id',
  requireRole('admin'),
  validate({ params: deviceTypeIdParamsSchema }),
  asyncHandler(deleteDeviceTypeHandler)
);

export default router;
