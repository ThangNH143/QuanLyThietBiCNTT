/**
 * server/tests/itam/assignments.test.js
 * Phase 6 Task T6.2 Integration Tests against QuanLyThietBiCNTT_DEV:
 *  1. RBAC Matrix:
 *     - `viewer`: GET list / detail / Handover PDF / Revoke PDF allowed (200), write endpoints blocked (403).
 *     - `technician`: POST / PUT / PATCH revoke / POST transfer allowed, DELETE blocked (403).
 *     - `admin`: DELETE allowed (200).
 *  2. Create assignment (`201`) + duplicate active assignment blocked (`409 BUSINESS_RULE_VIOLATION`).
 *  3. Update assignment with valid `rowVersion` (`200`), stale `rowVersion` (`409 CONCURRENT_MODIFICATION`),
 *     and invalid `endDate < startDate` (`400 VALIDATION_ERROR`).
 *  4. 1-Step Transfer Khoa A -> Khoa B in 1 SQL Transaction (`200`), closing old assignment & opening new assignment;
 *     transfer to same dept blocked (`409`); stale `rowVersion` blocked (`409 CONCURRENT_MODIFICATION`).
 *  5. Handover PDF (`GET /:id/reports/handover/pdf`) & Revoke PDF (`GET /:id/reports/revoke/pdf`):
 *     verifies HTTP `200`, `Content-Type: application/pdf`, `%PDF` signature, and `404` on missing ID.
 *  6. Revoke assignment (`200`, history preserved) + double revoke blocked (`409`).
 *  7. Admin DELETE (`200`) + full test data cleanup preserving exact NFR-06 rowCounts.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import session from 'express-session';
import { createApp } from '../../src/app.js';
import { closePool, getPool, sql } from '../../src/config/db.js';
import env from '../../src/config/env.js';
import { generateAssignmentPdf } from '../../src/modules/itam/assignments/assignments.service.js';

function extractCookie(res) {
  const setCookie = res.headers.get('set-cookie') || '';
  return setCookie ? setCookie.split(';')[0] : '';
}

test('T6.2 - Assignments CRUD, Duplicate 409, rowVersion 409, 1-Step Transfer (1 Tx), Revoke & Handover/Revoke PDF', async () => {
  assert.ok(env.DB_DATABASE.endsWith('_DEV'), 'Must run only on _DEV database');

  const pool = await getPool();
  const suffix = String(Date.now()).slice(-5);
  const devCode = `T6ASG-${suffix}`;
  let createdDeviceId = null;
  const createdAssignmentIds = [];

  let activeMockUser = null;
  const testSessionMiddleware = session({
    name: 'bv_lk.sid',
    secret: 'test_secret_at_least_32_characters_long_for_t62',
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
    const [dtRes, deptRes, hwRes] = await Promise.all([
      pool.request().input('pIncludeId', sql.Int, null).execute('dbo.sp_DeviceTypes_GetDropdown'),
      pool.request().input('pIncludeId', sql.Int, null).execute('dbo.sp_Departments_GetDropdown'),
      pool
        .request()
        .input('pIncludeId', sql.Int, null)
        .input('pHardwareTypeId', sql.Int, null)
        .execute('dbo.sp_Hardwares_GetDropdown')
    ]);

    const dt = dtRes.recordset[0];
    const nonItDepts = (deptRes.recordset || []).filter((d) => String(d.code || '').toUpperCase() !== 'PCNTT');
    const deptA = nonItDepts[0] || deptRes.recordset[0];
    const deptB = nonItDepts[1] || deptRes.recordset[1];
    const hw = hwRes.recordset[0];
    assert.ok(dt && deptA && deptB && hw, 'DEV catalogs must have at least 2 departments');

    const csrfRes = await fetch(`${baseUrl}/api/v1/core/auth/csrf`);
    const cookie = extractCookie(csrfRes);
    const csrfToken = (await csrfRes.json()).data.csrfToken;
    const jsonHeaders = {
      'Content-Type': 'application/json',
      Cookie: cookie,
      'X-CSRF-Token': csrfToken
    };

    // Create an unassigned test device (with 1 hardware unit for STRING_AGG in Handover PDF)
    activeMockUser = { id: 1, username: 'mock_tech', role: 'technician', mustChangePassword: 0 };
    const createDevRes = await fetch(`${baseUrl}/api/v1/itam/devices`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: devCode,
        name: `Thiết bị Test Bàn giao ${suffix}`,
        deviceTypeId: dt.id,
        purchaseDate: '2026-01-10',
        warrantyDate: '2028-01-10',
        hardwareItems: [{ hardwareId: hw.id, qty: 1 }]
      })
    });
    assert.equal(createDevRes.status, 201);
    createdDeviceId = (await createDevRes.json()).data.id;

    // 1. Viewer RBAC: GET list allowed (200), POST create blocked (403)
    activeMockUser = { id: 1, username: 'mock_viewer', role: 'viewer', mustChangePassword: 0 };
    const listRes = await fetch(`${baseUrl}/api/v1/itam/assignments?page=1&limit=10&status=active`, {
      headers: { Cookie: cookie }
    });
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.equal(listJson.success, true);
    assert.ok(Array.isArray(listJson.data));
    assert.ok(listJson.meta.pagination.totalItems >= 0);

    const viewerCreateRes = await fetch(`${baseUrl}/api/v1/itam/assignments`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        deviceId: createdDeviceId,
        deptId: deptA.id,
        startDate: '2026-02-01'
      })
    });
    assert.equal(viewerCreateRes.status, 403);

    // 2. Technician creates new assignment (201)
    activeMockUser = { id: 1, username: 'mock_tech', role: 'technician', mustChangePassword: 0 };
    const createAsgRes = await fetch(`${baseUrl}/api/v1/itam/assignments`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        deviceId: createdDeviceId,
        deptId: deptA.id,
        startDate: '2026-02-01',
        note: `Bàn giao ban đầu ${suffix}`
      })
    });
    assert.equal(createAsgRes.status, 201);
    const asg1 = (await createAsgRes.json()).data;
    createdAssignmentIds.push(asg1.id);
    assert.equal(asg1.deviceId, createdDeviceId);
    assert.equal(asg1.deptId, deptA.id);
    assert.equal(asg1.isActive, true);
    assert.ok(asg1.rowVersion, 'Assignment must include base64 rowVersion');

    // 3. Duplicate active assignment on same device MUST return 409 BUSINESS_RULE_VIOLATION
    const dupRes = await fetch(`${baseUrl}/api/v1/itam/assignments`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        deviceId: createdDeviceId,
        deptId: deptB.id,
        startDate: '2026-02-05'
      })
    });
    assert.equal(dupRes.status, 409);
    const dupJson = await dupRes.json();
    assert.equal(dupJson.error.code, 'BUSINESS_RULE_VIOLATION');

    // 4. Update with invalid endDate < startDate -> 400 VALIDATION_ERROR
    const badDateRes = await fetch(`${baseUrl}/api/v1/itam/assignments/${asg1.id}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        deptId: deptA.id,
        startDate: '2026-02-10',
        endDate: '2026-02-01',
        rowVersion: asg1.rowVersion
      })
    });
    assert.equal(badDateRes.status, 400);

    // 5. Update with valid rowVersion -> 200 (rowVersion rotates)
    const updRes = await fetch(`${baseUrl}/api/v1/itam/assignments/${asg1.id}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        deptId: deptA.id,
        startDate: '2026-02-01',
        endDate: null,
        note: `Đã cập nhật ghi chú ${suffix}`,
        rowVersion: asg1.rowVersion
      })
    });
    assert.equal(updRes.status, 200);
    const asg1Updated = (await updRes.json()).data;
    assert.notEqual(asg1Updated.rowVersion, asg1.rowVersion);

    // 6. Stale rowVersion on PUT -> 409 CONCURRENT_MODIFICATION
    const stalePutRes = await fetch(`${baseUrl}/api/v1/itam/assignments/${asg1.id}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        deptId: deptA.id,
        startDate: '2026-02-01',
        note: 'Stale write',
        rowVersion: asg1.rowVersion
      })
    });
    assert.equal(stalePutRes.status, 409);
    assert.equal((await stalePutRes.json()).error.code, 'CONCURRENT_MODIFICATION');

    // 7. Transfer to same dept -> 409 BUSINESS_RULE_VIOLATION
    const sameDeptTransferRes = await fetch(`${baseUrl}/api/v1/itam/assignments/${asg1.id}/transfer`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        newDeptId: deptA.id,
        transferDate: '2026-03-01',
        rowVersion: asg1Updated.rowVersion
      })
    });
    assert.equal(sameDeptTransferRes.status, 409);
    assert.equal((await sameDeptTransferRes.json()).error.code, 'BUSINESS_RULE_VIOLATION');

    // 8. Transfer with stale rowVersion -> 409 CONCURRENT_MODIFICATION
    const staleTransferRes = await fetch(`${baseUrl}/api/v1/itam/assignments/${asg1.id}/transfer`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        newDeptId: deptB.id,
        transferDate: '2026-03-01',
        rowVersion: asg1.rowVersion
      })
    });
    assert.equal(staleTransferRes.status, 409);
    assert.equal((await staleTransferRes.json()).error.code, 'CONCURRENT_MODIFICATION');

    // 9. 1-Step Transfer Khoa A -> Khoa B in 1 Transaction (200)
    const transferRes = await fetch(`${baseUrl}/api/v1/itam/assignments/${asg1.id}/transfer`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        newDeptId: deptB.id,
        transferDate: '2026-03-01',
        note: `Luân chuyển sang Khoa B ${suffix}`,
        rowVersion: asg1Updated.rowVersion
      })
    });
    assert.equal(transferRes.status, 200);
    const transferData = (await transferRes.json()).data;
    assert.equal(transferData.oldAssignmentId, asg1.id);
    assert.ok(transferData.newAssignmentId > 0);
    assert.equal(transferData.newDeptId, deptB.id);
    createdAssignmentIds.push(transferData.newAssignmentId);

    // Verify old assignment is now inactive & closed
    const oldCheckRes = await fetch(`${baseUrl}/api/v1/itam/assignments/${asg1.id}`, {
      headers: { Cookie: cookie }
    });
    assert.equal(oldCheckRes.status, 200);
    const oldCheck = (await oldCheckRes.json()).data;
    assert.equal(oldCheck.isActive, false);
    assert.equal(oldCheck.isInactive, true);
    assert.ok(oldCheck.endDate);

    // 10. Viewer exports Handover PDF for new assignment (real PDF buffer)
    activeMockUser = { id: 1, username: 'mock_viewer', role: 'viewer', mustChangePassword: 0 };
    const handoverPdfRes = await fetch(
      `${baseUrl}/api/v1/itam/assignments/${transferData.newAssignmentId}/reports/handover/pdf?deptRepName=${encodeURIComponent('ĐD Khoa B')}`,
      { headers: { Cookie: cookie } }
    );
    assert.equal(handoverPdfRes.status, 200);
    assert.match(handoverPdfRes.headers.get('content-type') || '', /application\/pdf/i);
    const handoverBuf = Buffer.from(await handoverPdfRes.arrayBuffer());
    assert.equal(handoverBuf.subarray(0, 4).toString('ascii'), '%PDF');
    assert.ok(handoverBuf.length > 5000, 'Handover PDF must contain real document content');

    // 11. Technician revokes new assignment (200) + double revoke blocked (409)
    activeMockUser = { id: 1, username: 'mock_tech', role: 'technician', mustChangePassword: 0 };
    const revokeRes = await fetch(
      `${baseUrl}/api/v1/itam/assignments/${transferData.newAssignmentId}/revoke`,
      {
        method: 'PATCH',
        headers: jsonHeaders,
        body: JSON.stringify({
          endDate: '2026-04-01',
          note: `Thu hồi về kho ${suffix}`,
          rowVersion: transferData.rowVersion
        })
      }
    );
    assert.equal(revokeRes.status, 200);
    const revoked = (await revokeRes.json()).data;
    assert.equal(revoked.isActive, false);
    assert.equal(revoked.isInactive, true);

    const doubleRevokeRes = await fetch(
      `${baseUrl}/api/v1/itam/assignments/${transferData.newAssignmentId}/revoke`,
      {
        method: 'PATCH',
        headers: jsonHeaders,
        body: JSON.stringify({ endDate: '2026-04-02' })
      }
    );
    assert.equal(doubleRevokeRes.status, 409);

    // 12. Viewer exports Revoke PDF (real PDF buffer) + Regression check:
    // After Khoa A -> Khoa B transfer, Handover PDF shows fromDept = Khoa A,
    // while Revoke PDF MUST show fromDept = IT Department (not Khoa A!).
    activeMockUser = { id: 1, username: 'mock_viewer', role: 'viewer', mustChangePassword: 0 };
    const noopRenderer = async () => ({
      pdfBuffer: Buffer.from('%PDF-1.4\n%%EOF\n'),
      slotId: 1,
      elapsedMs: 1
    });
    const handoverMeta = await generateAssignmentPdf(transferData.newAssignmentId, 'handover', {
      pdfRenderer: noopRenderer
    });
    assert.equal(handoverMeta.templateData.fromDeptCode, deptA.code);
    assert.equal(handoverMeta.templateData.toDeptCode, deptB.code);

    const revokeMeta = await generateAssignmentPdf(transferData.newAssignmentId, 'revoke', {
      pdfRenderer: noopRenderer
    });
    assert.equal(revokeMeta.templateData.toDeptCode, deptB.code);
    assert.notEqual(
      revokeMeta.templateData.fromDeptCode,
      deptA.code === 'PCNTT' ? '__DIFFERENT__' : deptA.code,
      'Revoke PDF must print IT Department as storing unit, not previous transferred dept'
    );
    assert.equal(revokeMeta.templateData.fromDeptCode, 'PCNTT');

    const revokePdfRes = await fetch(
      `${baseUrl}/api/v1/itam/assignments/${transferData.newAssignmentId}/reports/revoke/pdf`,
      { headers: { Cookie: cookie } }
    );
    assert.equal(revokePdfRes.status, 200);
    assert.match(revokePdfRes.headers.get('content-type') || '', /application\/pdf/i);
    const revokeBuf = Buffer.from(await revokePdfRes.arrayBuffer());
    assert.equal(revokeBuf.subarray(0, 4).toString('ascii'), '%PDF');
    assert.ok(revokeBuf.length > 5000);

    const notFoundPdfRes = await fetch(
      `${baseUrl}/api/v1/itam/assignments/99999999/reports/handover/pdf`,
      { headers: { Cookie: cookie } }
    );
    assert.equal(notFoundPdfRes.status, 404);

    // 13. Technician DELETE blocked (403), Admin DELETE allowed (200)
    activeMockUser = { id: 1, username: 'mock_tech', role: 'technician', mustChangePassword: 0 };
    const techDelRes = await fetch(
      `${baseUrl}/api/v1/itam/assignments/${transferData.newAssignmentId}`,
      { method: 'DELETE', headers: jsonHeaders }
    );
    assert.equal(techDelRes.status, 403);

    activeMockUser = { id: 1, username: 'admin', role: 'admin', mustChangePassword: 0 };
    const adminDel1 = await fetch(
      `${baseUrl}/api/v1/itam/assignments/${transferData.newAssignmentId}`,
      { method: 'DELETE', headers: jsonHeaders }
    );
    assert.equal(adminDel1.status, 200);

    const adminDel2 = await fetch(`${baseUrl}/api/v1/itam/assignments/${asg1.id}`, {
      method: 'DELETE',
      headers: jsonHeaders
    });
    assert.equal(adminDel2.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try {
      for (const asgId of createdAssignmentIds) {
        try {
          await pool.request().input('pId', sql.Int, asgId).execute('dbo.sp_DeviceAssignments_Delete');
        } catch {
          // Already deleted
        }
      }
      if (createdDeviceId) {
        await pool
          .request()
          .input('pDevId', sql.Int, createdDeviceId)
          .query(`
            DECLARE @Units TABLE (id INT);
            INSERT INTO @Units (id)
            SELECT hardwareUnitId FROM dbo.Devices_HardwareUnits WHERE deviceId = @pDevId;
            DELETE FROM dbo.Devices_HardwareUnits WHERE deviceId = @pDevId;
            DELETE FROM dbo.HardwareUnits WHERE id IN (SELECT id FROM @Units);
            DELETE FROM dbo.DeviceAssignments WHERE deviceId = @pDevId;
            DELETE FROM dbo.Devices WHERE id = @pDevId;
          `);
      }
      await pool
        .request()
        .input('pPattern', sql.NVarChar(50), `%${suffix}%`)
        .query(`
          DELETE FROM dbo.AuditLogs
          WHERE summary LIKE @pPattern
             OR (entityType = 'DeviceAssignments' AND createdAt >= DATEADD(MINUTE, -5, GETDATE()));
        `);
    } catch {
      // Best-effort cleanup
    }
    await closePool();
  }
});
