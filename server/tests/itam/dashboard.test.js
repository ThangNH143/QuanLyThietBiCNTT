/**
 * server/tests/itam/dashboard.test.js
 * Phase 3 Task T3.3 Integration Tests against QuanLyThietBiCNTT_DEV:
 *  1. GET /api/v1/itam/dashboard/summary -> 200 OK; verifies `kpi.totalDevices + kpi.inactiveDevices === 410`.
 *  2. GET /api/v1/itam/dashboard/reports/device-usage -> verifies sum of matrix `summaryByDeptAndType[].totalCount`
 *     equals `items.length` (410) and `meta.totalItems` (410).
 *  3. GET /api/v1/itam/dashboard/reports/device-usage/export -> verifies UTF-8 BOM (`\uFEFF`), comma `,` default
 *     and `?delimiter=semicolon` (`;`) support for `vi-VN` Excel.
 *  4. GET /api/v1/itam/dashboard/reports/repairs & /export -> verifies 200 OK shape and CSV export.
 *  5. Read-only dropdown endpoints (`/api/v1/core/departments/dropdown`, `/api/v1/core/users/dropdown`,
 *     `/api/v1/itam/device-types/dropdown`) return live DB data for viewer/technician/admin.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import session from 'express-session';
import { createApp } from '../../src/app.js';
import { closePool } from '../../src/config/db.js';
import env from '../../src/config/env.js';

test('T3.3 - Dashboard 5 KPI summary, Multi-dimensional Reports (Device Usage & Repairs), CSV UTF-8 BOM (, and ;), and Dropdowns', async () => {
  assert.ok(env.DB_DATABASE.endsWith('_DEV'), 'Must run only on _DEV database');

  const testSessionMiddleware = session({
    name: 'bv_lk.sid',
    secret: 'test_secret_at_least_32_characters_long_for_t33',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', path: '/', secure: false }
  });

  const app = createApp({
    sessionMiddleware(req, res, next) {
      testSessionMiddleware(req, res, (err) => {
        if (err) return next(err);
        req.session.user = { id: 3, username: 'viewer_test', role: 'viewer', mustChangePassword: 0 };
        return next();
      });
    },
    enableRateLimit: false,
    enableRequestLog: false
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. GET /api/v1/itam/dashboard/summary
    const sumRes = await fetch(`${baseUrl}/api/v1/itam/dashboard/summary`);
    assert.equal(sumRes.status, 200);
    const sumJson = await sumRes.json();
    assert.equal(sumJson.success, true);

    const { kpi, devicesByType, pendingRepairs, printerWarnings } = sumJson.data;
    assert.equal(
      kpi.totalDevices + kpi.inactiveDevices,
      410,
      `Expected totalDevices (${kpi.totalDevices}) + inactiveDevices (${kpi.inactiveDevices}) === 410`
    );
    assert.equal(
      kpi.assignedDevices + kpi.availableDevices + kpi.underRepairDevices,
      kpi.totalDevices,
      'Active KPI breakdown must equal totalDevices'
    );
    assert.ok(Array.isArray(devicesByType) && devicesByType.length === 6);
    assert.ok(Array.isArray(pendingRepairs));
    assert.ok(Array.isArray(printerWarnings));

    // 2. GET /api/v1/itam/dashboard/reports/device-usage
    const usageRes = await fetch(`${baseUrl}/api/v1/itam/dashboard/reports/device-usage`);
    assert.equal(usageRes.status, 200);
    const usageJson = await usageRes.json();
    assert.equal(usageJson.success, true);

    const matrixSum = usageJson.data.summaryByDeptAndType.reduce(
      (acc, r) => acc + Number(r.totalCount || 0),
      0
    );
    assert.equal(
      matrixSum,
      usageJson.data.items.length,
      'Matrix total count MUST equal detailed items length'
    );
    assert.equal(usageJson.meta.totalItems, 410);
    assert.equal(usageJson.meta.truncated, false);

    // 3. GET /api/v1/itam/dashboard/reports/device-usage/export (comma vs semicolon)
    const csvCommaRes = await fetch(
      `${baseUrl}/api/v1/itam/dashboard/reports/device-usage/export`
    );
    assert.equal(csvCommaRes.status, 200);
    assert.match(csvCommaRes.headers.get('content-type') || '', /text\/csv; charset=utf-8/i);
    const csvCommaBuf = Buffer.from(await csvCommaRes.arrayBuffer());
    assert.equal(csvCommaBuf[0], 0xef, 'CSV must begin with UTF-8 BOM byte 0xEF');
    assert.equal(csvCommaBuf[1], 0xbb, 'CSV must begin with UTF-8 BOM byte 0xBB');
    assert.equal(csvCommaBuf[2], 0xbf, 'CSV must begin with UTF-8 BOM byte 0xBF');
    const csvCommaText = csvCommaBuf.slice(3).toString('utf8');
    const firstLineComma = csvCommaText.split('\r\n')[0];
    assert.ok(firstLineComma.includes('Mã thiết bị,Tên thiết bị'));

    const csvSemiRes = await fetch(
      `${baseUrl}/api/v1/itam/dashboard/reports/device-usage/export?delimiter=semicolon`
    );
    assert.equal(csvSemiRes.status, 200);
    const csvSemiBuf = Buffer.from(await csvSemiRes.arrayBuffer());
    assert.equal(csvSemiBuf[0], 0xef);
    assert.equal(csvSemiBuf[1], 0xbb);
    assert.equal(csvSemiBuf[2], 0xbf);
    const csvSemiText = csvSemiBuf.slice(3).toString('utf8');
    const firstLineSemi = csvSemiText.split('\r\n')[0];
    assert.ok(firstLineSemi.includes('Mã thiết bị;Tên thiết bị'));

    // 4. GET /api/v1/itam/dashboard/reports/repairs & /export
    const repRes = await fetch(`${baseUrl}/api/v1/itam/dashboard/reports/repairs`);
    assert.equal(repRes.status, 200);
    const repJson = await repRes.json();
    assert.equal(repJson.success, true);
    assert.equal(typeof repJson.data.kpi.totalTickets, 'number');
    assert.equal(typeof repJson.data.kpi.totalHours, 'number');
    assert.equal(typeof repJson.data.kpi.totalEstimatedCost, 'number');
    assert.ok(Array.isArray(repJson.data.summaryByType));
    assert.ok(Array.isArray(repJson.data.summaryByDept));
    assert.ok(Array.isArray(repJson.data.items));

    const repCsvRes = await fetch(
      `${baseUrl}/api/v1/itam/dashboard/reports/repairs/export?delimiter=semicolon`
    );
    assert.equal(repCsvRes.status, 200);
    const repCsvBuf = Buffer.from(await repCsvRes.arrayBuffer());
    assert.equal(repCsvBuf[0], 0xef);
    assert.equal(repCsvBuf[1], 0xbb);
    assert.equal(repCsvBuf[2], 0xbf);
    const repCsvText = repCsvBuf.slice(3).toString('utf8');
    assert.ok(repCsvText.includes('Mã phiếu;Mã thiết bị'));

    // 5. Verify live filter dropdowns
    const [deptRes, typeRes, userRes] = await Promise.all([
      fetch(`${baseUrl}/api/v1/core/departments/dropdown`),
      fetch(`${baseUrl}/api/v1/itam/device-types/dropdown`),
      fetch(`${baseUrl}/api/v1/core/users/dropdown`)
    ]);
    assert.equal(deptRes.status, 200);
    assert.equal(typeRes.status, 200);
    assert.equal(userRes.status, 200);
    assert.equal((await deptRes.json()).data.length, 41);
    assert.equal((await typeRes.json()).data.length, 6);
    assert.equal((await userRes.json()).data.length, 11);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await closePool();
  }
});
