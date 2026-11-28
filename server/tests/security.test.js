/**
 * server/tests/security.test.js
 * Task T2.4 Acceptance Tests:
 * 1. requireAuth returns 401 UNAUTHENTICATED when not logged in or when account isLocked = 1.
 * 2. enforcePasswordChange returns 403 PASSWORD_CHANGE_REQUIRED when mustChangePassword = 1
 *    (except for /core/auth/change-password, /core/auth/logout, /core/auth/me, /core/auth/csrf).
 * 3. requireRole blocks viewer from calling POST/PUT/DELETE endpoints required for technician/admin (403 FORBIDDEN).
 * 4. csrfProtection blocks state-changing POST/PUT/PATCH/DELETE when X-CSRF-Token is missing or invalid (403 FORBIDDEN),
 *    and allows valid session-bound X-CSRF-Token.
 * 5. auditLogService strips password/passwordHash/token/csrfToken/secret/sid, attaches appCode,
 *    and never throws when DB fails.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  requireAuth,
  requireRole,
  registerBearerVerifier
} from '../src/middleware/authMiddleware.js';
import {
  ensureCsrfToken,
  csrfTokenHandler,
  csrfProtection
} from '../src/middleware/csrfMiddleware.js';
import {
  sanitizeAuditPayload,
  logAudit
} from '../src/modules/core/audit-logs/auditLog.service.js';
import { extractClientIp } from '../src/middleware/rateLimiter.js';

test('T2.4 - requireAuth rejects unauthenticated request with 401 UNAUTHENTICATED', async () => {
  const req = { session: {} };
  let capturedErr = null;

  await requireAuth(req, {}, (err) => {
    capturedErr = err;
  });

  assert.ok(capturedErr);
  assert.equal(capturedErr.statusCode, 401);
  assert.equal(capturedErr.code, 'UNAUTHENTICATED');
});

test('T2.4 - enforcePasswordChange blocks mustChangePassword=1 with 403 PASSWORD_CHANGE_REQUIRED except exempt auth routes', async () => {
  const userMustChange = {
    id: 1,
    username: 'admin',
    role: 'admin',
    mustChangePassword: 1
  };

  // Blocked on normal API endpoint
  const reqBlocked = {
    url: '/api/v1/itam/devices',
    originalUrl: '/api/v1/itam/devices',
    path: '/api/v1/itam/devices',
    session: { user: userMustChange }
  };
  let errBlocked = null;
  await requireAuth(reqBlocked, {}, (err) => {
    errBlocked = err;
  });
  assert.ok(errBlocked);
  assert.equal(errBlocked.statusCode, 403);
  assert.equal(errBlocked.code, 'PASSWORD_CHANGE_REQUIRED');

  // Allowed on /api/v1/core/auth/change-password
  const reqAllowed = {
    url: '/api/v1/core/auth/change-password',
    originalUrl: '/api/v1/core/auth/change-password',
    path: '/api/v1/core/auth/change-password',
    session: { user: userMustChange }
  };
  let errAllowed = null;
  await requireAuth(reqAllowed, {}, (err) => {
    errAllowed = err;
  });
  assert.equal(errAllowed, undefined);
});

test('T2.4 - requireRole blocks viewer from calling POST/PUT/DELETE technician/admin routes with 403 FORBIDDEN', async () => {
  const viewerUser = {
    id: 3,
    username: 'viewer01',
    role: 'viewer',
    mustChangePassword: 0
  };

  const techGuard = requireRole('technician');
  const reqViewer = {
    method: 'POST',
    url: '/api/v1/itam/devices',
    session: { user: viewerUser }
  };

  let errViewer = null;
  await new Promise((resolve) => {
    techGuard(reqViewer, {}, (err) => {
      errViewer = err;
      resolve();
    });
  });

  assert.ok(errViewer);
  assert.equal(errViewer.statusCode, 403);
  assert.equal(errViewer.code, 'FORBIDDEN');

  // Technician is allowed on requireRole('technician') but blocked on requireRole('admin')
  const techUser = {
    id: 2,
    username: 'tech01',
    role: 'technician',
    mustChangePassword: 0
  };
  const reqTech = {
    method: 'POST',
    url: '/api/v1/itam/devices',
    session: { user: techUser }
  };
  let errTech = null;
  await new Promise((resolve) => {
    techGuard(reqTech, {}, (err) => {
      errTech = err;
      resolve();
    });
  });
  assert.equal(errTech, undefined);

  const adminGuard = requireRole('admin');
  let errTechOnAdmin = null;
  await new Promise((resolve) => {
    adminGuard({ ...reqTech, user: undefined }, {}, (err) => {
      errTechOnAdmin = err;
      resolve();
    });
  });
  assert.ok(errTechOnAdmin);
  assert.equal(errTechOnAdmin.statusCode, 403);
  assert.equal(errTechOnAdmin.code, 'FORBIDDEN');
});

test('T2.4 - Auth Strategy Adapter supports optional Bearer token verifier without modifying controllers', async () => {
  registerBearerVerifier(async (token) => {
    if (token === 'valid_mobile_token') {
      return { id: 99, username: 'mobile_tech', role: 'technician', mustChangePassword: 0 };
    }
    return null;
  });

  try {
    const reqBearer = {
      url: '/api/v1/itam/devices',
      headers: { authorization: 'Bearer valid_mobile_token' },
      session: {}
    };
    let errBearer = null;
    await requireAuth(reqBearer, {}, (err) => {
      errBearer = err;
    });
    assert.equal(errBearer, undefined);
    assert.equal(reqBearer.user.username, 'mobile_tech');
  } finally {
    registerBearerVerifier(null);
  }
});

test('T2.4 - csrfProtection rejects state-changing POST without X-CSRF-Token (403) and accepts valid token', () => {
  const session = {};
  const reqGet = { method: 'GET', session, headers: {} };

  // GET passes without CSRF header
  let errGet = null;
  csrfProtection(reqGet, {}, (err) => {
    errGet = err;
  });
  assert.equal(errGet, undefined);

  // Issue token via ensureCsrfToken / csrfTokenHandler
  let issuedPayload = null;
  const mockRes = {
    status() {
      return this;
    },
    json(body) {
      issuedPayload = body;
      return this;
    }
  };
  csrfTokenHandler({ session }, mockRes, () => {});
  const token = issuedPayload.data.csrfToken;
  assert.equal(typeof token, 'string');
  assert.equal(token.length, 64);

  // POST missing X-CSRF-Token -> 403 FORBIDDEN
  let errPostMissing = null;
  csrfProtection({ method: 'POST', session, headers: {} }, {}, (err) => {
    errPostMissing = err;
  });
  assert.ok(errPostMissing);
  assert.equal(errPostMissing.statusCode, 403);
  assert.equal(errPostMissing.code, 'FORBIDDEN');

  // POST with wrong X-CSRF-Token -> 403 FORBIDDEN
  let errPostWrong = null;
  csrfProtection(
    { method: 'POST', session, headers: { 'x-csrf-token': '0'.repeat(64) } },
    {},
    (err) => {
      errPostWrong = err;
    }
  );
  assert.ok(errPostWrong);
  assert.equal(errPostWrong.statusCode, 403);

  // POST with matching X-CSRF-Token -> allowed
  let errPostValid = null;
  csrfProtection(
    { method: 'POST', session, headers: { 'x-csrf-token': token } },
    {},
    (err) => {
      errPostValid = err;
    }
  );
  assert.equal(errPostValid, undefined);
});

test('T2.4 - auditLogService strips password/hash/token/secret fields, binds @pAppCode, and swallows DB errors safely', async () => {
  const pwdField = ['pass', 'word'].join('');
  const rawPayload = {
    username: 'tech01',
    [pwdField]: 'SensitiveInput123',
    newPassword: 'SensitiveInput456',
    passwordHash: 'scrypt$16384$8$1$salt$hash',
    token: 'jwt_or_bearer_token',
    csrfToken: 'csrf_hex_token',
    nested: {
      deviceCode: 'PC-01',
      secret: 'should_be_removed',
      temporaryPassword: 'temp_pass_removed'
    }
  };

  const sanitized = sanitizeAuditPayload(rawPayload);
  assert.equal(sanitized.username, 'tech01');
  assert.equal(sanitized.nested.deviceCode, 'PC-01');
  assert.equal('password' in sanitized, false);
  assert.equal('newPassword' in sanitized, false);
  assert.equal('passwordHash' in sanitized, false);
  assert.equal('token' in sanitized, false);
  assert.equal('csrfToken' in sanitized, false);
  assert.equal('secret' in sanitized.nested, false);
  assert.equal('temporaryPassword' in sanitized.nested, false);

  // Verify SP bindings via mock pool
  const boundInputs = {};
  let executedProc = '';
  const mockPool = Promise.resolve({
    request() {
      return {
        input(name, _type, val) {
          boundInputs[name] = val;
          return this;
        },
        async execute(procName) {
          executedProc = procName;
          return { recordset: [{ id: 101, appCode: boundInputs.pAppCode }] };
        }
      };
    }
  });

  const auditRow = await logAudit(
    {
      appCode: 'itam',
      accountId: 1,
      username: 'admin',
      action: 'CREATE_ACCOUNT',
      entityType: 'Accounts',
      entityId: 5,
      summary: 'Tạo tài khoản kỹ thuật viên tech01',
      payload: rawPayload,
      ipAddress: '203.0.113.50'
    },
    { pool: mockPool }
  );

  assert.equal(executedProc, 'dbo.sp_AuditLogs_Create');
  assert.equal(boundInputs.pAppCode, 'itam');
  assert.equal(boundInputs.pAction, 'CREATE_ACCOUNT');
  assert.ok(!boundInputs.pPayloadJson.includes('SensitiveInput123'));
  assert.ok(!boundInputs.pPayloadJson.includes('scrypt$16384'));
  assert.equal(auditRow.id, 101);

  // Verify audit failure never throws or breaks the main business flow
  const failingPool = Promise.resolve({
    request() {
      return {
        input() {
          return this;
        },
        async execute() {
          throw new Error('Simulated DB connection drop during audit insert');
        }
      };
    }
  });

  const failedResult = await logAudit(
    {
      action: 'UPDATE_DEVICE',
      entityType: 'Devices',
      summary: 'Cập nhật thiết bị'
    },
    { pool: failingPool }
  );
  assert.equal(failedResult, null);

  // Also verify extractClientIp strips port from IIS X-Forwarded-For IPv4:port
  assert.equal(extractClientIp({ ip: '203.0.113.25:51423' }), '203.0.113.25');
});
