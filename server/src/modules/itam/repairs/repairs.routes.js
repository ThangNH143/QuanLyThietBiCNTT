/**
 * server/src/modules/itam/repairs/repairs.routes.js
 * Express 5 Router for `/api/v1/itam/repairs/*`.
 * Static & sub-resource routes (`/available-devices`, `/technicians`, `/survey-users`,
 * `/devices/:deviceId/hardware-units`) are registered BEFORE `/:id`.
 * Reference: docs/API-CONTRACTS.md Section 3.5 (GET/PDF: viewer, POST/PUT/DELETE/report-detail write: technician).
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireRole } from '../../../middleware/authMiddleware.js';
import {
  createRepairSchema,
  hardwareUnitsForRepairQuerySchema,
  listRepairsQuerySchema,
  repairDeviceIdParamsSchema,
  repairIdParamsSchema,
  surveyUsersQuerySchema,
  updateRepairSchema,
  upsertRepairReportDetailSchema
} from './repairs.validators.js';
import {
  createRepairHandler,
  deleteRepairHandler,
  exportRepairInspectionPdfHandler,
  exportRepairRequestPdfHandler,
  getRepairDetailHandler,
  getRepairReportDetailHandler,
  listAvailableDevicesHandler,
  listDeviceHardwareUnitsForRepairHandler,
  listRepairs,
  listSurveyUsersHandler,
  listTechniciansHandler,
  updateRepairHandler,
  upsertRepairReportDetailHandler
} from './repairs.controller.js';

const router = Router();

// Static routes MUST be registered before /:id
router.get('/available-devices', requireRole('viewer'), asyncHandler(listAvailableDevicesHandler));

router.get('/technicians', requireRole('viewer'), asyncHandler(listTechniciansHandler));

router.get(
  '/survey-users',
  requireRole('viewer'),
  validate({ query: surveyUsersQuerySchema }),
  asyncHandler(listSurveyUsersHandler)
);

router.get(
  '/devices/:deviceId/hardware-units',
  requireRole('viewer'),
  validate({ params: repairDeviceIdParamsSchema, query: hardwareUnitsForRepairQuerySchema }),
  asyncHandler(listDeviceHardwareUnitsForRepairHandler)
);

router.get(
  '/',
  requireRole('viewer'),
  validate({ query: listRepairsQuerySchema }),
  asyncHandler(listRepairs)
);

router.get(
  '/:id/report-detail',
  requireRole('viewer'),
  validate({ params: repairIdParamsSchema }),
  asyncHandler(getRepairReportDetailHandler)
);

router.put(
  '/:id/report-detail',
  requireRole('technician'),
  validate({ params: repairIdParamsSchema, body: upsertRepairReportDetailSchema }),
  asyncHandler(upsertRepairReportDetailHandler)
);

router.get(
  '/:id/reports/request/pdf',
  requireRole('viewer'),
  validate({ params: repairIdParamsSchema }),
  asyncHandler(exportRepairRequestPdfHandler)
);

router.get(
  '/:id/reports/inspection/pdf',
  requireRole('viewer'),
  validate({ params: repairIdParamsSchema }),
  asyncHandler(exportRepairInspectionPdfHandler)
);

router.get(
  '/:id',
  requireRole('viewer'),
  validate({ params: repairIdParamsSchema }),
  asyncHandler(getRepairDetailHandler)
);

router.post(
  '/',
  requireRole('technician'),
  validate({ body: createRepairSchema }),
  asyncHandler(createRepairHandler)
);

router.put(
  '/:id',
  requireRole('technician'),
  validate({ params: repairIdParamsSchema, body: updateRepairSchema }),
  asyncHandler(updateRepairHandler)
);

router.delete(
  '/:id',
  requireRole('technician'),
  validate({ params: repairIdParamsSchema }),
  asyncHandler(deleteRepairHandler)
);

export default router;
