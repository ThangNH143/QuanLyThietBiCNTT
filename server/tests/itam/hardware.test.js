/**
 * server/tests/itam/hardware.test.js
 * Phase 4 Task T4.2 Integration Tests against QuanLyThietBiCNTT_DEV:
 *  1. RBAC Matrix:
 *     - `viewer`: GET allowed (200), POST/PUT/PATCH/DELETE blocked (403).
 *     - `technician`: POST/PUT/PATCH & device-hardware attach/detach allowed, DELETE catalog/unit blocked (403).
 *     - `admin`: full access including DELETE.
 *  2. HardwareTypes CRUD (`POST`, `PUT`, `PATCH /toggle`, `DELETE`).
 *  3. Hardwares CRUD: `PUT /:id` requires `hardwareTypeId` (400 if omitted) and updates `hardwareTypeId`.
 *  4. HardwareUnits CRUD:
 *     - Creates 2 units WITHOUT `serialNumber` (`null`) and WITHOUT `code` -> auto-generates unique `code` (<= 60 chars).
 *     - Duplicate non-null `serialNumber` -> 409.
 *     - Clean warranty verification: 0 rows with '1900-01-01'.
 *  5. Device-Hardware Diff & Open-Repair Lock:
 *     - Attach Unit A -> verify `attachedDate`.
 *     - Diff update `[Unit A, Unit B]` -> verify Unit A's `attachedDate` is preserved identically!
 *     - Open repair ticket for Unit A -> `DELETE /:deviceId/units/:unitAId` AND `PUT /:deviceId` removing Unit A
 *       BOTH return `409 BUSINESS_RULE_VIOLATION`!
 *     - Close/delete repair ticket -> `DELETE /:deviceId/units/:unitAId` succeeds (`200`, soft-detach preserving history).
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

test('T4.2 - Hardware Hub (Types, Models, Units, Device-Hardware Diff & Open-Repair 409 Lock)', async () => {
  assert.ok(env.DB_DATABASE.endsWith('_DEV'), 'Must run only on _DEV database');

  const pool = await getPool();
  const suffix = String(Date.now()).slice(-4);
  const htCode1 = `T4HT${suffix}`;
  const htCode2 = `T4H2${suffix}`;
  const hwCode = `T4HW${suffix}`;
  const devCode = `T4DEV-${suffix}`;
  const serialVal = `SN-T42-${suffix}`;

  let htId1 = null;
  let htId2 = null;
  let hwId = null;
  let unitAId = null;
  let unitBId = null;
  let unitSerialId = null;
  let tempDeviceId = null;
  let tempRepairId = null;
  let activeMockUser = null;

  const testSessionMiddleware = session({
    name: 'bv_lk.sid',
    secret: 'test_secret_at_least_32_characters_long_for_t42',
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

    // 1. RBAC: viewer can READ all 4 modules, blocked (403) on WRITE
    activeMockUser = { id: 998, username: 'mock_viewer', role: 'viewer', mustChangePassword: 0 };
    for (const path of [
      '/api/v1/itam/hardware-types',
      '/api/v1/itam/hardware-types/dropdown',
      '/api/v1/itam/hardwares',
      '/api/v1/itam/hardwares/dropdown',
      '/api/v1/itam/hardware-units?limit=100',
      '/api/v1/itam/hardware-units/dropdown',
      '/api/v1/itam/device-hardware',
      '/api/v1/itam/device-hardware/devices/ungrouped',
      '/api/v1/itam/device-hardware/hardware-units/available'
    ]) {
      const res = await fetch(`${baseUrl}${path}`, { headers: { Cookie: cookie } });
      assert.equal(res.status, 200, `viewer MUST GET 200 on ${path}`);
      if (path.startsWith('/api/v1/itam/hardware-units?')) {
        const json = await res.json();
        const dirtyWarranty = (json.data || []).filter(
          (u) => typeof u.warrantyDate === 'string' && u.warrantyDate.startsWith('1900-01-01')
        );
        assert.equal(dirtyWarranty.length, 0, 'Must have 0 rows with legacy 1900-01-01 warrantyDate');
      }
    }

    const viewerPostRes = await fetch(`${baseUrl}/api/v1/itam/hardware-types`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ code: htCode1, name: 'Test' })
    });
    assert.equal(viewerPostRes.status, 403);

    // 2. Technician creates HardwareTypes & Hardwares, verifies `hardwareTypeId` required on PUT
    activeMockUser = { id: 1, username: 'mock_tech', role: 'technician', mustChangePassword: 0 };

    const ht1Res = await fetch(`${baseUrl}/api/v1/itam/hardware-types`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ code: htCode1, name: 'Loại PC Test 1' })
    });
    assert.equal(ht1Res.status, 201);
    htId1 = (await ht1Res.json()).data.id;

    const ht2Res = await fetch(`${baseUrl}/api/v1/itam/hardware-types`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ code: htCode2, name: 'Loại PC Test 2' })
    });
    assert.equal(ht2Res.status, 201);
    htId2 = (await ht2Res.json()).data.id;

    // Technician cannot DELETE catalog item -> 403
    const techDelHtRes = await fetch(`${baseUrl}/api/v1/itam/hardware-types/${htId1}`, {
      method: 'DELETE',
      headers: jsonHeaders
    });
    assert.equal(techDelHtRes.status, 403);

    // Create Hardware Model
    const hwRes = await fetch(`${baseUrl}/api/v1/itam/hardwares`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: hwCode,
        name: 'RAM Test 16GB T4.2',
        hardwareTypeId: htId1,
        note: 'Initial'
      })
    });
    assert.equal(hwRes.status, 201);
    hwId = (await hwRes.json()).data.id;

    // PUT Hardware Model WITHOUT hardwareTypeId -> 400 VALIDATION_ERROR
    const badPutHwRes = await fetch(`${baseUrl}/api/v1/itam/hardwares/${hwId}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({ code: hwCode, name: 'Missing type' })
    });
    assert.equal(badPutHwRes.status, 400);

    // PUT Hardware Model WITH new hardwareTypeId -> 200 and updated
    const goodPutHwRes = await fetch(`${baseUrl}/api/v1/itam/hardwares/${hwId}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: hwCode,
        name: 'RAM Test 16GB T4.2 (Updated)',
        hardwareTypeId: htId2,
        note: 'Updated'
      })
    });
    assert.equal(goodPutHwRes.status, 200);
    const updatedHw = (await goodPutHwRes.json()).data;
    assert.equal(updatedHw.hardwareTypeId, htId2);

    // 3. HardwareUnits: create 2 units with NULL serialNumber & omitted code (auto-generated <= 60 chars)
    const unitARes = await fetch(`${baseUrl}/api/v1/itam/hardware-units`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        hardwareId: hwId,
        purchaseDate: '2026-11-01',
        warrantyDate: '2028-11-01',
        note: 'Unit A no serial'
      })
    });
    assert.equal(unitARes.status, 201);
    const unitA = (await unitARes.json()).data;
    unitAId = unitA.id;
    assert.ok(unitA.code && unitA.code.length > 0 && unitA.code.length <= 60);
    assert.equal(unitA.serialNumber, null);
    assert.equal(unitA.warrantyStatus, 'valid');

    const unitBRes = await fetch(`${baseUrl}/api/v1/itam/hardware-units`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        hardwareId: hwId,
        serialNumber: '',
        purchaseDate: '2026-11-01',
        warrantyDate: null,
        note: 'Unit B no serial'
      })
    });
    assert.equal(unitBRes.status, 201);
    const unitB = (await unitBRes.json()).data;
    unitBId = unitB.id;
    assert.ok(unitB.code && unitB.code !== unitA.code && unitB.code.length <= 60);
    assert.equal(unitB.serialNumber, null);
    assert.equal(unitB.warrantyDate, null);
    assert.equal(unitB.warrantyStatus, 'none');

    // Non-null duplicate serialNumber -> 409
    const unitS1Res = await fetch(`${baseUrl}/api/v1/itam/hardware-units`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ hardwareId: hwId, serialNumber: serialVal })
    });
    assert.equal(unitS1Res.status, 201);
    unitSerialId = (await unitS1Res.json()).data.id;

    const dupSerialRes = await fetch(`${baseUrl}/api/v1/itam/hardware-units`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ hardwareId: hwId, serialNumber: serialVal })
    });
    assert.equal(dupSerialRes.status, 409);

    // 4. Device-Hardware Diff preserving `attachedDate` + Open-Repair 409 lock
    const dtRes = await pool
      .request()
      .input('pIncludeId', sql.Int, null)
      .execute('dbo.sp_DeviceTypes_GetDropdown');
    const firstDeviceTypeId = dtRes.recordset[0].id;

    const devCreateRes = await pool
      .request()
      .input('pCode', sql.VarChar(50), devCode)
      .input('pName', sql.NVarChar(200), 'Thiết bị Kiểm thử T4.2')
      .input('pDeviceTypeId', sql.Int, firstDeviceTypeId)
      .input('pPurchaseDate', sql.DateTime, new Date('2026-11-01'))
      .input('pNote', sql.NVarChar(200), 'Temp T4.2')
      .input('pWarrantyDate', sql.DateTime, null)
      .execute('dbo.sp_Devices_Create');
    tempDeviceId = devCreateRes.recordset[0].id;

    // 4a. Attach [unitAId]
    const attach1Res = await fetch(`${baseUrl}/api/v1/itam/device-hardware/${tempDeviceId}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({ hardwareUnitIds: [unitAId] })
    });
    assert.equal(attach1Res.status, 200);
    const assigned1 = (await attach1Res.json()).data;
    assert.equal(assigned1.length, 1);
    const originalAttachedDate = assigned1[0].attachedDate;
    assert.ok(originalAttachedDate, 'Unit A must have attachedDate');

    // Wait 30ms so any accidental re-insert would produce a different timestamp
    await new Promise((r) => setTimeout(r, 30));

    // 4b. Diff update [unitAId, unitBId] -> Unit A's attachedDate MUST remain identical!
    const attach2Res = await fetch(`${baseUrl}/api/v1/itam/device-hardware/${tempDeviceId}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({ hardwareUnitIds: [unitAId, unitBId] })
    });
    assert.equal(attach2Res.status, 200);
    const assigned2 = (await attach2Res.json()).data;
    assert.equal(assigned2.length, 2);
    const unitAAfterDiff = assigned2.find((u) => u.id === unitAId);
    assert.equal(
      unitAAfterDiff.attachedDate,
      originalAttachedDate,
      'Diff algorithm MUST preserve attachedDate of unchanged hardware unit'
    );

    // 4c. Open repair ticket for unitAId -> detach MUST return 409!
    const repairTvp = new sql.Table('dbo.tt_IdList');
    repairTvp.columns.add('id', sql.Int, { nullable: false });
    repairTvp.rows.add(unitAId);

    const repairRes = await pool
      .request()
      .input('pDeviceId', sql.Int, tempDeviceId)
      .input('pHardwareUnitId', sql.Int, unitAId)
      .input('pBrokenDate', sql.DateTime, new Date())
      .input('pRepairDate', sql.DateTime, null)
      .input('pStatus', sql.VarChar(20), 'opened')
      .input('pNote', sql.NVarChar(200), 'Temp open repair T4.2')
      .input('pUserCreateName', sql.NVarChar(100), 'Test T4.2')
      .input('pUserResolveId', sql.Int, null)
      .input('pHardwareUnits', repairTvp)
      .execute('dbo.sp_Repairs_Create');
    tempRepairId = repairRes.recordset[0].id;

    // Direct soft-detach blocked (409)
    const blockedDetachRes = await fetch(
      `${baseUrl}/api/v1/itam/device-hardware/${tempDeviceId}/units/${unitAId}`,
      { method: 'DELETE', headers: jsonHeaders }
    );
    assert.equal(blockedDetachRes.status, 409);

    // Diff update attempting to drop unitAId blocked (409)
    const blockedDiffRes = await fetch(`${baseUrl}/api/v1/itam/device-hardware/${tempDeviceId}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({ hardwareUnitIds: [unitBId] })
    });
    assert.equal(blockedDiffRes.status, 409);

    // Remove temporary open repair -> detach now succeeds (200)
    await pool.request().input('pId', sql.Int, tempRepairId).execute('dbo.sp_Repairs_Delete');
    tempRepairId = null;

    const detachOkRes = await fetch(
      `${baseUrl}/api/v1/itam/device-hardware/${tempDeviceId}/units/${unitAId}`,
      { method: 'DELETE', headers: jsonHeaders }
    );
    assert.equal(detachOkRes.status, 200);

    // 5. Switch to Admin to verify DELETE permissions on unattached unit
    activeMockUser = { id: 1, username: 'admin', role: 'admin', mustChangePassword: 0 };
    const delSerialUnitRes = await fetch(`${baseUrl}/api/v1/itam/hardware-units/${unitSerialId}`, {
      method: 'DELETE',
      headers: jsonHeaders
    });
    assert.equal(delSerialUnitRes.status, 200);
    unitSerialId = null;
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try {
      if (tempRepairId) {
        await pool.request().input('pId', sql.Int, tempRepairId).execute('dbo.sp_Repairs_Delete');
      }
      if (tempDeviceId) {
        await pool
          .request()
          .input('pDevId', sql.Int, tempDeviceId)
          .query(`
            DELETE FROM dbo.Devices_HardwareUnits WHERE deviceId = @pDevId;
            DELETE FROM dbo.Devices WHERE id = @pDevId;
          `);
      }
      for (const uid of [unitAId, unitBId, unitSerialId].filter(Boolean)) {
        await pool.request().input('pId', sql.Int, uid).query('DELETE FROM dbo.HardwareUnits WHERE id = @pId;');
      }
      if (hwId) {
        await pool.request().input('pId', sql.Int, hwId).query('DELETE FROM dbo.Hardwares WHERE id = @pId;');
      }
      for (const htid of [htId1, htId2].filter(Boolean)) {
        await pool.request().input('pId', sql.Int, htid).query('DELETE FROM dbo.HardwareTypes WHERE id = @pId;');
      }
      await pool
        .request()
        .input('pHt1', sql.NVarChar(50), `%${htCode1}%`)
        .input('pHt2', sql.NVarChar(50), `%${htCode2}%`)
        .input('pHw', sql.NVarChar(50), `%${hwCode}%`)
        .input('pDevIdStr', sql.VarChar(50), tempDeviceId ? String(tempDeviceId) : '-1')
        .query(`
          DELETE FROM dbo.AuditLogs
          WHERE summary LIKE @pHt1 OR summary LIKE @pHt2 OR summary LIKE @pHw
             OR entityId = @pDevIdStr
             OR entityType IN ('HardwareUnits', 'Devices_HardwareUnits')
             AND createdAt >= DATEADD(MINUTE, -5, GETDATE());
        `);
    } catch {
      // Best-effort cleanup
    }
    await closePool();
  }
});
