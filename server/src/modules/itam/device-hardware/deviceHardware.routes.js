/**
 * server/src/modules/itam/device-hardware/deviceHardware.routes.js
 * Express 5 Router for `/api/v1/itam/device-hardware/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.2 (GET: viewer, PUT/DELETE: technician).
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireRole } from '../../../middleware/authMiddleware.js';
import {
  availableUnitsQuerySchema,
  detachUnitParamsSchema,
  deviceIdParamsSchema,
  listDeviceHardwareQuerySchema,
  ungroupedDevicesQuerySchema,
  updateAssignedHardwareSchema
} from './deviceHardware.validators.js';
import {
  detachHardwareUnitHandler,
  listAssignedHardware,
  listAvailableHardwareUnits,
  listDeviceHardware,
  listUngroupedDevices,
  updateAssignedHardwareHandler
} from './deviceHardware.controller.js';

const router = Router();

// Static routes MUST be registered before /:deviceId
router.get(
  '/devices/ungrouped',
  requireRole('viewer'),
  validate({ query: ungroupedDevicesQuerySchema }),
  asyncHandler(listUngroupedDevices)
);

router.get(
  '/hardware-units/available',
  requireRole('viewer'),
  validate({ query: availableUnitsQuerySchema }),
  asyncHandler(listAvailableHardwareUnits)
);

router.get(
  '/',
  requireRole('viewer'),
  validate({ query: listDeviceHardwareQuerySchema }),
  asyncHandler(listDeviceHardware)
);

router.get(
  '/:deviceId/assigned',
  requireRole('viewer'),
  validate({ params: deviceIdParamsSchema }),
  asyncHandler(listAssignedHardware)
);

router.put(
  '/:deviceId',
  requireRole('technician'),
  validate({ params: deviceIdParamsSchema, body: updateAssignedHardwareSchema }),
  asyncHandler(updateAssignedHardwareHandler)
);

router.delete(
  '/:deviceId/units/:hardwareUnitId',
  requireRole('technician'),
  validate({ params: detachUnitParamsSchema }),
  asyncHandler(detachHardwareUnitHandler)
);

export default router;
