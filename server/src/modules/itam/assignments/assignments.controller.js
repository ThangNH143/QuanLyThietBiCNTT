/**
 * server/src/modules/itam/assignments/assignments.controller.js
 * Thin HTTP Controllers for `/api/v1/itam/assignments/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.4.
 */

import apiResponse from '../../../shared/apiResponse.js';
import auditLogService from '../../core/audit-logs/auditLog.service.js';
import {
  createAssignment,
  deleteAssignment,
  generateAssignmentPdf,
  getAssignmentById,
  getAssignmentsPaged,
  revokeAssignment,
  transferAssignment,
  updateAssignment
} from './assignments.service.js';

export async function listAssignments(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getAssignmentsPaged(query, { pool: customPool });
  return apiResponse.paginated(res, items, pagination, query);
}

export async function getAssignmentDetail(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const item = await getAssignmentById(id, { pool: customPool });
  return apiResponse.success(res, item, 'OK');
}

export async function createAssignmentHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const body = req.validated.body;
  const created = await createAssignment(body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'CREATE_ASSIGNMENT',
      entityType: 'DeviceAssignments',
      entityId: created.id,
      summary: `Bàn giao thiết bị "${created.deviceCode || created.deviceId}" cho "${created.deptName || created.deptId}"`,
      payload: {
        id: created.id,
        deviceId: created.deviceId,
        deptId: created.deptId,
        startDate: created.startDate,
        note: created.note
      },
      req
    },
    { pool: customPool }
  );

  return apiResponse.created(res, created, 'Bàn giao thiết bị thành công.');
}

export async function updateAssignmentHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const body = req.validated.body;
  const updated = await updateAssignment(id, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'UPDATE_ASSIGNMENT',
      entityType: 'DeviceAssignments',
      entityId: id,
      summary: `Cập nhật bản ghi bàn giao #${id} (${updated.deviceCode || updated.deviceId} — ${updated.deptName || updated.deptId})`,
      payload: {
        id,
        deptId: updated.deptId,
        startDate: updated.startDate,
        endDate: updated.endDate,
        note: updated.note
      },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, updated, 'Cập nhật thông tin bàn giao thành công.');
}

export async function revokeAssignmentHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const body = req.validated?.body || {};
  const revoked = await revokeAssignment(id, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'REVOKE_ASSIGNMENT',
      entityType: 'DeviceAssignments',
      entityId: id,
      summary: `Thu hồi thiết bị "${revoked.deviceCode || revoked.deviceId}" từ "${revoked.deptName || revoked.deptId}"`,
      payload: {
        id,
        deviceId: revoked.deviceId,
        deptId: revoked.deptId,
        endDate: revoked.endDate,
        note: revoked.note
      },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, revoked, 'Thu hồi thiết bị thành công.');
}

export async function transferAssignmentHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const body = req.validated.body;
  const transferred = await transferAssignment(id, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'TRANSFER_ASSIGNMENT',
      entityType: 'DeviceAssignments',
      entityId: transferred.newAssignmentId,
      summary: `Luân chuyển thiết bị "${transferred.deviceCode || transferred.deviceId}" (phiếu cũ #${transferred.oldAssignmentId} → mới #${transferred.newAssignmentId}, Khoa đích "${transferred.deptName || transferred.newDeptId}")`,
      payload: {
        oldAssignmentId: transferred.oldAssignmentId,
        newAssignmentId: transferred.newAssignmentId,
        deviceId: transferred.deviceId,
        oldDeptId: transferred.oldDeptId,
        newDeptId: transferred.newDeptId,
        startDate: transferred.startDate,
        note: transferred.note
      },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    transferred,
    'Luân chuyển thiết bị giữa Khoa/Phòng thành công.'
  );
}

export async function deleteAssignmentHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  await deleteAssignment(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'DELETE_ASSIGNMENT',
      entityType: 'DeviceAssignments',
      entityId: id,
      summary: `Xóa bản ghi bàn giao #${id}`,
      payload: { id },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, { id }, 'Đã xóa bản ghi bàn giao.');
}

export async function exportHandoverPdfHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const customRenderer = req.app?.locals?.pdfRenderer;
  const { id } = req.validated.params;
  const { deptRepName } = req.validated?.query || {};

  const { pdfBuffer, filename } = await generateAssignmentPdf(id, 'handover', {
    deptRepName,
    pool: customPool,
    pdfRenderer: customRenderer
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).send(pdfBuffer);
}

export async function exportRevokePdfHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const customRenderer = req.app?.locals?.pdfRenderer;
  const { id } = req.validated.params;
  const { deptRepName } = req.validated?.query || {};

  const { pdfBuffer, filename } = await generateAssignmentPdf(id, 'revoke', {
    deptRepName,
    pool: customPool,
    pdfRenderer: customRenderer
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).send(pdfBuffer);
}

export default {
  listAssignments,
  getAssignmentDetail,
  createAssignmentHandler,
  updateAssignmentHandler,
  revokeAssignmentHandler,
  transferAssignmentHandler,
  deleteAssignmentHandler,
  exportHandoverPdfHandler,
  exportRevokePdfHandler
};
