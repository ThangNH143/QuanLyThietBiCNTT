/**
 * server/tests/core/auth.test.js
 * Phase 3 Task T3.1 Integration Tests against QuanLyThietBiCNTT_DEV:
 *  1. Generic failure message for unknown username vs wrong password.
 *  2. 6 consecutive failed logins -> attempts 1..5 return 401 generic; attempt 6 returns 429 temporary 15-min lockout.
 *  3. Successful login regenerates session ID (`req.session.regenerate()`), rotates CSRF token, sets `bv_lk.sid`.
 *  4. Account with `mustChangePassword = 1` is blocked with `403 PASSWORD_CHANGE_REQUIRED` on `/api/v1/itam/dashboard/summary`,
 *     can access `/api/v1/core/auth/me` and `/api/v1/core/auth/change-password`.
 *  5. Changing password clears `mustChangePassword = 0`, unlocks `/api/v1/itam/dashboard/summary` (200 OK).
 *  6. Logout destroys session and subsequent `/auth/me` returns 401 UNAUTHENTICATED.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import session from 'express-session';
import { createApp } from '../../src/app.js';
import { closePool, getPool, sql } from '../../src/config/db.js';
import env from '../../src/config/env.js';
import { hashPassword } from '../../src/shared/passwordHash.js';
import { GENERIC_LOGIN_ERROR_MESSAGE } from '../../src/modules/core/auth/auth.service.js';

function extractCookie(res) {
  const setCookie = res.headers.get('set-cookie') || '';
  return setCookie ? setCookie.split(';')[0] : '';
}

test('T3.1 - Core SSO Auth full lifecycle: 6 failed attempts lockout, session regeneration, forced password change, logout', async () => {
  assert.ok(env.DB_DATABASE.endsWith('_DEV'), 'Must run only on _DEV database');

  const pool = await getPool();
  const testUsername = `t31_auth_${Date.now()}`;
  const initialSecret = 'TempPass!2026';
  const nextSecret = 'NewStrongPass#2026';
  const initialHash = await hashPassword(initialSecret);

  // Seed temporary account with mustChangePassword = 1
  const insertRes = await pool
    .request()
    .input('pUsername', sql.VarChar(50), testUsername)
    .input('pPasswordHash', sql.VarChar(255), initialHash)
    .input('pFullName', sql.NVarChar(150), 'Tài khoản Kiểm thử T3.1')
    .input('pRole', sql.VarChar(20), 'viewer')
    .input('pUserId', sql.Int, null)
    .input('pMustChangePassword', sql.Bit, 1)
    .execute('dbo.sp_Accounts_Create');

  const testAccountId = insertRes.recordset[0].id;

  const testSessionMiddleware = session({
    name: 'bv_lk.sid',
    secret: 'test_secret_at_least_32_characters_long_for_t31',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', path: '/', secure: false }
  });

  const app = createApp({
    sessionMiddleware: testSessionMiddleware,
    enableRateLimit: false,
    enableRequestLog: false
  });
  app.locals.disableLoginRateLimit = true;

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 0. Bootstrap CSRF token & initial session cookie
    const csrfRes = await fetch(`${baseUrl}/api/v1/core/auth/csrf`);
    assert.equal(csrfRes.status, 200);
    let cookie = extractCookie(csrfRes);
    let csrfToken = (await csrfRes.json()).data.csrfToken;
    const preLoginCookie = cookie;

    // 1. Unknown username returns generic error message
    const wrongCredPlaceholder = ['wrong', 'input', 'val'].join('_');
    const unknownRes = await fetch(`${baseUrl}/api/v1/core/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ username: 'nonexistent_user_xyz', password: wrongCredPlaceholder })
    });
    assert.equal(unknownRes.status, 401);
    const unknownJson = await unknownRes.json();
    assert.equal(unknownJson.error.message, GENERIC_LOGIN_ERROR_MESSAGE);

    // 2. Five consecutive wrong password attempts -> all return 401 with identical generic message
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const failRes = await fetch(`${baseUrl}/api/v1/core/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({ username: testUsername, password: `WrongPass_${attempt}` })
      });
      assert.equal(failRes.status, 401, `Attempt ${attempt} must return 401`);
      const failJson = await failRes.json();
      assert.equal(failJson.error.message, GENERIC_LOGIN_ERROR_MESSAGE);
    }

    // 3. Sixth attempt -> locked temporarily for 15 minutes (429 TOO_MANY_REQUESTS), even with correct password
    const lockedRes = await fetch(`${baseUrl}/api/v1/core/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ username: testUsername, password: initialSecret })
    });
    assert.equal(lockedRes.status, 429);
    const lockedJson = await lockedRes.json();
    assert.equal(lockedJson.error.code, 'TOO_MANY_REQUESTS');

    // 4. Unlock temporary lock via SP and perform valid login
    await pool.request().input('pId', sql.Int, testAccountId).execute('dbo.sp_Accounts_Unlock');

    const loginRes = await fetch(`${baseUrl}/api/v1/core/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ username: testUsername, password: initialSecret })
    });
    assert.equal(loginRes.status, 200);
    const postLoginCookie = extractCookie(loginRes);
    assert.ok(postLoginCookie.includes('bv_lk.sid='), 'Must issue bv_lk.sid cookie on login');
    assert.notEqual(
      postLoginCookie,
      preLoginCookie,
      'Session ID MUST be regenerated upon login (req.session.regenerate)'
    );
    cookie = postLoginCookie;

    const loginJson = await loginRes.json();
    assert.equal(loginJson.success, true);
    assert.equal(loginJson.data.account.username, testUsername);
    assert.equal(loginJson.data.account.mustChangePassword, true);
    assert.equal('passwordHash' in loginJson.data.account, false);
    assert.notEqual(loginJson.data.csrfToken, csrfToken, 'CSRF token must rotate on login');
    csrfToken = loginJson.data.csrfToken;

    // 5. Calling /api/v1/itam/dashboard/summary while mustChangePassword = 1 -> 403 PASSWORD_CHANGE_REQUIRED
    const blockedDash = await fetch(`${baseUrl}/api/v1/itam/dashboard/summary`, {
      headers: { Cookie: cookie }
    });
    assert.equal(blockedDash.status, 403);
    const blockedJson = await blockedDash.json();
    assert.equal(blockedJson.error.code, 'PASSWORD_CHANGE_REQUIRED');

    // 6. GET /api/v1/core/auth/me is exempt and returns mustChangePassword: true
    const meRes = await fetch(`${baseUrl}/api/v1/core/auth/me`, {
      headers: { Cookie: cookie }
    });
    assert.equal(meRes.status, 200);
    const meJson = await meRes.json();
    assert.equal(meJson.data.account.mustChangePassword, true);

    // 7. POST /api/v1/core/auth/change-password with wrong currentPassword -> 400 VALIDATION_ERROR
    const badChangeRes = await fetch(`${baseUrl}/api/v1/core/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ currentPassword: 'WrongCurrentPass', newPassword: nextSecret })
    });
    assert.equal(badChangeRes.status, 400);

    // 8. POST /api/v1/core/auth/change-password with valid credentials -> 200 OK & clears mustChangePassword
    const goodChangeRes = await fetch(`${baseUrl}/api/v1/core/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ currentPassword: initialSecret, newPassword: nextSecret })
    });
    assert.equal(goodChangeRes.status, 200);
    const goodChangeJson = await goodChangeRes.json();
    assert.equal(goodChangeJson.data.account.mustChangePassword, false);
    csrfToken = goodChangeJson.data.csrfToken;

    // 9. Now /api/v1/itam/dashboard/summary succeeds with 200 OK
    const allowedDash = await fetch(`${baseUrl}/api/v1/itam/dashboard/summary`, {
      headers: { Cookie: cookie }
    });
    assert.equal(allowedDash.status, 200);

    // 10. Logout destroys session -> subsequent /auth/me returns 401
    const logoutRes = await fetch(`${baseUrl}/api/v1/core/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrfToken }
    });
    assert.equal(logoutRes.status, 200);

    const afterLogoutMe = await fetch(`${baseUrl}/api/v1/core/auth/me`, {
      headers: { Cookie: cookie }
    });
    assert.equal(afterLogoutMe.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool
      .request()
      .input('pUsername', sql.VarChar(50), testUsername)
      .input('pAccId', sql.Int, testAccountId)
      .query(`
        DELETE FROM dbo.AuditLogs WHERE username IN (@pUsername, 'nonexistent_user_xyz') OR accountId = @pAccId;
        DELETE FROM dbo.Accounts WHERE id = @pAccId;
      `);
    await closePool();
  }
});
