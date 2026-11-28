/**
 * server/src/modules/core/health/health.service.js
 * Health check service verifying API Server and SQL Server connectivity.
 * Reference: docs/API-CONTRACTS.md Section 2.1 (`GET /api/v1/healthz`).
 *
 * Includes single-flight probe coalescing for concurrent health checks against the default pool
 * so 200 simultaneous health probes share the live in-flight `SELECT 1 AS ok` roundtrip.
 */

import { poolPromise as defaultPoolPromise } from '../../../config/db.js';

/** @type {Promise<{ status: 'ok' | 'degraded', db: 'connected' | 'disconnected', timestamp: string }> | null} */
let inFlightDefaultProbe = null;

async function executeHealthQuery(poolTarget) {
  const pool = await poolTarget;
  const result = await pool.request().query('SELECT 1 AS ok');
  const isOk = result?.recordset?.[0]?.ok === 1;

  return {
    status: isOk ? 'ok' : 'degraded',
    db: isOk ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString()
  };
}

/**
 * Checks database connectivity by executing a lightweight `SELECT 1 AS ok` query.
 * @param {{ pool?: PromiseLike<any> }} [options={}]
 * @returns {Promise<{ status: 'ok' | 'degraded', db: 'connected' | 'disconnected', timestamp: string }>}
 */
export async function checkSystemHealth(options = {}) {
  if (options.pool) {
    return executeHealthQuery(options.pool);
  }

  if (!inFlightDefaultProbe) {
    inFlightDefaultProbe = executeHealthQuery(defaultPoolPromise).finally(() => {
      inFlightDefaultProbe = null;
    });
  }

  return inFlightDefaultProbe;
}

export default {
  checkSystemHealth
};
