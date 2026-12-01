/**
 * server/src/modules/itam/devices/devices.routes.js
 * Express 5 Router for `/api/v1/itam/devices/*`.
 * Static & sub-resource routes (`/dropdown`, `/import/*`) are registered BEFORE `/:id`.
 * Reference: docs/API-CONTRACTS.md Section 3.3 (GET: viewer, POST/PUT/PATCH/Import: technician, DELETE: admin).
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireRole } from '../../../middleware/authMiddleware.js';
import {
  createDeviceQuickConfigSchema,
  deviceIdParamsSchema,
  dropdownDevicesQuerySchema,
  importCommitBodySchema,
  importPreviewBodySchema,
  importTemplateQuerySchema,
  listDevicesQuerySchema,
  toggleDeviceStatusSchema,
  updateDeviceQuickConfigSchema
} from './devices.validators.js';
import {
  commitImportHandler,
  createDeviceHandler,
  deleteDeviceHandler,
  downloadImportTemplateHandler,
  dropdownDevices,
  getDeviceDetail,
  getDeviceProfile360Handler,
  listDevices,
  previewImportHandler,
  toggleDeviceHandler,
  updateDeviceHandler
} from './devices.controller.js';

const router = Router();

// Static routes MUST be registered before /:id
router.get(
  '/dropdown',
  requireRole('viewer'),
  validate({ query: dropdownDevicesQuerySchema }),
  asyncHandler(dropdownDevices)
);

router.get(
  '/import/template',
  requireRole('technician'),
  validate({ query: importTemplateQuerySchema }),
  asyncHandler(downloadImportTemplateHandler)
);

router.post(
  '/import/preview',
  requireRole('technician'),
  validate({ body: importPreviewBodySchema }),
  asyncHandler(previewImportHandler)
);

router.post(
  '/import/commit',
  requireRole('technician'),
  validate({ body: importCommitBodySchema }),
  asyncHandler(commitImportHandler)
);

router.get(
  '/',
  requireRole('viewer'),
  validate({ query: listDevicesQuerySchema }),
  asyncHandler(listDevices)
);

router.get(
  '/:id/profile-360',
  requireRole('viewer'),
  validate({ params: deviceIdParamsSchema }),
  asyncHandler(getDeviceProfile360Handler)
);

router.get(
  '/:id',
  requireRole('viewer'),
  validate({ params: deviceIdParamsSchema }),
  asyncHandler(getDeviceDetail)
);

router.post(
  '/',
  requireRole('technician'),
  validate({ body: createDeviceQuickConfigSchema }),
  asyncHandler(createDeviceHandler)
);

router.put(
  '/:id',
  requireRole('technician'),
  validate({ params: deviceIdParamsSchema, body: updateDeviceQuickConfigSchema }),
  asyncHandler(updateDeviceHandler)
);

router.patch(
  '/:id/toggle',
  requireRole('technician'),
  validate({ params: deviceIdParamsSchema, body: toggleDeviceStatusSchema }),
  asyncHandler(toggleDeviceHandler)
);

router.delete(
  '/:id',
  requireRole('admin'),
  validate({ params: deviceIdParamsSchema }),
  asyncHandler(deleteDeviceHandler)
);

export default router;
