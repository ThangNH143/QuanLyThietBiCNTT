/**
 * server/src/shared/sessionStore.js
 * MSSQLStore for express-session backed by dbo.Sessions (SQL Server 2019).
 * Reference: docs/ARCHITECTURE.md Section 2.2 & 2.3, docs/AS-IS-BASELINE.md G13.
 *
 * Key guarantees:
 *  1. ZERO DDL at runtime (no CREATE TABLE; dbo.Sessions is created in V001 so qltb_app needs no DDL rights).
 *  2. NO RAM caching of session payload in get(sid): every get(sid) reads directly from SQL Server
 *     so account lock / role change / session revocation takes effect IMMEDIATELY on the next request.
 *  3. Touch Throttling (default 5 minutes = 300,000 ms): tracks only the last UPDATE timestamp per sid
 *     so rapid consecutive requests do not flood SQL Server with UPDATE dbo.Sessions statements.
 */

import { Store } from 'express-session';
import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../config/db.js';

export const DEFAULT_TOUCH_THROTTLE_MS = 5 * 60 * 1000; // 5 minutes
const DEFAULT_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

export class MSSQLStore extends Store {
  /**
   * @param {object} [options={}]
   * @param {PromiseLike<any>} [options.pool] - Custom poolPromise for testing or dependency injection
   * @param {typeof defaultSql} [options.sql] - Custom mssql instance
   * @param {string} [options.tableName='dbo.Sessions'] - Qualified session table name
   * @param {number} [options.touchThrottleMs=DEFAULT_TOUCH_THROTTLE_MS] - Minimum interval between touch UPDATEs
   * @param {() => number} [options.nowFn=Date.now] - Clock function for deterministic testing
   */
  constructor(options = {}) {
    super();
    this.pool = options.pool || defaultPoolPromise;
    this.sql = options.sql || defaultSql;
    this.tableName = options.tableName || 'dbo.Sessions';
    this.touchThrottleMs =
      typeof options.touchThrottleMs === 'number'
        ? options.touchThrottleMs
        : DEFAULT_TOUCH_THROTTLE_MS;
    this.nowFn = options.nowFn || (() => Date.now());

    /**
     * Stores ONLY the timestamp (ms) of the last DB write/touch per sid for Touch Throttling.
     * NEVER stores session data in RAM.
     * @type {Map<string, number>}
     */
    this.lastTouchedAt = new Map();
  }

  /**
   * Computes the TTL in seconds from a session object's cookie configuration.
   * @param {any} session
   * @returns {number}
   */
  computeTtlSeconds(session) {
    const now = this.nowFn();
    if (session?.cookie?.expires) {
      const exp = new Date(session.cookie.expires);
      if (!Number.isNaN(exp.getTime())) {
        const diffSec = Math.ceil((exp.getTime() - now) / 1000);
        return Math.max(1, diffSec);
      }
    }
    const maxAgeMs =
      typeof session?.cookie?.maxAge === 'number' && session.cookie.maxAge > 0
        ? session.cookie.maxAge
        : DEFAULT_TTL_MS;
    return Math.max(1, Math.ceil(maxAgeMs / 1000));
  }

  /**
   * Computes the expiration Date from a session object's cookie configuration.
   * @param {any} session
   * @returns {Date}
   */
  computeExpireDate(session) {
    const now = this.nowFn();
    return new Date(now + this.computeTtlSeconds(session) * 1000);
  }

  /**
   * Fetches a session by sid directly from dbo.Sessions (zero RAM payload cache).
   * @param {string} sid
   * @param {(err?: any, session?: any) => void} [callback]
   */
  async get(sid, callback = () => {}) {
    try {
      const pool = await this.pool;
      const result = await pool
        .request()
        .input('sid', this.sql.VarChar(255), sid)
        .query(`SELECT sess FROM ${this.tableName} WHERE sid = @sid AND expire > GETDATE()`);

      if (!result.recordset || result.recordset.length === 0) {
        this.lastTouchedAt.delete(sid);
        callback(null, null);
        return null;
      }

      const sessionData = JSON.parse(result.recordset[0].sess);
      callback(null, sessionData);
      return sessionData;
    } catch (err) {
      callback(err);
      throw err;
    }
  }

  /**
   * Upserts a session row into dbo.Sessions and records the touch timestamp.
   * @param {string} sid
   * @param {any} session
   * @param {(err?: any) => void} [callback]
   */
  async set(sid, session, callback = () => {}) {
    try {
      const pool = await this.pool;
      const sessString = JSON.stringify(session);
      const expireDate = this.computeExpireDate(session);
      const ttlSeconds = this.computeTtlSeconds(session);

      await pool
        .request()
        .input('sid', this.sql.VarChar(255), sid)
        .input('sess', this.sql.NVarChar(this.sql.MAX), sessString)
        .input('expire', this.sql.DateTime, expireDate)
        .input('ttlSeconds', this.sql.Int, ttlSeconds)
        .query(`
          MERGE ${this.tableName} AS Target
          USING (VALUES (@sid)) AS Source (sid)
          ON (Target.sid = Source.sid)
          WHEN MATCHED THEN
            UPDATE SET Target.sess = @sess, Target.expire = DATEADD(SECOND, @ttlSeconds, GETDATE())
          WHEN NOT MATCHED THEN
            INSERT (sid, sess, expire) VALUES (@sid, @sess, DATEADD(SECOND, @ttlSeconds, GETDATE()));
        `);

      this.lastTouchedAt.set(sid, this.nowFn());
      callback(null);
    } catch (err) {
      callback(err);
      throw err;
    }
  }

  /**
   * Deletes a session from dbo.Sessions immediately.
   * @param {string} sid
   * @param {(err?: any) => void} [callback]
   */
  async destroy(sid, callback = () => {}) {
    try {
      this.lastTouchedAt.delete(sid);
      const pool = await this.pool;
      await pool
        .request()
        .input('sid', this.sql.VarChar(255), sid)
        .query(`DELETE FROM ${this.tableName} WHERE sid = @sid`);
      callback(null);
    } catch (err) {
      callback(err);
      throw err;
    }
  }

  /**
   * Updates session expiration in dbo.Sessions with 5-minute Touch Throttling.
   * If the session was already written or touched within `touchThrottleMs`, skips the DB UPDATE.
   *
   * @param {string} sid
   * @param {any} session
   * @param {(err?: any) => void} [callback]
   */
  async touch(sid, session, callback = () => {}) {
    try {
      const now = this.nowFn();
      const lastTouch = this.lastTouchedAt.get(sid);

      if (typeof lastTouch === 'number' && now - lastTouch < this.touchThrottleMs) {
        callback(null);
        return false;
      }

      const pool = await this.pool;
      const expireDate = this.computeExpireDate(session);
      const ttlSeconds = this.computeTtlSeconds(session);

      await pool
        .request()
        .input('sid', this.sql.VarChar(255), sid)
        .input('expire', this.sql.DateTime, expireDate)
        .input('ttlSeconds', this.sql.Int, ttlSeconds)
        .query(`UPDATE ${this.tableName} SET expire = DATEADD(SECOND, @ttlSeconds, GETDATE()) WHERE sid = @sid`);

      this.lastTouchedAt.set(sid, now);
      callback(null);
      return true;
    } catch (err) {
      callback(err);
      throw err;
    }
  }

  /**
   * Deletes all expired sessions from dbo.Sessions.
   * Used by the periodic cleanup task in server/src/server.js.
   * @returns {Promise<number>} Number of expired session rows deleted
   */
  async pruneExpiredSessions() {
    const pool = await this.pool;
    const result = await pool
      .request()
      .query(`DELETE FROM ${this.tableName} WHERE expire <= GETDATE()`);

    const now = this.nowFn();
    for (const [sid, ts] of this.lastTouchedAt.entries()) {
      if (now - ts > DEFAULT_TTL_MS) {
        this.lastTouchedAt.delete(sid);
      }
    }

    return Array.isArray(result.rowsAffected) ? result.rowsAffected[0] || 0 : 0;
  }
}

export default MSSQLStore;
