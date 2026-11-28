/**
 * server/src/modules/core/audit-logs/auditLog.routes.js
 * Express 5 Router for `/api/v1/core/audit-logs` (Admin only).
 * Reference: docs/API-CONTRACTS.md Section 2.2.
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireRole } from '../../../middleware/authMiddleware.js';
import { listAuditLogsQuerySchema } from './auditLog.validators.js';
import { listAuditLogs } from './auditLog.controller.js';

const router = Router();

router.use(requireRole('admin'));
router.get('/', validate({ query: listAuditLogsQuerySchema }), asyncHandler(listAuditLogs));

export default router;
