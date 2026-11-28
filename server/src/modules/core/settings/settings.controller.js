/**
 * server/src/modules/core/settings/settings.controller.js
 * Thin HTTP Controllers for `/api/v1/core/settings` (Admin only).
 * Reference: docs/API-CONTRACTS.md Section 2.2.
 */

import apiResponse from '../../../shared/apiResponse.js';
import auditLogService from '../audit-logs/auditLog.service.js';
import { getAllSettings, updateSettingsBatch } from './settings.service.js';

export async function listSettings(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const appCode = req.validated?.query?.appCode || null;
  const settings = await getAllSettings(appCode, { pool: customPool });
  return apiResponse.success(res, settings, 'OK');
}

export async function saveSettings(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { settings } = req.validated.body;

  const updated = await updateSettingsBatch(settings, req.user?.id ?? null, {
    pool: customPool
  });

  await auditLogService.log(
    {
      appCode: 'core',
      action: 'UPDATE_SETTINGS',
      entityType: 'SystemSettings',
      entityId: settings.map((s) => s.key).slice(0, 3).join(','),
      summary: `Cập nhật ${settings.length} khóa cấu hình hệ thống`,
      payload: { updatedKeys: settings.map((s) => ({ key: s.key, value: s.value })) },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    updated,
    'Lưu cấu hình hệ thống thành công và đã làm mới bộ nhớ đệm.'
  );
}

export default {
  listSettings,
  saveSettings
};
