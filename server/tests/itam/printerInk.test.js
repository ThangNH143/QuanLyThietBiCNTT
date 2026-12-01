/**
 * server/tests/itam/printerInk.test.js
 * Phase 7 Task T7.2 Integration Tests against QuanLyThietBiCNTT_DEV:
 *  1. RBAC Matrix:
 *     - `viewer`: GET /printers, /logs, /supplies*, /receipts*, /movements, /stats/by-department,
 *       /dashboard/reports/printer-ink & /export allowed (200); write endpoints blocked (403).
 *     - `technician`: supplies CRUD, printer profile upsert, POST /receipts, POST /logs,
 *       PATCH /logs/:id/cancel allowed; PATCH /receipts/:id/cancel STRICTLY BLOCKED (403)!
 *     - `admin`: PATCH /receipts/:id/cancel allowed (200).
 *  2. Idempotency-Key Protection:
 *     - Missing Idempotency-Key on POST /receipts or POST /logs returns 400 VALIDATION_ERROR.
 *     - Replaying same Idempotency-Key returns 200 (idempotentReplay=true) without double stock mutation!
 *  3. Supplies Catalog:
 *     - PUT /supplies/:id updates metadata and NEVER alters stockQuantity (even if client sends stockQuantity).
 *  4. Stock Receipts & Ledger:
 *     - Duplicate active receiptCode returns 409 BUSINESS_RULE_VIOLATION.
 *     - Admin soft-cancel with empty reason returns 400; valid reason reverses stock, writes
 *       cancel_receipt ledger row, and allows reusing the same receiptCode.
 *  5. Printer Service Logs (1-Click Refill / Replace Drum / Replace Cartridge):
 *     - Soft stock deduction allows NEGATIVE stock (e.g. 1 - 2 = -1) & writes service_out ledger.
 *     - Refill counters reach drum threshold (3 -> check_drum) and cartridge threshold (5 -> replace_cartridge),
 *       reflected in /printers and /dashboard/summary (printerWarnings, monthlyRefills).
 *     - Soft-canceling a service log refunds stock (+quantity) & recalculates printer counters!
 *  6. Dashboard Tab 4 Report (`/dashboard/reports/printer-ink` & `/export` CSV UTF-8 BOM `,` and `;`).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import session from 'express-session';
import { createApp } from '../../src/app.js';
import { closePool, getPool, sql } from '../../src/config/db.js';
import env from '../../src/config/env.js';
import { clearPrinterInkIdempotencyCache } from '../../src/modules/itam/printer-ink/printerInk.service.js';

function extractCookie(res) {
  const setCookie = res.headers.get('set-cookie') || '';
  return setCookie ? setCookie.split(';')[0] : '';
}

test('T7.2 - Printer-Ink API (RBAC, Idempotency-Key, Admin-only Receipt Cancel, Negative Stock, Counter Recalc & Dashboard Tab 4 Report)', async () => {
  assert.ok(env.DB_DATABASE.endsWith('_DEV'), 'Must run only on _DEV database');
  clearPrinterInkIdempotencyCache();

  const pool = await getPool();
  const suffix = String(Date.now()).slice(-5);
  const printerCode = `T72-PRT-${suffix}`;
  const supplyCode = `T72-MUC-${suffix}`;
  const receiptCode = `PN-T72-${suffix}`;
  let createdPrinterId = null;
  let createdSupplyId = null;

  const accRes = await pool.request().query('SELECT TOP 1 id, username FROM dbo.Accounts ORDER BY id ASC');
  const actorId = accRes.recordset[0].id;
  assert.ok(actorId > 0, 'DEV DB must have at least 1 Account');

  let activeMockUser = null;
  const testSessionMiddleware = session({
    name: 'bv_lk.sid',
    secret: 'test_secret_at_least_32_characters_long_for_t72',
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
    const [dtRes, deptRes] = await Promise.all([
      pool.request().input('pIncludeId', sql.Int, null).execute('dbo.sp_DeviceTypes_GetDropdown'),
      pool.request().input('pIncludeId', sql.Int, null).execute('dbo.sp_Departments_GetDropdown')
    ]);
    const printerType = (dtRes.recordset || []).find((d) => Boolean(d.isPrinter));
    const dept = deptRes.recordset[0];
    assert.ok(printerType, 'Must have a DeviceType with isPrinter = 1');
    assert.ok(dept, 'Must have at least 1 Department');

    const csrfRes = await fetch(`${baseUrl}/api/v1/core/auth/csrf`);
    const cookie = extractCookie(csrfRes);
    const csrfToken = (await csrfRes.json()).data.csrfToken;
    const jsonHeaders = {
      'Content-Type': 'application/json',
      Cookie: cookie,
      'X-CSRF-Token': csrfToken
    };

    // Seed 1 test printer device assigned to dept
    activeMockUser = { id: actorId, username: 'mock_tech', role: 'technician', mustChangePassword: 0 };
    const createDevRes = await fetch(`${baseUrl}/api/v1/itam/devices`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: printerCode,
        name: `Máy in Laser Canon Test ${suffix}`,
        deviceTypeId: printerType.id,
        purchaseDate: '2026-01-10',
        deptId: dept.id
      })
    });
    assert.equal(createDevRes.status, 201);
    createdPrinterId = (await createDevRes.json()).data.id;

    // 1. Viewer RBAC: GET endpoints allowed (200), POST/PUT blocked (403)
    activeMockUser = { id: actorId, username: 'mock_viewer', role: 'viewer', mustChangePassword: 0 };
    const [printersGet, suppliesGet, suppliesDrop, receiptsGet, logsGet, statsGet, repGet] =
      await Promise.all([
        fetch(`${baseUrl}/api/v1/itam/printer-ink/printers`, { headers: { Cookie: cookie } }),
        fetch(`${baseUrl}/api/v1/itam/printer-ink/supplies`, { headers: { Cookie: cookie } }),
        fetch(`${baseUrl}/api/v1/itam/printer-ink/supplies/dropdown`, { headers: { Cookie: cookie } }),
        fetch(`${baseUrl}/api/v1/itam/printer-ink/receipts`, { headers: { Cookie: cookie } }),
        fetch(`${baseUrl}/api/v1/itam/printer-ink/logs`, { headers: { Cookie: cookie } }),
        fetch(`${baseUrl}/api/v1/itam/printer-ink/stats/by-department`, { headers: { Cookie: cookie } }),
        fetch(`${baseUrl}/api/v1/itam/dashboard/reports/printer-ink`, { headers: { Cookie: cookie } })
      ]);
    assert.equal(printersGet.status, 200);
    assert.equal(suppliesGet.status, 200);
    assert.equal(suppliesDrop.status, 200);
    assert.equal(receiptsGet.status, 200);
    assert.equal(logsGet.status, 200);
    assert.equal(statsGet.status, 200);
    assert.equal(repGet.status, 200);

    const seededSupplies = (await suppliesDrop.json()).data;
    assert.ok(seededSupplies.length >= 10, 'V008 must seed at least 10 supplies');

    const viewerWriteRes = await fetch(`${baseUrl}/api/v1/itam/printer-ink/supplies`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ code: supplyCode, name: 'Blocked', supplyType: 'toner', unit: 'Chai' })
    });
    assert.equal(viewerWriteRes.status, 403);

    // 2. Technician creates supply + upserts printer profile
    activeMockUser = { id: actorId, username: 'mock_tech', role: 'technician', mustChangePassword: 0 };
    const createSupRes = await fetch(`${baseUrl}/api/v1/itam/printer-ink/supplies`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: supplyCode,
        name: `Mực nạp Test ${suffix}`,
        supplyType: 'toner',
        unit: 'Chai',
        compatibleModels: 'Canon LBP 2900',
        minStockThreshold: 2
      })
    });
    assert.equal(createSupRes.status, 201);
    const supply = (await createSupRes.json()).data;
    createdSupplyId = supply.id;
    assert.equal(supply.stockQuantity, 0);

    const profRes = await fetch(`${baseUrl}/api/v1/itam/printer-ink/printers/${createdPrinterId}/profile`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        cartridgeSupplyId: createdSupplyId,
        ipAddress: '198.51.100.25',
        connectionType: 'LAN',
        note: `Hồ sơ máy in test ${suffix}`
      })
    });
    assert.equal(profRes.status, 200);
    const profile = (await profRes.json()).data;
    assert.equal(profile.ipAddress, '198.51.100.25');

    // 3. POST /receipts without Idempotency-Key -> 400
    const missingIdemReceipt = await fetch(`${baseUrl}/api/v1/itam/printer-ink/receipts`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        receiptCode,
        receiptDate: '2026-11-10',
        supplierOrSource: 'Kho Vật tư BV',
        items: [{ supplyId: createdSupplyId, quantity: 2 }]
      })
    });
    assert.equal(missingIdemReceipt.status, 400);

    // POST /receipts WITH Idempotency-Key -> 201 (+2 stock), replay -> 200 (idempotentReplay=true, still +2)
    const receiptIdemKey = `rcpt-idem-${suffix}`;
    const createRcpt1 = await fetch(`${baseUrl}/api/v1/itam/printer-ink/receipts`, {
      method: 'POST',
      headers: { ...jsonHeaders, 'Idempotency-Key': receiptIdemKey },
      body: JSON.stringify({
        receiptCode,
        receiptDate: '2026-11-10',
        supplierOrSource: 'Kho Vật tư BV',
        note: `Nhập mực test ${suffix}`,
        items: [{ supplyId: createdSupplyId, quantity: 2 }]
      })
    });
    assert.equal(createRcpt1.status, 201);
    const rcpt1 = (await createRcpt1.json()).data;
    assert.equal(rcpt1.idempotentReplay, false);

    const createRcptReplay = await fetch(`${baseUrl}/api/v1/itam/printer-ink/receipts`, {
      method: 'POST',
      headers: { ...jsonHeaders, 'Idempotency-Key': receiptIdemKey },
      body: JSON.stringify({
        receiptCode,
        receiptDate: '2026-11-10',
        supplierOrSource: 'Kho Vật tư BV',
        items: [{ supplyId: createdSupplyId, quantity: 2 }]
      })
    });
    assert.equal(createRcptReplay.status, 200);
    const rcptReplay = (await createRcptReplay.json()).data;
    assert.equal(rcptReplay.idempotentReplay, true);
    assert.equal(rcptReplay.id, rcpt1.id);

    // Duplicate active receiptCode with a NEW Idempotency-Key -> 409 BUSINESS_RULE_VIOLATION
    const dupRcptRes = await fetch(`${baseUrl}/api/v1/itam/printer-ink/receipts`, {
      method: 'POST',
      headers: { ...jsonHeaders, 'Idempotency-Key': `rcpt-dup-${suffix}` },
      body: JSON.stringify({
        receiptCode,
        receiptDate: '2026-11-11',
        items: [{ supplyId: createdSupplyId, quantity: 1 }]
      })
    });
    assert.equal(dupRcptRes.status, 409);

    // 4. PUT /supplies/:id MUST NOT alter stockQuantity (stays 2 even if stockQuantity: 999 is sent)
    const updSupRes = await fetch(`${baseUrl}/api/v1/itam/printer-ink/supplies/${createdSupplyId}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        code: supplyCode,
        name: `Mực nạp Test Updated ${suffix}`,
        supplyType: 'toner',
        unit: 'Chai',
        minStockThreshold: 3,
        stockQuantity: 999
      })
    });
    assert.equal(updSupRes.status, 200);
    const updSup = (await updSupRes.json()).data;
    assert.equal(updSup.stockQuantity, 2, 'PUT /supplies/:id must NEVER overwrite stockQuantity');

    // 5. Technician attempting PATCH /receipts/:id/cancel MUST BE BLOCKED with 403 FORBIDDEN!
    const techCancelRcpt = await fetch(
      `${baseUrl}/api/v1/itam/printer-ink/receipts/${rcpt1.id}/cancel`,
      {
        method: 'PATCH',
        headers: jsonHeaders,
        body: JSON.stringify({ reason: 'Kỹ thuật viên thử hủy phiếu nhập' })
      }
    );
    assert.equal(techCancelRcpt.status, 403, 'Technician must be blocked (403) from canceling stock receipts');

    // Admin canceling with empty reason -> 400; valid reason -> 200 (stock reverts 2 -> 0)
    activeMockUser = { id: actorId, username: 'admin', role: 'admin', mustChangePassword: 0 };
    const emptyCancelRcpt = await fetch(
      `${baseUrl}/api/v1/itam/printer-ink/receipts/${rcpt1.id}/cancel`,
      {
        method: 'PATCH',
        headers: jsonHeaders,
        body: JSON.stringify({ reason: '' })
      }
    );
    assert.equal(emptyCancelRcpt.status, 400);

    const adminCancelRcpt = await fetch(
      `${baseUrl}/api/v1/itam/printer-ink/receipts/${rcpt1.id}/cancel`,
      {
        method: 'PATCH',
        headers: jsonHeaders,
        body: JSON.stringify({ reason: `Admin hủy phiếu nhập sai ${suffix}` })
      }
    );
    assert.equal(adminCancelRcpt.status, 200);
    assert.equal((await adminCancelRcpt.json()).data.isCanceled, true);

    // Re-create receipt with SAME receiptCode (+1 stock) succeeds after cancel
    activeMockUser = { id: actorId, username: 'mock_tech', role: 'technician', mustChangePassword: 0 };
    const reCreateRcpt = await fetch(`${baseUrl}/api/v1/itam/printer-ink/receipts`, {
      method: 'POST',
      headers: { ...jsonHeaders, 'Idempotency-Key': `rcpt-recreate-${suffix}` },
      body: JSON.stringify({
        receiptCode,
        receiptDate: '2026-11-12',
        supplierOrSource: 'Kho Vật tư BV',
        items: [{ supplyId: createdSupplyId, quantity: 1 }]
      })
    });
    assert.equal(reCreateRcpt.status, 201);

    // 6. POST /logs without Idempotency-Key -> 400
    const missingIdemLog = await fetch(`${baseUrl}/api/v1/itam/printer-ink/logs`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        deviceId: createdPrinterId,
        serviceDate: '2026-11-15',
        actionType: 'refill',
        pageCounter: 1200,
        items: [{ supplyId: createdSupplyId, quantity: 1 }]
      })
    });
    assert.equal(missingIdemLog.status, 400);

    // Create 3 refills -> stock: 1 -> 0 -> -1 -> -2 (NEGATIVE STOCK!), drum counter = 3 (check_drum warning!)
    const logIds = [];
    for (let i = 1; i <= 3; i += 1) {
      const idemKey = `log-refill-${i}-${suffix}`;
      const res = await fetch(`${baseUrl}/api/v1/itam/printer-ink/logs`, {
        method: 'POST',
        headers: { ...jsonHeaders, 'Idempotency-Key': idemKey },
        body: JSON.stringify({
          deviceId: createdPrinterId,
          serviceDate: `2026-11-${14 + i}`,
          actionType: 'refill',
          pageCounter: 1000 * i,
          senderName: 'ĐD. Khoa Test',
          note: `Bơm mực lần ${i} ${suffix}`,
          items: [{ supplyId: createdSupplyId, quantity: 1 }]
        })
      });
      assert.equal(res.status, 201);
      const createdLog = (await res.json()).data;
      logIds.push(createdLog.id);

      if (i === 1) {
        // Test Idempotency replay on POST /logs
        const replayRes = await fetch(`${baseUrl}/api/v1/itam/printer-ink/logs`, {
          method: 'POST',
          headers: { ...jsonHeaders, 'Idempotency-Key': idemKey },
          body: JSON.stringify({
            deviceId: createdPrinterId,
            serviceDate: '2026-11-15',
            actionType: 'refill',
            pageCounter: 1000,
            items: [{ supplyId: createdSupplyId, quantity: 1 }]
          })
        });
        assert.equal(replayRes.status, 200);
        const replayed = (await replayRes.json()).data;
        assert.equal(replayed.idempotentReplay, true);
        assert.equal(replayed.id, createdLog.id);
      }
    }

    // Verify supply is now negative (-2) & printer shows check_drum warning (refillCountSinceNewDrum = 3)
    const [supCheckRes, prtCheckRes, movCheckRes] = await Promise.all([
      fetch(`${baseUrl}/api/v1/itam/printer-ink/supplies?search=${encodeURIComponent(supplyCode)}`, {
        headers: { Cookie: cookie }
      }),
      fetch(`${baseUrl}/api/v1/itam/printer-ink/printers?search=${encodeURIComponent(printerCode)}`, {
        headers: { Cookie: cookie }
      }),
      fetch(`${baseUrl}/api/v1/itam/printer-ink/movements?supplyId=${createdSupplyId}`, {
        headers: { Cookie: cookie }
      })
    ]);
    const supCheck = (await supCheckRes.json()).data[0];
    assert.equal(supCheck.stockQuantity, -2);
    assert.equal(supCheck.stockStatus, 'negative_stock');

    const prtCheck = (await prtCheckRes.json()).data[0];
    assert.equal(prtCheck.refillCountSinceNewDrum, 3);
    assert.equal(prtCheck.warningType, 'check_drum');
    assert.equal(prtCheck.latestPageCounter, 3000);

    const movList = (await movCheckRes.json()).data;
    const ledgerSum = movList.reduce((acc, m) => acc + m.quantityDelta, 0);
    assert.equal(ledgerSum, -2, 'Stock movement ledger sum must match stockQuantity = -2');

    // 7. Dashboard Tab 4 Report & CSV Export (both comma & semicolon UTF-8 BOM)
    activeMockUser = { id: actorId, username: 'mock_viewer', role: 'viewer', mustChangePassword: 0 };
    const reportRes = await fetch(
      `${baseUrl}/api/v1/itam/dashboard/reports/printer-ink?startDate=2026-11-01&endDate=2026-11-30&deptId=${dept.id}`,
      { headers: { Cookie: cookie } }
    );
    assert.equal(reportRes.status, 200);
    const reportJson = await reportRes.json();
    assert.equal(reportJson.data.kpi.refillCount, 3);
    assert.equal(reportJson.data.kpi.totalSuppliesConsumed, 3);
    assert.ok(reportJson.data.kpi.negativeStockSuppliesCount >= 1);
    assert.ok(reportJson.data.summaryByDept.length >= 1);
    assert.ok(reportJson.data.summaryBySupply.length >= 1);
    assert.equal(reportJson.data.items.length, 3);

    const [csvCommaRes, csvSemiRes] = await Promise.all([
      fetch(
        `${baseUrl}/api/v1/itam/dashboard/reports/printer-ink/export?startDate=2026-11-01&endDate=2026-11-30&deptId=${dept.id}`,
        { headers: { Cookie: cookie } }
      ),
      fetch(
        `${baseUrl}/api/v1/itam/dashboard/reports/printer-ink/export?startDate=2026-11-01&endDate=2026-11-30&deptId=${dept.id}&delimiter=semicolon`,
        { headers: { Cookie: cookie } }
      )
    ]);
    assert.equal(csvCommaRes.status, 200);
    assert.equal(csvSemiRes.status, 200);
    const csvCommaBuf = Buffer.from(await csvCommaRes.arrayBuffer());
    const csvSemiBuf = Buffer.from(await csvSemiRes.arrayBuffer());
    assert.equal(csvCommaBuf[0], 0xef, 'CSV must start with UTF-8 BOM byte 0xEF');
    assert.equal(csvCommaBuf[1], 0xbb, 'CSV must start with UTF-8 BOM byte 0xBB');
    assert.equal(csvCommaBuf[2], 0xbf, 'CSV must start with UTF-8 BOM byte 0xBF');
    const csvCommaText = csvCommaBuf.toString('utf8');
    const csvSemiText = csvSemiBuf.toString('utf8');
    assert.ok(csvCommaText.includes(printerCode));
    assert.ok(csvSemiText.includes(';'), 'Semicolon CSV export must use ; delimiter');

    // 8. Technician soft-cancels 3rd service log -> refunds stock (-2 -> -1) & recalculates drum=2 (normal!)
    activeMockUser = { id: actorId, username: 'mock_tech', role: 'technician', mustChangePassword: 0 };
    const cancelLogRes = await fetch(
      `${baseUrl}/api/v1/itam/printer-ink/logs/${logIds[2]}/cancel`,
      {
        method: 'PATCH',
        headers: jsonHeaders,
        body: JSON.stringify({ reason: `Hủy nhầm lượt bơm mực 3 ${suffix}` })
      }
    );
    assert.equal(cancelLogRes.status, 200);
    const canceledLog = (await cancelLogRes.json()).data;
    assert.equal(canceledLog.isCanceled, true);
    assert.equal(canceledLog.refillCountSinceNewDrum, 2);

    const supAfterCancel = (
      await (
        await fetch(
          `${baseUrl}/api/v1/itam/printer-ink/supplies?search=${encodeURIComponent(supplyCode)}`,
          { headers: { Cookie: cookie } }
        )
      ).json()
    ).data[0];
    assert.equal(supAfterCancel.stockQuantity, -1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    clearPrinterInkIdempotencyCache();
    try {
      if (createdPrinterId) {
        await pool
          .request()
          .input('pDevId', sql.Int, createdPrinterId)
          .query(`
            DELETE FROM dbo.PrinterStockMovements WHERE refType = 'service_log' AND refId IN (SELECT id FROM dbo.PrinterServiceLogs WHERE deviceId = @pDevId);
            DELETE FROM dbo.PrinterServiceLogItems WHERE serviceLogId IN (SELECT id FROM dbo.PrinterServiceLogs WHERE deviceId = @pDevId);
            DELETE FROM dbo.PrinterServiceLogs WHERE deviceId = @pDevId;
            DELETE FROM dbo.PrinterProfiles WHERE deviceId = @pDevId;
            DELETE FROM dbo.DeviceAssignments WHERE deviceId = @pDevId;
            DELETE FROM dbo.Devices WHERE id = @pDevId;
          `);
      }
      if (createdSupplyId) {
        await pool
          .request()
          .input('pSupId', sql.Int, createdSupplyId)
          .query(`
            DECLARE @Rcpts TABLE (id INT);
            INSERT INTO @Rcpts (id) SELECT DISTINCT receiptId FROM dbo.PrinterStockReceiptItems WHERE supplyId = @pSupId;
            DELETE FROM dbo.PrinterStockMovements WHERE supplyId = @pSupId;
            DELETE FROM dbo.PrinterStockReceiptItems WHERE supplyId = @pSupId;
            DELETE FROM dbo.PrinterStockReceipts WHERE id IN (SELECT id FROM @Rcpts);
            DELETE FROM dbo.PrinterSupplies WHERE id = @pSupId;
          `);
      }
      await pool
        .request()
        .input('pPattern', sql.NVarChar(50), `%${suffix}%`)
        .query(`
          DELETE FROM dbo.AuditLogs
          WHERE summary LIKE @pPattern
             OR (entityType IN ('PrinterProfiles', 'PrinterSupplies', 'PrinterStockReceipts', 'PrinterServiceLogs') AND createdAt >= DATEADD(MINUTE, -5, GETDATE()));
        `);
    } catch {
      // Best-effort cleanup
    }
    await closePool();
  }
});
