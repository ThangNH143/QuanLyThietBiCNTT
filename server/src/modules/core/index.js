/**
 * server/src/modules/core/index.js
 * Root Router for Core Platform shared modules (`/api/v1/core/*`).
 * Shared across all BVĐKKV Long Khánh hospital web applications (Auth/SSO, Accounts,
 * Departments, Users, SystemSettings, AuditLogs, Healthz).
 * Reference: docs/ARCHITECTURE.md Section 2.1 & docs/API-CONTRACTS.md Section 2.
 */

import { Router } from 'express';
import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../config/db.js';
import asyncHandler from '../../shared/asyncHandler.js';
import apiResponse from '../../shared/apiResponse.js';
import { requireRole } from '../../middleware/authMiddleware.js';
import healthRoutes from './health/health.routes.js';
import authRoutes from './auth/auth.routes.js';
import accountsRoutes from './accounts/accounts.routes.js';
import settingsRoutes from './settings/settings.routes.js';
import auditLogsRoutes from './audit-logs/auditLog.routes.js';

const coreRouter = Router();

// Auth / SSO (`/api/v1/core/auth/{csrf,me,login,logout,change-password}`)
coreRouter.use('/auth', authRoutes);

// Core Administration (Admin only)
coreRouter.use('/accounts', accountsRoutes);
coreRouter.use('/settings', settingsRoutes);
coreRouter.use('/audit-logs', auditLogsRoutes);

// Read-only shared dropdown endpoints used by Dashboard Reports & Account Linking (full CRUD in Phase 4 T4.1)
coreRouter.get(
  '/departments/dropdown',
  requireRole('viewer'),
  asyncHandler(async (req, res) => {
    const pool = await (req.app?.locals?.dbPool || defaultPoolPromise);
    const includeId = req.query.includeId ? Number.parseInt(String(req.query.includeId), 10) : null;
    const result = await pool
      .request()
      .input('pIncludeId', defaultSql.Int, Number.isInteger(includeId) ? includeId : null)
      .execute('dbo.sp_Departments_GetDropdown');
    return apiResponse.success(res, result?.recordset || [], 'OK');
  })
);

coreRouter.get(
  '/users/dropdown',
  requireRole('viewer'),
  asyncHandler(async (req, res) => {
    const pool = await (req.app?.locals?.dbPool || defaultPoolPromise);
    const deptCode = req.query.deptCode ? String(req.query.deptCode).trim() : null;
    const includeId = req.query.includeId ? Number.parseInt(String(req.query.includeId), 10) : null;
    const allDepartments =
      req.query.allDepartments === '1' || req.query.allDepartments === 'true' ? 1 : 0;

    const result = await pool
      .request()
      .input('pDeptCode', defaultSql.VarChar(20), deptCode)
      .input('pIncludeId', defaultSql.Int, Number.isInteger(includeId) ? includeId : null)
      .input('pAllDepartments', defaultSql.Bit, allDepartments)
      .execute('dbo.sp_Users_GetDropdown');
    return apiResponse.success(res, result?.recordset || [], 'OK');
  })
);

// Core health check alias: GET /api/v1/core/healthz
coreRouter.use('/healthz', healthRoutes);

export default coreRouter;
