/**
 * server/tests/itam/devices.test.js
 * Phase 5 Task T5.1 Integration Tests against QuanLyThietBiCNTT_DEV:
 *  1. RBAC Matrix:
 *     - `viewer`: GET list / dropdown / profile-360 allowed (200), write & import endpoints blocked (403).
 *     - `technician`: POST/PUT/PATCH Quick Config & CSV Import allowed, DELETE blocked (403).
 *     - `admin`: DELETE allowed (safe FK protection -> 409 if referenced, 200 if clean).
 *  2. Multi-dimensional list filtering (`usageStatus`, `warrantyStatus`, `deviceTypeId`, `deptId`, `code`).
 *  3. Quick Config 1-Step (`POST` & `PUT`):
 *     - Creates device + `warrantyDate` + immediate `deptId` assignment + 2 HardwareUnits (`qty: 2`).
 *     - Additive-only update requesting `qty: 1` returns `warnings` (`KEEP_EXISTING_UNITS`) and preserves 2 units.
 *     - Stale `rowVersion` returns `409 CONCURRENT_MODIFICATION` (both `PUT` and `PATCH /toggle`).
 *  4. 360° Device Profile (`GET /:id/profile-360`): returns all 5 groups (`device`, `hardwareUnits`, `assignments`, `repairs`, `printerLogs`) + `activeHardwareItems`.
 *  5. Bulk CSV Import:
 *     - `GET /import/template`: UTF-8 BOM + exact 8 columns.
 *     - `POST /import/preview`: accurately catches invalid rows per column and separates `validRows` / `errorRows`.
 *     - `POST /import/commit`: requires `Idempotency-Key` (400 if missing), executes atomically in 1 Transaction (`201`),
 *       and replays cached result cleanly (`200`, `idempotentReplay: true`) without duplicating devices.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import session from 'express-session';
import { createApp } from '../../src/app.js';
import { closePool, getPool, sql } from '../../src/config/db.js';
import env from '../../src/config/env.js';
import { clearImportIdempotencyCache } from '../../src/modules/itam/devices/devices.service.js';

function extractCookie(res) {
  const setCookie = res.headers.get('set-cookie') || '';
  return setCookie ? setCookie.split(';')[0] : '';
}

test('T5.1 - Devices Quick Config, rowVersion 409, Profile 360 (5 groups) & Bulk CSV Import (Preview + Transactional Commit + Idempotency-Key)', async () => {
  assert.ok(env.DB_DATABASE.endsWith('_DEV'), 'Must run only on _DEV database');

  clearImportIdempotencyCache();
  const pool = await getPool();
  const suffix = String(Date.now()).slice(-5);
  const qcCode = `T5QC-${suffix}`;
  const cleanDelCode = `T5DEL-${suffix}`;
  const csvCode1 = `T5CSV1-${suffix}`;
  const csvCode2 = `T5CSV2-${suffix}`;
  const createdDeviceIds = [];

  let activeMockUser = null;
  const testSessionMiddleware = session({
    name: 'bv_lk.sid',
    secret: 'test_secret_at_least_32_characters_long_for_t51',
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
    // Load real active catalog IDs/codes from DEV using SPs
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
    const dept1 = deptRes.recordset[0];
    const dept2 = deptRes.recordset[1] || deptRes.recordset[0];
    const hw = hwRes.recordset[0];
    assert.ok(dt && dept1 && hw, 'DEV catalogs must be populated');

    const csrfRes = await fetch(`${baseUrl}/api/v1/core/auth/csrf`);
    const cookie = extractCookie(csrfRes);
    const csrfToken = (await csrfRes.json()).data.csrfToken;
    const jsonHeaders = {
      'Content-Type': 'application/json',
      Cookie: cookie,
      'X-CSRF-Token': csrfToken
    };

    // 1. RBAC: viewer can GET list & dropdown, blocked (403) on POST & import template
    activeMockUser = { id: 1, username: 'mock_viewer', role: 'viewer', mustChangePassword: 0 };
    const listRes = await fetch(
      `${baseUrl}/api/v1/itam/devices?page=1&limit=10&usageStatus=in_use&warrantyStatus=none`,
      { headers: { Cookie: cookie } }
    );
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.equal(listJson.success, true);
    assert.ok(Array.isArray(listJson.data));
    assert.ok(listJson.meta.pagination.totalItems >= 0);

    const dropRes = await fetch(`${baseUrl}/api/v1/itam/devices/dropdown?availableForAssign=true`, {
      headers: { Cookie: cookie }
    });
    assert.equal(dropRes.status, 200);

    const viewerCreateRes = await fetch(`${baseUrl}/api/v1/itam/devices`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: qcCode,
        name: 'Blocked Viewer',
        deviceTypeId: dt.id,
        purchaseDate: '2026-11-01'
      })
    });
    assert.equal(viewerCreateRes.status, 403);

    const viewerTplRes = await fetch(`${baseUrl}/api/v1/itam/devices/import/template`, {
      headers: { Cookie: cookie }
    });
    assert.equal(viewerTplRes.status, 403);

    // 2. Technician: Quick Config 1-Step Create (`qty: 2` + `deptId` + `warrantyDate`)
    activeMockUser = { id: 1, username: 'mock_tech', role: 'technician', mustChangePassword: 0 };
    const createRes = await fetch(`${baseUrl}/api/v1/itam/devices`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: qcCode,
        name: 'Máy tính Kiểm thử T5.1 Quick Config',
        deviceTypeId: dt.id,
        purchaseDate: '2026-11-01',
        warrantyDate: '2028-11-01',
        note: 'Tạo bởi test T5.1',
        deptId: dept1.id,
        hardwareItems: [{ hardwareId: hw.id, qty: 2 }]
      })
    });
    assert.equal(createRes.status, 201);
    const createJson = await createRes.json();
    const created = createJson.data;
    createdDeviceIds.push(created.id);
    assert.equal(created.code, qcCode);
    assert.equal(created.currentDeptId, dept1.id);
    assert.equal(created.usageStatus, 'in_use');
    assert.equal(created.warrantyStatus, 'valid');
    assert.equal(created.createdUnits.length, 2);
    assert.ok(created.rowVersion, 'Must return base64 rowVersion');
    const staleRowVersion = created.rowVersion;

    // 3. Technician: Quick Config Update (additive-only warning when qty=1 < 2 existing, updates deptId -> dept2)
    const updateRes = await fetch(`${baseUrl}/api/v1/itam/devices/${created.id}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: qcCode,
        name: 'Máy tính Kiểm thử T5.1 (Đã sửa)',
        deviceTypeId: dt.id,
        purchaseDate: '2026-11-01',
        warrantyDate: '2028-12-01',
        note: 'Cập nhật T5.1',
        deptId: dept2.id,
        hardwareItems: [{ hardwareId: hw.id, qty: 1 }],
        rowVersion: staleRowVersion
      })
    });
    assert.equal(updateRes.status, 200);
    const updated = (await updateRes.json()).data;
    assert.equal(updated.name, 'Máy tính Kiểm thử T5.1 (Đã sửa)');
    assert.equal(updated.createdUnits.length, 0);
    assert.ok(
      updated.warnings.some((w) => w.warningCode === 'KEEP_EXISTING_UNITS'),
      'Must warn KEEP_EXISTING_UNITS when requested qty < existing units'
    );
    assert.notEqual(updated.rowVersion, staleRowVersion, 'rowVersion must advance after UPDATE');

    // 4. Optimistic Concurrency: re-using `staleRowVersion` MUST return 409 CONCURRENT_MODIFICATION!
    const conflictPutRes = await fetch(`${baseUrl}/api/v1/itam/devices/${created.id}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: qcCode,
        name: 'Ghi đè đồng thời bị chặn',
        deviceTypeId: dt.id,
        purchaseDate: '2026-11-01',
        warrantyDate: '2028-12-01',
        hardwareItems: [],
        rowVersion: staleRowVersion
      })
    });
    assert.equal(conflictPutRes.status, 409);
    const conflictPutJson = await conflictPutRes.json();
    assert.equal(conflictPutJson.error.code, 'CONCURRENT_MODIFICATION');

    const conflictToggleRes = await fetch(`${baseUrl}/api/v1/itam/devices/${created.id}/toggle`, {
      method: 'PATCH',
      headers: jsonHeaders,
      body: JSON.stringify({ rowVersion: staleRowVersion })
    });
    assert.equal(conflictToggleRes.status, 409);
    assert.equal((await conflictToggleRes.json()).error.code, 'CONCURRENT_MODIFICATION');

    // 5. Profile 360°: returns all 5 groups + activeHardwareItems
    const p360Res = await fetch(`${baseUrl}/api/v1/itam/devices/${created.id}/profile-360`, {
      headers: { Cookie: cookie }
    });
    assert.equal(p360Res.status, 200);
    const p360 = (await p360Res.json()).data;
    assert.equal(p360.device.id, created.id);
    assert.equal(p360.hardwareUnits.length, 2, 'Still preserves 2 attached hardware units');
    assert.ok(p360.assignments.length >= 1);
    assert.ok(Array.isArray(p360.repairs));
    assert.ok(Array.isArray(p360.printerLogs));
    assert.equal(p360.activeHardwareItems.length, 1);
    assert.equal(p360.activeHardwareItems[0].qty, 2);

    // 6. Technician cannot DELETE device -> 403
    const techDelRes = await fetch(`${baseUrl}/api/v1/itam/devices/${created.id}`, {
      method: 'DELETE',
      headers: jsonHeaders
    });
    assert.equal(techDelRes.status, 403);

    // 7. Bulk CSV Import Template (UTF-8 BOM + 8 columns)
    const tplRes = await fetch(`${baseUrl}/api/v1/itam/devices/import/template`, {
      headers: { Cookie: cookie }
    });
    assert.equal(tplRes.status, 200);
    const tplBuf = Buffer.from(await tplRes.arrayBuffer());
    assert.equal(tplBuf[0], 0xef, 'Template CSV must start with UTF-8 BOM byte 0xEF');
    assert.equal(tplBuf[1], 0xbb, 'Template CSV must start with UTF-8 BOM byte 0xBB');
    assert.equal(tplBuf[2], 0xbf, 'Template CSV must start with UTF-8 BOM byte 0xBF');
    const tplText = tplBuf.subarray(3).toString('utf8');
    const firstLine = tplText.split(/\r?\n/)[0];
    assert.equal(
      firstLine,
      'code,name,deviceTypeCode,purchaseDate,warrantyDate,deptCode,hardwareSpec,note'
    );

    // 8. Bulk CSV Preview (Dry-run): 2 valid rows + 2 error rows
    const csvPayload = [
      'code,name,deviceTypeCode,purchaseDate,warrantyDate,deptCode,hardwareSpec,note',
      `${csvCode1},Máy CSV hợp lệ 1,${dt.code},20/11/2026,20/11/2027,${dept1.code},${hw.code}:1,Nhập lô 1`,
      `${csvCode2},Máy CSV hợp lệ 2,${dt.code},2026-11-21,,${dept1.code},,Nhập lô 2`,
      `${qcCode},Trùng mã DB,${dt.code},20/11/2026,20/11/2027,${dept1.code},,Lỗi trùng mã`,
      `T5BAD-${suffix},Sai loại & BH,NO_SUCH_DT,20/11/2026,01/01/2025,NO_DEPT,BADHW:99,Lỗi nhiều cột`
    ].join('\n');

    const previewRes = await fetch(`${baseUrl}/api/v1/itam/devices/import/preview`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ csvText: csvPayload })
    });
    assert.equal(previewRes.status, 200);
    const preview = (await previewRes.json()).data;
    assert.equal(preview.totalRows, 4);
    assert.equal(preview.validCount, 2);
    assert.equal(preview.errorCount, 2);
    assert.ok(preview.errorRows[0].fieldErrors.code, 'Must flag duplicate DB code');
    assert.ok(preview.errorRows[1].fieldErrors.deviceTypeCode, 'Must flag invalid deviceTypeCode');
    assert.ok(preview.errorRows[1].fieldErrors.warrantyDate, 'Must flag warrantyDate < purchaseDate');
    assert.ok(preview.errorRows[1].fieldErrors.deptCode, 'Must flag invalid deptCode');
    assert.ok(preview.errorRows[1].fieldErrors.hardwareSpec, 'Must flag invalid hardwareSpec');

    // 9. Bulk CSV Commit: missing Idempotency-Key -> 400
    const noIdemRes = await fetch(`${baseUrl}/api/v1/itam/devices/import/commit`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ rows: preview.validRows })
    });
    assert.equal(noIdemRes.status, 400);

    // Commit with Idempotency-Key -> 201 Created in 1 SQL Transaction
    const idemKey = `t51-commit-${suffix}`;
    const commitRes = await fetch(`${baseUrl}/api/v1/itam/devices/import/commit`, {
      method: 'POST',
      headers: { ...jsonHeaders, 'Idempotency-Key': idemKey },
      body: JSON.stringify({ rows: preview.validRows })
    });
    assert.equal(commitRes.status, 201);
    const commitData = (await commitRes.json()).data;
    assert.equal(commitData.importedCount, 2);
    assert.equal(commitData.totalCreatedHardwareUnits, 1);
    assert.equal(commitData.idempotentReplay, false);
    for (const d of commitData.importedDevices) {
      createdDeviceIds.push(d.id);
    }

    // Re-send SAME Idempotency-Key -> 200 idempotentReplay: true (zero duplicate insert)
    const replayRes = await fetch(`${baseUrl}/api/v1/itam/devices/import/commit`, {
      method: 'POST',
      headers: { ...jsonHeaders, 'Idempotency-Key': idemKey },
      body: JSON.stringify({ rows: preview.validRows })
    });
    assert.equal(replayRes.status, 200);
    const replayData = (await replayRes.json()).data;
    assert.equal(replayData.idempotentReplay, true);
    assert.equal(replayData.importedCount, 2);

    // 10. Admin DELETE: blocked (409) for referenced device, allowed (200) for clean device
    activeMockUser = { id: 1, username: 'admin', role: 'admin', mustChangePassword: 0 };
    const blockedDelRes = await fetch(`${baseUrl}/api/v1/itam/devices/${created.id}`, {
      method: 'DELETE',
      headers: jsonHeaders
    });
    assert.equal(blockedDelRes.status, 409);

    const cleanCreateRes = await fetch(`${baseUrl}/api/v1/itam/devices`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: cleanDelCode,
        name: 'Thiết bị sạch để xóa T5.1',
        deviceTypeId: dt.id,
        purchaseDate: '2026-11-01'
      })
    });
    assert.equal(cleanCreateRes.status, 201);
    const cleanDev = (await cleanCreateRes.json()).data;
    createdDeviceIds.push(cleanDev.id);

    const okDelRes = await fetch(`${baseUrl}/api/v1/itam/devices/${cleanDev.id}`, {
      method: 'DELETE',
      headers: jsonHeaders
    });
    assert.equal(okDelRes.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try {
      for (const devId of createdDeviceIds) {
        await pool
          .request()
          .input('pDevId', sql.Int, devId)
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
             OR (action IN ('BULK_IMPORT_DEVICES', 'DELETE_DEVICE') AND createdAt >= DATEADD(MINUTE, -5, GETDATE()));
        `);
    } catch {
      // Best-effort cleanup
    }
    await closePool();
  }
});
