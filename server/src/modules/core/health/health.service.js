/**
 * server/src/modules/core/health/health.service.js
 * Health check service verifying API Server and SQL Server connectivity.
 * Reference: docs/API-CONTRACTS.md Section 2.1 (`GET /api/v1/healthz`).
 */

import { poolPromise as defaultPoolPromise } from '../../../config/db.js';

/**
 * Checks database connectivity by executing a lightweight `SELECT 1 AS ok` query.
 * @param {{ pool?: PromiseLike<any> }} [options={}]
 * @returns {Promise<{ status: 'ok', db: 'connected', timestamp: string }>}
 */
export async function checkSystemHealth(options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const result = await pool.request().query('SELECT 1 AS ok');
  const isOk = result?.recordset?.[0]?.ok === 1;

  return {
    status: isOk ? 'ok' : 'degraded',
    db: isOk ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString()
  };
}

export default {
  checkSystemHealth
};
