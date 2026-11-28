/**
 * server/tests/shared/sessionStore.test.js
 * Task T2.2 Acceptance Tests:
 * 1. Touch Throttling (5 minutes): 20 consecutive touch() calls within 5 minutes trigger <= 1 UPDATE query;
 *    advancing clock past 5 minutes triggers a second UPDATE.
 * 2. Zero RAM session payload cache: deleting or modifying the session in DB takes effect IMMEDIATELY
 *    on the next get(sid) call (returns null -> 401 on protected endpoint).
 * 3. Zero DDL at runtime: MSSQLStore never executes CREATE TABLE.
 * 4. Cookie SSO configuration (`bv_lk.sid`, HttpOnly, SameSite=Lax, saveUninitialized=false).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { MSSQLStore, DEFAULT_TOUCH_THROTTLE_MS } from '../../src/shared/sessionStore.js';
import { buildSessionOptions } from '../../src/config/session.js';
import { poolPromise, closePool } from '../../src/config/db.js';

function createInMemoryMockPool(nowFn = () => Date.now()) {
  /** @type {Map<string, { sess: string, expire: Date }>} */
  const rows = new Map();
  const counters = {
    select: 0,
    merge: 0,
    update: 0,
    delete: 0,
    ddl: 0
  };

  const mockPool = {
    request() {
      /** @type {Record<string, any>} */
      const inputs = {};
      return {
        input(name, _type, value) {
          inputs[name] = value;
          return this;
        },
        async query(sqlText) {
          const upper = sqlText.toUpperCase();
          if (upper.includes('CREATE TABLE') || upper.includes('ALTER TABLE')) {
            counters.ddl += 1;
          }

          if (upper.includes('SELECT SESS FROM')) {
            counters.select += 1;
            const entry = rows.get(inputs.sid);
            if (!entry || entry.expire.getTime() <= nowFn()) {
              return { recordset: [] };
            }
            return { recordset: [{ sess: entry.sess }] };
          }

          if (upper.includes('MERGE')) {
            counters.merge += 1;
            rows.set(inputs.sid, {
              sess: inputs.sess,
              expire: inputs.expire
            });
            return { rowsAffected: [1] };
          }

          if (upper.includes('UPDATE')) {
            counters.update += 1;
            const entry = rows.get(inputs.sid);
            if (entry) {
              entry.expire = inputs.expire;
            }
            return { rowsAffected: [entry ? 1 : 0] };
          }

          if (upper.includes('DELETE FROM')) {
            counters.delete += 1;
            if (inputs.sid) {
              rows.delete(inputs.sid);
            }
            return { rowsAffected: [1] };
          }

          return { recordset: [], rowsAffected: [0] };
        }
      };
    }
  };

  return {
    poolPromise: Promise.resolve(mockPool),
    rows,
    counters
  };
}

test('T2.2 - MSSQLStore performs 0 DDL statements and throttles 20 consecutive touch() calls within 5 minutes to <= 1 UPDATE', async () => {
  let currentTime = Date.now();
  const { poolPromise: mockPool, counters } = createInMemoryMockPool(() => currentTime);

  const store = new MSSQLStore({
    pool: mockPool,
    touchThrottleMs: DEFAULT_TOUCH_THROTTLE_MS,
    nowFn: () => currentTime
  });

  const sid = 'sess_throttle_20_reqs';
  const sessionPayload = {
    cookie: { maxAge: 8 * 3600 * 1000 },
    user: { id: 1, username: 'admin', role: 'admin' }
  };

  // Initial session save
  await store.set(sid, sessionPayload);
  assert.equal(counters.merge, 1);
  assert.equal(counters.ddl, 0, 'MSSQLStore must never execute CREATE TABLE DDL');

  // 20 rapid requests within 5 minutes (each advancing clock by 10 seconds = 200s < 300s)
  for (let i = 0; i < 20; i += 1) {
    currentTime += 10 * 1000;
    const loaded = await store.get(sid);
    assert.equal(loaded.user.username, 'admin');
    await store.touch(sid, sessionPayload);
  }

  assert.equal(
    counters.update,
    0,
    `Expected 0 UPDATE queries during 20 requests within 5 minutes of set(), got ${counters.update}`
  );

  // Advance clock beyond 5 minutes (+120s => total 320s > 300s) and touch 20 more times within the next 1 minute
  currentTime += 120 * 1000;
  for (let i = 0; i < 20; i += 1) {
    currentTime += 2 * 1000;
    await store.touch(sid, sessionPayload);
  }

  assert.equal(
    counters.update,
    1,
    `Expected exactly 1 UPDATE query after crossing the 5-minute threshold across 20 rapid requests, got ${counters.update}`
  );
});

test('T2.2 - MSSQLStore has zero RAM cache in get(sid): deleting session row in DB invalidates session immediately on next request', async () => {
  const { poolPromise: mockPool, rows } = createInMemoryMockPool();
  const store = new MSSQLStore({ pool: mockPool });

  const sid = 'sess_immediate_revoke';
  await store.set(sid, {
    cookie: { maxAge: 3600 * 1000 },
    user: { id: 2, username: 'tech01', role: 'technician' }
  });

  const beforeDelete = await store.get(sid);
  assert.equal(beforeDelete?.user?.username, 'tech01');

  // Simulate admin deleting the session directly in SQL Server dbo.Sessions
  rows.delete(sid);

  // Next get(sid) MUST return null immediately (no stale RAM cache!)
  const afterDelete = await store.get(sid);
  assert.equal(afterDelete, null);
});

test('T2.2 - Live QuanLyThietBiCNTT_DEV integration: set, 20 throttled touches, and immediate DB delete invalidation', async () => {
  let currentTime = Date.now();
  const store = new MSSQLStore({
    pool: poolPromise,
    nowFn: () => currentTime
  });

  const sid = `t22_live_sid_${Date.now()}`;
  const sessionObj = {
    cookie: { maxAge: 3600 * 1000 },
    user: { id: 1, username: 'admin', role: 'admin' }
  };

  try {
    await store.set(sid, sessionObj);

    const loaded = await store.get(sid);
    assert.equal(loaded?.user?.username, 'admin');

    // Run 20 consecutive touches on live store within 5 minutes (all 20 must be throttled -> false)
    let dbUpdatesTriggered = 0;
    for (let i = 0; i < 20; i += 1) {
      currentTime += 5000;
      const didUpdate = await store.touch(sid, sessionObj);
      if (didUpdate) dbUpdatesTriggered += 1;
    }
    assert.equal(dbUpdatesTriggered, 0, 'All 20 touches within 5 minutes must be throttled (0 DB UPDATEs)');

    // Delete session directly in SQL Server dbo.Sessions
    const pool = await poolPromise;
    await pool.request().query(`DELETE FROM dbo.Sessions WHERE sid = '${sid}'`);

    // Immediate next get(sid) must return null
    const afterDbDelete = await store.get(sid);
    assert.equal(afterDbDelete, null, 'Session deleted in DB must immediately return null on next get()');
  } finally {
    await store.destroy(sid);
    await closePool();
  }
});

test('T2.2 - buildSessionOptions configures bv_lk.sid HttpOnly, SameSite=lax, saveUninitialized=false', () => {
  const opts = buildSessionOptions();
  assert.equal(opts.name, 'bv_lk.sid');
  assert.equal(opts.resave, false);
  assert.equal(opts.saveUninitialized, false);
  assert.equal(opts.rolling, false);
  assert.equal(opts.cookie.httpOnly, true);
  assert.equal(opts.cookie.sameSite, 'lax');
  assert.equal(opts.cookie.path, '/');
});
