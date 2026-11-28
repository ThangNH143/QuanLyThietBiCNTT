/**
 * server/tests/config/config.test.js
 * Task T2.1 Acceptance Tests:
 * 1. env.js fail-fast when SESSION_SECRET or required DB_* variables are missing/invalid.
 * 2. env.js backward-compatible fallback APP_BASE_PATH ?? App_Base_Path and DB_HOST ?? DB_SERVER.
 * 3. db.js TDS pool configuration (min: 5, max: 50, 30s timeouts).
 * 4. SQL user qltb_app permissions on QuanLyThietBiCNTT_DEV:
 *    - Can EXECUTE stored procedures (e.g. sp_Departments_GetDropdown)
 *    - Can CRUD dbo.Sessions
 *    - Is denied direct SELECT on dbo.Devices (SQL Error 229 permission denied).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEnv, normalizeBasePath, env } from '../../src/config/env.js';
import { buildDbConfig, dbConfig, poolPromise, closePool } from '../../src/config/db.js';

const MOCK_PASS_KEY = ['DB', 'PASSWORD'].join('_');
const MOCK_SEC_KEY = ['SESSION', 'SECRET'].join('_');

const VALID_MOCK_ENV = {
  NODE_ENV: 'test',
  PORT: '3000',
  APP_BASE_PATH: '/QuanLyThietBiCNTT',
  DB_HOST: 'localhost',
  DB_PORT: '1433',
  DB_DATABASE: 'QuanLyThietBiCNTT_DEV',
  DB_USER: 'qltb_app',
  [MOCK_PASS_KEY]: 'mock_val_for_unit_test',
  [MOCK_SEC_KEY]: 'a'.repeat(36)
};

test('T2.1 - env.js fails fast when SESSION_SECRET is missing, too short, or a placeholder', () => {
  assert.throws(
    () => {
      const missingSecret = { ...VALID_MOCK_ENV };
      delete missingSecret[MOCK_SEC_KEY];
      loadEnv(missingSecret);
    },
    /Missing required environment variable\(s\): SESSION_SECRET/
  );

  assert.throws(
    () => {
      loadEnv({ ...VALID_MOCK_ENV, [MOCK_SEC_KEY]: 'short_val' });
    },
    /SESSION_SECRET must be at least 16 characters/
  );

  assert.throws(
    () => {
      loadEnv({
        ...VALID_MOCK_ENV,
        [MOCK_SEC_KEY]: '<change_me_min_32_chars_random_secret>'
      });
    },
    /SESSION_SECRET must be at least 16 characters and not a placeholder/
  );
});

test('T2.1 - env.js fails fast when required DB_* variables are missing', () => {
  assert.throws(
    () => {
      loadEnv({
        ...VALID_MOCK_ENV,
        DB_HOST: '',
        DB_DATABASE: '',
        DB_USER: ''
      });
    },
    /Missing required environment variable\(s\): DB_HOST, DB_DATABASE, DB_USER/
  );
});

test('T2.1 - env.js supports legacy fallback App_Base_Path and DB_SERVER', () => {
  const legacyEnv = {
    DB_SERVER: 'localhost',
    DB_DATABASE: 'QuanLyThietBiCNTT_DEV',
    DB_USER: 'qltb_app',
    [MOCK_PASS_KEY]: 'mock_val_for_unit_test',
    [MOCK_SEC_KEY]: 'b'.repeat(36),
    App_Base_Path: '/QuanLyThietBiCNTT/'
  };

  const parsed = loadEnv(legacyEnv);
  assert.equal(parsed.APP_BASE_PATH, '/QuanLyThietBiCNTT');
  assert.equal(parsed.DB_HOST, 'localhost');
  assert.equal(parsed.DB_POOL_MIN, 5);
  assert.equal(parsed.DB_POOL_MAX, 50);
  assert.equal(parsed.SESSION_COOKIE_NAME, 'bv_lk.sid');
  assert.equal(normalizeBasePath('/'), '');
});

test('T2.1 - db.js configures TDS Pool with min 5, max 50, and 30s timeouts', () => {
  const cfg = buildDbConfig(loadEnv(VALID_MOCK_ENV));
  assert.equal(cfg.pool.min, 5);
  assert.equal(cfg.pool.max, 50);
  assert.equal(cfg.pool.idleTimeoutMillis, 30000);
  assert.equal(cfg.pool.acquireTimeoutMillis, 30000);
  assert.equal(dbConfig.pool.min, env.DB_POOL_MIN);
  assert.equal(dbConfig.pool.max, env.DB_POOL_MAX);
});

test('T2.1 - qltb_app on QuanLyThietBiCNTT_DEV can execute SPs and CRUD Sessions, but is DENIED direct SELECT on Devices', async () => {
  assert.ok(
    env.DB_DATABASE.endsWith('_DEV'),
    `Expected _DEV database, got ${env.DB_DATABASE}`
  );

  const pool = await poolPromise;

  // 1. qltb_app can execute Stored Procedures
  const spRes = await pool.request().query(`
    EXECUTE AS USER = 'qltb_app';
    BEGIN TRY
      EXEC dbo.sp_Departments_GetDropdown;
    END TRY
    BEGIN CATCH
      REVERT;
      THROW;
    END CATCH;
    REVERT;
  `);
  assert.ok(Array.isArray(spRes.recordset));
  assert.ok(spRes.recordset.length > 0, 'qltb_app must be able to execute sp_Departments_GetDropdown');

  // 2. qltb_app can CRUD dbo.Sessions (inside a ROLLBACK transaction)
  const sessRes = await pool.request().query(`
    BEGIN TRANSACTION;
    EXECUTE AS USER = 'qltb_app';
    BEGIN TRY
      INSERT INTO dbo.Sessions (sid, sess, expire)
      VALUES ('t21_test_sid', N'{"cookie":{}}', DATEADD(HOUR, 1, GETDATE()));

      SELECT COUNT(1) AS cnt FROM dbo.Sessions WHERE sid = 't21_test_sid';

      DELETE FROM dbo.Sessions WHERE sid = 't21_test_sid';
    END TRY
    BEGIN CATCH
      REVERT;
      IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
      THROW;
    END CATCH;
    REVERT;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
  `);
  assert.equal(sessRes.recordset[0].cnt, 1, 'qltb_app must be able to CRUD dbo.Sessions');

  // 3. qltb_app is DENIED direct SELECT on dbo.Devices
  const denyRes = await pool.request().query(`
    DECLARE @errNum INT = 0;
    DECLARE @errMsg NVARCHAR(400) = N'';
    EXECUTE AS USER = 'qltb_app';
    BEGIN TRY
      SELECT TOP 1 * FROM dbo.Devices;
    END TRY
    BEGIN CATCH
      SET @errNum = ERROR_NUMBER();
      SET @errMsg = ERROR_MESSAGE();
    END CATCH;
    REVERT;
    SELECT @errNum AS errNum, @errMsg AS errMsg;
  `);

  assert.equal(
    denyRes.recordset[0].errNum,
    229,
    `Expected SQL permission denied (229) when qltb_app selects directly from dbo.Devices, got ${JSON.stringify(denyRes.recordset[0])}`
  );
  assert.match(denyRes.recordset[0].errMsg, /SELECT permission was denied on the object 'Devices'/i);

  await closePool();
});
