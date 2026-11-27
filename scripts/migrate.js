#!/usr/bin/env node
/**
 * scripts/migrate.js — SQL Server 2019 Migration & Stored Procedure Runner
 * Reference: docs/ARCHITECTURE.md (4, 5, 5.1) & docs/DATA-SCHEMA.md (2.1 #6)
 *
 * Features:
 *  - Hard guard: refuses any DB_DATABASE not ending with "_DEV" unless BOTH
 *    "--prod" and "--backup-confirmed" flags are explicitly provided.
 *  - Auto-bootstraps dbo.SchemaVersions (idempotent) before running V*.sql.
 *  - Executes db/sql/migrations/Vnnn__*.sql in order, inside a transaction per file,
 *    recording SHA-256 checksums and failing fast on any checksum mismatch.
 *  - Executes db/sql/procedures/*.sql in order, splitting batches on standalone GO lines.
 */

import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sql from 'mssql';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    prod: false,
    backupConfirmed: false,
    migrationsDir: path.join(ROOT_DIR, 'db', 'sql', 'migrations'),
    proceduresDir: path.join(ROOT_DIR, 'db', 'sql', 'procedures')
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--prod') {
      opts.prod = true;
    } else if (arg === '--backup-confirmed') {
      opts.backupConfirmed = true;
    } else if (arg === '--migrations-dir' && argv[i + 1]) {
      opts.migrationsDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--procedures-dir' && argv[i + 1]) {
      opts.proceduresDir = path.resolve(argv[i + 1]);
      i += 1;
    }
  }
  return opts;
}

function normalizeSqlContent(raw) {
  return raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

function sha256Hex(normalizedContent) {
  return crypto.createHash('sha256').update(normalizedContent, 'utf8').digest('hex');
}

/**
 * Splits a T-SQL script into executable batches on standalone GO lines.
 */
function splitSqlBatches(normalizedContent) {
  return normalizedContent
    .split(/^\s*GO\s*(?:--.*)?$/gim)
    .map((b) => b.trim())
    .filter((b) => b.length > 0);
}

function listSqlFiles(dirPath, filterRegex) {
  if (!fs.existsSync(dirPath)) return [];
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && filterRegex.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en'));
}

const BOOTSTRAP_SCHEMA_VERSIONS_SQL = `
IF OBJECT_ID(N'dbo.SchemaVersions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.SchemaVersions (
        id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_SchemaVersions PRIMARY KEY,
        scriptName VARCHAR(200) NOT NULL CONSTRAINT UQ_SchemaVersions_Script UNIQUE,
        checksum CHAR(64) NOT NULL,
        appliedAt DATETIME NOT NULL CONSTRAINT DF_SchemaVersions_AppliedAt DEFAULT (GETDATE()),
        appliedBy NVARCHAR(128) NOT NULL CONSTRAINT DF_SchemaVersions_AppliedBy DEFAULT (SUSER_SNAME())
    );
END
`;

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

  // Hard Guard: refuse non-_DEV targets unless --prod --backup-confirmed are BOTH passed
  if (!dbDatabase.endsWith('_DEV')) {
    if (!opts.prod || !opts.backupConfirmed) {
      console.error(
        `[GUARD BLOCKED] Refusing to run migrations against non-_DEV database "${dbDatabase}".\n` +
        '  Target database MUST end with "_DEV".\n' +
        '  For authorized Production cutover, pass BOTH flags: --prod --backup-confirmed'
      );
      process.exit(1);
    }
    console.warn(`[WARN] Production override confirmed (--prod --backup-confirmed) for database "${dbDatabase}".`);
  }

  const poolConfig = {
    user: dbUser,
    password: dbPassword,
    server: dbHost,
    port: Number.isNaN(dbPort) ? 1433 : dbPort,
    database: dbDatabase,
    options: {
      trustServerCertificate: true,
      enableArithAbort: true,
      encrypt: dbEncrypt
    },
    pool: {
      max: 5,
      min: 0,
      idleTimeoutMillis: 15000
    }
  };

  let pool;
  try {
    console.log(`[INFO] Connecting to database "${dbDatabase}"...`);
    pool = await new sql.ConnectionPool(poolConfig).connect();
    console.log(`[OK] Connected to "${dbDatabase}".`);

    // 1. Auto-bootstrap dbo.SchemaVersions before scanning V*.sql
    await pool.request().batch(BOOTSTRAP_SCHEMA_VERSIONS_SQL);
    console.log('[OK] Bootstrapped/verified dbo.SchemaVersions.');

    // 2. Load already-applied migrations
    const existingRes = await pool.request().query('SELECT scriptName, checksum FROM dbo.SchemaVersions');
    const appliedMap = new Map(
      existingRes.recordset.map((r) => [r.scriptName, String(r.checksum || '').trim().toLowerCase()])
    );

    // 3. Process migrations Vnnn__*.sql
    const migrationFiles = listSqlFiles(opts.migrationsDir, /^V\d+__.*\.sql$/i);
    let appliedCount = 0;
    let skippedCount = 0;

    if (migrationFiles.length === 0) {
      console.log(`[INFO] No migration files found in ${path.relative(ROOT_DIR, opts.migrationsDir)}.`);
    } else {
      for (const fileName of migrationFiles) {
        const fullPath = path.join(opts.migrationsDir, fileName);
        const normalized = normalizeSqlContent(fs.readFileSync(fullPath, 'utf8'));
        const checksum = sha256Hex(normalized);

        if (appliedMap.has(fileName)) {
          const recorded = appliedMap.get(fileName);
          if (recorded !== checksum) {
            throw new Error(
              `CHECKSUM MISMATCH for migration "${fileName}": ` +
              `recorded=${recorded}, current=${checksum}. ` +
              'Applied migration files are immutable; create a new V(n+1)__*.sql file instead.'
            );
          }
          console.log(`[SKIP] ${fileName} (checksum verified)`);
          skippedCount += 1;
          continue;
        }

        const batches = splitSqlBatches(normalized);
        console.log(`[APPLY] ${fileName} (${batches.length} batch(es))...`);
        const tx = new sql.Transaction(pool);
        await tx.begin();
        try {
          for (let idx = 0; idx < batches.length; idx += 1) {
            await new sql.Request(tx).batch(batches[idx]);
          }
          await new sql.Request(tx)
            .input('scriptName', sql.VarChar(200), fileName)
            .input('checksum', sql.Char(64), checksum)
            .query('INSERT INTO dbo.SchemaVersions (scriptName, checksum) VALUES (@scriptName, @checksum)');
          await tx.commit();
          appliedMap.set(fileName, checksum);
          appliedCount += 1;
          console.log(`[DONE] ${fileName}`);
        } catch (err) {
          try {
            await tx.rollback();
          } catch {
            // ignore secondary rollback error when XACT_ABORT already aborted transaction
          }
          throw new Error(`Migration "${fileName}" failed and was rolled back: ${err.message}`);
        }
      }
    }

    // 4. Process procedures/*.sql (CREATE OR ALTER, split by GO)
    const procFiles = listSqlFiles(opts.proceduresDir, /\.sql$/i);
    let procCount = 0;

    if (procFiles.length === 0) {
      console.log(`[INFO] No procedure files found in ${path.relative(ROOT_DIR, opts.proceduresDir)}.`);
    } else {
      for (const fileName of procFiles) {
        const fullPath = path.join(opts.proceduresDir, fileName);
        const normalized = normalizeSqlContent(fs.readFileSync(fullPath, 'utf8'));
        const batches = splitSqlBatches(normalized);
        console.log(`[PROC] ${fileName} (${batches.length} batch(es))...`);
        for (let idx = 0; idx < batches.length; idx += 1) {
          await pool.request().batch(batches[idx]);
        }
        procCount += 1;
      }
    }

    console.log(
      `[SUCCESS] Migration run completed on "${dbDatabase}". ` +
      `Migrations applied: ${appliedCount}, skipped: ${skippedCount}, procedure files executed: ${procCount}.`
    );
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
