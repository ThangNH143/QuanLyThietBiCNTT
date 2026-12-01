/**
 * server/src/modules/itam/repairs/repairs.service.js
 * ITAM Repairs & 2-Template PDF Service (`/api/v1/itam/repairs/*`):
 *  - Paged list (`dbo.sp_Repairs_GetAll_Paged` — Group B: dataFirst)
 *  - Detail (`dbo.sp_Repairs_GetById` — 2 recordsets: header + RepairHardwareUnits with warrantyStatus)
 *  - Create / Update with TVP `dbo.tt_IdList` (up to 20 hardware units), `rowVersion` -> 409,
 *    and 1-Click `detachAndDeactivateUnits` atomic soft-detach & deactivate in 1 Transaction
 *  - Delete (`dbo.sp_Repairs_Delete` — explicit child cleanup, only when `status = 'opened'`)
 *  - Helper dropdowns: available devices, IT technicians, survey users (`it_department_code`), device hardware units
 *  - Report Detail (`dbo.sp_RepairReportDetails_GetByRepairId/Upsert`) with automatic default signers
 *    from `dbo.SystemSettings` and default `deviceUseDate`
 *  - 2 PDF Forms (`repair-request-template.docx` & `repair-inspection-template.docx`) via shared 2-slot
 *    `docxReportService` using historical Department at `brokenDate` (`OUTER APPLY`) & `STRING_AGG` multi-hardware
 * Reference: docs/API-CONTRACTS.md Section 3.5, docs/DATA-SCHEMA.md Section 4.2 #2,
 *            db/sql/procedures/05_sp_repairs_print.sql.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';
import AppError from '../../../shared/AppError.js';
import { extractPagedRecordsets, parsePagination } from '../../../shared/pagination.js';
import { renderDocxTemplateToPdf } from '../../../shared/docxReportService.js';
import { getAllSettings } from '../../core/settings/settings.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../../../../..');

export const REPAIR_REQUEST_TEMPLATE_PATH = path.join(
  PROJECT_ROOT,
  'templates',
  'repairs',
  'repair-request-template.docx'
);

export const REPAIR_INSPECTION_TEMPLATE_PATH = path.join(
  PROJECT_ROOT,
  'templates',
  'repairs',
  'repair-inspection-template.docx'
);

function sanitizeDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() <= 1900) {
    return null;
  }
  return d.toISOString();
}

function serializeRowVersion(rv) {
  if (!rv) return null;
  if (Buffer.isBuffer(rv)) {
    return rv.toString('base64');
  }
  if (typeof rv === 'string') {
    return rv;
  }
  return null;
}

function parseRowVersionBuffer(raw) {
  if (raw === null || raw === undefined || raw === '') {
    return null;
  }
  if (Buffer.isBuffer(raw)) {
    if (raw.length !== 8) {
      throw new AppError('Giá trị rowVersion phải đúng 8 byte.', 400, 'VALIDATION_ERROR');
    }
    return raw;
  }
  const trimmed = String(raw).trim();
  if (!trimmed) {
    return null;
  }
  if (/^0x[0-9a-fA-F]{16}$/.test(trimmed)) {
    return Buffer.from(trimmed.slice(2), 'hex');
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) {
    throw new AppError('Định dạng rowVersion (base64) không hợp lệ.', 400, 'VALIDATION_ERROR');
  }
  const buf = Buffer.from(trimmed, 'base64');
  if (buf.length !== 8) {
    throw new AppError('Giá trị rowVersion phải đúng 8 byte.', 400, 'VALIDATION_ERROR');
  }
  return buf;
}

function parseIdListCsv(csv) {
  if (!csv) return [];
  return String(csv)
    .split(',')
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isInteger(n) && n > 0);
}

function buildIdListTvp(sqlLib, ids = []) {
  const tvp = new sqlLib.Table('dbo.tt_IdList');
  tvp.columns.add('id', sqlLib.Int, { nullable: false });
  const uniqueIds = Array.from(
    new Set(ids.filter((n) => Number.isInteger(n) && n > 0))
  );
  for (const id of uniqueIds) {
    tvp.rows.add(id);
  }
  return { tvp, uniqueIds };
}

function cleanText(value) {
  if (value === null || value === undefined) return '';
  return String(value);
}

function formatDateViForPrint(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() <= 1900) {
    return '';
  }
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const year = d.getUTCFullYear();
  return `${day}/${month}/${year}`;
}

function formatMoneyForPrint(value) {
  if (value === null || value === undefined || value === '') {
    return '';
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return String(value);
  }
  const rounded = Math.round(num);
  const absStr = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${rounded < 0 ? '-' : ''}${absStr}đ`;
}

function repairStatusLabel(status) {
  if (status === 'opened') return 'Mới tiếp nhận';
  if (status === 'in-progress') return 'Đang sửa';
  if (status === 'completed') return 'Hoàn tất';
  if (status === 'canceled') return 'Hủy bỏ';
  return status || '';
}

function mapRepairListRow(row) {
  if (!row) return null;
  const hardwareUnitIds = parseIdListCsv(row.hardwareUnitIdsCsv);
  return {
    id: row.id,
    deviceId: row.deviceId,
    deviceCode: row.deviceCode ?? null,
    deviceName: row.deviceName ?? null,
    deviceType: row.deviceType ?? null,
    deptId: row.deptId ?? null,
    deptName: row.deptName ?? null,
    hardwareUnitId: row.hardwareUnitId ?? null,
    hardwareUnitIds,
    hardwareUnitsCount: Number(row.hardwareUnitsCount ?? hardwareUnitIds.length),
    hardwareCode: row.hardwareCode ?? null,
    serialNumber: row.serialNumber ?? null,
    hardwareName: row.hardwareName ?? null,
    hardwareSummary: row.hardwareSummary || 'Toàn bộ thiết bị',
    brokenDate: sanitizeDate(row.brokenDate),
    repairDate: sanitizeDate(row.repairDate),
    status: row.status,
    note: row.note ?? '',
    userCreateName: row.userCreateName ?? row.senderName ?? null,
    userResolveId: row.userResolveId ?? row.receiverId ?? null,
    userResolveName: row.userResolveName ?? row.receiverName ?? null,
    deviceWarrantyDate: sanitizeDate(row.deviceWarrantyDate),
    estimatedCost: row.estimatedCost !== null && row.estimatedCost !== undefined ? Number(row.estimatedCost) : null,
    repairHours: row.repairHours !== null && row.repairHours !== undefined ? Number(row.repairHours) : null,
    rowVersion: serializeRowVersion(row.rowVersion)
  };
}

function mapRepairHardwareUnit(row) {
  return {
    repairHardwareUnitId: row.repairHardwareUnitId ?? null,
    id: row.id ?? row.hardwareUnitId,
    hardwareUnitId: row.hardwareUnitId ?? row.id,
    code: row.code ?? null,
    serialNumber: row.serialNumber ?? null,
    hardwareId: row.hardwareId ?? null,
    hardwareCode: row.hardwareCode ?? null,
    hardwareName: row.hardwareName ?? null,
    warrantyDate: sanitizeDate(row.warrantyDate),
    warrantyStatus: row.warrantyStatus || 'none',
    isInactive: Boolean(row.isInactive),
    isLocked: Boolean(row.isLocked)
  };
}

export async function getRepairsPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const { page, limit, offset } = parsePagination(query);
  const status = query.status && query.status !== 'all' ? String(query.status).trim() : null;
  const deviceKeyword = query.deviceKeyword ? String(query.deviceKeyword).trim() : null;
  const hardwareKeyword = query.hardwareKeyword ? String(query.hardwareKeyword).trim() : null;
  const deptId = Number.isInteger(query.deptId) ? query.deptId : null;
  const deviceTypeId = Number.isInteger(query.deviceTypeId) ? query.deviceTypeId : null;
  const userResolveId = Number.isInteger(query.userResolveId) ? query.userResolveId : null;
  const startDate = query.startDate instanceof Date ? query.startDate : null;
  const endDate = query.endDate instanceof Date ? query.endDate : null;

  const result = await pool
    .request()
    .input('pDeviceKeyword', sqlLib.NVarChar(100), deviceKeyword)
    .input('pHardwareKeyword', sqlLib.NVarChar(100), hardwareKeyword)
    .input('pStatus', sqlLib.VarChar(20), status)
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .input('pDeptId', sqlLib.Int, deptId)
    .input('pDeviceTypeId', sqlLib.Int, deviceTypeId)
    .input('pUserResolveId', sqlLib.Int, userResolveId)
    .input('pStartDate', sqlLib.DateTime, startDate)
    .input('pEndDate', sqlLib.DateTime, endDate)
    .execute('dbo.sp_Repairs_GetAll_Paged');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'dataFirst' });
  return {
    items: extracted.items.map(mapRepairListRow),
    pagination: extracted.pagination
  };
}

export async function getRepairById(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Repairs_GetById');

  const header = result?.recordsets?.[0]?.[0] || null;
  if (!header) {
    throw new AppError('Không tìm thấy phiếu sửa chữa.', 404, 'NOT_FOUND');
  }

  const units = (result?.recordsets?.[1] || []).map(mapRepairHardwareUnit);
  const hardwareUnitIds =
    units.length > 0
      ? units.map((u) => u.id)
      : parseIdListCsv(header.hardwareUnitIdsCsv);

  return {
    id: header.id,
    deviceId: header.deviceId,
    deviceCode: header.deviceCode ?? null,
    deviceName: header.deviceName ?? null,
    deviceType: header.deviceType ?? null,
    deviceWarrantyDate: sanitizeDate(header.deviceWarrantyDate),
    deptId: header.deptId ?? null,
    deptName: header.deptName ?? null,
    hardwareUnitId: header.hardwareUnitId ?? null,
    hardwareUnitIds,
    hardwareUnits: units,
    hardwareSummary: header.hardwareSummary || 'Toàn bộ thiết bị',
    brokenDate: sanitizeDate(header.brokenDate),
    repairDate: sanitizeDate(header.repairDate),
    status: header.status,
    note: header.note ?? '',
    isInactive: Boolean(header.isInactive),
    userCreateName: header.userCreateName ?? null,
    userResolveId: header.userResolveId ?? null,
    userResolveName: header.userResolveName ?? null,
    rowVersion: serializeRowVersion(header.rowVersion)
  };
}

export async function createRepair(data, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const mergedIds = [
    ...(Array.isArray(data.hardwareUnitIds) ? data.hardwareUnitIds : []),
    ...(Number.isInteger(data.hardwareUnitId) ? [data.hardwareUnitId] : [])
  ];
  const { tvp, uniqueIds } = buildIdListTvp(sqlLib, mergedIds);
  const primaryUnitId = uniqueIds.length > 0 ? uniqueIds[0] : null;

  const result = await pool
    .request()
    .input('pDeviceId', sqlLib.Int, data.deviceId)
    .input('pHardwareUnitId', sqlLib.Int, primaryUnitId)
    .input('pBrokenDate', sqlLib.DateTime, data.brokenDate)
    .input('pRepairDate', sqlLib.DateTime, data.repairDate ?? null)
    .input('pStatus', sqlLib.VarChar(20), data.status || 'opened')
    .input('pNote', sqlLib.NVarChar(200), data.note || '')
    .input('pUserCreateName', sqlLib.NVarChar(100), data.userCreateName ?? null)
    .input('pUserResolveId', sqlLib.Int, data.userResolveId ?? null)
    .input('pHardwareUnits', tvp)
    .execute('dbo.sp_Repairs_Create');

  const row = result?.recordset?.[0] || null;
  const newId = row?.id ?? row?.newId;
  if (!newId) {
    throw new AppError('Không thể tạo phiếu sửa chữa mới.', 500, 'INTERNAL_ERROR');
  }

  return getRepairById(newId, options);
}

export async function updateRepair(id, data, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const mergedIds = [
    ...(Array.isArray(data.hardwareUnitIds) ? data.hardwareUnitIds : []),
    ...(Number.isInteger(data.hardwareUnitId) ? [data.hardwareUnitId] : [])
  ];
  const { tvp, uniqueIds } = buildIdListTvp(sqlLib, mergedIds);
  const primaryUnitId = uniqueIds.length > 0 ? uniqueIds[0] : null;
  const rowVersionBuf = parseRowVersionBuffer(data.rowVersion);
  const detachBit = data.status === 'completed' && Boolean(data.detachAndDeactivateUnits) ? 1 : 0;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pDeviceId', sqlLib.Int, data.deviceId)
    .input('pHardwareUnitId', sqlLib.Int, primaryUnitId)
    .input('pBrokenDate', sqlLib.DateTime, data.brokenDate)
    .input('pRepairDate', sqlLib.DateTime, data.repairDate ?? null)
    .input('pStatus', sqlLib.VarChar(20), data.status)
    .input('pNote', sqlLib.NVarChar(200), data.note || '')
    .input('pUserCreateName', sqlLib.NVarChar(100), data.userCreateName ?? null)
    .input('pUserResolveId', sqlLib.Int, data.userResolveId ?? null)
    .input('pHardwareUnits', tvp)
    .input('pRowVersion', sqlLib.VarBinary(8), rowVersionBuf)
    .input('pDetachAndDeactivateUnits', sqlLib.Bit, detachBit)
    .execute('dbo.sp_Repairs_Update');

  const updated = await getRepairById(id, options);
  return {
    ...updated,
    detachedAndDeactivatedUnits: detachBit === 1
  };
}

export async function deleteRepair(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_Repairs_Delete');

  return { id };
}

export async function getAvailableDevicesForRepair(options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const result = await pool.request().execute('dbo.sp_Repairs_GetAvailableDevices');
  return (result?.recordset || []).map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    deviceType: row.deviceType ?? null,
    warrantyDate: sanitizeDate(row.warrantyDate)
  }));
}

export async function getRepairTechnicians(options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const result = await pool.request().execute('dbo.sp_Repairs_GetActiveUsers');
  return (result?.recordset || []).map((row) => ({
    id: row.id,
    code: row.code ?? null,
    name: row.name,
    deptId: row.deptId ?? null,
    deptCode: row.deptCode ?? null,
    deptName: row.deptName ?? null
  }));
}

export async function getSurveyUsers(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pDeptId', sqlLib.Int, query.deptId ?? null)
    .input('pDeptCode', sqlLib.VarChar(20), query.deptCode ?? null)
    .execute('dbo.sp_RepairReportDetails_GetSurveyUsers');

  return (result?.recordset || []).map((row) => ({
    id: row.id,
    code: row.code ?? null,
    name: row.name,
    deptId: row.deptId ?? null,
    deptCode: row.deptCode ?? null,
    deptName: row.deptName ?? null
  }));
}

export async function getHardwareUnitsForRepair(deviceId, repairId = null, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  if (Number.isInteger(repairId) && repairId > 0) {
    const result = await pool
      .request()
      .input('pDeviceId', sqlLib.Int, deviceId)
      .input('pCurrentRepairId', sqlLib.Int, repairId)
      .execute('dbo.sp_Repairs_GetHardwareUnitsForEdit');
    return (result?.recordset || []).map(mapRepairHardwareUnit);
  }

  const result = await pool
    .request()
    .input('pDeviceId', sqlLib.Int, deviceId)
    .execute('dbo.sp_Repairs_GetHardwareUnitsForCreate');
  return (result?.recordset || []).map(mapRepairHardwareUnit);
}

/**
 * Retrieves Repair Report Detail (`dbo.RepairReportDetails`) for a repair ticket.
 * Automatically pre-fills default signer names from `dbo.SystemSettings`
 * (`default_director_name`, `default_finance_head_name`, `default_admin_head_name`,
 * `default_it_rep_name`) and default `deviceUseDate` if the report has not been saved yet.
 */
export async function getRepairReportDetail(repairId, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  // Ensure repair exists (throws 404 otherwise) and retrieve technician fallback
  const repair = await getRepairById(repairId, options);

  const [detailRes, defaultDateRes, settingsList] = await Promise.all([
    pool
      .request()
      .input('pRepairId', sqlLib.Int, repairId)
      .execute('dbo.sp_RepairReportDetails_GetByRepairId'),
    pool
      .request()
      .input('pRepairId', sqlLib.Int, repairId)
      .execute('dbo.sp_RepairReportDetails_GetDefaultDeviceUseDate'),
    getAllSettings(null, { pool: options.pool, sql: sqlLib })
  ]);

  const settingsMap = new Map();
  for (const s of settingsList || []) {
    settingsMap.set(s.settingKey, s.settingValue || '');
  }

  const defaultDirector = settingsMap.get('default_director_name') || '';
  const defaultFinanceHead = settingsMap.get('default_finance_head_name') || '';
  const defaultAdminHead = settingsMap.get('default_admin_head_name') || '';
  const defaultItRep = settingsMap.get('default_it_rep_name') || '';
  const defaultDeviceUseDate = sanitizeDate(defaultDateRes?.recordset?.[0]?.defaultDeviceUseDate);

  const row = detailRes?.recordset?.[0] || null;
  if (!row) {
    return {
      id: null,
      repairId,
      isSaved: false,
      isDefaultPrefilled: true,
      deviceUseDate: defaultDeviceUseDate,
      damageDescription: '',
      surveyResult: '',
      surveyPerson1Name: '',
      surveyPerson1Date: null,
      surveyPerson2Name: '',
      surveyPerson2Date: null,
      surveyPerson3Name: '',
      surveyPerson3Date: null,
      repairMethod: '',
      expectedRepairHours: null,
      expectedStartTime: '',
      expectedEndTime: '',
      estimatedCost: null,
      actualRepairHours: null,
      actualStartTime: '',
      actualEndTime: '',
      repairResult: '',
      repairResultOther: '',
      repairContent: '',
      operationStatus: '',
      acceptanceResult: '',
      acceptanceNote: '',
      departmentRepresentativeName: repair.userCreateName || '',
      financeDeptHeadName: defaultFinanceHead,
      adminDeptHeadName: defaultAdminHead,
      directorName: defaultDirector,
      repairTechnicianName: repair.userResolveName || '',
      itRepresentativeName: defaultItRep,
      createdAt: null,
      updatedAt: null
    };
  }

  return {
    id: row.id,
    repairId: row.repairId,
    isSaved: true,
    isDefaultPrefilled: false,
    deviceUseDate: sanitizeDate(row.deviceUseDate) || defaultDeviceUseDate,
    damageDescription: row.damageDescription ?? '',
    surveyResult: row.surveyResult ?? '',
    surveyPerson1Name: row.surveyPerson1Name ?? '',
    surveyPerson1Date: sanitizeDate(row.surveyPerson1Date),
    surveyPerson2Name: row.surveyPerson2Name ?? '',
    surveyPerson2Date: sanitizeDate(row.surveyPerson2Date),
    surveyPerson3Name: row.surveyPerson3Name ?? '',
    surveyPerson3Date: sanitizeDate(row.surveyPerson3Date),
    repairMethod: row.repairMethod ?? '',
    expectedRepairHours:
      row.expectedRepairHours !== null && row.expectedRepairHours !== undefined
        ? Number(row.expectedRepairHours)
        : null,
    expectedStartTime: row.expectedStartTime ?? '',
    expectedEndTime: row.expectedEndTime ?? '',
    estimatedCost:
      row.estimatedCost !== null && row.estimatedCost !== undefined
        ? Number(row.estimatedCost)
        : null,
    actualRepairHours:
      row.actualRepairHours !== null && row.actualRepairHours !== undefined
        ? Number(row.actualRepairHours)
        : null,
    actualStartTime: row.actualStartTime ?? '',
    actualEndTime: row.actualEndTime ?? '',
    repairResult: row.repairResult ?? '',
    repairResultOther: row.repairResultOther ?? '',
    repairContent: row.repairContent ?? '',
    operationStatus: row.operationStatus ?? '',
    acceptanceResult: row.acceptanceResult ?? '',
    acceptanceNote: row.acceptanceNote ?? '',
    departmentRepresentativeName: row.departmentRepresentativeName ?? '',
    financeDeptHeadName: row.financeDeptHeadName || defaultFinanceHead,
    adminDeptHeadName: row.adminDeptHeadName || defaultAdminHead,
    directorName: row.directorName || defaultDirector,
    repairTechnicianName: row.repairTechnicianName || repair.userResolveName || '',
    itRepresentativeName: row.itRepresentativeName || defaultItRep,
    createdAt: sanitizeDate(row.createdAt),
    updatedAt: sanitizeDate(row.updatedAt)
  };
}

export async function upsertRepairReportDetail(repairId, data, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pRepairId', sqlLib.Int, repairId)
    .input('pDeviceUseDate', sqlLib.Date, data.deviceUseDate ?? null)
    .input('pDamageDescription', sqlLib.NVarChar(1000), data.damageDescription ?? null)
    .input('pSurveyResult', sqlLib.NVarChar(1000), data.surveyResult ?? null)
    .input('pSurveyPerson1Name', sqlLib.NVarChar(100), data.surveyPerson1Name ?? null)
    .input('pSurveyPerson1Date', sqlLib.Date, data.surveyPerson1Date ?? null)
    .input('pSurveyPerson2Name', sqlLib.NVarChar(100), data.surveyPerson2Name ?? null)
    .input('pSurveyPerson2Date', sqlLib.Date, data.surveyPerson2Date ?? null)
    .input('pSurveyPerson3Name', sqlLib.NVarChar(100), data.surveyPerson3Name ?? null)
    .input('pSurveyPerson3Date', sqlLib.Date, data.surveyPerson3Date ?? null)
    .input('pRepairMethod', sqlLib.NVarChar(20), data.repairMethod ?? null)
    .input('pExpectedRepairHours', sqlLib.Decimal(10, 2), data.expectedRepairHours ?? null)
    .input('pExpectedStartTime', sqlLib.NVarChar(50), data.expectedStartTime ?? null)
    .input('pExpectedEndTime', sqlLib.NVarChar(50), data.expectedEndTime ?? null)
    .input('pEstimatedCost', sqlLib.Decimal(18, 0), data.estimatedCost ?? null)
    .input('pActualRepairHours', sqlLib.Decimal(10, 2), data.actualRepairHours ?? null)
    .input('pActualStartTime', sqlLib.NVarChar(50), data.actualStartTime ?? null)
    .input('pActualEndTime', sqlLib.NVarChar(50), data.actualEndTime ?? null)
    .input('pRepairResult', sqlLib.NVarChar(20), data.repairResult ?? null)
    .input('pRepairResultOther', sqlLib.NVarChar(255), data.repairResultOther ?? null)
    .input('pRepairContent', sqlLib.NVarChar(1000), data.repairContent ?? null)
    .input('pOperationStatus', sqlLib.NVarChar(20), data.operationStatus ?? null)
    .input('pAcceptanceResult', sqlLib.NVarChar(20), data.acceptanceResult ?? null)
    .input('pAcceptanceNote', sqlLib.NVarChar(1000), data.acceptanceNote ?? null)
    .input('pDepartmentRepresentativeName', sqlLib.NVarChar(100), data.departmentRepresentativeName ?? null)
    .input('pFinanceDeptHeadName', sqlLib.NVarChar(100), data.financeDeptHeadName ?? null)
    .input('pAdminDeptHeadName', sqlLib.NVarChar(100), data.adminDeptHeadName ?? null)
    .input('pDirectorName', sqlLib.NVarChar(100), data.directorName ?? null)
    .input('pRepairTechnicianName', sqlLib.NVarChar(100), data.repairTechnicianName ?? null)
    .input('pItRepresentativeName', sqlLib.NVarChar(100), data.itRepresentativeName ?? null)
    .execute('dbo.sp_RepairReportDetails_Upsert');

  return getRepairReportDetail(repairId, options);
}

/**
 * Builds the 1-1 `{{placeholder}}` map for both `repair-request-template.docx` and
 * `repair-inspection-template.docx`. Preserves all legacy template placeholders AND appends
 * the `STRING_AGG` multi-hardware list onto `deviceName` when specific hardware units are attached
 * so multi-component repairs render visibly in both hospital Word templates without altering them.
 */
export function buildRepairTemplateData(row, now = new Date()) {
  const repairMethod = row.repairMethod || '';
  const repairResult = row.repairResult || '';
  const operationStatus = row.operationStatus || '';
  const acceptanceResult = row.acceptanceResult || '';

  const deviceType = cleanText(row.deviceType).trim();
  const deviceNameOnly = cleanText(row.deviceName).trim();
  const startsWithDeviceType =
    Boolean(deviceType) &&
    Boolean(deviceNameOnly) &&
    deviceNameOnly.toLocaleLowerCase('vi-VN').startsWith(deviceType.toLocaleLowerCase('vi-VN'));
  const baseDeviceName = startsWithDeviceType
    ? deviceNameOnly
    : [deviceType, deviceNameOnly].filter(Boolean).join(' ');

  const hardwareName = cleanText(row.hardwareName).trim();
  const hasSpecificHardware =
    hardwareName.length > 0 && hardwareName.toLowerCase() !== 'toàn bộ thiết bị';
  const displayDeviceName = hasSpecificHardware
    ? `${baseDeviceName} (Linh kiện: ${hardwareName})`
    : baseDeviceName;

  return {
    repairId: cleanText(row.repairId),
    deviceCode: cleanText(row.deviceCode),
    deviceName: displayDeviceName,
    deviceType,
    serialNumber: cleanText(row.serialNumber),
    hardwareName,
    deptName: cleanText(row.deptName),

    userCreateName: cleanText(row.userCreateName),
    userResolveName: cleanText(row.userResolveName),

    brokenDate: formatDateViForPrint(row.brokenDate),
    repairDate: formatDateViForPrint(row.repairDate),
    status: repairStatusLabel(row.status),
    note: cleanText(row.note),

    deviceUseDate: formatDateViForPrint(row.deviceUseDate),
    damageDescription: cleanText(row.damageDescription),
    surveyResult: cleanText(row.surveyResult),

    surveyPerson1Name: cleanText(row.surveyPerson1Name),
    surveyPerson1Date: formatDateViForPrint(row.surveyPerson1Date),
    surveyPerson2Name: cleanText(row.surveyPerson2Name),
    surveyPerson2Date: formatDateViForPrint(row.surveyPerson2Date),
    surveyPerson3Name: cleanText(row.surveyPerson3Name),
    surveyPerson3Date: formatDateViForPrint(row.surveyPerson3Date),

    repairMethodInternalChecked: repairMethod === 'internal' ? '☑' : '☐',
    repairMethodExternalChecked: repairMethod === 'external' ? '☑' : '☐',

    expectedRepairHours: cleanText(row.expectedRepairHours),
    expectedStartTime: cleanText(row.expectedStartTime),
    expectedEndTime: cleanText(row.expectedEndTime),
    estimatedCost: formatMoneyForPrint(row.estimatedCost),

    actualRepairHours: cleanText(row.actualRepairHours),
    actualStartTime: cleanText(row.actualStartTime),
    actualEndTime: cleanText(row.actualEndTime),

    repairResultPassedChecked: repairResult === 'passed' ? '☑' : '☐',
    repairResultFailedChecked: repairResult === 'failed' ? '☑' : '☐',
    repairResultOther: cleanText(row.repairResultOther),

    repairContent: cleanText(row.repairContent),

    operationPassedChecked: operationStatus === 'passed' ? '☑' : '☐',
    operationFailedChecked: operationStatus === 'failed' ? '☑' : '☐',

    acceptancePassedChecked: acceptanceResult === 'passed' ? '☑' : '☐',
    acceptanceFailedChecked: acceptanceResult === 'failed' ? '☑' : '☐',

    acceptanceNote: cleanText(row.acceptanceNote),

    departmentRepresentativeName: cleanText(row.departmentRepresentativeName),
    financeDeptHeadName: cleanText(row.financeDeptHeadName),
    adminDeptHeadName: cleanText(row.adminDeptHeadName),
    directorName: cleanText(row.directorName),
    repairTechnicianName: cleanText(row.repairTechnicianName),
    itRepresentativeName: cleanText(row.itRepresentativeName),

    // Mapping for Inspection Report (`repair-inspection-template.docx`)
    inspectionResult: cleanText(row.inspectionResult || row.damageDescription),
    repairSuggestion: cleanText(row.repairSuggestion || row.repairContent),

    reportDay: String(now.getDate()).padStart(2, '0'),
    reportMonth: String(now.getMonth() + 1).padStart(2, '0'),
    reportYear: String(now.getFullYear())
  };
}

export async function getRepairPrintData(repairId, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pRepairId', sqlLib.Int, repairId)
    .execute('dbo.sp_Repairs_GetPrintDataById');

  const row = result?.recordset?.[0] || null;
  if (!row) {
    throw new AppError('Không tìm thấy phiếu sửa chữa để xuất PDF.', 404, 'NOT_FOUND');
  }
  return buildRepairTemplateData(row);
}

/**
 * Generates either the Repair Request PDF or Repair Inspection PDF via the shared 2-slot queue.
 *
 * @param {number} repairId
 * @param {'request' | 'inspection'} kind
 * @param {{ pool?: PromiseLike<any>, sql?: typeof defaultSql, pdfRenderer?: typeof renderDocxTemplateToPdf }} [options={}]
 */
export async function generateRepairPdf(repairId, kind, options = {}) {
  const templateData = await getRepairPrintData(repairId, options);

  const isInspection = kind === 'inspection';
  const templatePath = isInspection
    ? REPAIR_INSPECTION_TEMPLATE_PATH
    : REPAIR_REQUEST_TEMPLATE_PATH;
  const outputBaseName = isInspection
    ? `bien-ban-kiem-tra-thiet-bi-${repairId}`
    : `phieu-de-nghi-sua-chua-${repairId}`;
  const filename = `${outputBaseName}.pdf`;

  const renderer = options.pdfRenderer || renderDocxTemplateToPdf;
  const { pdfBuffer, slotId, elapsedMs } = await renderer({
    templatePath,
    data: templateData,
    outputBaseName
  });

  return {
    pdfBuffer,
    filename,
    slotId,
    elapsedMs,
    templateData
  };
}

export default {
  REPAIR_REQUEST_TEMPLATE_PATH,
  REPAIR_INSPECTION_TEMPLATE_PATH,
  getRepairsPaged,
  getRepairById,
  createRepair,
  updateRepair,
  deleteRepair,
  getAvailableDevicesForRepair,
  getRepairTechnicians,
  getSurveyUsers,
  getHardwareUnitsForRepair,
  getRepairReportDetail,
  upsertRepairReportDetail,
  buildRepairTemplateData,
  getRepairPrintData,
  generateRepairPdf
};
