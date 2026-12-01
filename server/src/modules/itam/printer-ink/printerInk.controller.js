/**
 * server/src/modules/itam/printer-ink/printerInk.controller.js
 * Thin HTTP Controllers for `/api/v1/itam/printer-ink/*`.
 * Reference: docs/API-CONTRACTS.md Section 3.6.
 */

import apiResponse from '../../../shared/apiResponse.js';
import auditLogService from '../../core/audit-logs/auditLog.service.js';
import {
  cancelServiceLog,
  cancelStockReceipt,
  createServiceLog,
  createStockReceipt,
  createSupply,
  getPrintersPaged,
  getReceiptById,
  getReceiptsPaged,
  getServiceLogById,
  getServiceLogsPaged,
  getStatsByDepartment,
  getStockMovementsPaged,
  getSuppliesDropdown,
  getSuppliesPaged,
  toggleSupplyStatus,
  updateSupply,
  upsertPrinterProfile
} from './printerInk.service.js';

function getActorAccountId(req) {
  return req.session?.user?.id ?? req.user?.id ?? null;
}

// ---- 1. Printers & Profiles ----
export async function listPrintersHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getPrintersPaged(query, { pool: customPool });
  return apiResponse.paginated(res, items, pagination, query);
}

export async function upsertPrinterProfileHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { deviceId } = req.validated.params;
  const body = req.validated.body;
  const saved = await upsertPrinterProfile(deviceId, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'UPSERT_PRINTER_PROFILE',
      entityType: 'PrinterProfiles',
      entityId: deviceId,
      summary: `Cập nhật hồ sơ máy in "${saved.deviceCode}" (${saved.connectionType}${saved.ipAddress ? ` · ${saved.ipAddress}` : ''})`,
      payload: {
        deviceId,
        cartridgeSupplyId: saved.cartridgeSupplyId,
        ipAddress: saved.ipAddress,
        connectionType: saved.connectionType
      },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, saved, 'Cập nhật hồ sơ kỹ thuật máy in thành công.');
}

// ---- 2. Supplies ----
export async function listSuppliesHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getSuppliesPaged(query, { pool: customPool });
  return apiResponse.paginated(res, items, pagination, query);
}

export async function dropdownSuppliesHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const items = await getSuppliesDropdown(query, { pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export async function createSupplyHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const body = req.validated.body;
  const created = await createSupply(body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'CREATE_PRINTER_SUPPLY',
      entityType: 'PrinterSupplies',
      entityId: created.id,
      summary: `Thêm vật tư máy in "${created.code} - ${created.name}"`,
      payload: {
        id: created.id,
        code: created.code,
        supplyType: created.supplyType,
        minStockThreshold: created.minStockThreshold
      },
      req
    },
    { pool: customPool }
  );

  return apiResponse.created(res, created, 'Thêm vật tư máy in thành công.');
}

export async function updateSupplyHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const body = req.validated.body;
  const updated = await updateSupply(id, body, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'UPDATE_PRINTER_SUPPLY',
      entityType: 'PrinterSupplies',
      entityId: id,
      summary: `Cập nhật vật tư máy in "${updated.code} - ${updated.name}"`,
      payload: {
        id,
        code: updated.code,
        supplyType: updated.supplyType,
        minStockThreshold: updated.minStockThreshold
      },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(res, updated, 'Cập nhật vật tư máy in thành công.');
}

export async function toggleSupplyHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const updated = await toggleSupplyStatus(id, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'TOGGLE_PRINTER_SUPPLY',
      entityType: 'PrinterSupplies',
      entityId: id,
      summary: `${updated.isInactive ? 'Tạm ngưng' : 'Kích hoạt lại'} vật tư "${updated.code}"`,
      payload: { id, isInactive: updated.isInactive },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    updated,
    updated.isInactive ? 'Đã tạm ngưng vật tư.' : 'Đã kích hoạt lại vật tư.'
  );
}

// ---- 3. Stock Receipts & Movements ----
export async function listReceiptsHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getReceiptsPaged(query, { pool: customPool });
  return apiResponse.paginated(res, items, pagination, query);
}

export async function getReceiptDetailHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const item = await getReceiptById(id, { pool: customPool });
  return apiResponse.success(res, item, 'OK');
}

export async function createReceiptHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const body = req.validated.body;
  const accountId = getActorAccountId(req);
  const idempotencyKey = req.get('Idempotency-Key') || req.headers['idempotency-key'];

  const created = await createStockReceipt(body, accountId, idempotencyKey, { pool: customPool });

  if (!created.idempotentReplay) {
    await auditLogService.log(
      {
        appCode: 'itam',
        action: 'CREATE_INK_RECEIPT',
        entityType: 'PrinterStockReceipts',
        entityId: created.id,
        summary: `Nhập kho vật tư mực phiếu "${created.receiptCode}" (${created.itemsCount} dòng, tổng +${created.totalQuantity})`,
        payload: {
          id: created.id,
          receiptCode: created.receiptCode,
          itemsCount: created.itemsCount,
          totalQuantity: created.totalQuantity
        },
        req
      },
      { pool: customPool }
    );
  }

  return apiResponse.success(
    res,
    created,
    created.idempotentReplay
      ? `Phiếu nhập "${created.receiptCode}" đã được ghi nhận trước đó (Idempotency-Key).`
      : `Đã lập phiếu nhập kho "${created.receiptCode}" và cộng tồn kho thành công.`,
    null,
    created.idempotentReplay ? 200 : 201
  );
}

export async function cancelReceiptHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const { reason } = req.validated.body;
  const accountId = getActorAccountId(req);

  const canceled = await cancelStockReceipt(id, reason, accountId, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'CANCEL_INK_RECEIPT',
      entityType: 'PrinterStockReceipts',
      entityId: id,
      summary: `Hủy phiếu nhập kho "${canceled.receiptCode}" (hoàn trừ ${canceled.totalQuantity} đơn vị) — Lý do: ${reason}`,
      payload: { id, receiptCode: canceled.receiptCode, reason },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    canceled,
    `Đã hủy phiếu nhập "${canceled.receiptCode}" và hoàn trừ tồn kho theo sổ cái.`
  );
}

export async function listMovementsHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getStockMovementsPaged(query, { pool: customPool });
  return apiResponse.paginated(res, items, pagination, query);
}

// ---- 4. Printer Service Logs & Stats ----
export async function listLogsHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const { items, pagination } = await getServiceLogsPaged(query, { pool: customPool });
  return apiResponse.paginated(res, items, pagination, query);
}

export async function getLogDetailHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const item = await getServiceLogById(id, { pool: customPool });
  return apiResponse.success(res, item, 'OK');
}

export async function createLogHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const body = req.validated.body;
  const accountId = getActorAccountId(req);
  const idempotencyKey = req.get('Idempotency-Key') || req.headers['idempotency-key'];

  const created = await createServiceLog(body, accountId, idempotencyKey, { pool: customPool });

  if (!created.idempotentReplay) {
    await auditLogService.log(
      {
        appCode: 'itam',
        action: 'CREATE_PRINTER_SERVICE_LOG',
        entityType: 'PrinterServiceLogs',
        entityId: created.id,
        summary: `Ghi nhận ${created.actionType} máy in "${created.deviceCode}" (${created.deptName || ''}${created.pageCounter !== null ? `, counter=${created.pageCounter}` : ''})`,
        payload: {
          id: created.id,
          deviceId: created.deviceId,
          actionType: created.actionType,
          pageCounter: created.pageCounter,
          totalSupplyQty: created.totalSupplyQty
        },
        req
      },
      { pool: customPool }
    );
  }

  return apiResponse.success(
    res,
    created,
    created.idempotentReplay
      ? `Nhật ký bơm mực #${created.id} đã được ghi nhận trước đó (Idempotency-Key).`
      : 'Đã ghi nhận nhật ký dịch vụ máy in và cập nhật tồn kho / bộ đếm thành công.',
    null,
    created.idempotentReplay ? 200 : 201
  );
}

export async function cancelLogHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const { id } = req.validated.params;
  const { reason } = req.validated.body;
  const accountId = getActorAccountId(req);

  const canceled = await cancelServiceLog(id, reason, accountId, { pool: customPool });

  await auditLogService.log(
    {
      appCode: 'itam',
      action: 'CANCEL_PRINTER_SERVICE_LOG',
      entityType: 'PrinterServiceLogs',
      entityId: id,
      summary: `Hủy nhật ký máy in #${id} ("${canceled.deviceCode}") và hoàn kho — Lý do: ${reason}`,
      payload: { id, deviceId: canceled.deviceId, reason },
      req
    },
    { pool: customPool }
  );

  return apiResponse.success(
    res,
    canceled,
    `Đã hủy nhật ký #${id}, hoàn tồn kho và tính lại bộ đếm máy in.`
  );
}

export async function statsByDeptHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const query = req.validated?.query || {};
  const items = await getStatsByDepartment(query, { pool: customPool });
  return apiResponse.success(res, items, 'OK');
}

export default {
  listPrintersHandler,
  upsertPrinterProfileHandler,
  listSuppliesHandler,
  dropdownSuppliesHandler,
  createSupplyHandler,
  updateSupplyHandler,
  toggleSupplyHandler,
  listReceiptsHandler,
  getReceiptDetailHandler,
  createReceiptHandler,
  cancelReceiptHandler,
  listMovementsHandler,
  listLogsHandler,
  getLogDetailHandler,
  createLogHandler,
  cancelLogHandler,
  statsByDeptHandler
};
