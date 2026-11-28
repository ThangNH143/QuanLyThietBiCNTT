/**
 * server/src/modules/core/health/health.controller.js
 * HTTP Controller for `GET /api/v1/healthz`.
 * Reference: docs/API-CONTRACTS.md Section 2.1.
 */

import apiResponse from '../../../shared/apiResponse.js';
import { checkSystemHealth } from './health.service.js';

/**
 * Handles `GET /api/v1/healthz`.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function getHealthStatus(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const data = await checkSystemHealth({ pool: customPool });
  return apiResponse.success(res, data, 'OK', null, 200);
}

export default {
  getHealthStatus
};
