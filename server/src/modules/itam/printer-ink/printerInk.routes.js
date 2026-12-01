/**
 * server/src/modules/itam/printer-ink/printerInk.routes.js
 * Express 5 Router for `/api/v1/itam/printer-ink/*`.
 * RBAC Matrix (docs/API-CONTRACTS.md Section 3.6):
 *  - Read (GET /printers, /logs, /stats/by-department, /supplies*, /receipts*, /movements): viewer
 *  - Write (PUT /printers/:deviceId/profile, POST /logs, PATCH /logs/:id/cancel,
 *    POST/PUT/PATCH /supplies*, POST /receipts): technician
 *  - Cancel Stock Receipt (PATCH /receipts/:id/cancel): ADMIN ONLY (technician -> 403)
 */

import { Router } from 'express';
import asyncHandler from '../../../shared/asyncHandler.js';
import validate from '../../../middleware/validate.js';
import { requireRole } from '../../../middleware/authMiddleware.js';
import {
  cancelWithReasonSchema,
  createReceiptSchema,
  createServiceLogSchema,
  createSupplySchema,
  deviceIdParamsSchema,
  dropdownSuppliesQuerySchema,
  idParamsSchema,
  listLogsQuerySchema,
  listMovementsQuerySchema,
  listPrintersQuerySchema,
  listReceiptsQuerySchema,
  listSuppliesQuerySchema,
  statsByDeptQuerySchema,
  updateSupplySchema,
  upsertPrinterProfileSchema
} from './printerInk.validators.js';
import {
  cancelLogHandler,
  cancelReceiptHandler,
  createLogHandler,
  createReceiptHandler,
  createSupplyHandler,
  dropdownSuppliesHandler,
  getLogDetailHandler,
  getReceiptDetailHandler,
  listLogsHandler,
  listMovementsHandler,
  listPrintersHandler,
  listReceiptsHandler,
  listSuppliesHandler,
  statsByDeptHandler,
  toggleSupplyHandler,
  updateSupplyHandler,
  upsertPrinterProfileHandler
} from './printerInk.controller.js';

const router = Router();

// ---- 1. Printers & Profiles ----
router.get(
  '/printers',
  requireRole('viewer'),
  validate({ query: listPrintersQuerySchema }),
  asyncHandler(listPrintersHandler)
);

router.put(
  '/printers/:deviceId/profile',
  requireRole('technician'),
  validate({ params: deviceIdParamsSchema, body: upsertPrinterProfileSchema }),
  asyncHandler(upsertPrinterProfileHandler)
);

// ---- 2. Service Logs & Department Stats ----
router.get(
  '/stats/by-department',
  requireRole('viewer'),
  validate({ query: statsByDeptQuerySchema }),
  asyncHandler(statsByDeptHandler)
);

router.get(
  '/logs',
  requireRole('viewer'),
  validate({ query: listLogsQuerySchema }),
  asyncHandler(listLogsHandler)
);

router.get(
  '/logs/:id',
  requireRole('viewer'),
  validate({ params: idParamsSchema }),
  asyncHandler(getLogDetailHandler)
);

router.post(
  '/logs',
  requireRole('technician'),
  validate({ body: createServiceLogSchema }),
  asyncHandler(createLogHandler)
);

router.patch(
  '/logs/:id/cancel',
  requireRole('technician'),
  validate({ params: idParamsSchema, body: cancelWithReasonSchema }),
  asyncHandler(cancelLogHandler)
);

// ---- 3. Supplies Warehouse Catalog (static /dropdown BEFORE /:id) ----
router.get(
  '/supplies/dropdown',
  requireRole('viewer'),
  validate({ query: dropdownSuppliesQuerySchema }),
  asyncHandler(dropdownSuppliesHandler)
);

router.get(
  '/supplies',
  requireRole('viewer'),
  validate({ query: listSuppliesQuerySchema }),
  asyncHandler(listSuppliesHandler)
);

router.post(
  '/supplies',
  requireRole('technician'),
  validate({ body: createSupplySchema }),
  asyncHandler(createSupplyHandler)
);

router.put(
  '/supplies/:id',
  requireRole('technician'),
  validate({ params: idParamsSchema, body: updateSupplySchema }),
  asyncHandler(updateSupplyHandler)
);

router.patch(
  '/supplies/:id/toggle',
  requireRole('technician'),
  validate({ params: idParamsSchema }),
  asyncHandler(toggleSupplyHandler)
);

// ---- 4. Stock Receipts & Ledger Movements ----
router.get(
  '/movements',
  requireRole('viewer'),
  validate({ query: listMovementsQuerySchema }),
  asyncHandler(listMovementsHandler)
);

router.get(
  '/receipts',
  requireRole('viewer'),
  validate({ query: listReceiptsQuerySchema }),
  asyncHandler(listReceiptsHandler)
);

router.get(
  '/receipts/:id',
  requireRole('viewer'),
  validate({ params: idParamsSchema }),
  asyncHandler(getReceiptDetailHandler)
);

router.post(
  '/receipts',
  requireRole('technician'),
  validate({ body: createReceiptSchema }),
  asyncHandler(createReceiptHandler)
);

// STRICTLY ADMIN ONLY — technician MUST receive 403 FORBIDDEN (API-CONTRACTS.md 3.6)
router.patch(
  '/receipts/:id/cancel',
  requireRole('admin'),
  validate({ params: idParamsSchema, body: cancelWithReasonSchema }),
  asyncHandler(cancelReceiptHandler)
);

export default router;
