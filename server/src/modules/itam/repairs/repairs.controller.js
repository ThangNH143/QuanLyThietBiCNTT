/**
 * server/src/modules/itam/repairs/repairs.controller.js
 * Thin HTTP Controllers for `/api/v1/itam/repairs/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.5.
 */

import apiResponse from '../../../shared/apiResponse.js';
import auditLogService from '../../core/audit-logs/auditLog.service.js';
import {
  createRepair,
  deleteRepair,
  generateRepairPdf,
  getAvailableDevicesForRepair,
  getHardwareUnitsForRepair,
  getRepairById,
  getRepairReportDetail,
  getRepairsPaged,
  getRepairTechnicians,
  getSurveyUsers,
  updateRepair,
  upsertRepairReportDetail
} from './repairs.service.js';

export async function listRepairs(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getRepairsPaged(query, { pool: customPool });
  return apiResponse.paginated(res, items, pagination, query);
}

export async function listAvailableDevicesHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const items = await getAvailableDevicesForRepair({ pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export async function listTechniciansHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const items = await getRepairTechnicians({ pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export async function listSurveyUsersHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const items = await getSurveyUsers(query, { pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export async function listDeviceHardwareUnitsForRepairHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { deviceId } = req.validated.params;
  const { repairId } = req.validated?.query || {};
  const items = await getHardwareUnitsForRepair(deviceId, repairId, { pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export async function getRepairDetailHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const item = await getRepairById(id, { pool: customPool });
  return apiResponse.success(res, item, 'OK');
}

export async function createRepairHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const body = req.validated.body;
  const created = await createRepair(body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'CREATE_REPAIR',
      entityType: 'Repairs',
      entityId: created.id,
      summary: `Tạo phiếu sửa chữa #${created.id} cho thiết bị "${created.deviceCode || created.deviceId}" (${created.hardwareUnitIds.length} linh kiện)`,
      payload: {
        id: created.id,
        deviceId: created.deviceId,
        hardwareUnitIds: created.hardwareUnitIds,
        status: created.status,
        brokenDate: created.brokenDate
      },
      req
    },
    { pool: customPool }
  );

  return apiResponse.created(res, created, 'Tạo phiếu sửa chữa thành công.');
}

export async function updateRepairHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const body = req.validated.body;
  const updated = await updateRepair(id, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: updated.detachedAndDeactivatedUnits
        ? 'COMPLETE_REPAIR_DETACH_UNITS'
        : 'UPDATE_REPAIR',
      entityType: 'Repairs',
      entityId: id,
      summary: updated.detachedAndDeactivatedUnits
        ? `Hoàn tất phiếu sửa chữa #${id} và tự động tháo + tạm ngưng ${updated.hardwareUnitIds.length} linh kiện hỏng`
        : `Cập nhật phiếu sửa chữa #${id} (trạng thái: ${updated.status})`,
      payload: {
        id,
        deviceId: updated.deviceId,
        hardwareUnitIds: updated.hardwareUnitIds,
        status: updated.status,
        detachAndDeactivateUnits: updated.detachedAndDeactivatedUnits
      },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    updated,
    updated.detachedAndDeactivatedUnits
      ? 'Đã hoàn tất phiếu sửa chữa, đồng thời tháo & tạm ngưng linh kiện hỏng.'
      : 'Cập nhật phiếu sửa chữa thành công.'
  );
}

export async function deleteRepairHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  await deleteRepair(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'DELETE_REPAIR',
      entityType: 'Repairs',
      entityId: id,
      summary: `Xóa phiếu sửa chữa #${id}`,
      payload: { id },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, { id }, 'Đã xóa phiếu sửa chữa.');
}

export async function getRepairReportDetailHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const detail = await getRepairReportDetail(id, { pool: customPool });
  return apiResponse.success(res, detail, 'OK');
}

export async function upsertRepairReportDetailHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const body = req.validated.body;
  const saved = await upsertRepairReportDetail(id, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'UPSERT_REPAIR_REPORT_DETAIL',
      entityType: 'RepairReportDetails',
      entityId: id,
      summary: `Cập nhật thông tin biểu mẫu sửa chữa cho phiếu #${id}`,
      payload: {
        repairId: id,
        repairMethod: saved.repairMethod,
        estimatedCost: saved.estimatedCost,
        repairResult: saved.repairResult,
        acceptanceResult: saved.acceptanceResult
      },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, saved, 'Lưu thông tin biểu mẫu sửa chữa thành công.');
}

export async function exportRepairRequestPdfHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const customRenderer = req.app?.locals?.pdfRenderer;
  const { id } = req.validated.params;

  const { pdfBuffer, filename } = await generateRepairPdf(id, 'request', {
    pool: customPool,
    pdfRenderer: customRenderer
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).send(pdfBuffer);
}

export async function exportRepairInspectionPdfHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const customRenderer = req.app?.locals?.pdfRenderer;
  const { id } = req.validated.params;

  const { pdfBuffer, filename } = await generateRepairPdf(id, 'inspection', {
    pool: customPool,
    pdfRenderer: customRenderer
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).send(pdfBuffer);
}

export default {
  listRepairs,
  listAvailableDevicesHandler,
  listTechniciansHandler,
  listSurveyUsersHandler,
  listDeviceHardwareUnitsForRepairHandler,
  getRepairDetailHandler,
  createRepairHandler,
  updateRepairHandler,
  deleteRepairHandler,
  getRepairReportDetailHandler,
  upsertRepairReportDetailHandler,
  exportRepairRequestPdfHandler,
  exportRepairInspectionPdfHandler
};
