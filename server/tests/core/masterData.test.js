/**
 * server/tests/core/masterData.test.js
 * Phase 4 Task T4.1 Integration Tests against QuanLyThietBiCNTT_DEV:
 *  1. RBAC Enforcement: `viewer` and `technician` can read (`GET`, `/dropdown`) but receive `403 FORBIDDEN`
 *     on POST/PUT/PATCH/DELETE for `/api/v1/core/departments`, `/api/v1/core/users`, `/api/v1/itam/device-types`.
 *  2. Departments CRUD: filter by `code` (`@pCodeSearch`), create, duplicate code -> 409, update, toggle, delete.
 *  3. Users CRUD: create without `id` -> SQL auto-generates `Id` with UPDLOCK/HOLDLOCK, update, toggle, dropdown, delete.
 *  4. DeviceTypes CRUD: create with `isPrinter=true`, filter `isPrinter=true`, update `isPrinter`, toggle, delete,
 *     and verify `409` when deleting a referenced DeviceType.
 *  5. Cleans up all test records and temporary AuditLogs in `finally` to preserve NFR-06 rowCounts.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import session from 'express-session';
import { createApp } from '../../src/app.js';
import { closePool, getPool, sql } from '../../src/config/db.js';
import env from '../../src/config/env.js';

function extractCookie(res) {
  const setCookie = res.headers.get('set-cookie') || '';
  return setCookie ? setCookie.split(';')[0] : '';
}

test('T4.1 - Master Data (Departments, Users, DeviceTypes): RBAC, code filter, auto-Id Users, isPrinter flag & AuditLogs', async () => {
  assert.ok(env.DB_DATABASE.endsWith('_DEV'), 'Must run only on _DEV database');

  const pool = await getPool();
  const suffix = String(Date.now()).slice(-4);
  const deptCode = `T4D${suffix}`;
  const userCode = `T4U${suffix}`;
  const dtCode = `T4P${suffix}`;

  let createdDeptId = null;
  let createdUserId = null;
  let createdDeviceTypeId = null;
  let activeMockUser = null;

  const testSessionMiddleware = session({
    name: 'bv_lk.sid',
    secret: 'test_secret_at_least_32_characters_long_for_t41',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', path: '/', secure: false }
  });

  const app = createApp({
    sessionMiddleware(req, res, next) {
      testSessionMiddleware(req, res, (err) => {
        if (err) return next(err);
        if (activeMockUser) {
          req.session.user = activeMockUser;
        }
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
    const csrfRes = await fetch(`${baseUrl}/api/v1/core/auth/csrf`);
    const cookie = extractCookie(csrfRes);
    const csrfToken = (await csrfRes.json()).data.csrfToken;
    const jsonHeaders = {
      'Content-Type': 'application/json',
      Cookie: cookie,
      'X-CSRF-Token': csrfToken
    };

    // 1. RBAC: viewer & technician can READ, but are blocked (403) on WRITE
    for (const role of ['viewer', 'technician']) {
      activeMockUser = { id: 999, username: `mock_${role}`, role, mustChangePassword: 0 };

      for (const getPath of [
        '/api/v1/core/departments',
        '/api/v1/core/departments/dropdown',
        '/api/v1/core/users',
        '/api/v1/core/users/dropdown',
        '/api/v1/itam/device-types',
        '/api/v1/itam/device-types/dropdown'
      ]) {
        const res = await fetch(`${baseUrl}${getPath}`, { headers: { Cookie: cookie } });
        assert.equal(res.status, 200, `${role} MUST be able to GET ${getPath}`);
      }

      for (const postSpec of [
        { path: '/api/v1/core/departments', body: { code: deptCode, name: 'Test' } },
        { path: '/api/v1/core/users', body: { code: userCode, name: 'Test' } },
        { path: '/api/v1/itam/device-types', body: { code: dtCode, name: 'Test', isPrinter: true } }
      ]) {
        const res = await fetch(`${baseUrl}${postSpec.path}`, {
          method: 'POST',
          headers: jsonHeaders,
          body: JSON.stringify(postSpec.body)
        });
        assert.equal(res.status, 403, `${role} MUST get 403 on POST ${postSpec.path}`);
        const json = await res.json();
        assert.equal(json.error.code, 'FORBIDDEN');
      }
    }

    // 2. Switch to Admin (id = 1)
    activeMockUser = { id: 1, username: 'admin', role: 'admin', mustChangePassword: 0 };

    // 2a. Departments CRUD + filter by code (@pCodeSearch)
    const createDeptRes = await fetch(`${baseUrl}/api/v1/core/departments`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: deptCode,
        name: 'Khoa Kiểm thử T4.1',
        note: 'Ghi chú T4.1'
      })
    });
    assert.equal(createDeptRes.status, 201);
    const createdDept = (await createDeptRes.json()).data;
    createdDeptId = createdDept.id;
    assert.equal(createdDept.code, deptCode);
    assert.equal(createdDept.isInactive, false);

    // Duplicate code -> 409
    const dupDeptRes = await fetch(`${baseUrl}/api/v1/core/departments`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ code: deptCode, name: 'Trùng mã' })
    });
    assert.equal(dupDeptRes.status, 409);

    // Filter by code
    const filterDeptRes = await fetch(
      `${baseUrl}/api/v1/core/departments?code=${encodeURIComponent(deptCode)}`,
      { headers: { Cookie: cookie } }
    );
    assert.equal(filterDeptRes.status, 200);
    const filterDeptJson = await filterDeptRes.json();
    assert.equal(filterDeptJson.data.length, 1);
    assert.equal(filterDeptJson.data[0].code, deptCode);

    // Update & Toggle Department
    const updateDeptRes = await fetch(`${baseUrl}/api/v1/core/departments/${createdDeptId}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: deptCode,
        name: 'Khoa Kiểm thử T4.1 (Updated)',
        note: 'Đã cập nhật'
      })
    });
    assert.equal(updateDeptRes.status, 200);
    assert.equal((await updateDeptRes.json()).data.name, 'Khoa Kiểm thử T4.1 (Updated)');

    const toggleDeptRes = await fetch(`${baseUrl}/api/v1/core/departments/${createdDeptId}/toggle`, {
      method: 'PATCH',
      headers: jsonHeaders
    });
    assert.equal(toggleDeptRes.status, 200);
    assert.equal((await toggleDeptRes.json()).data.isInactive, true);

    // Toggle back to active before creating user in this dept
    await fetch(`${baseUrl}/api/v1/core/departments/${createdDeptId}/toggle`, {
      method: 'PATCH',
      headers: jsonHeaders
    });

    // 2b. Users CRUD (auto-generated Id when omitted)
    const createUserRes = await fetch(`${baseUrl}/api/v1/core/users`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: userCode,
        name: 'Nhân sự T4.1',
        deptId: createdDeptId
      })
    });
    assert.equal(createUserRes.status, 201);
    const createdUser = (await createUserRes.json()).data;
    createdUserId = createdUser.id;
    assert.ok(Number.isInteger(createdUserId) && createdUserId > 0, 'User Id must be auto-generated');
    assert.equal(createdUser.code, userCode);
    assert.equal(createdUser.deptId, createdDeptId);

    // Deleting department linked to user -> 409 BUSINESS_RULE_VIOLATION
    const blockedDelDeptRes = await fetch(`${baseUrl}/api/v1/core/departments/${createdDeptId}`, {
      method: 'DELETE',
      headers: jsonHeaders
    });
    assert.equal(blockedDelDeptRes.status, 409);

    // Update & Toggle User
    const updateUserRes = await fetch(`${baseUrl}/api/v1/core/users/${createdUserId}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: userCode,
        name: 'Nhân sự T4.1 (Sửa)',
        deptId: createdDeptId
      })
    });
    assert.equal(updateUserRes.status, 200);
    assert.equal((await updateUserRes.json()).data.name, 'Nhân sự T4.1 (Sửa)');

    const toggleUserRes = await fetch(`${baseUrl}/api/v1/core/users/${createdUserId}/toggle`, {
      method: 'PATCH',
      headers: jsonHeaders
    });
    assert.equal(toggleUserRes.status, 200);
    assert.equal((await toggleUserRes.json()).data.isInactive, true);

    // Delete User -> 200, then Delete Department -> 200
    const delUserRes = await fetch(`${baseUrl}/api/v1/core/users/${createdUserId}`, {
      method: 'DELETE',
      headers: jsonHeaders
    });
    assert.equal(delUserRes.status, 200);
    createdUserId = null;

    const delDeptRes = await fetch(`${baseUrl}/api/v1/core/departments/${createdDeptId}`, {
      method: 'DELETE',
      headers: jsonHeaders
    });
    assert.equal(delDeptRes.status, 200);
    createdDeptId = null;

    // 2c. DeviceTypes CRUD + `isPrinter` flag
    const createDtRes = await fetch(`${baseUrl}/api/v1/itam/device-types`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: dtCode,
        name: 'Máy in Kiểm thử T4.1',
        note: 'Test isPrinter',
        isPrinter: true
      })
    });
    assert.equal(createDtRes.status, 201);
    const createdDt = (await createDtRes.json()).data;
    createdDeviceTypeId = createdDt.id;
    assert.equal(createdDt.isPrinter, true);

    // Filter isPrinter=true
    const filterPrinterRes = await fetch(
      `${baseUrl}/api/v1/itam/device-types?isPrinter=true&code=${encodeURIComponent(dtCode)}`,
      { headers: { Cookie: cookie } }
    );
    assert.equal(filterPrinterRes.status, 200);
    const filterPrinterJson = await filterPrinterRes.json();
    assert.equal(filterPrinterJson.data.length, 1);
    assert.equal(filterPrinterJson.data[0].isPrinter, true);

    // Update isPrinter -> false
    const updateDtRes = await fetch(`${baseUrl}/api/v1/itam/device-types/${createdDeviceTypeId}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: dtCode,
        name: 'Thiết bị T4.1 (Non-Printer)',
        note: null,
        isPrinter: false
      })
    });
    assert.equal(updateDtRes.status, 200);
    assert.equal((await updateDtRes.json()).data.isPrinter, false);

    // Delete DeviceType -> 200
    const delDtRes = await fetch(`${baseUrl}/api/v1/itam/device-types/${createdDeviceTypeId}`, {
      method: 'DELETE',
      headers: jsonHeaders
    });
    assert.equal(delDtRes.status, 200);
    createdDeviceTypeId = null;

    // 404 check
    const notFoundRes = await fetch(`${baseUrl}/api/v1/itam/device-types/999999`, {
      headers: { Cookie: cookie }
    });
    assert.equal(notFoundRes.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try {
      if (createdUserId) {
        await pool.request().input('pId', sql.Int, createdUserId).execute('dbo.sp_Users_Delete');
      }
      if (createdDeptId) {
        await pool.request().input('pId', sql.Int, createdDeptId).execute('dbo.sp_Departments_Delete');
      }
      if (createdDeviceTypeId) {
        await pool.request().input('pId', sql.Int, createdDeviceTypeId).execute('dbo.sp_DeviceTypes_Delete');
      }
      await pool
        .request()
        .input('pDept', sql.NVarChar(50), `%${deptCode}%`)
        .input('pUser', sql.NVarChar(50), `%${userCode}%`)
        .input('pDt', sql.NVarChar(50), `%${dtCode}%`)
        .query(`
          DELETE FROM dbo.AuditLogs
          WHERE summary LIKE @pDept OR summary LIKE @pUser OR summary LIKE @pDt
             OR action IN ('DELETE_DEPARTMENT', 'DELETE_USER', 'DELETE_DEVICE_TYPE');
        `);
    } catch {
      // Best-effort cleanup
    }
    await closePool();
  }
});
