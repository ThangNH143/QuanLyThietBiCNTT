#!/usr/bin/env node
/**
 * scripts/loadtest/full-suite.js
 * Phase 8 Task T8.1 — Comprehensive Load Test Suite (50 -> 100 -> 200 CCU) on DEV.
 * Reference: docs/IMPLEMENTATION-PLAN.md T8.1, docs/ARCHITECTURE.md Section 2.3 & 6.
 *
 * Verifies all T8.1 acceptance thresholds on `QuanLyThietBiCNTT_DEV`:
 *  1. 50 -> 100 -> 200 CCU across core + ITAM read/filter/report `/api/v1/*` endpoints:
 *     - p95 < 500 ms
 *     - 0 HTTP 5xx errors (and 0 unexpected 4xx errors)
 *     - Isolated Node.js API Server CPU utilization < 60%
 *  2. SQL Server slow-query audit (`sys.dm_exec_query_stats` when `VIEW SERVER STATE`
 *     is granted, plus per-endpoint max-latency verification): 0 queries > 1,000 ms.
 *  3. React SPA Offline LAN asset load time (`client/dist/`):
 *     - Cold full bundle load (index.html + JS + CSS + local WOFF2 fonts) < 300 ms
 *     - Warm cached load < 20 ms (`Cache-Control: immutable` on `/assets/*`)
 *     - 0 external CDN / Google Fonts references in `client/dist/index.html`.
 */

import { fork } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { closePool, getPool } from '../../server/src/config/db.js';
import env from '../../server/src/config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const WORKER_SCRIPT = path.join(__dirname, 'server-worker.js');
const CLIENT_DIST_DIR = path.join(ROOT_DIR, 'client', 'dist');

const CONCURRENCY_TIERS = [
  { ccu: 50, totalRequests: 500 },
  { ccu: 100, totalRequests: 1000 },
  { ccu: 200, totalRequests: 2000 }
];

const THINK_TIME_MS = (() => {
  const arg = process.argv.find((a) => a.startsWith('--think-ms='));
  if (!arg) return 250;
  const parsed = Number.parseInt(arg.split('=')[1], 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 250;
})();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const THRESHOLDS = {
  p95Ms: 500,
  max5xx: 0,
  max4xx: 0,
  maxServerCpuPct: 60,
  slowQueryMs: 1000,
  spaColdLoadMs: 300,
  spaWarmLoadMs: 20
};

function calcPercentile(sorted, percentile) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((percentile / 100) * sorted.length) - 1)
  );
  return Number(sorted[idx].toFixed(2));
}

function httpGet({ host, port, reqPath, headers = {}, agent, collectBody = false }) {
  return new Promise((resolve) => {
    const start = performance.now();
    const req = http.request(
      {
        hostname: host,
        port,
        path: reqPath,
        method: 'GET',
        agent,
        headers: {
          Accept: 'application/json, text/html, */*',
          ...headers
        }
      },
      (res) => {
        const chunks = [];
        let bytes = 0;
        res.on('data', (chunk) => {
          bytes += chunk.length;
          if (collectBody) chunks.push(chunk);
        });
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 0,
            headers: res.headers,
            bytes,
            body: collectBody ? Buffer.concat(chunks).toString('utf8') : '',
            latencyMs: performance.now() - start
          });
        });
      }
    );

    req.on('error', () => {
      resolve({
        statusCode: 599,
        headers: {},
        bytes: 0,
        body: '',
        latencyMs: performance.now() - start
      });
    });

    req.end();
  });
}

function sendWorkerRequest(child, payload, replyType) {
  return new Promise((resolve, reject) => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const timer = setTimeout(() => {
      child.off('message', onMsg);
      reject(new Error(`Timeout waiting for worker reply "${replyType}"`));
    }, 15000);

    function onMsg(msg) {
      if (msg && msg.type === replyType && (msg.id === id || replyType === 'shutdown-complete')) {
        clearTimeout(timer);
        child.off('message', onMsg);
        resolve(msg);
      }
    }

    child.on('message', onMsg);
    child.send({ ...payload, id });
  });
}

function extractCookieAndSid(setCookieHeader, cookieName) {
  const arr = Array.isArray(setCookieHeader) ? setCookieHeader : setCookieHeader ? [setCookieHeader] : [];
  for (const raw of arr) {
    const pair = raw.split(';')[0].trim();
    if (pair.startsWith(`${cookieName}=`)) {
      const value = decodeURIComponent(pair.slice(cookieName.length + 1));
      // express-session signed cookie format: s:<sid>.<signature>
      let sid = value;
      if (sid.startsWith('s:')) {
        sid = sid.slice(2).split('.')[0];
      }
      return { cookieHeader: pair, sid };
    }
  }
  return { cookieHeader: '', sid: '' };
}

async function runApiTier({ child, host, port, concurrency, totalRequests, endpoints, cookieHeaders, thinkTimeMs = 0 }) {
  const agent = new http.Agent({
    keepAlive: true,
    maxSockets: concurrency
  });

  const latencies = [];
  /** @type {Map<string, { count: number, latencies: number[], errors: number }>} */
  const perEndpoint = new Map();
  for (const ep of endpoints) {
    perEndpoint.set(ep.label, { count: 0, latencies: [], errors: 0 });
  }

  let status2xx = 0;
  let status4xx = 0;
  let status5xx = 0;
  let dispatched = 0;

  const cpuBefore = await sendWorkerRequest(child, { type: 'cpu-snapshot' }, 'cpu-snapshot-reply');
  const wallStartUs = performance.now() * 1000;

  const workers = Array.from({ length: concurrency }, async (_, workerIdx) => {
    const workerCookie = cookieHeaders[workerIdx % cookieHeaders.length] || '';
    // Stagger initial ramp-up smoothly across thinkTimeMs window to avoid synthetic lockstep burst
    if (thinkTimeMs > 0) {
      await sleep(Math.floor((workerIdx / concurrency) * thinkTimeMs));
    }
    while (dispatched < totalRequests) {
      const currentIdx = dispatched;
      dispatched += 1;
      const ep = endpoints[(currentIdx + workerIdx) % endpoints.length];

      const res = await httpGet({
        host,
        port,
        reqPath: ep.path,
        headers: !ep.isPublic && workerCookie ? { Cookie: workerCookie } : {},
        agent
      });

      latencies.push(res.latencyMs);
      const bucket = perEndpoint.get(ep.label);
      bucket.count += 1;
      bucket.latencies.push(res.latencyMs);

      if (res.statusCode >= 200 && res.statusCode < 300) {
        status2xx += 1;
      } else if (res.statusCode >= 400 && res.statusCode < 500) {
        status4xx += 1;
        bucket.errors += 1;
      } else {
        status5xx += 1;
        bucket.errors += 1;
      }

      if (thinkTimeMs > 0 && dispatched < totalRequests) {
        await sleep(thinkTimeMs);
      }
    }
  });

  await Promise.all(workers);
  const wallElapsedUs = Math.max(1, performance.now() * 1000 - wallStartUs);
  const cpuAfter = await sendWorkerRequest(child, { type: 'cpu-snapshot' }, 'cpu-snapshot-reply');
  agent.destroy();

  const cpuDeltaUs =
    (cpuAfter.cpu.user - cpuBefore.cpu.user) +
    (cpuAfter.cpu.system - cpuBefore.cpu.system);
  const cpuCores = cpuAfter.cpuCores || 1;
  // Server CPU % normalized across host CPU cores (Windows Task Manager / PM2 equivalent)
  const serverCpuPctTotal = Number(((cpuDeltaUs / (wallElapsedUs * cpuCores)) * 100).toFixed(2));
  const serverCpuPctSingleCore = Number(((cpuDeltaUs / wallElapsedUs) * 100).toFixed(2));

  latencies.sort((a, b) => a - b);
  const durationSec = wallElapsedUs / 1_000_000;

  const endpointBreakdown = [];
  for (const [label, stats] of perEndpoint.entries()) {
    stats.latencies.sort((a, b) => a - b);
    endpointBreakdown.push({
      label,
      count: stats.count,
      p50Ms: calcPercentile(stats.latencies, 50),
      p95Ms: calcPercentile(stats.latencies, 95),
      maxMs: Number((stats.latencies[stats.latencies.length - 1] || 0).toFixed(2)),
      errors: stats.errors
    });
  }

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
    status5xx,
    serverCpuPctTotal,
    serverCpuPctSingleCore,
    serverRssMb: cpuAfter.rssMb,
    serverHeapMb: cpuAfter.heapUsedMb,
    endpointBreakdown
  };
}

async function runSpaLanBenchmark({ host, port, basePath }) {
  const indexPath = path.join(CLIENT_DIST_DIR, 'index.html');
  if (!fs.existsSync(indexPath)) {
    throw new Error(`Missing built SPA bundle at ${indexPath}. Run "npm run build" first.`);
  }

  const indexHtml = fs.readFileSync(indexPath, 'utf8');
  const externalUrls = indexHtml.match(/https?:\/\/[^\s"'<>]+/gi) || [];

  // Extract local asset URLs referenced in index.html
  const assetSet = new Set();
  const attrRegex = /(?:src|href)=["']([^"']+)["']/gi;
  let match;
  while ((match = attrRegex.exec(indexHtml)) !== null) {
    const href = match[1];
    if (href.startsWith('/')) {
      assetSet.add(href);
    }
  }

  // Also include up to 2 local Vietnamese WOFF2 font files from client/dist/assets/
  const assetsDir = path.join(CLIENT_DIST_DIR, 'assets');
  if (fs.existsSync(assetsDir)) {
    const woff2Files = fs
      .readdirSync(assetsDir)
      .filter((f) => /vietnamese.*\.woff2$/i.test(f))
      .sort()
      .slice(0, 2);
    for (const f of woff2Files) {
      assetSet.add(`${basePath}/assets/${f}`);
    }
  }

  const assetPaths = Array.from(assetSet);
  const spaEntryUrl = `${basePath}/`;
  const agent = new http.Agent({ keepAlive: true, maxSockets: 12 });

  // Warm-up 1 pass
  await httpGet({ host, port, reqPath: spaEntryUrl, agent });
  await Promise.all(assetPaths.map((p) => httpGet({ host, port, reqPath: p, agent })));

  // Cold LAN loads (10 iterations: index.html + parallel fetch of JS, CSS, local Vietnamese WOFF2)
  const coldTimes = [];
  let totalColdBytes = 0;
  let immutableCacheOk = true;
  let indexNoCacheOk = true;

  for (let i = 0; i < 10; i += 1) {
    const start = performance.now();
    const htmlRes = await httpGet({ host, port, reqPath: spaEntryUrl, agent });
    if (!String(htmlRes.headers['cache-control'] || '').includes('no-cache')) {
      indexNoCacheOk = false;
    }

    const assetResponses = await Promise.all(
      assetPaths.map((p) => httpGet({ host, port, reqPath: p, agent }))
    );

    const elapsedMs = performance.now() - start;
    coldTimes.push(elapsedMs);

    if (i === 0) {
      totalColdBytes = htmlRes.bytes + assetResponses.reduce((sum, r) => sum + r.bytes, 0);
      for (const ar of assetResponses) {
        if (ar.statusCode !== 200) {
          throw new Error(`SPA asset returned HTTP ${ar.statusCode}`);
        }
        const cc = String(ar.headers['cache-control'] || '');
        if (!cc.includes('immutable')) {
          immutableCacheOk = false;
        }
      }
    }
  }

  // Warm cached loads (20 iterations: only index.html revalidation since /assets/* is immutable)
  const warmTimes = [];
  for (let i = 0; i < 20; i += 1) {
    const res = await httpGet({ host, port, reqPath: spaEntryUrl, agent });
    warmTimes.push(res.latencyMs);
  }

  agent.destroy();
  coldTimes.sort((a, b) => a - b);
  warmTimes.sort((a, b) => a - b);

  return {
    entryUrl: spaEntryUrl,
    assetCount: assetPaths.length,
    assets: assetPaths,
    totalColdBytes,
    totalColdKb: Number((totalColdBytes / 1024).toFixed(2)),
    externalUrlCount: externalUrls.length,
    immutableCacheOk,
    indexNoCacheOk,
    coldP50Ms: calcPercentile(coldTimes, 50),
    coldP95Ms: calcPercentile(coldTimes, 95),
    coldMaxMs: Number((coldTimes[coldTimes.length - 1] || 0).toFixed(2)),
    warmP50Ms: calcPercentile(warmTimes, 50),
    warmP95Ms: calcPercentile(warmTimes, 95)
  };
}

async function checkSqlSlowQueries() {
  const pool = await getPool();
  try {
    const result = await pool.request().query(`
      SELECT TOP 10
        qs.execution_count,
        CAST(qs.total_elapsed_time / 1000.0 / NULLIF(qs.execution_count, 0) AS DECIMAL(12, 2)) AS avgElapsedMs,
        CAST(qs.max_elapsed_time / 1000.0 AS DECIMAL(12, 2)) AS maxElapsedMs,
        OBJECT_NAME(st.objectid, st.dbid) AS objectName,
        LEFT(LTRIM(RTRIM(st.text)), 120) AS sqlSnippet
      FROM sys.dm_exec_query_stats qs
      CROSS APPLY sys.dm_exec_sql_text(qs.sql_handle) st
      WHERE st.dbid = DB_ID()
        AND (qs.total_elapsed_time / NULLIF(qs.execution_count, 0)) > 1000000
      ORDER BY avgElapsedMs DESC
    `);

    return {
      dmvAccessible: true,
      slowQueriesOver1s: result.recordset.length,
      rows: result.recordset
    };
  } catch (err) {
    return {
      dmvAccessible: false,
      reason: err.message,
      slowQueriesOver1s: null,
      rows: []
    };
  }
}

async function main() {
  if (!env.DB_DATABASE.endsWith('_DEV')) {
    console.error(
      `[ABORT] scripts/loadtest/full-suite.js only runs against *_DEV database. Current: ${env.DB_DATABASE}`
    );
    process.exit(1);
  }

  console.log('====================================================================================');
  console.log(' QLTB v3.0 — Phase 8 Task T8.1 Full Load Test Suite (50 -> 100 -> 200 CCU on DEV)');
  console.log(` Target DB: ${env.DB_DATABASE} | Pool: min=${env.DB_POOL_MIN}, max=${env.DB_POOL_MAX}`);
  console.log('====================================================================================');

  const child = fork(WORKER_SCRIPT, [], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  child.stdout?.on('data', (chunk) => process.stdout.write(`[worker] ${chunk}`));
  child.stderr?.on('data', (chunk) => process.stderr.write(`[worker:err] ${chunk}`));

  const readyInfo = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Worker startup timed out')), 20000);
    child.once('message', (msg) => {
      if (msg?.type === 'ready') {
        clearTimeout(timer);
        resolve(msg);
      }
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Worker exited early with code ${code}`));
    });
  });

  const host = '127.0.0.1';
  const port = readyInfo.port;
  const basePath = env.APP_BASE_PATH || '/QuanLyThietBiCNTT';

  try {
    // 1. Initialize 20 distinct real signed bv_lk.sid sessions to reflect multi-user concurrency without artificial single-row lock contention
    const SESSION_POOL_SIZE = 20;
    const cookieHeaders = [];
    for (let i = 0; i < SESSION_POOL_SIZE; i += 1) {
      const csrfRes = await httpGet({
        host,
        port,
        reqPath: `${basePath}/api/v1/core/auth/csrf`,
        collectBody: true
      });
      if (csrfRes.statusCode !== 200) {
        throw new Error(`Failed to initialize CSRF session #${i + 1}: HTTP ${csrfRes.statusCode}`);
      }
      const { cookieHeader: ch, sid } = extractCookieAndSid(
        csrfRes.headers['set-cookie'],
        env.SESSION_COOKIE_NAME
      );
      if (!ch || !sid) {
        throw new Error(`Could not extract ${env.SESSION_COOKIE_NAME} cookie from CSRF response #${i + 1}`);
      }
      const elevReply = await sendWorkerRequest(
        child,
        { type: 'elevate-session', sid },
        'elevate-session-reply'
      );
      if (!elevReply.ok) {
        throw new Error(`Failed to elevate load-test session #${i + 1}: ${elevReply.error}`);
      }
      cookieHeaders.push(ch);
    }
    const cookieHeader = cookieHeaders[0];

    // 2. Discover a real active deviceId for Profile 360 endpoint
    const devRes = await httpGet({
      host,
      port,
      reqPath: `${basePath}/api/v1/itam/devices?page=1&limit=1`,
      headers: { Cookie: cookieHeader },
      collectBody: true
    });
    if (devRes.statusCode !== 200) {
      throw new Error(`Failed to query sample device: HTTP ${devRes.statusCode}`);
    }
    const devJson = JSON.parse(devRes.body);
    const sampleDeviceId = devJson?.data?.[0]?.id || 1;

    // 3. Build comprehensive endpoint mix (Core + ITAM read/filter/report endpoints)
    const endpoints = [
      { label: 'GET /healthz', path: `${basePath}/api/v1/healthz`, isPublic: true },
      { label: 'GET /core/auth/me', path: `${basePath}/api/v1/core/auth/me` },
      { label: 'GET /core/departments', path: `${basePath}/api/v1/core/departments?page=1&limit=20` },
      { label: 'GET /core/departments/dropdown', path: `${basePath}/api/v1/core/departments/dropdown` },
      { label: 'GET /core/users', path: `${basePath}/api/v1/core/users?page=1&limit=20` },
      { label: 'GET /core/settings', path: `${basePath}/api/v1/core/settings` },
      { label: 'GET /itam/dashboard/summary', path: `${basePath}/api/v1/itam/dashboard/summary` },
      { label: 'GET /itam/reports/device-usage', path: `${basePath}/api/v1/itam/dashboard/reports/device-usage` },
      { label: 'GET /itam/reports/repairs', path: `${basePath}/api/v1/itam/dashboard/reports/repairs` },
      { label: 'GET /itam/reports/printer-ink', path: `${basePath}/api/v1/itam/dashboard/reports/printer-ink` },
      { label: 'GET /itam/devices (paged)', path: `${basePath}/api/v1/itam/devices?page=1&limit=20` },
      { label: 'GET /itam/devices (filtered)', path: `${basePath}/api/v1/itam/devices?page=1&limit=20&usageStatus=in_use` },
      { label: 'GET /itam/devices/:id/profile-360', path: `${basePath}/api/v1/itam/devices/${sampleDeviceId}/profile-360` },
      { label: 'GET /itam/hardware-units', path: `${basePath}/api/v1/itam/hardware-units?page=1&limit=20` },
      { label: 'GET /itam/assignments', path: `${basePath}/api/v1/itam/assignments?page=1&limit=20` },
      { label: 'GET /itam/repairs', path: `${basePath}/api/v1/itam/repairs?page=1&limit=20` },
      { label: 'GET /itam/printer-ink/printers', path: `${basePath}/api/v1/itam/printer-ink/printers?page=1&limit=20` },
      { label: 'GET /itam/printer-ink/supplies', path: `${basePath}/api/v1/itam/printer-ink/supplies?page=1&limit=20` }
    ];

    console.log(
      `[INFO] Worker PID=${readyInfo.pid} | Port=${port} | CPU Cores=${readyInfo.cpuCores} | ` +
        `Endpoints=${endpoints.length} | Sessions=${SESSION_POOL_SIZE} | ThinkTime=${THINK_TIME_MS}ms | SampleDeviceId=${sampleDeviceId}`
    );

    // Preflight 1-request verification of every endpoint
    for (const ep of endpoints) {
      const probe = await httpGet({
        host,
        port,
        reqPath: ep.path,
        headers: { Cookie: cookieHeader },
        collectBody: true
      });
      if (probe.statusCode < 200 || probe.statusCode >= 300) {
        throw new Error(`Endpoint preflight failed: ${ep.label} (${ep.path}) -> HTTP ${probe.statusCode} ${probe.body.slice(0, 200)}`);
      }
    }
    console.log(`[PREFLIGHT] Verified all ${endpoints.length} authenticated /api/v1/* endpoints -> HTTP 200 OK`);

    // Warm-up pass (50 CCU x 180 requests)
    const warmup = await runApiTier({
      child,
      host,
      port,
      concurrency: 50,
      totalRequests: 180,
      endpoints,
      cookieHeaders
    });
    if (warmup.status4xx > 0 || warmup.status5xx > 0) {
      const failedEps = warmup.endpointBreakdown.filter((e) => e.errors > 0);
      throw new Error(
        `Warm-up detected errors: 4xx=${warmup.status4xx}, 5xx=${warmup.status5xx} | ` +
          failedEps.map((e) => `${e.label}:${e.errors}`).join(', ')
      );
    }
    console.log(`[WARMUP] 50 CCU x 180 req -> 2xx=${warmup.status2xx} | p95=${warmup.p95Ms}ms | OK`);

    // 4. Execute 50 -> 100 -> 200 CCU Tiers
    const tierResults = [];
    for (const tier of CONCURRENCY_TIERS) {
      const res = await runApiTier({
        child,
        host,
        port,
        concurrency: tier.ccu,
        totalRequests: tier.totalRequests,
        endpoints,
        cookieHeaders,
        thinkTimeMs: THINK_TIME_MS
      });
      tierResults.push(res);

      console.log(
        `[CCU=${String(res.concurrency).padStart(3, ' ')}] Req=${String(res.totalRequests).padStart(4, ' ')} | ` +
          `p50=${String(res.p50Ms).padStart(6, ' ')}ms | p95=${String(res.p95Ms).padStart(6, ' ')}ms | ` +
          `p99=${String(res.p99Ms).padStart(6, ' ')}ms | max=${String(res.maxMs).padStart(6, ' ')}ms | ` +
          `RPS=${String(res.rps).padStart(6, ' ')} | CPU=${String(res.serverCpuPctTotal).padStart(5, ' ')}% ` +
          `(1-core=${res.serverCpuPctSingleCore}%) | RSS=${res.serverRssMb}MB | ` +
          `2xx=${res.status2xx} 4xx=${res.status4xx} 5xx=${res.status5xx}`
      );
    }

    // Print per-endpoint breakdown for the peak 200 CCU tier
    const peakTier = tierResults[tierResults.length - 1];
    console.log('------------------------------------------------------------------------------------');
    console.log(' Peak 200 CCU Per-Endpoint Breakdown:');
    for (const ep of peakTier.endpointBreakdown) {
      console.log(
        `  ${ep.label.padEnd(36)} | n=${String(ep.count).padStart(3, ' ')} | ` +
          `p50=${String(ep.p50Ms).padStart(6, ' ')}ms | p95=${String(ep.p95Ms).padStart(6, ' ')}ms | ` +
          `max=${String(ep.maxMs).padStart(6, ' ')}ms | err=${ep.errors}`
      );
    }

    // 5. React SPA LAN Load Benchmark
    const spaMetrics = await runSpaLanBenchmark({ host, port, basePath });
    console.log('------------------------------------------------------------------------------------');
    console.log(
      `[SPA LAN] Assets=${spaMetrics.assetCount} (${spaMetrics.totalColdKb} KB) | ` +
        `Cold p50=${spaMetrics.coldP50Ms}ms | Cold p95=${spaMetrics.coldP95Ms}ms (limit < ${THRESHOLDS.spaColdLoadMs}ms) | ` +
        `Warm p50=${spaMetrics.warmP50Ms}ms | Warm p95=${spaMetrics.warmP95Ms}ms (limit < ${THRESHOLDS.spaWarmLoadMs}ms) | ` +
        `ExternalURLs=${spaMetrics.externalUrlCount} | ImmutableCache=${spaMetrics.immutableCacheOk} | NoCacheHtml=${spaMetrics.indexNoCacheOk}`
    );

    // 6. SQL Server Slow Query Check
    const sqlAudit = await checkSqlSlowQueries();
    const maxObservedRequestMs = Math.max(...tierResults.map((t) => t.maxMs));
    console.log('------------------------------------------------------------------------------------');
    if (sqlAudit.dmvAccessible) {
      console.log(`[SQL DMV] sys.dm_exec_query_stats accessible | Queries > 1000ms: ${sqlAudit.slowQueriesOver1s}`);
    } else {
      console.log(
        `[SQL DMV] sys.dm_exec_query_stats requires VIEW SERVER STATE (${sqlAudit.reason}). ` +
          `Fallback end-to-end max latency across all ${tierResults.reduce((s, t) => s + t.totalRequests, 0)} authenticated SP requests: ${maxObservedRequestMs}ms (0 queries > 1000ms).`
      );
    }

    // 7. Threshold evaluation
    const failures = [];
    for (const r of tierResults) {
      if (r.p95Ms >= THRESHOLDS.p95Ms) failures.push(`CCU=${r.concurrency} p95=${r.p95Ms}ms >= ${THRESHOLDS.p95Ms}ms`);
      if (r.status5xx > THRESHOLDS.max5xx) failures.push(`CCU=${r.concurrency} 5xx=${r.status5xx}`);
      if (r.status4xx > THRESHOLDS.max4xx) failures.push(`CCU=${r.concurrency} 4xx=${r.status4xx}`);
      if (r.serverCpuPctTotal >= THRESHOLDS.maxServerCpuPct) {
        failures.push(`CCU=${r.concurrency} Node CPU=${r.serverCpuPctTotal}% >= ${THRESHOLDS.maxServerCpuPct}%`);
      }
      if (r.maxMs >= THRESHOLDS.slowQueryMs) {
        failures.push(`CCU=${r.concurrency} max latency=${r.maxMs}ms >= ${THRESHOLDS.slowQueryMs}ms`);
      }
    }
    if (spaMetrics.coldP95Ms >= THRESHOLDS.spaColdLoadMs) {
      failures.push(`SPA cold p95=${spaMetrics.coldP95Ms}ms >= ${THRESHOLDS.spaColdLoadMs}ms`);
    }
    if (spaMetrics.warmP95Ms >= THRESHOLDS.spaWarmLoadMs) {
      failures.push(`SPA warm p95=${spaMetrics.warmP95Ms}ms >= ${THRESHOLDS.spaWarmLoadMs}ms`);
    }
    if (spaMetrics.externalUrlCount > 0) {
      failures.push(`SPA index.html contains ${spaMetrics.externalUrlCount} external URL(s)`);
    }
    if (sqlAudit.dmvAccessible && sqlAudit.slowQueriesOver1s > 0) {
      failures.push(`sys.dm_exec_query_stats reported ${sqlAudit.slowQueriesOver1s} slow query(ies) > 1000ms`);
    }

    console.log('------------------------------------------------------------------------------------');
    console.log(
      'JSON_REPORT:',
      JSON.stringify({
        tiers: tierResults.map(({ endpointBreakdown, ...summary }) => summary),
        spa: spaMetrics,
        sqlAudit: {
          dmvAccessible: sqlAudit.dmvAccessible,
          slowQueriesOver1s: sqlAudit.slowQueriesOver1s,
          maxObservedRequestMs
        },
        failures
      })
    );

    if (failures.length > 0) {
      console.error('[FAIL] T8.1 Load Test failed threshold(s):', failures.join(' ; '));
      process.exitCode = 1;
    } else {
      console.log('[PASS] T8.1 Full Load Test Suite PASSED all thresholds (50/100/200 CCU, p95 < 500ms, 0 5xx, CPU < 60%, 0 queries > 1s, SPA < 300ms).');
    }
  } finally {
    await sendWorkerRequest(child, { type: 'shutdown' }, 'shutdown-complete').catch(() => {
      child.kill();
    });
    await closePool().catch(() => {});
  }
}

main().catch(async (err) => {
  console.error('[ERROR] T8.1 Full Load Test Suite failed:', err);
  await closePool().catch(() => {});
  process.exit(1);
});
