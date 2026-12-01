/**
 * server/src/modules/itam/devices/devices.controller.js
 * Thin HTTP Controllers for `/api/v1/itam/devices/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.3.
 */

import apiResponse from '../../../shared/apiResponse.js';
import { sendCsvResponse } from '../../../shared/csv.js';
import auditLogService from '../../core/audit-logs/auditLog.service.js';
import {
  BULK_IMPORT_COLUMNS,
  BULK_IMPORT_SAMPLE_ROWS,
  commitDevicesCsvImport,
  deleteDevice,
  getDeviceById,
  getDeviceProfile360,
  getDevicesDropdown,
  getDevicesPaged,
  previewDevicesCsvImport,
  saveDeviceWithQuickConfig,
  toggleDeviceInactive
} from './devices.service.js';

export async function listDevices(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getDevicesPaged(query, { pool: customPool });
  return apiResponse.paginated(res, items, pagination, query);
}

export async function dropdownDevices(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const items = await getDevicesDropdown(query, { pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export async function getDeviceDetail(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const item = await getDeviceById(id, { pool: customPool });
  return apiResponse.success(res, item, 'OK');
}

export async function getDeviceProfile360Handler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const profile = await getDeviceProfile360(id, { pool: customPool });
  return apiResponse.success(res, profile, 'OK');
}

export async function createDeviceHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const body = req.validated.body;
  const saved = await saveDeviceWithQuickConfig(null, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'CREATE_DEVICE_QUICK_CONFIG',
      entityType: 'Devices',
      entityId: saved?.id,
      summary: `Tạo thiết bị "${saved?.code} - ${saved?.name}" (sinh ${saved?.createdUnitsCount || 0} linh kiện)`,
      payload: {
        id: saved?.id,
        code: saved?.code,
        name: saved?.name,
        deviceTypeId: saved?.deviceTypeId,
        deptId: saved?.currentDeptId,
        createdUnitsCount: saved?.createdUnitsCount
      },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, saved, 'Tạo thiết bị thành công.', null, 201);
}

export async function updateDeviceHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const body = req.validated.body;
  const saved = await saveDeviceWithQuickConfig(id, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'UPDATE_DEVICE_QUICK_CONFIG',
      entityType: 'Devices',
      entityId: saved?.id ?? id,
      summary: `Cập nhật thiết bị "${saved?.code} - ${saved?.name}" (bổ sung ${saved?.createdUnitsCount || 0} linh kiện)`,
      payload: {
        id: saved?.id ?? id,
        code: saved?.code,
        name: saved?.name,
        deviceTypeId: saved?.deviceTypeId,
        deptId: saved?.currentDeptId,
        createdUnitsCount: saved?.createdUnitsCount,
        warningsCount: saved?.warnings?.length || 0
      },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, saved, 'Cập nhật thiết bị thành công.');
}

export async function toggleDeviceHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const body = req.validated?.body || {};
  const updated = await toggleDeviceInactive(id, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'TOGGLE_DEVICE_STATUS',
      entityType: 'Devices',
      entityId: updated?.id ?? id,
      summary: `${updated?.isInactive ? 'Tạm ngưng' : 'Kích hoạt lại'} thiết bị "${updated?.code}"`,
      payload: { isInactive: updated?.isInactive },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    updated,
    updated?.isInactive ? 'Đã tạm ngưng thiết bị.' : 'Đã kích hoạt lại thiết bị.'
  );
}

export async function deleteDeviceHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  await deleteDevice(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'DELETE_DEVICE',
      entityType: 'Devices',
      entityId: id,
      summary: `Xóa thiết bị ID=${id}`,
      payload: { id },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, { id }, 'Đã xóa thiết bị thành công.');
}

export async function downloadImportTemplateHandler(req, res) {
  const delimiter = req.validated?.query?.delimiter;
  return sendCsvResponse(res, {
    filename: 'mau-nhap-thiet-bi-cntt.csv',
    columns: BULK_IMPORT_COLUMNS,
    rows: BULK_IMPORT_SAMPLE_ROWS,
    delimiter
  });
}

export async function previewImportHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { csvText } = req.validated.body;
  const preview = await previewDevicesCsvImport(csvText, { pool: customPool });
  return apiResponse.success(
    res,
    preview,
    `Đã kiểm tra ${preview.totalRows} dòng (${preview.validCount} hợp lệ, ${preview.errorCount} lỗi).`
  );
}

export async function commitImportHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { rows } = req.validated.body;
  const idempotencyKey = req.get('Idempotency-Key') || req.headers['idempotency-key'];

  const committed = await commitDevicesCsvImport(rows, idempotencyKey, { pool: customPool });

  if (!committed.idempotentReplay) {
    await auditLogService.log(
      {
        appCode: 'itam',
        action: 'BULK_IMPORT_DEVICES',
        entityType: 'Devices',
        entityId: null,
        summary: `Nhập hàng loạt CSV ${committed.importedCount} thiết bị (tạo ${committed.totalCreatedHardwareUnits} linh kiện)`,
        payload: {
          importedCount: committed.importedCount,
          totalCreatedHardwareUnits: committed.totalCreatedHardwareUnits,
          codes: committed.importedDevices.slice(0, 20).map((d) => d.code)
        },
        req
      },
      { pool: customPool }
    );
  }

  return apiResponse.success(
    res,
    committed,
    committed.idempotentReplay
      ? `Yêu cầu nhập hàng loạt đã được xử lý trước đó (${committed.importedCount} thiết bị).`
      : `Đã nhập thành công ${committed.importedCount} thiết bị vào hệ thống.`,
    null,
    committed.idempotentReplay ? 200 : 201
  );
}

export default {
  listDevices,
  dropdownDevices,
  getDeviceDetail,
  getDeviceProfile360Handler,
  createDeviceHandler,
  updateDeviceHandler,
  toggleDeviceHandler,
  deleteDeviceHandler,
  downloadImportTemplateHandler,
  previewImportHandler,
  commitImportHandler
};
