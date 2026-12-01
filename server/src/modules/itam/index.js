/**
 * server/src/modules/itam/index.js
 * Root Router for IT Asset Management domain modules (`/api/v1/itam/*`).
 * Strictly isolated from peer domain modules; only imports from `shared/` and `modules/core/`.
 * Reference: docs/ARCHITECTURE.md Section 2.1 & docs/API-CONTRACTS.md Section 3.
 */

import { Router } from 'express';
import dashboardRoutes from './dashboard/dashboard.routes.js';
import deviceTypesRoutes from './device-types/deviceTypes.routes.js';
import devicesRoutes from './devices/devices.routes.js';
import hardwareTypesRoutes from './hardware-types/hardwareTypes.routes.js';
import hardwaresRoutes from './hardwares/hardwares.routes.js';
import hardwareUnitsRoutes from './hardware-units/hardwareUnits.routes.js';
import deviceHardwareRoutes from './device-hardware/deviceHardware.routes.js';
import assignmentsRoutes from './assignments/assignments.routes.js';
import repairsRoutes from './repairs/repairs.routes.js';
import printerInkRoutes from './printer-ink/printerInk.routes.js';

const itamRouter = Router();

// Dashboard KPI & Multi-Dimensional Reports (`/api/v1/itam/dashboard/*`)
itamRouter.use('/dashboard', dashboardRoutes);

// ITAM Master Data, Devices, Hardware Hub, Assignments, Repairs & Printer-Ink (`/api/v1/itam/*`)
itamRouter.use('/device-types', deviceTypesRoutes);
itamRouter.use('/devices', devicesRoutes);
itamRouter.use('/hardware-types', hardwareTypesRoutes);
itamRouter.use('/hardwares', hardwaresRoutes);
itamRouter.use('/hardware-units', hardwareUnitsRoutes);
itamRouter.use('/device-hardware', deviceHardwareRoutes);
itamRouter.use('/assignments', assignmentsRoutes);
itamRouter.use('/repairs', repairsRoutes);
itamRouter.use('/printer-ink', printerInkRoutes);

export default itamRouter;
