/**
 * server/src/config/db.js
 * Microsoft SQL Server 2019 TDS Connection Pool (min 5, max 50, 30s timeouts).
 * Reference: docs/ARCHITECTURE.md Section 2.3 & Section 5.1.
 */

import sql from 'mssql';
import env from './env.js';

/**
 * Builds an mssql ConnectionPool configuration object from validated env settings.
 * @param {typeof env} [customEnv=env]
 */
export function buildDbConfig(customEnv = env) {
  return {
    user: customEnv.DB_USER,
    password: customEnv.DB_PASSWORD,
    server: customEnv.DB_HOST,
    port: customEnv.DB_PORT,
    database: customEnv.DB_DATABASE,
    pool: {
      min: customEnv.DB_POOL_MIN,
      max: customEnv.DB_POOL_MAX,
      idleTimeoutMillis: 30000,
      acquireTimeoutMillis: 30000
    },
    options: {
      encrypt: customEnv.DB_ENCRYPT,
      trustServerCertificate: true,
      enableArithAbort: true
    }
  };
}

export const dbConfig = buildDbConfig(env);

/** @type {Promise<sql.ConnectionPool> | null} */
let activePoolPromise = null;

/** @type {sql.ConnectionPool | null} */
let activePoolInstance = null;

/**
 * Lazily initializes and returns the shared SQL Server ConnectionPool.
 * Lazy connection prevents unit tests that do not hit the database from opening
 * background sockets that keep the Node event loop alive.
 *
 * @returns {Promise<sql.ConnectionPool>}
 */
export async function getPool() {
  if (activePoolInstance && activePoolInstance.connected) {
    return activePoolInstance;
  }

  if (!activePoolPromise) {
    const pool = new sql.ConnectionPool(dbConfig);
    pool.on('error', (err) => {
      console.error('[SQL Pool Error]', err.message);
    });

    activePoolPromise = pool
      .connect()
      .then((connectedPool) => {
        activePoolInstance = connectedPool;
        return connectedPool;
      })
      .catch((err) => {
        activePoolPromise = null;
        activePoolInstance = null;
        throw err;
      });
  }

  return activePoolPromise;
}

/**
 * Thenable proxy compatible with `const pool = await poolPromise;`
 * while still connecting lazily on first await.
 * @type {PromiseLike<sql.ConnectionPool>}
 */
export const poolPromise = {
  then(onFulfilled, onRejected) {
    return getPool().then(onFulfilled, onRejected);
  },
  catch(onRejected) {
    return getPool().catch(onRejected);
  },
  finally(onFinally) {
    return getPool().finally(onFinally);
  }
};

/**
 * Gracefully closes the active SQL Server ConnectionPool if open.
 * Called during 15s Graceful Shutdown in server/src/server.js.
 * @returns {Promise<void>}
 */
export async function closePool() {
  const pending = activePoolPromise;
  activePoolPromise = null;
  activePoolInstance = null;

  if (!pending) {
    return;
  }

  try {
    const pool = await pending;
    if (pool && pool.connected) {
      await pool.close();
    }
  } catch {
    // Ignore connection errors when shutting down
  }
}

export { sql };
export default { sql, dbConfig, getPool, poolPromise, closePool, buildDbConfig };
