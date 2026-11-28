/**
 * server/src/config/session.js
 * Express-session SSO cookie configuration (`bv_lk.sid`, HttpOnly, SameSite=Lax).
 * Reference: docs/ARCHITECTURE.md Section 2.2, 2.3, 5.1 & docs/PROJECT-RULES.md Section 4.3.
 */

import session from 'express-session';
import env from './env.js';
import MSSQLStore from '../shared/sessionStore.js';

export const sessionStore = new MSSQLStore();

/**
 * Builds express-session options from environment configuration.
 * @param {typeof env} [customEnv=env]
 * @param {session.Store} [customStore=sessionStore]
 * @returns {session.SessionOptions}
 */
export function buildSessionOptions(customEnv = env, customStore = sessionStore) {
  const maxAgeMs = customEnv.SESSION_TTL_HOURS * 60 * 60 * 1000;

  return {
    name: customEnv.SESSION_COOKIE_NAME,
    secret: customEnv.SESSION_SECRET,
    store: customStore,
    resave: false,
    saveUninitialized: false,
    rolling: false,
    proxy: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      path: customEnv.SESSION_COOKIE_PATH,
      secure: customEnv.COOKIE_SECURE,
      maxAge: maxAgeMs
    }
  };
}

export const sessionMiddleware = session(buildSessionOptions(env, sessionStore));
export default sessionMiddleware;
