/**
 * server/src/modules/core/index.js
 * Root Router for Core Platform shared modules (`/api/v1/core/*`).
 * Shared across all BVĐKKV Long Khánh hospital web applications (Auth/SSO, Accounts,
 * Departments, Users, SystemSettings, AuditLogs, Healthz).
 * Reference: docs/ARCHITECTURE.md Section 2.1 & docs/API-CONTRACTS.md Section 2.
 */

import { Router } from 'express';
import { csrfTokenHandler } from '../../middleware/csrfMiddleware.js';
import healthRoutes from './health/health.routes.js';

const coreRouter = Router();

// Public CSRF token bootstrap endpoint: GET /api/v1/core/auth/csrf
coreRouter.get('/auth/csrf', csrfTokenHandler);

// Core health check alias: GET /api/v1/core/healthz
coreRouter.use('/healthz', healthRoutes);

export default coreRouter;
