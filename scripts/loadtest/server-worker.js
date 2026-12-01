#!/usr/bin/env node
/**
 * scripts/loadtest/server-worker.js
 * Isolated Express 5 API Server worker process for Phase 8 Task T8.1 Load Testing.
 * Runs in a dedicated child process so Node.js server CPU utilization (`process.cpuUsage()`)
 * and heap memory can be measured accurately without load-generator overhead.
 *
 * Strictly DEV-only (`*_DEV` guard enforced before startup).
 */

import crypto from 'node:crypto';
import http from 'node:http';
import os from 'node:os';
import { createApp } from '../../server/src/app.js';
import { closePool, getPool, sql } from '../../server/src/config/db.js';
import env from '../../server/src/config/env.js';
import { hashPassword } from '../../server/src/shared/passwordHash.js';

if (!env.DB_DATABASE.endsWith('_DEV')) {
  console.error(
    `[ABORT] scripts/loadtest/server-worker.js only runs against *_DEV database. Current: ${env.DB_DATABASE}`
  );
  process.exit(1);
}

let server = null;
let createdSessionIds = [];
let tempAccountId = null;

async function start() {
  const pool = await getPool();
  // Warm up SQL Server TDS Connection Pool
  await Promise.all(
    Array.from({ length: Math.min(25, env.DB_POOL_MAX) }, () =>
      pool.request().query('SELECT 1 AS ok')
    )
  );

  // Create a temporary DEV-only load-test admin account with mustChangePassword = 0
  const tempUsername = `t81_loadtest_${Date.now()}`;
  const randomSecret = crypto.randomBytes(18).toString('base64url');
  const tempHash = await hashPassword(randomSecret);
  const accRes = await pool
    .request()
    .input('pUsername', sql.VarChar(50), tempUsername)
    .input('pPasswordHash', sql.VarChar(255), tempHash)
    .input('pFullName', sql.NVarChar(150), 'Load Test Runner (Temp)')
    .input('pRole', sql.VarChar(20), 'admin')
    .input('pUserId', sql.Int, null)
    .input('pMustChangePassword', sql.Bit, 0)
    .execute('dbo.sp_Accounts_Create');
  tempAccountId = accRes.recordset[0].id;

  const app = createApp({
    enableRateLimit: false,
    enableRequestLog: false
  });

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  process.on('message', async (msg) => {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'cpu-snapshot') {
      const cpu = process.cpuUsage();
      const mem = process.memoryUsage();
      process.send?.({
        type: 'cpu-snapshot-reply',
        id: msg.id,
        cpu,
        rssMb: Number((mem.rss / (1024 * 1024)).toFixed(2)),
        heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(2)),
        cpuCores: os.cpus().length
      });
      return;
    }

    if (msg.type === 'elevate-session') {
      try {
        const sid = String(msg.sid || '').trim();
        if (!sid) {
          throw new Error('Missing sid');
        }
        const activePool = await getPool();
        const sessRes = await activePool
          .request()
          .input('sid', sql.VarChar(255), sid)
          .query('SELECT sess FROM dbo.Sessions WHERE sid = @sid');

        if (!sessRes.recordset.length) {
          throw new Error(`Session ${sid} not found in dbo.Sessions`);
        }

        const parsed = JSON.parse(sessRes.recordset[0].sess);
        parsed.user = {
          id: tempAccountId,
          username: tempUsername,
          fullName: 'Load Test Runner (Temp)',
          role: 'admin',
          deptId: null,
          deptName: 'Phòng Công Nghệ Thông Tin',
          userId: null,
          isLocked: false,
          mustChangePassword: false,
          apps: ['itam']
        };

        await activePool
          .request()
          .input('sid', sql.VarChar(255), sid)
          .input('sess', sql.NVarChar(sql.MAX), JSON.stringify(parsed))
          .query('UPDATE dbo.Sessions SET sess = @sess WHERE sid = @sid');

        createdSessionIds.push(sid);
        process.send?.({ type: 'elevate-session-reply', id: msg.id, ok: true });
      } catch (err) {
        process.send?.({
          type: 'elevate-session-reply',
          id: msg.id,
          ok: false,
          error: err.message
        });
      }
      return;
    }

    if (msg.type === 'shutdown') {
      try {
        const activePool = await getPool();
        for (const sid of createdSessionIds) {
          await activePool
            .request()
            .input('sid', sql.VarChar(255), sid)
            .query('DELETE FROM dbo.Sessions WHERE sid = @sid');
        }
        createdSessionIds = [];
        if (tempAccountId !== null) {
          await activePool
            .request()
            .input('id', sql.Int, tempAccountId)
            .query('DELETE FROM dbo.Accounts WHERE id = @id');
          tempAccountId = null;
        }
      } catch {
        // Ignore cleanup errors during shutdown
      }

      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      await closePool();
      process.send?.({ type: 'shutdown-complete' });
      process.exit(0);
    }
  });

  process.send?.({
    type: 'ready',
    port,
    pid: process.pid,
    cpuCores: os.cpus().length,
    dbDatabase: env.DB_DATABASE,
    poolMin: env.DB_POOL_MIN,
    poolMax: env.DB_POOL_MAX
  });
}

start().catch(async (err) => {
  console.error('[server-worker] Fatal startup error:', err);
  await closePool().catch(() => {});
  process.exit(1);
});
