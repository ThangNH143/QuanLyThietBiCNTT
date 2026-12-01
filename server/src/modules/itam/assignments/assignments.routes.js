/**
 * server/src/modules/itam/assignments/assignments.routes.js
 * Express 5 Router for `/api/v1/itam/assignments/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.4 (GET/PDF: viewer, POST/PUT/PATCH/transfer: technician, DELETE: admin).
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireRole } from '../../../middleware/authMiddleware.js';
import {
  assignmentIdParamsSchema,
  assignmentPdfQuerySchema,
  createAssignmentSchema,
  listAssignmentsQuerySchema,
  revokeAssignmentSchema,
  transferAssignmentSchema,
  updateAssignmentSchema
} from './assignments.validators.js';
import {
  createAssignmentHandler,
  deleteAssignmentHandler,
  exportHandoverPdfHandler,
  exportRevokePdfHandler,
  getAssignmentDetail,
  listAssignments,
  revokeAssignmentHandler,
  transferAssignmentHandler,
  updateAssignmentHandler
} from './assignments.controller.js';

const router = Router();

router.get(
  '/',
  requireRole('viewer'),
  validate({ query: listAssignmentsQuerySchema }),
  asyncHandler(listAssignments)
);

router.get(
  '/:id/reports/handover/pdf',
  requireRole('viewer'),
  validate({ params: assignmentIdParamsSchema, query: assignmentPdfQuerySchema }),
  asyncHandler(exportHandoverPdfHandler)
);

router.get(
  '/:id/reports/revoke/pdf',
  requireRole('viewer'),
  validate({ params: assignmentIdParamsSchema, query: assignmentPdfQuerySchema }),
  asyncHandler(exportRevokePdfHandler)
);

router.get(
  '/:id',
  requireRole('viewer'),
  validate({ params: assignmentIdParamsSchema }),
  asyncHandler(getAssignmentDetail)
);

router.post(
  '/',
  requireRole('technician'),
  validate({ body: createAssignmentSchema }),
  asyncHandler(createAssignmentHandler)
);

router.put(
  '/:id',
  requireRole('technician'),
  validate({ params: assignmentIdParamsSchema, body: updateAssignmentSchema }),
  asyncHandler(updateAssignmentHandler)
);

router.patch(
  '/:id/revoke',
  requireRole('technician'),
  validate({ params: assignmentIdParamsSchema, body: revokeAssignmentSchema }),
  asyncHandler(revokeAssignmentHandler)
);

router.post(
  '/:id/transfer',
  requireRole('technician'),
  validate({ params: assignmentIdParamsSchema, body: transferAssignmentSchema }),
  asyncHandler(transferAssignmentHandler)
);

router.delete(
  '/:id',
  requireRole('admin'),
  validate({ params: assignmentIdParamsSchema }),
  asyncHandler(deleteAssignmentHandler)
);

export default router;
