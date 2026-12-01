/**
 * server/src/server.js
 * HTTP Server Entrypoint with Periodic Maintenance Jobs and 15-Second Graceful Shutdown.
 * Reference: docs/ARCHITECTURE.md Section 2.3 & Section 5.
 */

import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import app from './app.js';
import env from './config/env.js';
import { poolPromise, closePool, sql } from './config/db.js';
import { sessionStore } from './config/session.js';
import { cleanupTempReports } from './shared/cleanupTempReports.js';
import { defaultPdfQueue } from './shared/docxReportService.js';

export const GRACEFUL_SHUTDOWN_TIMEOUT_MS = 15_000; // 15 seconds per ARCHITECTURE.md 2.3
const SESSION_CLEANUP_INTERVAL_MS = 60 * 60 * 1000; // 1 hour
const AUDIT_PURGE_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours check for 24-month retention
const TEMP_REPORTS_CLEANUP_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Starts background maintenance timers (expired session pruning, 24-month audit log purge,
 * and expired temporary PDF report cleanup while preserving `lo_profile_1/2`).
 * Timers are `.unref()`'d so they never block clean process exit.
 *
 * @returns {{ stopTimers: () => void }}
 */
export function startMaintenanceTimers() {
  const sessionTimer = setInterval(async () => {
    try {
      await sessionStore.pruneExpiredSessions();
    } catch (err) {
      console.warn('[Maintenance] Session prune warning:', err.message);
    }
  }, SESSION_CLEANUP_INTERVAL_MS);
  sessionTimer.unref?.();

  const auditTimer = setInterval(async () => {
    try {
      const pool = await poolPromise;
      await pool
        .request()
        .input('pRetentionMonths', sql.Int, 24)
        .execute('dbo.sp_AuditLogs_Purge');
    } catch (err) {
      console.warn('[Maintenance] AuditLog purge warning:', err.message);
    }
  }, AUDIT_PURGE_INTERVAL_MS);
  auditTimer.unref?.();

  const tempReportsTimer = setInterval(() => {
    try {
      cleanupTempReports();
    } catch (err) {
      console.warn('[Maintenance] Temp reports cleanup warning:', err.message);
    }
  }, TEMP_REPORTS_CLEANUP_INTERVAL_MS);
  tempReportsTimer.unref?.();

  return {
    stopTimers() {
      clearInterval(sessionTimer);
      clearInterval(auditTimer);
      clearInterval(tempReportsTimer);
    }
  };
}

/**
 * Attaches 15-second Graceful Shutdown handlers (`SIGINT`, `SIGTERM`) to an HTTP server.
 * Stops accepting new requests, stops maintenance timers, closes SQL Server pool,
 * and enforces a 15s hard deadline.
 *
 * @param {http.Server} server
 * @param {object} [options={}]
 * @param {number} [options.timeoutMs=GRACEFUL_SHUTDOWN_TIMEOUT_MS]
 * @param {() => void} [options.stopTimers]
 * @param {() => Promise<void>} [options.closeDbPool=closePool]
 * @param {(code: number) => void} [options.onExit]
 */
export function setupGracefulShutdown(server, options = {}) {
  const timeoutMs = options.timeoutMs ?? GRACEFUL_SHUTDOWN_TIMEOUT_MS;
  const stopTimers = options.stopTimers || (() => {});
  const closeDbPool = options.closeDbPool || closePool;
  const waitForPdfQueue =
    options.waitForPdfQueue ||
    (() => defaultPdfQueue.waitForIdle(Math.max(1000, timeoutMs - 2000)));
  const onExit = options.onExit || ((code) => process.exit(code));

  let isShuttingDown = false;

  async function shutdown(signal = 'SIGTERM') {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;

    if (env.NODE_ENV !== 'test') {
      console.log(`[Server] Received ${signal}. Starting ${timeoutMs}ms graceful shutdown...`);
    }

    stopTimers();

    const forceTimer = setTimeout(() => {
      console.error(`[Server] Graceful shutdown timed out after ${timeoutMs}ms. Forcing exit.`);
      onExit(1);
    }, timeoutMs);
    forceTimer.unref?.();

    try {
      await Promise.all([
        new Promise((resolve) => {
          if (!server.listening) {
            return resolve();
          }
          server.close(() => resolve());
        }),
        waitForPdfQueue()
      ]);

      await closeDbPool();
      clearTimeout(forceTimer);

      if (env.NODE_ENV !== 'test') {
        console.log('[Server] HTTP server, PDF queue, and SQL ConnectionPool closed cleanly.');
      }
      onExit(0);
    } catch (err) {
      clearTimeout(forceTimer);
      console.error('[Server] Error during graceful shutdown:', err.message);
      onExit(1);
    }
  }

  const sigintHandler = () => shutdown('SIGINT');
  const sigtermHandler = () => shutdown('SIGTERM');

  process.on('SIGINT', sigintHandler);
  process.on('SIGTERM', sigtermHandler);

  return {
    shutdown,
    detach() {
      process.off('SIGINT', sigintHandler);
      process.off('SIGTERM', sigtermHandler);
    }
  };
}

/**
 * Starts the HTTP server on the configured port.
 * @param {number} [port=env.PORT]
 * @returns {Promise<{ server: http.Server, shutdown: (signal?: string) => Promise<void>, detach: () => void }>}
 */
export async function startServer(port = env.PORT) {
  const server = http.createServer(app);
  const { stopTimers } = startMaintenanceTimers();
  const lifecycle = setupGracefulShutdown(server, { stopTimers });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      server.off('error', reject);
      resolve();
    });
  });

  if (env.NODE_ENV !== 'test') {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;
    console.log(
      `[Server] QuanLyThietBiCNTT v3.0 API Server listening on http://localhost:${actualPort} (basePath: "${env.APP_BASE_PATH}")`
    );
  }

  return {
    server,
    shutdown: lifecycle.shutdown,
    detach: lifecycle.detach
  };
}

// Auto-start only when server.js is executed directly as the main entrypoint
const isMainModule =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  startServer().catch((err) => {
    console.error('[Server Fatal] Failed to start API Server:', err.message);
    process.exit(1);
  });
}

export default {
  GRACEFUL_SHUTDOWN_TIMEOUT_MS,
  startMaintenanceTimers,
  setupGracefulShutdown,
  startServer
};
