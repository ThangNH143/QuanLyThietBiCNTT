/**
 * server/tests/securityAudit.test.js
 * Phase 8 Task T8.2 — Comprehensive OWASP Top 10, 100% Route RBAC, OpenAPI 3.1 Parity,
 * SQL Injection / Dynamic SQL Hygiene, Least-Privilege `qltb_app`, CSP/Cookie/CSRF & 500-Stack Hiding Audit.
 * Reference: docs/IMPLEMENTATION-PLAN.md T8.2 & docs/PROJECT-RULES.md Section 4 & 13.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { closePool, getPool } from '../src/config/db.js';
import env from '../src/config/env.js';
import { sanitizeCsvCell, toCsvString } from '../src/shared/csv.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

const ROUTE_GROUPS = [
  { prefix: '/healthz', file: '../src/modules/core/health/health.routes.js' },
  { prefix: '/core/healthz', file: '../src/modules/core/health/health.routes.js' },
  { prefix: '/core/auth', file: '../src/modules/core/auth/auth.routes.js' },
  { prefix: '/core/accounts', file: '../src/modules/core/accounts/accounts.routes.js' },
  { prefix: '/core/settings', file: '../src/modules/core/settings/settings.routes.js' },
  { prefix: '/core/audit-logs', file: '../src/modules/core/audit-logs/auditLog.routes.js' },
  { prefix: '/core/departments', file: '../src/modules/core/departments/departments.routes.js' },
  { prefix: '/core/users', file: '../src/modules/core/users/users.routes.js' },
  { prefix: '/itam/dashboard', file: '../src/modules/itam/dashboard/dashboard.routes.js' },
  { prefix: '/itam/device-types', file: '../src/modules/itam/device-types/deviceTypes.routes.js' },
  { prefix: '/itam/devices', file: '../src/modules/itam/devices/devices.routes.js' },
  { prefix: '/itam/hardware-types', file: '../src/modules/itam/hardware-types/hardwareTypes.routes.js' },
  { prefix: '/itam/hardwares', file: '../src/modules/itam/hardwares/hardwares.routes.js' },
  { prefix: '/itam/hardware-units', file: '../src/modules/itam/hardware-units/hardwareUnits.routes.js' },
  { prefix: '/itam/device-hardware', file: '../src/modules/itam/device-hardware/deviceHardware.routes.js' },
  { prefix: '/itam/assignments', file: '../src/modules/itam/assignments/assignments.routes.js' },
  { prefix: '/itam/repairs', file: '../src/modules/itam/repairs/repairs.routes.js' },
  { prefix: '/itam/printer-ink', file: '../src/modules/itam/printer-ink/printerInk.routes.js' }
];

const PUBLIC_ROUTE_ALLOWLIST = new Set([
  'GET /healthz',
  'GET /core/healthz',
  'GET /core/auth/csrf',
  'POST /core/auth/login'
]);

async function collectAllMountedRoutes() {
  const allRoutes = [];
  for (const group of ROUTE_GROUPS) {
    const mod = await import(group.file);
    const router = mod.default;
    let routerHasAuth = false;

    for (const layer of router.stack) {
      if (!layer.route) {
        const name = layer.name || layer.handle?.name || '';
        if (name === 'requireAuth' || name === 'rbacGuardMiddleware') {
          routerHasAuth = true;
        }
        continue;
      }

      const methods = Object.keys(layer.route.methods).map((m) => m.toUpperCase());
      const mws = layer.route.stack.map((s) => s.name || s.handle?.name || 'anon');
      const hasAuth =
        routerHasAuth ||
        mws.includes('requireAuth') ||
        mws.includes('rbacGuardMiddleware');
      const rawPath = layer.route.path === '/' ? '' : layer.route.path;
      const fullPath = `${group.prefix}${rawPath}`.replace(/:([A-Za-z0-9_]+)/g, '{$1}');

      for (const method of methods) {
        allRoutes.push({ method, path: fullPath, hasAuth, mws });
      }
    }
  }
  return allRoutes;
}

function collectOpenApiOperations() {
  const oasPath = path.join(ROOT_DIR, 'server', 'docs', 'openapi.yaml');
  const content = fs.readFileSync(oasPath, 'utf8');
  const lines = content.split(/\r?\n/);
  const ops = new Set();
  let inPaths = false;
  let currentPath = null;

  for (const line of lines) {
    if (/^paths:\s*$/.test(line)) {
      inPaths = true;
      continue;
    }
    if (inPaths && /^[a-zA-Z]/.test(line)) {
      inPaths = false;
      continue;
    }
    if (!inPaths) continue;

    const pathMatch = line.match(/^  (\/[^:\s]+):\s*$/);
    if (pathMatch) {
      currentPath = pathMatch[1];
      continue;
    }
    const methodMatch = line.match(/^    (get|post|put|patch|delete):\s*$/i);
    if (methodMatch && currentPath) {
      ops.add(`${methodMatch[1].toUpperCase()} ${currentPath}`);
    }
  }

  return { content, ops };
}

test('T8.2 [OWASP A01] 100% of non-public /api/v1/* routes enforce requireAuth / requireRole RBAC', async () => {
  const routes = await collectAllMountedRoutes();
  assert.ok(routes.length >= 120, `Expected >= 120 routes, found ${routes.length}`);

  const unprotected = routes.filter(
    (r) => !r.hasAuth && !PUBLIC_ROUTE_ALLOWLIST.has(`${r.method} ${r.path}`)
  );

  assert.deepEqual(
    unprotected,
    [],
    `Found unprotected non-public route(s): ${JSON.stringify(unprotected)}`
  );
});

test('T8.2 [OpenAPI 3.1] 100% 1-to-1 parity between Express /api/v1/* routes and server/docs/openapi.yaml', async () => {
  const routes = await collectAllMountedRoutes();
  const { content, ops } = collectOpenApiOperations();

  assert.match(content, /^openapi:\s*3\.1\.0/m, 'OpenAPI must declare version 3.1.0');
  assert.match(content, /^  version:\s*3\.0\.0$/m, 'OpenAPI info.version must be finalized at 3.0.0');

  const routeOps = new Set(routes.map((r) => `${r.method} ${r.path}`));
  const missingInOas = [...routeOps].filter((op) => !ops.has(op));
  const extraInOas = [...ops].filter((op) => !routeOps.has(op));

  assert.deepEqual(missingInOas, [], `Routes missing in openapi.yaml: ${missingInOas.join(', ')}`);
  assert.deepEqual(extraInOas, [], `Stale routes in openapi.yaml: ${extraInOas.join(', ')}`);
});

test('T8.2 [OWASP A03] Zero Dynamic SQL (EXEC/sp_executesql) across all active Stored Procedures & zero SQL string concat in server/src/modules', () => {
  const procDir = path.join(ROOT_DIR, 'db', 'sql', 'procedures');
  const procFiles = fs.readdirSync(procDir).filter((f) => f.endsWith('.sql'));
  assert.ok(procFiles.length >= 6, 'Expected at least 6 procedure SQL files');

  const dynamicSqlViolations = [];
  for (const file of procFiles) {
    const content = fs.readFileSync(path.join(procDir, file), 'utf8');
    // Strip line & block comments before checking
    const stripped = content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--.*$/gm, '');
    if (/\bsp_executesql\b/i.test(stripped) || /\bEXEC(?:UTE)?\s*\(/i.test(stripped)) {
      dynamicSqlViolations.push(file);
    }
  }
  assert.deepEqual(dynamicSqlViolations, [], `Dynamic SQL found in: ${dynamicSqlViolations.join(', ')}`);

  // Check all module service files: must use .execute() / .input(), never raw template .query(`...${...}`)
  const modulesDir = path.join(ROOT_DIR, 'server', 'src', 'modules');
  const rawQueryViolations = [];
  function scanServices(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanServices(full);
      } else if (entry.name.endsWith('.service.js')) {
        const src = fs.readFileSync(full, 'utf8');
        if (/\.query\s*\(\s*`[^`]*\$\{/.test(src)) {
          rawQueryViolations.push(path.relative(ROOT_DIR, full));
        }
      }
    }
  }
  scanServices(modulesDir);
  assert.deepEqual(
    rawQueryViolations,
    [],
    `Interpolated SQL query found in service(s): ${rawQueryViolations.join(', ')}`
  );
});

test('T8.2 [OWASP A02/A05/A07/A09] Live HTTP Security Audit: Helmet CSP, bv_lk.sid HttpOnly/SameSite, CSRF 403, XSS JSON safe headers, CORS block, 500 stack hidden', async () => {
  const app = createApp({
    enableRateLimit: false,
    enableRequestLog: false,
    extendRoutes(a) {
      a.get('/api/v1/test-internal-crash', () => {
        const err = new Error('SQLSTATE 42000: Secret table dbo.Accounts dump at internal.js:99');
        throw err;
      });
    }
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Helmet CSP + Offline LAN headers + bv_lk.sid cookie attributes
    const csrfRes = await fetch(`${baseUrl}/QuanLyThietBiCNTT/api/v1/core/auth/csrf`);
    assert.equal(csrfRes.status, 200);

    const csp = csrfRes.headers.get('content-security-policy') || '';
    assert.ok(csp.includes("default-src 'self'"), `Missing default-src 'self' in CSP: ${csp}`);
    assert.ok(csp.includes("script-src 'self'"), `Missing script-src 'self' in CSP: ${csp}`);
    assert.ok(csp.includes("object-src 'none'"), `Missing object-src 'none' in CSP: ${csp}`);
    assert.ok(csp.includes("frame-ancestors 'self'"), `Missing frame-ancestors 'self' in CSP: ${csp}`);
    assert.equal(csrfRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(csrfRes.headers.get('x-powered-by'), null, 'X-Powered-By header must be removed');

    const setCookie = csrfRes.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes(`${env.SESSION_COOKIE_NAME}=`), 'Must set bv_lk.sid cookie');
    assert.match(setCookie, /HttpOnly/i, 'Session cookie MUST be HttpOnly');
    assert.match(setCookie, /SameSite=Lax/i, 'Session cookie MUST be SameSite=Lax');

    const cookieHeader = setCookie.split(';')[0];

    // 2. CSRF protection rejects state-changing POST without X-CSRF-Token
    const noCsrfRes = await fetch(`${baseUrl}/QuanLyThietBiCNTT/api/v1/core/departments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader
      },
      body: JSON.stringify({ code: 'XSS', name: '<script>alert(1)</script>' })
    });
    assert.equal(noCsrfRes.status, 403);
    const noCsrfJson = await noCsrfRes.json();
    assert.equal(noCsrfJson.error.code, 'FORBIDDEN');

    // 3. Unauthenticated protected route returns 401 UNAUTHENTICATED even with valid CSRF token
    const csrfData = await csrfRes.json();
    const unauthPost = await fetch(`${baseUrl}/QuanLyThietBiCNTT/api/v1/core/departments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfData.data.csrfToken
      },
      body: JSON.stringify({ code: 'XSS', name: '<img src=x onerror=alert(1)>' })
    });
    assert.equal(unauthPost.status, 401);
    const unauthJson = await unauthPost.json();
    assert.equal(unauthJson.error.code, 'UNAUTHENTICATED');

    // 4. Unauthorized Cross-Origin blocked with 403 FORBIDDEN
    const badCorsRes = await fetch(`${baseUrl}/QuanLyThietBiCNTT/api/v1/healthz`, {
      headers: { Origin: 'https://evil-external-site.invalid' }
    });
    assert.equal(badCorsRes.status, 403);

    // 5. Unexpected 500 error hides 100% of err.stack and internal SQL details
    const crashRes = await fetch(`${baseUrl}/api/v1/test-internal-crash`);
    assert.equal(crashRes.status, 500);
    const crashText = await crashRes.text();
    assert.ok(!crashText.includes('SQLSTATE'), 'Must not leak SQL details in 500 response');
    assert.ok(!crashText.includes('internal.js'), 'Must not leak file paths/stack in 500 response');
    assert.ok(!crashText.includes('dbo.Accounts'), 'Must not leak table names in 500 response');
    const crashJson = JSON.parse(crashText);
    assert.equal(crashJson.success, false);
    assert.equal(crashJson.error.code, 'INTERNAL_ERROR');

    // 6. SQLi payload in query params does not crash or bypass auth (rejected 401)
    const sqliRes = await fetch(
      `${baseUrl}/QuanLyThietBiCNTT/api/v1/itam/devices?code=${encodeURIComponent("' OR 1=1; DROP TABLE dbo.Devices;--")}`
    );
    assert.equal(sqliRes.status, 401);

    // 7. CSV Formula Injection sanitization check
    for (const payload of ['=CMD|\' /C calc\'!A0', '+2+3', '-2+3', '@SUM(1+1)', '\t=1+1', '\n=1+1']) {
      const sanitized = sanitizeCsvCell(payload);
      assert.ok(sanitized.startsWith("'"), `Payload "${payload}" must be neutralized with leading quote`);
    }
    const csvOut = toCsvString(['name'], [{ name: '=HYPERLINK("http://evil")' }], { delimiter: ';' });
    assert.ok(csvOut.startsWith('\uFEFF'), 'CSV output must include UTF-8 BOM');
    assert.ok(csvOut.includes("'=HYPERLINK"), 'CSV output must neutralize formula payloads');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    // Clean up temporary session row created by GET /core/auth/csrf
    if (env.DB_DATABASE.endsWith('_DEV')) {
      const pool = await getPool();
      await pool.request().query('DELETE FROM dbo.Sessions WHERE expire > GETDATE()');
    }
  }
});

test('T8.2 [OWASP A01/DB Least Privilege] Verify qltb_app database permissions on QuanLyThietBiCNTT_DEV (ONLY EXECUTE dbo + CRUD dbo.Sessions, NO db_owner/datareader/datawriter)', async () => {
  assert.ok(env.DB_DATABASE.endsWith('_DEV'), 'Must run only on _DEV database');
  const pool = await getPool();

  try {
    const permsRes = await pool.request().query(`
      SELECT
        perm.permission_name,
        perm.state_desc,
        perm.class_desc,
        COALESCE(OBJECT_NAME(perm.major_id), SCHEMA_NAME(perm.major_id), 'DATABASE') AS targetObj
      FROM sys.database_permissions perm
      JOIN sys.database_principals dp ON perm.grantee_principal_id = dp.principal_id
      WHERE dp.name = 'qltb_app'
      ORDER BY perm.permission_name, targetObj
    `);

    const rolesRes = await pool.request().query(`
      SELECT rp.name AS roleName
      FROM sys.database_role_members rm
      JOIN sys.database_principals dp ON rm.member_principal_id = dp.principal_id
      JOIN sys.database_principals rp ON rm.role_principal_id = rp.principal_id
      WHERE dp.name = 'qltb_app'
    `);

    assert.equal(
      rolesRes.recordset.length,
      0,
      `qltb_app must NOT belong to any fixed database role (found: ${JSON.stringify(rolesRes.recordset)})`
    );

    const perms = permsRes.recordset;
    const hasExecuteDbo = perms.some(
      (p) => p.permission_name === 'EXECUTE' && p.targetObj === 'dbo' && p.state_desc === 'GRANT'
    );
    assert.equal(hasExecuteDbo, true, 'qltb_app must have GRANT EXECUTE on schema dbo');

    const sessionsPerms = new Set(
      perms
        .filter((p) => p.targetObj === 'Sessions' && p.state_desc === 'GRANT')
        .map((p) => p.permission_name)
    );
    for (const needed of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
      assert.ok(sessionsPerms.has(needed), `qltb_app must have ${needed} on dbo.Sessions`);
    }

    const forbiddenTablePerms = perms.filter(
      (p) =>
        ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'ALTER', 'CONTROL', 'TAKE OWNERSHIP'].includes(
          p.permission_name
        ) && p.targetObj !== 'Sessions'
    );
    assert.deepEqual(
      forbiddenTablePerms,
      [],
      `qltb_app has forbidden direct table/DDL permission(s): ${JSON.stringify(forbiddenTablePerms)}`
    );
  } finally {
    await closePool();
  }
});
