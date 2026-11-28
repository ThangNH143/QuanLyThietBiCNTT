/**
 * server/src/modules/core/departments/departments.routes.js
 * Express 5 Router for `/api/v1/core/departments/*`.
 * Reference: docs/API-CONTRACTS.md Section 2.2 (GET: viewer, Write: admin).
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireRole } from '../../../middleware/authMiddleware.js';
import {
  createDepartmentSchema,
  departmentIdParamsSchema,
  dropdownDepartmentQuerySchema,
  listDepartmentsQuerySchema,
  updateDepartmentSchema
} from './departments.validators.js';
import {
  createDepartmentHandler,
  deleteDepartmentHandler,
  dropdownDepartments,
  getDepartmentDetail,
  listDepartments,
  toggleDepartmentHandler,
  updateDepartmentHandler
} from './departments.controller.js';

const router = Router();

// Static routes MUST be registered before /:id
router.get(
  '/dropdown',
  requireRole('viewer'),
  validate({ query: dropdownDepartmentQuerySchema }),
  asyncHandler(dropdownDepartments)
);

router.get(
  '/',
  requireRole('viewer'),
  validate({ query: listDepartmentsQuerySchema }),
  asyncHandler(listDepartments)
);

router.get(
  '/:id',
  requireRole('viewer'),
  validate({ params: departmentIdParamsSchema }),
  asyncHandler(getDepartmentDetail)
);

router.post(
  '/',
  requireRole('admin'),
  validate({ body: createDepartmentSchema }),
  asyncHandler(createDepartmentHandler)
);

router.put(
  '/:id',
  requireRole('admin'),
  validate({ params: departmentIdParamsSchema, body: updateDepartmentSchema }),
  asyncHandler(updateDepartmentHandler)
);

router.patch(
  '/:id/toggle',
  requireRole('admin'),
  validate({ params: departmentIdParamsSchema }),
  asyncHandler(toggleDepartmentHandler)
);

router.delete(
  '/:id',
  requireRole('admin'),
  validate({ params: departmentIdParamsSchema }),
  asyncHandler(deleteDepartmentHandler)
);

export default router;
