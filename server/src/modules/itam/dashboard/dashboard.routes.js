/**
 * server/src/modules/itam/dashboard/dashboard.routes.js
 * Express 5 Router for `/api/v1/itam/dashboard/*` (viewer, technician, admin).
 * Reference: docs/API-CONTRACTS.md Section 3.1.
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireRole } from '../../../middleware/authMiddleware.js';
import {
  deviceUsageReportQuerySchema,
  printerInkReportQuerySchema,
  repairReportQuerySchema
} from './dashboard.validators.js';
import {
  exportDeviceUsageCsvHandler,
  exportPrinterInkCsvHandler,
  exportRepairSummaryCsvHandler,
  getDeviceUsageReportHandler,
  getPrinterInkReportHandler,
  getRepairSummaryReportHandler,
  getSummaryHandler
} from './dashboard.controller.js';

const router = Router();

router.use(requireRole('viewer'));

router.get('/summary', asyncHandler(getSummaryHandler));

router.get(
  '/reports/device-usage/export',
  validate({ query: deviceUsageReportQuerySchema }),
  asyncHandler(exportDeviceUsageCsvHandler)
);
router.get(
  '/reports/device-usage',
  validate({ query: deviceUsageReportQuerySchema }),
  asyncHandler(getDeviceUsageReportHandler)
);

router.get(
  '/reports/repairs/export',
  validate({ query: repairReportQuerySchema }),
  asyncHandler(exportRepairSummaryCsvHandler)
);
router.get(
  '/reports/repairs',
  validate({ query: repairReportQuerySchema }),
  asyncHandler(getRepairSummaryReportHandler)
);

router.get(
  '/reports/printer-ink/export',
  validate({ query: printerInkReportQuerySchema }),
  asyncHandler(exportPrinterInkCsvHandler)
);
router.get(
  '/reports/printer-ink',
  validate({ query: printerInkReportQuerySchema }),
  asyncHandler(getPrinterInkReportHandler)
);

export default router;
