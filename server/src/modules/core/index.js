/**
 * server/src/modules/core/index.js
 * Root Router for Core Platform shared modules (`/api/v1/core/*`).
 * Shared across all BVĐKKV Long Khánh hospital web applications (Auth/SSO, Accounts,
 * Departments, Users, SystemSettings, AuditLogs, Healthz).
 * Reference: docs/ARCHITECTURE.md Section 2.1 & docs/API-CONTRACTS.md Section 2.
 */

import { Router } from 'express';
import healthRoutes from './health/health.routes.js';
import authRoutes from './auth/auth.routes.js';
import accountsRoutes from './accounts/accounts.routes.js';
import settingsRoutes from './settings/settings.routes.js';
import auditLogsRoutes from './audit-logs/auditLog.routes.js';
import departmentsRoutes from './departments/departments.routes.js';
import usersRoutes from './users/users.routes.js';

const coreRouter = Router();

// Auth / SSO (`/api/v1/core/auth/{csrf,me,login,logout,change-password}`)
coreRouter.use('/auth', authRoutes);

// Core Administration (Admin only)
coreRouter.use('/accounts', accountsRoutes);
coreRouter.use('/settings', settingsRoutes);
coreRouter.use('/audit-logs', auditLogsRoutes);

// Core Shared Master Data (`/api/v1/core/departments/*`, `/api/v1/core/users/*`)
coreRouter.use('/departments', departmentsRoutes);
coreRouter.use('/users', usersRoutes);

// Core health check alias: GET /api/v1/core/healthz
coreRouter.use('/healthz', healthRoutes);

export default coreRouter;
