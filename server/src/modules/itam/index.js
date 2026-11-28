/**
 * server/src/modules/itam/index.js
 * Root Router for IT Asset Management domain modules (`/api/v1/itam/*`).
 * Strictly isolated from peer domain modules; only imports from `shared/` and `modules/core/`.
 * Reference: docs/ARCHITECTURE.md Section 2.1 & docs/API-CONTRACTS.md Section 3.
 */

import { Router } from 'express';

const itamRouter = Router();

export default itamRouter;
