/**
 * server/src/modules/itam/assignments/assignments.service.js
 * ITAM Device Assignments Service (`/api/v1/itam/assignments/*`):
 *  - Paged list (`dbo.sp_DeviceAssignments_Get_Paged` — Group B: dataFirst)
 *  - Detail (`dbo.sp_DeviceAssignments_GetById`)
 *  - Create (`dbo.sp_DeviceAssignments_Create` — blocks duplicate active assignment -> 409)
 *  - Update (`dbo.sp_DeviceAssignments_Update` — checks `rowVersion` -> 409 CONCURRENT_MODIFICATION)
 *  - Revoke (`dbo.sp_DeviceAssignments_Revoke` — preserves history + checks `rowVersion`)
 *  - 1-Step Transfer (`dbo.sp_DeviceAssignments_Transfer` — closes old & opens new in 1 Transaction)
 *  - Delete (`dbo.sp_DeviceAssignments_Delete` — admin only)
 *  - Handover & Revoke PDF (`dbo.sp_DeviceAssignments_GetPrintDataById` + shared 2-slot `docxReportService`)
 * Reference: docs/API-CONTRACTS.md Section 3.4, docs/DATA-SCHEMA.md Section 4.2 #1,
 *            db/sql/procedures/04_sp_assignments.sql.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';
import AppError from '../../../shared/AppError.js';
import { extractPagedRecordsets, parsePagination } from '../../../shared/pagination.js';
import { renderDocxTemplateToPdf } from '../../../shared/docxReportService.js';
import { getAllSettings } from '../../core/settings/settings.service.js';
import { getDepartmentsDropdown } from '../../core/departments/departments.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../../../../..');

export const HANDOVER_TEMPLATE_PATH = path.join(
  PROJECT_ROOT,
  'templates',
  'assignments',
  'handover-template.docx'
);

export const REVOKE_TEMPLATE_PATH = path.join(
  PROJECT_ROOT,
  'templates',
  'assignments',
  'revoke-template.docx'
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

function cleanText(val) {
  if (val === null || val === undefined) return '';
  return String(val);
}

function mapAssignmentRow(row) {
  if (!row) return null;
  const endDate = sanitizeDate(row.endDate);
  const isInactive = Boolean(row.isInactive);
  const isActive = !isInactive && !endDate;

  return {
    id: row.id,
    deviceId: row.deviceId,
    deptId: row.deptId,
    startDate: sanitizeDate(row.startDate),
    endDate,
    note: row.note ?? null,
    isInactive,
    isActive,
    rowVersion: serializeRowVersion(row.rowVersion),
    deviceCode: row.deviceCode ?? null,
    deviceName: row.deviceName ?? null,
    deptCode: row.deptCode ?? null,
    deptName: row.deptName ?? null,
    deviceType: row.deviceType ?? null,
    deviceTypeCode: row.deviceTypeCode ?? null,
    isPrinter: Boolean(row.isPrinter),
    isUnderRepair: Boolean(row.isUnderRepair)
  };
}

export async function getAssignmentsPaged(query = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const { page, limit, offset } = parsePagination(query);
  const status = query.status && ['active', 'revoked', 'all'].includes(query.status)
    ? query.status
    : 'active';
  const deviceName = query.deviceName ? String(query.deviceName).trim() : null;
  const deptName = query.deptName ? String(query.deptName).trim() : null;
  const deptId = Number.isInteger(query.deptId) ? query.deptId : null;
  const deviceId = Number.isInteger(query.deviceId) ? query.deviceId : null;

  const result = await pool
    .request()
    .input('pStatus', sqlLib.VarChar(10), status)
    .input('pDeviceNameSearch', sqlLib.NVarChar(100), deviceName)
    .input('pDeptNameSearch', sqlLib.NVarChar(100), deptName)
    .input('pOffset', sqlLib.Int, offset)
    .input('pLimit', sqlLib.Int, limit)
    .input('pDeptId', sqlLib.Int, deptId)
    .input('pDeviceId', sqlLib.Int, deviceId)
    .execute('dbo.sp_DeviceAssignments_Get_Paged');

  const extracted = extractPagedRecordsets(result, { page, limit, order: 'dataFirst' });
  return {
    items: extracted.items.map(mapAssignmentRow),
    pagination: extracted.pagination
  };
}

export async function getAssignmentById(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_DeviceAssignments_GetById');

  const row = result?.recordset?.[0] || null;
  if (!row) {
    throw new AppError('Không tìm thấy bản ghi bàn giao.', 404, 'NOT_FOUND');
  }
  return mapAssignmentRow(row);
}

export async function createAssignment(data, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pDeviceId', sqlLib.Int, data.deviceId)
    .input('pDeptId', sqlLib.Int, data.deptId)
    .input('pStartDate', sqlLib.DateTime, data.startDate)
    .input('pNote', sqlLib.NVarChar(200), data.note ?? null)
    .execute('dbo.sp_DeviceAssignments_Create');

  const createdRow = result?.recordset?.[0] || null;
  const newId = createdRow?.id ?? createdRow?.newId;
  if (!newId) {
    throw new AppError('Không thể tạo bản ghi bàn giao mới.', 500, 'INTERNAL_ERROR');
  }

  return getAssignmentById(newId, options);
}

export async function updateAssignment(id, data, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;
  const rowVersionBuf = parseRowVersionBuffer(data.rowVersion);

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pDeptId', sqlLib.Int, data.deptId)
    .input('pStartDate', sqlLib.DateTime, data.startDate)
    .input('pEndDate', sqlLib.DateTime, data.endDate ?? null)
    .input('pNote', sqlLib.NVarChar(200), data.note ?? null)
    .input('pRowVersion', sqlLib.VarBinary(8), rowVersionBuf)
    .execute('dbo.sp_DeviceAssignments_Update');

  return getAssignmentById(id, options);
}

export async function revokeAssignment(id, data = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;
  const rowVersionBuf = parseRowVersionBuffer(data.rowVersion);

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .input('pEndDate', sqlLib.DateTime, data.endDate ?? null)
    .input('pNote', sqlLib.NVarChar(200), data.note ?? null)
    .input('pRowVersion', sqlLib.VarBinary(8), rowVersionBuf)
    .execute('dbo.sp_DeviceAssignments_Revoke');

  return getAssignmentById(id, options);
}

export async function transferAssignment(id, data, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;
  const rowVersionBuf = parseRowVersionBuffer(data.rowVersion);

  const result = await pool
    .request()
    .input('pAssignmentId', sqlLib.Int, id)
    .input('pNewDeptId', sqlLib.Int, data.newDeptId)
    .input('pTransferDate', sqlLib.DateTime, data.transferDate ?? null)
    .input('pNote', sqlLib.NVarChar(200), data.note ?? null)
    .input('pRowVersion', sqlLib.VarBinary(8), rowVersionBuf)
    .execute('dbo.sp_DeviceAssignments_Transfer');

  const row = result?.recordset?.[0] || null;
  const newId = row?.newAssignmentId ?? row?.id;
  if (!newId) {
    throw new AppError('Không thể hoàn tất luân chuyển thiết bị.', 500, 'INTERNAL_ERROR');
  }

  const newAssignment = await getAssignmentById(newId, options);
  return {
    oldAssignmentId: row.oldAssignmentId ?? id,
    newAssignmentId: newId,
    oldDeptId: row.oldDeptId ?? null,
    newDeptId: row.newDeptId ?? data.newDeptId,
    assignment: newAssignment,
    ...newAssignment
  };
}

export async function deleteAssignment(id, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  await pool
    .request()
    .input('pId', sqlLib.Int, id)
    .execute('dbo.sp_DeviceAssignments_Delete');

  return { id };
}

/**
 * Fetches print data from `dbo.sp_DeviceAssignments_GetPrintDataById` matching all 21
 * `{{placeholder}}` tags in `docs/DATA-SCHEMA.md` Section 4.2 #1.
 */
export async function getAssignmentPrintData(assignmentId, deptRepName = null, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pAssignmentId', sqlLib.Int, assignmentId)
    .input('pDeptRepName', sqlLib.NVarChar(100), deptRepName || null)
    .execute('dbo.sp_DeviceAssignments_GetPrintDataById');

  const row = result?.recordset?.[0] || null;
  if (!row) {
    throw new AppError('Không tìm thấy bản ghi bàn giao để xuất biên bản.', 404, 'NOT_FOUND');
  }

  return {
    assignmentId: cleanText(row.assignmentId),
    handoverDate: cleanText(row.handoverDate),
    revokeDate: cleanText(row.revokeDate),
    day: cleanText(row.day),
    month: cleanText(row.month),
    year: cleanText(row.year),
    note: cleanText(row.note),
    deviceCode: cleanText(row.deviceCode),
    deviceName: cleanText(row.deviceName),
    deviceTypeName: cleanText(row.deviceTypeName),
    purchaseDate: cleanText(row.purchaseDate),
    warrantyDate: cleanText(row.warrantyDate),
    hardwareSummary: cleanText(row.hardwareSummary),
    fromDeptCode: cleanText(row.fromDeptCode),
    fromDeptName: cleanText(row.fromDeptName),
    toDeptCode: cleanText(row.toDeptCode),
    toDeptName: cleanText(row.toDeptName),
    itRepName: cleanText(row.itRepName),
    deptRepName: cleanText(row.deptRepName),
    adminHeadName: cleanText(row.adminHeadName),
    directorName: cleanText(row.directorName)
  };
}

async function resolveItDepartmentInfo(options = {}) {
  let itCode = 'PCNTT';
  let itName = 'Phòng Công Nghệ Thông Tin';
  try {
    const [settings, departments] = await Promise.all([
      getAllSettings(null, { pool: options.pool, sql: options.sql }),
      getDepartmentsDropdown({}, { pool: options.pool, sql: options.sql })
    ]);
    const settingRow = (settings || []).find((s) => s.settingKey === 'it_department_code');
    if (settingRow?.settingValue && String(settingRow.settingValue).trim()) {
      itCode = String(settingRow.settingValue).trim();
    }
    const matchedDept = (departments || []).find(
      (d) => String(d.code || '').trim().toUpperCase() === itCode.toUpperCase()
    );
    if (matchedDept?.name) {
      itName = matchedDept.name;
    }
  } catch {
    // Fallback to standard hospital IT department defaults
  }
  return { itCode, itName };
}

/**
 * Renders Handover or Revoke PDF via the shared 2-slot `docxReportService` queue.
 *
 * @param {number} assignmentId
 * @param {'handover' | 'revoke'} kind
 * @param {{ deptRepName?: string | null, pool?: PromiseLike<any>, sql?: typeof defaultSql, pdfRenderer?: typeof renderDocxTemplateToPdf }} [options={}]
 */
export async function generateAssignmentPdf(assignmentId, kind, options = {}) {
  const templateData = await getAssignmentPrintData(
    assignmentId,
    options.deptRepName || null,
    options
  );

  const isRevoke = kind === 'revoke';
  // For Revoke PDFs, the receiving/storing unit ("Đơn vị thu hồi / lưu kho") is always the IT Department
  // rather than the prior department from a previous transfer (`PREV` in sp_DeviceAssignments_GetPrintDataById).
  if (isRevoke) {
    const { itCode, itName } = await resolveItDepartmentInfo(options);
    templateData.fromDeptCode = itCode;
    templateData.fromDeptName = itName;
  }

  const templatePath = isRevoke ? REVOKE_TEMPLATE_PATH : HANDOVER_TEMPLATE_PATH;
  const outputBaseName = isRevoke
    ? `bien-ban-thu-hoi-${assignmentId}`
    : `bien-ban-ban-giao-${assignmentId}`;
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
  HANDOVER_TEMPLATE_PATH,
  REVOKE_TEMPLATE_PATH,
  getAssignmentsPaged,
  getAssignmentById,
  createAssignment,
  updateAssignment,
  revokeAssignment,
  transferAssignment,
  deleteAssignment,
  getAssignmentPrintData,
  generateAssignmentPdf
};
