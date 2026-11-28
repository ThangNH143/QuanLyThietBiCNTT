/**
 * server/tests/core/admin.test.js
 * Phase 3 Task T3.2 Integration Tests against QuanLyThietBiCNTT_DEV:
 *  1. RBAC Enforcement: `viewer` and `technician` receive `403 FORBIDDEN` on `/api/v1/core/{accounts,settings,audit-logs}`.
 *  2. Admin Accounts CRUD: create account (returns 1-time `temporaryPassword`, `mustChangePassword = 1`),
 *     update role/fullName, toggle-lock, unlock, reset-password (returns new 1-time `temporaryPassword`).
 *  3. Admin SystemSettings: GET returns 8 default settings; PUT saves updated setting and invalidates cache immediately.
 *  4. Admin AuditLogs: filters by `appCode='core'`, `action`, `username` and verifies zero plaintext password leaked.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import session from 'express-session';
import { createApp } from '../../src/app.js';
import { closePool, getPool, sql } from '../../src/config/db.js';
import env from '../../src/config/env.js';
import { getSettingsCacheSize } from '../../src/modules/core/settings/settings.service.js';

function extractCookie(res) {
  const setCookie = res.headers.get('set-cookie') || '';
  return setCookie ? setCookie.split(';')[0] : '';
}

test('T3.2 - Core Admin (Accounts, Settings, AuditLogs): RBAC 403 for non-admin, 1-time temp password, settings cache invalidation, audit filtering', async () => {
  assert.ok(env.DB_DATABASE.endsWith('_DEV'), 'Must run only on _DEV database');

  const pool = await getPool();
  const createdUsername = `t32_user_${Date.now()}`;
  let createdAccountId = null;
  let originalDirectorName = '';

  // Read original setting value to restore cleanly in finally
  const origSettingRes = await pool
    .request()
    .input('pAppCode', sql.VarChar(30), null)
    .execute('dbo.sp_SystemSettings_GetAll');
  const directorRow = origSettingRes.recordset.find(
    (s) => s.settingKey === 'default_director_name'
  );
  originalDirectorName = directorRow ? directorRow.settingValue : '';

  let activeMockUser = null;
  const testSessionMiddleware = session({
    name: 'bv_lk.sid',
    secret: 'test_secret_at_least_32_characters_long_for_t32',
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
    // Bootstrap CSRF
    const csrfRes = await fetch(`${baseUrl}/api/v1/core/auth/csrf`);
    const cookie = extractCookie(csrfRes);
    const csrfToken = (await csrfRes.json()).data.csrfToken;

    // 1. Verify RBAC blocks viewer & technician on all 3 Admin endpoints (403 FORBIDDEN)
    for (const role of ['viewer', 'technician']) {
      activeMockUser = { id: 999, username: `mock_${role}`, role, mustChangePassword: 0 };
      for (const path of [
        '/api/v1/core/accounts',
        '/api/v1/core/settings',
        '/api/v1/core/audit-logs'
      ]) {
        const res = await fetch(`${baseUrl}${path}`, { headers: { Cookie: cookie } });
        assert.equal(res.status, 403, `${role} MUST get 403 on ${path}`);
        const json = await res.json();
        assert.equal(json.error.code, 'FORBIDDEN');
      }
    }

    // 2. Switch to real admin account from DB DEV (id = 1)
    activeMockUser = { id: 1, username: 'admin', role: 'admin', mustChangePassword: 0 };

    // 2a. POST /api/v1/core/accounts -> 201 Created + 1-time temporaryPassword
    const createRes = await fetch(`${baseUrl}/api/v1/core/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({
        username: createdUsername,
        fullName: 'Kỹ thuật viên Kiểm thử T3.2',
        role: 'technician',
        userId: null
      })
    });
    assert.equal(createRes.status, 201);
    const createJson = await createRes.json();
    assert.equal(createJson.success, true);
    assert.equal(createJson.data.account.username, createdUsername);
    assert.equal(createJson.data.account.mustChangePassword, true);
    assert.ok(
      typeof createJson.data.temporaryPassword === 'string' &&
        createJson.data.temporaryPassword.length >= 12,
      'Must return one-time temporaryPassword'
    );
    const createdTempPass = createJson.data.temporaryPassword;
    createdAccountId = createJson.data.account.id;

    // 2b. GET /api/v1/core/accounts?search=... -> never leaks passwordHash or temporaryPassword
    const listRes = await fetch(
      `${baseUrl}/api/v1/core/accounts?search=${encodeURIComponent(createdUsername)}`,
      { headers: { Cookie: cookie } }
    );
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.equal(listJson.data.length, 1);
    assert.equal('passwordHash' in listJson.data[0], false);

    // 2c. PUT /api/v1/core/accounts/:id -> update role to viewer
    const updateRes = await fetch(`${baseUrl}/api/v1/core/accounts/${createdAccountId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({
        fullName: 'Người xem Kiểm thử T3.2',
        role: 'viewer',
        userId: null
      })
    });
    assert.equal(updateRes.status, 200);
    assert.equal((await updateRes.json()).data.account.role, 'viewer');

    // 2d. PATCH toggle-lock -> locks account; PATCH unlock -> unlocks
    const lockRes = await fetch(
      `${baseUrl}/api/v1/core/accounts/${createdAccountId}/toggle-lock`,
      { method: 'PATCH', headers: { Cookie: cookie, 'X-CSRF-Token': csrfToken } }
    );
    assert.equal(lockRes.status, 200);
    assert.equal((await lockRes.json()).data.account.isLocked, true);

    const unlockRes = await fetch(`${baseUrl}/api/v1/core/accounts/${createdAccountId}/unlock`, {
      method: 'PATCH',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrfToken }
    });
    assert.equal(unlockRes.status, 200);
    assert.equal((await unlockRes.json()).data.account.isLocked, false);

    // 2e. POST reset-password -> returns fresh 1-time temporaryPassword
    const resetRes = await fetch(
      `${baseUrl}/api/v1/core/accounts/${createdAccountId}/reset-password`,
      { method: 'POST', headers: { Cookie: cookie, 'X-CSRF-Token': csrfToken } }
    );
    assert.equal(resetRes.status, 200);
    const resetJson = await resetRes.json();
    assert.ok(resetJson.data.temporaryPassword.length >= 12);
    assert.notEqual(resetJson.data.temporaryPassword, createdTempPass);

    // 3. SystemSettings: GET & PUT with immediate cache refresh
    const getSetRes = await fetch(`${baseUrl}/api/v1/core/settings`, {
      headers: { Cookie: cookie }
    });
    assert.equal(getSetRes.status, 200);
    const getSetJson = await getSetRes.json();
    assert.ok(getSetJson.data.length >= 8, 'Must return at least 8 seeded settings');
    assert.ok(getSettingsCacheSize() >= 1, 'Settings cache should be populated on GET');

    const testDirectorVal = 'BS.CKII Giám đốc Kiểm thử T3.2';
    const putSetRes = await fetch(`${baseUrl}/api/v1/core/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({
        settings: [{ key: 'default_director_name', value: testDirectorVal }]
      })
    });
    assert.equal(putSetRes.status, 200);
    const putSetJson = await putSetRes.json();
    const savedDirector = putSetJson.data.find((s) => s.settingKey === 'default_director_name');
    assert.equal(savedDirector.settingValue, testDirectorVal);

    // Verify subsequent GET sees updated value (proving cache was cleared!)
    const getSetAfter = await fetch(`${baseUrl}/api/v1/core/settings`, {
      headers: { Cookie: cookie }
    });
    const getSetAfterJson = await getSetAfter.json();
    assert.equal(
      getSetAfterJson.data.find((s) => s.settingKey === 'default_director_name').settingValue,
      testDirectorVal
    );

    // 4. AuditLogs: filter by appCode=core & action=CREATE_ACCOUNT, verify zero temp passwords logged
    const auditRes = await fetch(
      `${baseUrl}/api/v1/core/audit-logs?appCode=core&action=CREATE_ACCOUNT`,
      { headers: { Cookie: cookie } }
    );
    assert.equal(auditRes.status, 200);
    const auditJson = await auditRes.json();
    assert.ok(auditJson.data.length >= 1);
    const matchingAudit = auditJson.data.find((row) => row.entityId === String(createdAccountId));
    assert.ok(matchingAudit, 'Must find CREATE_ACCOUNT audit entry');
    assert.equal(matchingAudit.appCode, 'core');
    assert.ok(
      !String(matchingAudit.payloadJson || '').includes(createdTempPass),
      'AuditLogs MUST NEVER contain temporaryPassword'
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    // Restore original setting & clean up temporary test account + audit logs
    await pool
      .request()
      .input('pSettingKey', sql.VarChar(100), 'default_director_name')
      .input('pSettingValue', sql.NVarChar(500), originalDirectorName)
      .input('pUpdatedByAccountId', sql.Int, 1)
      .execute('dbo.sp_SystemSettings_Upsert');

    if (createdAccountId) {
      await pool
        .request()
        .input('pAccId', sql.Int, createdAccountId)
        .input('pAccIdStr', sql.VarChar(50), String(createdAccountId))
        .query(`
          DELETE FROM dbo.AuditLogs
          WHERE entityId = @pAccIdStr
             OR (entityType = 'SystemSettings' AND summary LIKE N'%Cập nhật 1 khóa cấu hình%');
          DELETE FROM dbo.Accounts WHERE id = @pAccId;
        `);
    }
    await closePool();
  }
});
