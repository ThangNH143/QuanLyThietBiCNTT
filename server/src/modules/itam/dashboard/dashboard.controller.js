/**
 * server/src/modules/itam/dashboard/dashboard.controller.js
 * Thin HTTP Controllers for `/api/v1/itam/dashboard/*` (KPI summary, reports, CSV export).
 * Reference: docs/API-CONTRACTS.md Section 1.4 & 3.1.
 */

import apiResponse from '../../../shared/apiResponse.js';
import { sendCsvResponse } from '../../../shared/csv.js';
import {
  getDashboardSummary,
  getDeviceUsageReport,
  getPrinterInkReport,
  getRepairSummaryReport
} from './dashboard.service.js';

const USAGE_STATUS_LABELS = {
  in_use: 'Đang sử dụng',
  in_stock: 'Trong kho',
  under_repair: 'Đang sửa chữa',
  inactive: 'Tạm ngưng'
};

const WARRANTY_STATUS_LABELS = {
  valid: 'Còn bảo hành',
  expiring: 'Sắp hết bảo hành',
  expired: 'Hết bảo hành',
  none: 'Không có BH'
};

const REPAIR_STATUS_LABELS = {
  opened: 'Mới tiếp nhận',
  'in-progress': 'Đang xử lý',
  completed: 'Hoàn tất',
  canceled: 'Đã hủy'
};

function formatDateCell(val) {
  if (!val) return '';
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() <= 1900) return '';
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export async function getSummaryHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const data = await getDashboardSummary({ pool: customPool });
  return apiResponse.success(res, data, 'OK');
}

export async function getDeviceUsageReportHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const filters = req.validated?.query || {};
  const { data, meta } = await getDeviceUsageReport(filters, { pool: customPool });
  return apiResponse.success(res, data, 'OK', meta);
}

export async function exportDeviceUsageCsvHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const filters = req.validated?.query || {};
  const { data } = await getDeviceUsageReport(filters, { pool: customPool });

  const todayTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return sendCsvResponse(res, {
    filename: `BaoCao_SuDungThietBi_${todayTag}.csv`,
    delimiter: filters.delimiter,
    columns: [
      { key: 'code', header: 'Mã thiết bị' },
      { key: 'name', header: 'Tên thiết bị' },
      { key: 'deviceTypeName', header: 'Loại thiết bị' },
      { key: 'deptName', header: 'Khoa / Phòng' },
      { key: 'hardwareSummary', header: 'Cấu hình linh kiện' },
      { key: 'purchaseDate', header: 'Ngày mua', format: formatDateCell },
      { key: 'assignedDate', header: 'Ngày bàn giao', format: formatDateCell },
      { key: 'warrantyDate', header: 'Hạn bảo hành', format: formatDateCell },
      {
        key: 'warrantyStatus',
        header: 'Tình trạng BH',
        format: (v) => WARRANTY_STATUS_LABELS[v] || v || ''
      },
      {
        key: 'usageStatus',
        header: 'Trạng thái sử dụng',
        format: (v) => USAGE_STATUS_LABELS[v] || v || ''
      },
      { key: 'note', header: 'Ghi chú' }
    ],
    rows: data.items
  });
}

export async function getRepairSummaryReportHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const filters = req.validated?.query || {};
  const { data, meta } = await getRepairSummaryReport(filters, { pool: customPool });
  return apiResponse.success(res, data, 'OK', meta);
}

export async function exportRepairSummaryCsvHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const filters = req.validated?.query || {};
  const { data } = await getRepairSummaryReport(filters, { pool: customPool });

  const todayTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return sendCsvResponse(res, {
    filename: `BaoCao_SuaChuaThietBi_${todayTag}.csv`,
    delimiter: filters.delimiter,
    columns: [
      { key: 'repairId', header: 'Mã phiếu' },
      { key: 'deviceCode', header: 'Mã thiết bị' },
      { key: 'deviceName', header: 'Tên thiết bị' },
      { key: 'deviceTypeName', header: 'Loại thiết bị' },
      { key: 'deptName', header: 'Khoa / Phòng tại ngày hỏng' },
      { key: 'hardwareSummary', header: 'Linh kiện sửa chữa' },
      { key: 'brokenDate', header: 'Ngày báo hỏng', format: formatDateCell },
      { key: 'repairDate', header: 'Ngày hoàn tất', format: formatDateCell },
      {
        key: 'status',
        header: 'Trạng thái phiếu',
        format: (v) => REPAIR_STATUS_LABELS[v] || v || ''
      },
      { key: 'technicianName', header: 'Kỹ thuật viên xử lý' },
      { key: 'repairHours', header: 'Số giờ sửa' },
      { key: 'estimatedCost', header: 'Chi phí dự kiến (VNĐ)' },
      { key: 'note', header: 'Ghi chú' }
    ],
    rows: data.items
  });
}

const PRINTER_ACTION_LABELS = {
  refill: 'Bơm mực',
  replace_cartridge: 'Thay hộp mực',
  replace_drum: 'Thay Drum (Trống)',
  replace_part: 'Thay linh kiện máy in',
  maintenance: 'Bảo trì / Vệ sinh'
};

export async function getPrinterInkReportHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const filters = req.validated?.query || {};
  const { data, meta } = await getPrinterInkReport(filters, { pool: customPool });
  return apiResponse.success(res, data, 'OK', meta);
}

export async function exportPrinterInkCsvHandler(req, res) {
  const customPool = req.app?.locals?.dbPool;
  const filters = req.validated?.query || {};
  const { data } = await getPrinterInkReport(filters, { pool: customPool });

  const todayTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return sendCsvResponse(res, {
    filename: `BaoCao_MayIn_VatTuMuc_${todayTag}.csv`,
    delimiter: filters.delimiter,
    columns: [
      { key: 'logId', header: 'Mã lượt' },
      { key: 'serviceDate', header: 'Ngày thực hiện', format: formatDateCell },
      { key: 'deviceCode', header: 'Mã máy in' },
      { key: 'deviceName', header: 'Tên máy in' },
      { key: 'deptName', header: 'Khoa / Phòng' },
      {
        key: 'actionType',
        header: 'Loại thao tác',
        format: (v) => PRINTER_ACTION_LABELS[v] || v || ''
      },
      { key: 'pageCounter', header: 'Bộ đếm trang in' },
      { key: 'itemsSummary', header: 'Vật tư tiêu hao' },
      { key: 'totalSuppliesConsumed', header: 'Tổng SL vật tư' },
      { key: 'senderName', header: 'Người đề nghị' },
      { key: 'technicianName', header: 'Kỹ thuật viên' },
      { key: 'note', header: 'Ghi chú' }
    ],
    rows: data.items
  });
}

export default {
  getSummaryHandler,
  getDeviceUsageReportHandler,
  exportDeviceUsageCsvHandler,
  getRepairSummaryReportHandler,
  exportRepairSummaryCsvHandler,
  getPrinterInkReportHandler,
  exportPrinterInkCsvHandler
};
