/**
 * server/src/modules/itam/index.js
 * Root Router for IT Asset Management domain modules (`/api/v1/itam/*`).
 * Strictly isolated from peer domain modules; only imports from `shared/` and `modules/core/`.
 * Reference: docs/ARCHITECTURE.md Section 2.1 & docs/API-CONTRACTS.md Section 3.
 */

import { Router } from 'express';
import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../config/db.js';
import asyncHandler from '../../shared/asyncHandler.js';
import apiResponse from '../../shared/apiResponse.js';
import { requireRole } from '../../middleware/authMiddleware.js';
import dashboardRoutes from './dashboard/dashboard.routes.js';

const itamRouter = Router();

// Dashboard KPI & Multi-Dimensional Reports (`/api/v1/itam/dashboard/*`)
itamRouter.use('/dashboard', dashboardRoutes);

// Read-only dropdown for DeviceTypes used by Dashboard Reports (full CRUD in Phase 4 T4.1)
itamRouter.get(
  '/device-types/dropdown',
  requireRole('viewer'),
  asyncHandler(async (req, res) => {
    const pool = await (req.app?.locals?.dbPool || defaultPoolPromise);
    const includeId = req.query.includeId ? Number.parseInt(String(req.query.includeId), 10) : null;
    const result = await pool
      .request()
      .input('pIncludeId', defaultSql.Int, Number.isInteger(includeId) ? includeId : null)
      .execute('dbo.sp_DeviceTypes_GetDropdown');
    return apiResponse.success(res, result?.recordset || [], 'OK');
  })
);

export default itamRouter;
