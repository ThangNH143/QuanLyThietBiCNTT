/**
 * server/src/modules/core/settings/settings.service.js
 * Core Platform System Settings Service (`dbo.sp_SystemSettings_GetAll/Upsert`)
 * with lightweight in-memory cache that invalidates immediately upon save
 * (safe for PM2 single-process `fork` mode per ARCHITECTURE.md Section 4).
 */

import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';

/** @type {Map<string, { items: any[], cachedAt: number }>} */
const settingsCache = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000;

/**
 * Clears the in-memory settings cache immediately (called on every PUT /core/settings).
 */
export function clearSettingsCache() {
  settingsCache.clear();
}

/**
 * Exposes cache size for unit testing cache invalidation behavior.
 */
export function getSettingsCacheSize() {
  return settingsCache.size;
}

/**
 * Fetches settings via `dbo.sp_SystemSettings_GetAll(@pAppCode)`.
 * @param {string | null} [appCode=null]
 * @param {{ pool?: PromiseLike<any>, sql?: typeof defaultSql, bypassCache?: boolean }} [options={}]
 */
export async function getAllSettings(appCode = null, options = {}) {
  const normalizedAppCode = appCode && appCode !== 'all' ? String(appCode).trim().toLowerCase() : null;
  const cacheKey = normalizedAppCode || '__ALL__';

  if (!options.bypassCache && !options.pool) {
    const cached = settingsCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
      return cached.items;
    }
  }

  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pAppCode', sqlLib.VarChar(30), normalizedAppCode)
    .execute('dbo.sp_SystemSettings_GetAll');

  const items = (result?.recordset || []).map((row) => ({
    settingKey: row.settingKey,
    settingValue: row.settingValue ?? '',
    appCode: row.appCode || 'global',
    groupName: row.groupName || 'general',
    label: row.label || row.settingKey,
    description: row.description ?? null,
    valueType: row.valueType || 'string',
    updatedByAccountId: row.updatedByAccountId ?? null,
    updatedByUsername: row.updatedByUsername ?? null,
    updatedAt: row.updatedAt ?? null
  }));

  if (!options.pool) {
    settingsCache.set(cacheKey, { items, cachedAt: Date.now() });
  }

  return items;
}

/**
 * Batch-updates `dbo.SystemSettings` via `dbo.sp_SystemSettings_Upsert`
 * and clears the in-memory cache immediately after saving.
 *
 * @param {Array<{ key: string, value: string, appCode?: string }>} settings
 * @param {number | null} updatedByAccountId
 * @param {{ pool?: PromiseLike<any>, sql?: typeof defaultSql }} [options={}]
 */
export async function updateSettingsBatch(settings, updatedByAccountId = null, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  for (const item of settings) {
    await pool
      .request()
      .input('pSettingKey', sqlLib.VarChar(100), item.key)
      .input('pSettingValue', sqlLib.NVarChar(500), item.value)
      .input('pUpdatedByAccountId', sqlLib.Int, updatedByAccountId)
      .input('pAppCode', sqlLib.VarChar(30), item.appCode ?? null)
      .execute('dbo.sp_SystemSettings_Upsert');
  }

  clearSettingsCache();
  return getAllSettings(null, { ...options, bypassCache: true });
}

export default {
  clearSettingsCache,
  getSettingsCacheSize,
  getAllSettings,
  updateSettingsBatch
};
