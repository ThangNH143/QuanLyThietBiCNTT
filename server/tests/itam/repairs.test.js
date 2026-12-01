/**
 * server/tests/itam/repairs.test.js
 * Phase 6 Task T6.3 Integration Tests against QuanLyThietBiCNTT_DEV:
 *  1. RBAC Matrix:
 *     - `viewer`: GET list/detail/dropdowns/report-detail/2 PDFs allowed (200), write endpoints blocked (403).
 *     - `technician`: POST/PUT/DELETE(opened)/PUT report-detail allowed.
 *  2. Create repair ticket with 3 hardware units (`hardwareUnitIds: [hu1, hu2, hu3]`) via TVP `dbo.tt_IdList`.
 *     Verify hardware units carry `warrantyStatus` badges and locked units cannot be added to another open repair (409).
 *  3. Historical Department lookup at `brokenDate` (device transferred later to Khoa B, but repair `brokenDate` was in Khoa A):
 *     verifies `getRepairPrintData` returns Khoa A + `STRING_AGG` of all 3 hardware units!
 *  4. Report Detail auto-prefill from `dbo.SystemSettings` (`default_director_name`, `default_finance_head_name`,
 *     `default_admin_head_name`, `default_it_rep_name`) + default `deviceUseDate`, then `PUT /:id/report-detail` save.
 *  5. Both PDF exports: `GET /:id/reports/request/pdf` & `GET /:id/reports/inspection/pdf` return HTTP `200`,
 *     `Content-Type: application/pdf`, valid `%PDF` content.
 *  6. Stale `rowVersion` on `PUT /:id` returns `409 CONCURRENT_MODIFICATION`.
 *  7. 1-Click Complete + `detachAndDeactivateUnits: true` atomically soft-detaches all 3 damaged units from
 *     `Devices_HardwareUnits` AND sets `HardwareUnits.isInactive = 1` in 1 Transaction!
 *  8. Delete protection: deleting `completed` ticket blocked (`409`), deleting `opened` ticket allowed (`200`).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import session from 'express-session';
import { createApp } from '../../src/app.js';
import { closePool, getPool, sql } from '../../src/config/db.js';
import env from '../../src/config/env.js';
import { buildRepairTemplateData, getRepairPrintData } from '../../src/modules/itam/repairs/repairs.service.js';
import { clearSettingsCache } from '../../src/modules/core/settings/settings.service.js';

function extractCookie(res) {
  const setCookie = res.headers.get('set-cookie') || '';
  return setCookie ? setCookie.split(';')[0] : '';
}

test('T6.3 - Repairs Multi-Hardware (3 units), 1-Click Detach & Deactivate, SystemSettings Auto-fill, Historical Dept OUTER APPLY & 2 PDFs', async () => {
  assert.ok(env.DB_DATABASE.endsWith('_DEV'), 'Must run only on _DEV database');

  const pool = await getPool();
  const suffix = String(Date.now()).slice(-5);
  const devCode = `T6REP-${suffix}`;
  let createdDeviceId = null;
  const createdRepairIds = [];
  const originalSettings = new Map();

  let activeMockUser = null;
  const testSessionMiddleware = session({
    name: 'bv_lk.sid',
    secret: 'test_secret_at_least_32_characters_long_for_t63',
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
    // Load catalogs & backup default signer settings
    const [dtRes, deptRes, hwRes, settingsRes] = await Promise.all([
      pool.request().input('pIncludeId', sql.Int, null).execute('dbo.sp_DeviceTypes_GetDropdown'),
      pool.request().input('pIncludeId', sql.Int, null).execute('dbo.sp_Departments_GetDropdown'),
      pool
        .request()
        .input('pIncludeId', sql.Int, null)
        .input('pHardwareTypeId', sql.Int, null)
        .execute('dbo.sp_Hardwares_GetDropdown'),
      pool.request().input('pAppCode', sql.VarChar(30), null).execute('dbo.sp_SystemSettings_GetAll')
    ]);

    const dt = dtRes.recordset[0];
    const deptHist = deptRes.recordset[0];
    const deptNew = deptRes.recordset[1];
    const hw = hwRes.recordset[0];
    assert.ok(dt && deptHist && deptNew && hw);

    for (const s of settingsRes.recordset || []) {
      if (
        [
          'default_director_name',
          'default_finance_head_name',
          'default_admin_head_name',
          'default_it_rep_name'
        ].includes(s.settingKey)
      ) {
        originalSettings.set(s.settingKey, s.settingValue || '');
      }
    }

    const csrfRes = await fetch(`${baseUrl}/api/v1/core/auth/csrf`);
    const cookie = extractCookie(csrfRes);
    const csrfToken = (await csrfRes.json()).data.csrfToken;
    const jsonHeaders = {
      'Content-Type': 'application/json',
      Cookie: cookie,
      'X-CSRF-Token': csrfToken
    };

    // Set default signers in SystemSettings via Admin API to test auto-fill
    activeMockUser = { id: 1, username: 'admin', role: 'admin', mustChangePassword: 0 };
    const saveSettingsRes = await fetch(`${baseUrl}/api/v1/core/settings`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        settings: [
          { key: 'default_director_name', value: 'BS.CKII Giám Đốc Test' },
          { key: 'default_finance_head_name', value: 'CN. TP TCKT Test' },
          { key: 'default_admin_head_name', value: 'CN. TP HCQT Test' },
          { key: 'default_it_rep_name', value: 'KS. Đại Diện CNTT Test' }
        ]
      })
    });
    assert.equal(saveSettingsRes.status, 200);
    clearSettingsCache();

    // Create test device with 3 hardware units, assigned to deptHist on 2026-02-01, then transferred to deptNew on 2026-04-01
    activeMockUser = { id: 1, username: 'mock_tech', role: 'technician', mustChangePassword: 0 };
    const createDevRes = await fetch(`${baseUrl}/api/v1/itam/devices`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: devCode,
        name: `Máy Tính Sửa Chữa ${suffix}`,
        deviceTypeId: dt.id,
        purchaseDate: '2026-01-01',
        warrantyDate: '2028-01-01',
        hardwareItems: [{ hardwareId: hw.id, qty: 3 }]
      })
    });
    assert.equal(createDevRes.status, 201);
    const devData = (await createDevRes.json()).data;
    createdDeviceId = devData.id;
    const unitIds = devData.createdUnits.map((u) => u.id);
    assert.equal(unitIds.length, 3);

    // Assign to deptHist on 2026-02-01, then transfer to deptNew on 2026-04-01
    const asgRes = await fetch(`${baseUrl}/api/v1/itam/assignments`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        deviceId: createdDeviceId,
        deptId: deptHist.id,
        startDate: '2026-02-01',
        note: `Khoa lúc hỏng ${suffix}`
      })
    });
    assert.equal(asgRes.status, 201);
    const asg1 = (await asgRes.json()).data;

    const trRes = await fetch(`${baseUrl}/api/v1/itam/assignments/${asg1.id}/transfer`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        newDeptId: deptNew.id,
        transferDate: '2026-04-01',
        note: `Chuyển sang khoa mới ${suffix}`,
        rowVersion: asg1.rowVersion
      })
    });
    assert.equal(trRes.status, 200);

    // 1. Check helper endpoints (available-devices, technicians, survey-users, hardware-units) as viewer
    activeMockUser = { id: 1, username: 'mock_viewer', role: 'viewer', mustChangePassword: 0 };
    const [availRes, techRes, surveyRes, hwUnitsRes] = await Promise.all([
      fetch(`${baseUrl}/api/v1/itam/repairs/available-devices`, { headers: { Cookie: cookie } }),
      fetch(`${baseUrl}/api/v1/itam/repairs/technicians`, { headers: { Cookie: cookie } }),
      fetch(`${baseUrl}/api/v1/itam/repairs/survey-users`, { headers: { Cookie: cookie } }),
      fetch(`${baseUrl}/api/v1/itam/repairs/devices/${createdDeviceId}/hardware-units`, {
        headers: { Cookie: cookie }
      })
    ]);
    assert.equal(availRes.status, 200);
    assert.equal(techRes.status, 200);
    assert.equal(surveyRes.status, 200);
    assert.equal(hwUnitsRes.status, 200);

    const techList = (await techRes.json()).data;
    assert.ok(techList.length > 0, 'IT technicians must resolve via SystemSettings.it_department_code');
    const hwUnitsForDev = (await hwUnitsRes.json()).data;
    assert.equal(hwUnitsForDev.length, 3);
    assert.ok(hwUnitsForDev.every((u) => typeof u.warrantyStatus === 'string'));

    // Viewer blocked (403) on POST /repairs
    const viewerPostRes = await fetch(`${baseUrl}/api/v1/itam/repairs`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        deviceId: createdDeviceId,
        hardwareUnitIds: unitIds,
        brokenDate: '2026-02-15'
      })
    });
    assert.equal(viewerPostRes.status, 403);

    // 2. Technician creates repair with 3 hardware units at brokenDate = 2026-02-15 (during deptHist!)
    activeMockUser = { id: 1, username: 'mock_tech', role: 'technician', mustChangePassword: 0 };
    const createRepRes = await fetch(`${baseUrl}/api/v1/itam/repairs`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        deviceId: createdDeviceId,
        hardwareUnitIds: unitIds,
        brokenDate: '2026-02-15',
        status: 'opened',
        note: `Hỏng 3 linh kiện ${suffix}`,
        userCreateName: 'ĐD. Khoa Lịch Sử',
        userResolveId: techList[0].id
      })
    });
    assert.equal(createRepRes.status, 201);
    const repair = (await createRepRes.json()).data;
    createdRepairIds.push(repair.id);
    assert.equal(repair.hardwareUnitIds.length, 3);
    assert.equal(repair.hardwareUnits.length, 3);
    assert.ok(repair.rowVersion);

    // 2b. Validation regression: > 20 hardware units (21 array items OR 20 array + 1 hardwareUnitId) MUST fail with 400
    const over20Res = await fetch(`${baseUrl}/api/v1/itam/repairs`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        deviceId: createdDeviceId,
        hardwareUnitIds: Array.from({ length: 21 }, (_, idx) => idx + 1),
        brokenDate: '2026-02-15'
      })
    });
    assert.equal(over20Res.status, 400);

    const over20CombinedRes = await fetch(`${baseUrl}/api/v1/itam/repairs`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        deviceId: createdDeviceId,
        hardwareUnitId: 999,
        hardwareUnitIds: Array.from({ length: 20 }, (_, idx) => idx + 1),
        brokenDate: '2026-02-15'
      })
    });
    assert.equal(over20CombinedRes.status, 400);

    // 3. Attempting to open another repair on an already-locked hardware unit -> 409
    const dupLockRes = await fetch(`${baseUrl}/api/v1/itam/repairs`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        deviceId: createdDeviceId,
        hardwareUnitIds: [unitIds[0]],
        brokenDate: '2026-02-16',
        status: 'opened'
      })
    });
    assert.equal(dupLockRes.status, 409);

    // 4. GET report-detail before saving MUST auto-fill default signers from SystemSettings & deviceUseDate
    const prefillRes = await fetch(`${baseUrl}/api/v1/itam/repairs/${repair.id}/report-detail`, {
      headers: { Cookie: cookie }
    });
    assert.equal(prefillRes.status, 200);
    const prefill = (await prefillRes.json()).data;
    assert.equal(prefill.isSaved, false);
    assert.equal(prefill.directorName, 'BS.CKII Giám Đốc Test');
    assert.equal(prefill.financeDeptHeadName, 'CN. TP TCKT Test');
    assert.equal(prefill.adminDeptHeadName, 'CN. TP HCQT Test');
    assert.equal(prefill.itRepresentativeName, 'KS. Đại Diện CNTT Test');
    assert.ok(prefill.deviceUseDate, 'deviceUseDate must auto-populate from historical assignment');

    // Regression check: saving blank/null numeric report-detail fields MUST persist null (NOT 0!)
    const saveEmptyNumsRes = await fetch(`${baseUrl}/api/v1/itam/repairs/${repair.id}/report-detail`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        damageDescription: 'Kiểm tra số rỗng không bị ép thành 0',
        expectedRepairHours: '',
        estimatedCost: null,
        actualRepairHours: '   '
      })
    });
    assert.equal(saveEmptyNumsRes.status, 200);
    const savedEmptyNums = (await saveEmptyNumsRes.json()).data;
    assert.equal(savedEmptyNums.expectedRepairHours, null, 'Empty expectedRepairHours must remain null, not 0');
    assert.equal(savedEmptyNums.estimatedCost, null, 'Null estimatedCost must remain null, not 0');
    assert.equal(savedEmptyNums.actualRepairHours, null, 'Whitespace actualRepairHours must remain null, not 0');

    // Save report-detail via PUT with full populated data (including decimal 2.5 and numeric cost)
    const saveDetailRes = await fetch(`${baseUrl}/api/v1/itam/repairs/${repair.id}/report-detail`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        deviceUseDate: '2026-02-01',
        damageDescription: 'Hỏng 3 linh kiện cùng lúc, máy không khởi động được',
        surveyResult: 'Kiểm tra nguồn và 3 thanh linh kiện xác nhận hư hỏng nặng',
        surveyPerson1Name: techList[0].name,
        surveyPerson1Date: '2026-02-15',
        repairMethod: 'internal',
        expectedRepairHours: 2.5,
        expectedStartTime: '08:00',
        expectedEndTime: '10:30',
        estimatedCost: 1500000,
        actualRepairHours: 2,
        actualStartTime: '08:00',
        actualEndTime: '10:00',
        repairResult: 'passed',
        repairContent: 'Tháo bỏ 3 linh kiện hỏng và thay thế mới hoàn toàn',
        operationStatus: 'passed',
        acceptanceResult: 'passed',
        acceptanceNote: 'Thiết bị hoạt động ổn định',
        departmentRepresentativeName: 'ĐD. Khoa Lịch Sử',
        financeDeptHeadName: prefill.financeDeptHeadName,
        adminDeptHeadName: prefill.adminDeptHeadName,
        directorName: prefill.directorName,
        repairTechnicianName: techList[0].name,
        itRepresentativeName: prefill.itRepresentativeName
      })
    });
    assert.equal(saveDetailRes.status, 200);

    // 5. Verify print data uses historical deptHist (at brokenDate 2026-02-15, NOT deptNew!) & STRING_AGG 3 units
    const printData = await getRepairPrintData(repair.id);
    assert.equal(printData.deptName, deptHist.name, 'Print deptName MUST match department at brokenDate via OUTER APPLY');
    assert.equal((printData.hardwareName.match(/,/g) || []).length, 2, 'STRING_AGG must join all 3 hardware units');
    assert.ok(printData.deviceName.includes(printData.hardwareName), 'Display deviceName must expose STRING_AGG hardware list in templates');

    // Regression check: buildRepairTemplateData does not repeat deviceType when deviceName already starts with it
    const dedupData = buildRepairTemplateData({
      deviceType: 'Máy tính',
      deviceName: 'Máy tính Văn phòng',
      hardwareName: 'RAM 8GB (R-1)'
    });
    assert.equal(dedupData.deviceName, 'Máy tính Văn phòng (Linh kiện: RAM 8GB (R-1))');

    // 6. Export BOTH real PDF forms as viewer (`request/pdf` & `inspection/pdf`)
    activeMockUser = { id: 1, username: 'mock_viewer', role: 'viewer', mustChangePassword: 0 };
    const [reqPdfRes, inspPdfRes] = await Promise.all([
      fetch(`${baseUrl}/api/v1/itam/repairs/${repair.id}/reports/request/pdf`, {
        headers: { Cookie: cookie }
      }),
      fetch(`${baseUrl}/api/v1/itam/repairs/${repair.id}/reports/inspection/pdf`, {
        headers: { Cookie: cookie }
      })
    ]);
    assert.equal(reqPdfRes.status, 200);
    assert.equal(inspPdfRes.status, 200);
    assert.match(reqPdfRes.headers.get('content-type') || '', /application\/pdf/i);
    assert.match(inspPdfRes.headers.get('content-type') || '', /application\/pdf/i);

    const reqPdfBuf = Buffer.from(await reqPdfRes.arrayBuffer());
    const inspPdfBuf = Buffer.from(await inspPdfRes.arrayBuffer());
    assert.equal(reqPdfBuf.subarray(0, 4).toString('ascii'), '%PDF');
    assert.equal(inspPdfBuf.subarray(0, 4).toString('ascii'), '%PDF');
    assert.ok(reqPdfBuf.length > 5000);
    assert.ok(inspPdfBuf.length > 5000);

    // 7. Stale rowVersion on PUT -> 409 CONCURRENT_MODIFICATION
    activeMockUser = { id: 1, username: 'mock_tech', role: 'technician', mustChangePassword: 0 };
    const staleRv = Buffer.from('0000000000000001', 'hex').toString('base64');
    const stalePutRes = await fetch(`${baseUrl}/api/v1/itam/repairs/${repair.id}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        deviceId: createdDeviceId,
        hardwareUnitIds: unitIds,
        brokenDate: '2026-02-15',
        repairDate: '2026-02-16',
        status: 'in-progress',
        rowVersion: staleRv
      })
    });
    assert.equal(stalePutRes.status, 409);
    assert.equal((await stalePutRes.json()).error.code, 'CONCURRENT_MODIFICATION');

    // 8. Complete repair with 1-Click `detachAndDeactivateUnits: true` (1 Transaction)
    const completeRes = await fetch(`${baseUrl}/api/v1/itam/repairs/${repair.id}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        deviceId: createdDeviceId,
        hardwareUnitIds: unitIds,
        brokenDate: '2026-02-15',
        repairDate: '2026-02-16',
        status: 'completed',
        note: `Hoàn tất và tháo 3 linh kiện hỏng ${suffix}`,
        userCreateName: 'ĐD. Khoa Lịch Sử',
        userResolveId: techList[0].id,
        rowVersion: repair.rowVersion,
        detachAndDeactivateUnits: true
      })
    });
    assert.equal(completeRes.status, 200);
    const completed = (await completeRes.json()).data;
    assert.equal(completed.status, 'completed');
    assert.equal(completed.detachedAndDeactivatedUnits, true);

    // Verify via Profile 360° that all 3 units are now detached AND marked unitIsInactive = true!
    const profRes = await fetch(`${baseUrl}/api/v1/itam/devices/${createdDeviceId}/profile-360`, {
      headers: { Cookie: cookie }
    });
    assert.equal(profRes.status, 200);
    const prof = (await profRes.json()).data;
    assert.equal(prof.hardwareUnits.length, 3);
    assert.ok(
      prof.hardwareUnits.every((u) => u.isDetached === true && u.unitIsInactive === true),
      'All 3 damaged units MUST be soft-detached from Devices_HardwareUnits and marked isInactive = 1'
    );

    // Regression check: re-editing a completed repair whose units were already detached keeps all 3 units intact
    const reEditRes = await fetch(`${baseUrl}/api/v1/itam/repairs/${repair.id}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        deviceId: createdDeviceId,
        hardwareUnitIds: unitIds,
        brokenDate: '2026-02-15',
        repairDate: '2026-02-16',
        status: 'completed',
        note: `Cập nhật ghi chú sau khi đã tháo linh kiện ${suffix}`,
        userCreateName: 'ĐD. Khoa Lịch Sử',
        userResolveId: techList[0].id,
        rowVersion: completed.rowVersion,
        detachAndDeactivateUnits: false
      })
    });
    assert.equal(reEditRes.status, 200);
    const reEdited = (await reEditRes.json()).data;
    assert.equal(reEdited.hardwareUnitIds.length, 3, 'Re-editing completed repair must preserve all 3 linked units');

    // 9. Deleting completed repair MUST be blocked (409)
    const delCompletedRes = await fetch(`${baseUrl}/api/v1/itam/repairs/${repair.id}`, {
      method: 'DELETE',
      headers: jsonHeaders
    });
    assert.equal(delCompletedRes.status, 409);

    // 10. Create another opened ticket (whole device) and delete it cleanly (200)
    const openedRes = await fetch(`${baseUrl}/api/v1/itam/repairs`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        deviceId: createdDeviceId,
        hardwareUnitIds: [],
        brokenDate: '2026-05-01',
        status: 'opened',
        note: `Phiếu mở để test xóa ${suffix}`
      })
    });
    assert.equal(openedRes.status, 201);
    const openedRepair = (await openedRes.json()).data;
    createdRepairIds.push(openedRepair.id);

    const delOpenedRes = await fetch(`${baseUrl}/api/v1/itam/repairs/${openedRepair.id}`, {
      method: 'DELETE',
      headers: jsonHeaders
    });
    assert.equal(delOpenedRes.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try {
      // Restore SystemSettings
      for (const [key, val] of originalSettings.entries()) {
        await pool
          .request()
          .input('pSettingKey', sql.VarChar(100), key)
          .input('pSettingValue', sql.NVarChar(500), val)
          .input('pUpdatedByAccountId', sql.Int, null)
          .input('pAppCode', sql.VarChar(30), null)
          .execute('dbo.sp_SystemSettings_Upsert');
      }
      clearSettingsCache();

      if (createdDeviceId) {
        await pool
          .request()
          .input('pDevId', sql.Int, createdDeviceId)
          .query(`
            DELETE FROM dbo.RepairHardwareUnits WHERE repairId IN (SELECT id FROM dbo.Repairs WHERE deviceId = @pDevId);
            DELETE FROM dbo.RepairReportDetails WHERE repairId IN (SELECT id FROM dbo.Repairs WHERE deviceId = @pDevId);
            DELETE FROM dbo.Repairs WHERE deviceId = @pDevId;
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
             OR (entityType IN ('Repairs', 'RepairReportDetails', 'DeviceAssignments', 'SystemSettings') AND createdAt >= DATEADD(MINUTE, -5, GETDATE()));
        `);
    } catch {
      // Best-effort cleanup
    }
    await closePool();
  }
});
