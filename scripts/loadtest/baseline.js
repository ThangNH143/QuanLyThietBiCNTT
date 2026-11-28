#!/usr/bin/env node
/**
 * scripts/loadtest/baseline.js
 * Phase 2B Task T2.9 — Baseline Concurrent Load Test Runner (50 / 100 / 200 CCU) on DEV.
 * Reference: docs/IMPLEMENTATION-PLAN.md T2.9 & T8.1, docs/ARCHITECTURE.md Section 2.3 & 6.
 *
 * Measures p50, p95, p99 latency (ms), throughput (RPS), and 2xx/5xx counts at:
 *  - 50 concurrent connections (CCU)
 *  - 100 concurrent connections (CCU)
 *  - 200 concurrent connections (CCU)
 * against the Express 5 Modular API Server (`/api/v1/healthz`, `/QuanLyThietBiCNTT/api/v1/healthz`,
 * `/api/v1/core/healthz`, and SPA read endpoint `/QuanLyThietBiCNTT/`) backed by `QuanLyThietBiCNTT_DEV`.
 */

import http from 'node:http';
import { performance } from 'node:perf_hooks';
import { createApp } from '../../server/src/app.js';
import { closePool, getPool } from '../../server/src/config/db.js';
import env from '../../server/src/config/env.js';

const CONCURRENCY_TIERS = [50, 100, 200];
const REQUESTS_PER_TIER = {
  50: 500,
  100: 1000,
  200: 2000
};

/**
 * Calculates percentile from a sorted ascending numeric array.
 * @param {number[]} sorted
 * @param {number} percentile (0..100)
 * @returns {number}
 */
function calcPercentile(sorted, percentile) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((percentile / 100) * sorted.length) - 1)
  );
  return Number(sorted[idx].toFixed(2));
}

/**
 * Fires a single HTTP GET request using a shared keep-alive agent.
 * @param {{ host: string, port: number, path: string, agent: http.Agent }} opts
 * @returns {Promise<{ statusCode: number, latencyMs: number }>}
 */
function fireGetRequest(opts) {
  return new Promise((resolve) => {
    const start = performance.now();
    const req = http.request(
      {
        hostname: opts.host,
        port: opts.port,
        path: opts.path,
        method: 'GET',
        agent: opts.agent,
        headers: {
          Accept: 'application/json, text/html'
        }
      },
      (res) => {
        res.on('data', () => {});
        res.on('end', () => {
          const latencyMs = performance.now() - start;
          resolve({
            statusCode: res.statusCode || 0,
            latencyMs
          });
        });
      }
    );

    req.on('error', () => {
      const latencyMs = performance.now() - start;
      resolve({
        statusCode: 599,
        latencyMs
      });
    });

    req.end();
  });
}

/**
 * Runs a concurrency tier (`concurrency` simultaneous connections completing `totalRequests`).
 * @param {{
 *   concurrency: number,
 *   totalRequests: number,
 *   host: string,
 *   port: number,
 *   paths: string[]
 * }} params
 */
async function runConcurrencyTier({ concurrency, totalRequests, host, port, paths }) {
  const agent = new http.Agent({
    keepAlive: true,
    maxSockets: concurrency
  });

  const latencies = [];
  let status2xx = 0;
  let status4xx = 0;
  let status5xx = 0;
  let dispatched = 0;

  const tierStart = performance.now();

  const workers = Array.from({ length: concurrency }, async (_, workerIdx) => {
    while (dispatched < totalRequests) {
      const currentIdx = dispatched;
      dispatched += 1;
      const targetPath = paths[(currentIdx + workerIdx) % paths.length];
      const { statusCode, latencyMs } = await fireGetRequest({
        host,
        port,
        path: targetPath,
        agent
      });
      latencies.push(latencyMs);
      if (statusCode >= 200 && statusCode < 300) {
        status2xx += 1;
      } else if (statusCode >= 400 && statusCode < 500) {
        status4xx += 1;
      } else {
        status5xx += 1;
      }
    }
  });

  await Promise.all(workers);
  const durationSec = (performance.now() - tierStart) / 1000;
  agent.destroy();

  latencies.sort((a, b) => a - b);

  return {
    concurrency,
    totalRequests,
    durationSec: Number(durationSec.toFixed(3)),
    rps: Number((totalRequests / durationSec).toFixed(1)),
    p50Ms: calcPercentile(latencies, 50),
    p95Ms: calcPercentile(latencies, 95),
    p99Ms: calcPercentile(latencies, 99),
    maxMs: Number((latencies[latencies.length - 1] || 0).toFixed(2)),
    status2xx,
    status4xx,
    status5xx
  };
}

async function main() {
  if (!env.DB_DATABASE.endsWith('_DEV')) {
    console.error(
      `[ABORT] scripts/loadtest/baseline.js only runs against *_DEV database. Current: ${env.DB_DATABASE}`
    );
    process.exit(1);
  }

  console.log('================================================================================');
  console.log(' QLTB v3.0 — Phase 2B Task T2.9 Baseline Load Test (50 / 100 / 200 CCU on DEV)');
  console.log(` Target DB: ${env.DB_DATABASE} | Pool: min=${env.DB_POOL_MIN}, max=${env.DB_POOL_MAX}`);
  console.log('================================================================================');

  // Warm up SQL Server TDS Connection Pool with parallel connections
  const pool = await getPool();
  await Promise.all(
    Array.from({ length: 25 }, () => pool.request().query('SELECT 1 AS ok'))
  );

  // Create Express 5 app with rate limiter disabled for raw throughput/latency baseline measurement
  const app = createApp({
    enableRateLimit: false,
    enableRequestLog: false
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  const paths = [
    '/api/v1/healthz',
    '/QuanLyThietBiCNTT/api/v1/healthz',
    '/api/v1/core/healthz',
    '/QuanLyThietBiCNTT/'
  ];

  // Warm-up pass
  await runConcurrencyTier({
    concurrency: 50,
    totalRequests: 200,
    host: '127.0.0.1',
    port,
    paths
  });

  const results = [];
  for (const ccu of CONCURRENCY_TIERS) {
    const totalRequests = REQUESTS_PER_TIER[ccu];
    const metrics = await runConcurrencyTier({
      concurrency: ccu,
      totalRequests,
      host: '127.0.0.1',
      port,
      paths
    });
    results.push(metrics);

    console.log(
      `[CCU=${String(ccu).padStart(3, ' ')}] Requests=${String(metrics.totalRequests).padStart(4, ' ')} | ` +
        `p50=${String(metrics.p50Ms).padStart(6, ' ')}ms | p95=${String(metrics.p95Ms).padStart(6, ' ')}ms | ` +
        `p99=${String(metrics.p99Ms).padStart(6, ' ')}ms | RPS=${String(metrics.rps).padStart(7, ' ')} req/s | ` +
        `2xx=${metrics.status2xx} | 5xx=${metrics.status5xx}`
    );
  }

  await new Promise((resolve) => server.close(resolve));
  await closePool();

  const failedTier = results.find((r) => r.status5xx > 0 || r.p95Ms >= 500);
  console.log('--------------------------------------------------------------------------------');
  console.log('JSON_SUMMARY:', JSON.stringify(results));

  if (failedTier) {
    console.error(
      `[FAIL] Tier CCU=${failedTier.concurrency} exceeded threshold (p95=${failedTier.p95Ms}ms, 5xx=${failedTier.status5xx})`
    );
    process.exit(1);
  }

  console.log('[PASS] All 50 / 100 / 200 CCU tiers passed with 0 errors and p95 < 500ms.');
  process.exit(0);
}

main().catch(async (err) => {
  console.error('[ERROR] Baseline load test failed:', err);
  await closePool().catch(() => {});
  process.exit(1);
});
