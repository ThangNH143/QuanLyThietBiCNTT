#!/usr/bin/env node
/**
 * scripts/seed-admin.js — Idempotent initial Admin account seeder (Task T1.2)
 * - Creates the initial admin account with mustChangePassword = 1.
 * - Prints the generated temporary password ONCE to stdout.
 * - Re-running when the account already exists exits cleanly without overwriting.
 * - Guard: refuses non-_DEV DB unless --prod is explicitly passed.
 */

import 'dotenv/config';
import sql from 'mssql';
import { generateTemporaryPassword, hashPassword } from '../server/src/shared/passwordHash.js';

function parseArgs(argv) {
  const opts = {
    username: 'admin',
    fullName: 'Quản trị Hệ thống',
    prod: false
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--prod') {
      opts.prod = true;
    } else if (arg === '--username' && argv[i + 1]) {
      opts.username = argv[i + 1].trim();
      i += 1;
    } else if (arg === '--fullname' && argv[i + 1]) {
      opts.fullName = argv[i + 1].trim();
      i += 1;
    }
  }
  return opts;
}

async function run() {
  const opts = parseArgs(process.argv.slice(2));

  const dbHost = (process.env.DB_HOST || process.env.DB_SERVER || '').trim();
  const dbPort = parseInt((process.env.DB_PORT || '1433').trim(), 10);
  const dbDatabase = (process.env.DB_DATABASE || '').trim();
  const dbUser = (process.env.DB_USER || '').trim();
  const dbPassword = process.env.DB_PASSWORD || '';
  const dbEncrypt = (process.env.DB_ENCRYPT || 'false').trim().toLowerCase() === 'true';

  if (!dbHost || !dbDatabase || !dbUser || !dbPassword) {
    console.error('[ERROR] Missing required DB environment variables (DB_HOST, DB_DATABASE, DB_USER, DB_PASSWORD).');
    process.exit(1);
  }

  if (!dbDatabase.endsWith('_DEV') && !opts.prod) {
    console.error(
      `[GUARD BLOCKED] Refusing to seed admin on non-_DEV database "${dbDatabase}". Pass --prod to confirm.`
    );
    process.exit(1);
  }

  let pool;
  try {
    pool = await new sql.ConnectionPool({
      user: dbUser,
      password: dbPassword,
      server: dbHost,
      port: Number.isNaN(dbPort) ? 1433 : dbPort,
      database: dbDatabase,
      options: {
        trustServerCertificate: true,
        enableArithAbort: true,
        encrypt: dbEncrypt
      }
    }).connect();

    const existing = await pool
      .request()
      .input('username', sql.VarChar(50), opts.username)
      .query('SELECT id, username, role, mustChangePassword FROM dbo.Accounts WHERE username = @username');

    if (existing.recordset.length > 0) {
      const acc = existing.recordset[0];
      console.log(
        `[SKIP] Account "${acc.username}" already exists on "${dbDatabase}" (id=${acc.id}, role=${acc.role}). No changes made.`
      );
      return;
    }

    const tempSecret = generateTemporaryPassword(14);
    const hashed = await hashPassword(tempSecret);

    const inserted = await pool
      .request()
      .input('username', sql.VarChar(50), opts.username)
      .input('passwordHash', sql.VarChar(255), hashed)
      .input('fullName', sql.NVarChar(150), opts.fullName)
      .query(`
        INSERT INTO dbo.Accounts (username, passwordHash, fullName, role, mustChangePassword, isLocked, failedLoginAttempts)
        OUTPUT INSERTED.id, INSERTED.username, INSERTED.role, INSERTED.mustChangePassword
        VALUES (@username, @passwordHash, @fullName, 'admin', 1, 0, 0);
      `);

    const created = inserted.recordset[0];
    console.log(`[CREATED] Initial admin account created on "${dbDatabase}":`);
    console.log(`  id                 : ${created.id}`);
    console.log(`  username           : ${created.username}`);
    console.log(`  role               : ${created.role}`);
    console.log(`  mustChangePassword : ${created.mustChangePassword ? 1 : 0}`);
    console.log(`  temporaryPassword  : ${tempSecret}`);
    console.log('  [NOTICE] Save this temporary password now; it is displayed ONCE and must be changed on first login.');
  } finally {
    if (pool) {
      await pool.close();
    }
  }
}

run().catch((err) => {
  console.error(`[FAIL] ${err.message}`);
  process.exit(1);
});
