/**
 * server/tests/app.test.js
 * Task T2.5 Integration & Acceptance Tests:
 * 1. GET /api/v1/healthz and Dual-Path /QuanLyThietBiCNTT/api/v1/healthz against live QuanLyThietBiCNTT_DEV
 *    -> HTTP 200 { success: true, data: { status: "ok", db: "connected" } }.
 * 2. Express `trust proxy = 1` resolves real client IP from `X-Forwarded-For` header behind IIS ARR.
 * 3. Helmet Offline LAN CSP headers & end-to-end Cookie `bv_lk.sid` (HttpOnly) + `X-CSRF-Token` verification.
 * 4. Express 5 `/api/*splat` wildcard returns standardized 404 NOT_FOUND JSON envelope.
 * 5. 15-second Graceful Shutdown (`setupGracefulShutdown`) closes HTTP server and SQL pool cleanly.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import session from 'express-session';
import { createApp } from '../src/app.js';
import { setupGracefulShutdown, GRACEFUL_SHUTDOWN_TIMEOUT_MS } from '../src/server.js';
import { closePool } from '../src/config/db.js';
import apiResponse from '../src/shared/apiResponse.js';

test('T2.5 - Live HTTP server: GET /api/v1/healthz, Dual-Path /QuanLyThietBiCNTT/api/v1/healthz, trust proxy req.ip, CSRF, and 404 JSON', async () => {
  // Use MemoryStore for fast HTTP middleware pipeline tests while healthz uses real SQL Server poolPromise
  const testSessionMiddleware = session({
    name: 'bv_lk.sid',
    secret: 'test_secret_at_least_32_characters_long_for_t25',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: false
    }
  });

  const app = createApp({
    sessionMiddleware: testSessionMiddleware,
    enableRequestLog: false,
    extendRoutes(expressApp) {
      expressApp.post('/api/v1/core/echo-ip', (req, res) => {
        return apiResponse.success(res, { ip: req.ip, body: req.body });
      });
    }
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Direct GET /api/v1/healthz
    const healthRes1 = await fetch(`${baseUrl}/api/v1/healthz`);
    assert.equal(healthRes1.status, 200);
    const healthJson1 = await healthRes1.json();
    assert.equal(healthJson1.success, true);
    assert.equal(healthJson1.data.status, 'ok');
    assert.equal(healthJson1.data.db, 'connected');
    assert.ok(healthJson1.data.timestamp);

    // Check Helmet CSP header (0 external CDNs)
    const csp = healthRes1.headers.get('content-security-policy') || '';
    assert.ok(csp.includes("default-src 'self'"));
    assert.ok(csp.includes("script-src 'self'"));
    assert.ok(csp.includes("frame-ancestors 'self'"));

    // 2. Dual-Path Tolerant GET /QuanLyThietBiCNTT/api/v1/healthz
    const healthRes2 = await fetch(`${baseUrl}/QuanLyThietBiCNTT/api/v1/healthz`);
    assert.equal(healthRes2.status, 200);
    const healthJson2 = await healthRes2.json();
    assert.equal(healthJson2.success, true);
    assert.equal(healthJson2.data.status, 'ok');
    assert.equal(healthJson2.data.db, 'connected');

    // 3. GET /QuanLyThietBiCNTT/api/v1/core/auth/csrf -> issues bv_lk.sid HttpOnly cookie & csrfToken
    const csrfRes = await fetch(`${baseUrl}/QuanLyThietBiCNTT/api/v1/core/auth/csrf`);
    assert.equal(csrfRes.status, 200);
    const setCookieHeader = csrfRes.headers.get('set-cookie') || '';
    assert.ok(setCookieHeader.includes('bv_lk.sid='), 'Must set bv_lk.sid session cookie');
    assert.ok(setCookieHeader.toLowerCase().includes('httponly'), 'Cookie must be HttpOnly');
    const cookiePair = setCookieHeader.split(';')[0];
    const csrfJson = await csrfRes.json();
    const csrfToken = csrfJson.data.csrfToken;
    assert.equal(typeof csrfToken, 'string');
    assert.equal(csrfToken.length, 64);

    // 4. POST without X-CSRF-Token -> 403 FORBIDDEN
    const postNoCsrf = await fetch(`${baseUrl}/api/v1/core/echo-ip`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair
      },
      body: JSON.stringify({ hello: 'world' })
    });
    assert.equal(postNoCsrf.status, 403);
    const noCsrfJson = await postNoCsrf.json();
    assert.equal(noCsrfJson.success, false);
    assert.equal(noCsrfJson.error.code, 'FORBIDDEN');

    // 5. POST with valid Cookie + X-CSRF-Token + X-Forwarded-For -> 200 & verifies req.ip behind proxy
    const postValid = await fetch(`${baseUrl}/QuanLyThietBiCNTT/api/v1/core/echo-ip`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        'X-CSRF-Token': csrfToken,
        'X-Forwarded-For': '203.0.113.88'
      },
      body: JSON.stringify({ hospital: 'BVĐKKV Long Khánh' })
    });
    assert.equal(postValid.status, 200);
    const validJson = await postValid.json();
    assert.equal(validJson.success, true);
    assert.equal(validJson.data.ip, '203.0.113.88');
    assert.equal(validJson.data.body.hospital, 'BVĐKKV Long Khánh');

    // 6. Unknown /api/*splat route -> 404 NOT_FOUND JSON envelope
    const notFoundRes = await fetch(`${baseUrl}/api/v1/non-existent-endpoint`);
    assert.equal(notFoundRes.status, 404);
    const notFoundJson = await notFoundRes.json();
    assert.equal(notFoundJson.success, false);
    assert.equal(notFoundJson.error.code, 'NOT_FOUND');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await closePool();
  }
});

test('T2.5 - setupGracefulShutdown (15s timeout) closes HTTP server, stops timers, and closes DB pool cleanly', async () => {
  assert.equal(GRACEFUL_SHUTDOWN_TIMEOUT_MS, 15000);

  const dummyServer = http.createServer((_req, res) => res.end('ok'));
  await new Promise((resolve) => dummyServer.listen(0, '127.0.0.1', resolve));

  let timersStopped = false;
  let poolClosed = false;
  let exitCode = null;

  const lifecycle = setupGracefulShutdown(dummyServer, {
    timeoutMs: 15000,
    stopTimers() {
      timersStopped = true;
    },
    async closeDbPool() {
      poolClosed = true;
    },
    onExit(code) {
      exitCode = code;
    }
  });

  try {
    await lifecycle.shutdown('SIGTERM');
    assert.equal(timersStopped, true);
    assert.equal(poolClosed, true);
    assert.equal(exitCode, 0);
    assert.equal(dummyServer.listening, false);
  } finally {
    lifecycle.detach();
  }
});
