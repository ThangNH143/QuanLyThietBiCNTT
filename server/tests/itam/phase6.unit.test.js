/**
 * server/tests/itam/phase6.unit.test.js
 * Pure unit & regression tests (zero DB/network dependency) for Phase 6 T6.2 & T6.3:
 *  1. Repairs validators: optionalDecimalSchema preserves null/empty/whitespace as null (never 0!),
 *     preserves explicit 0 and decimals, rejects invalid strings/booleans in Vietnamese, and blocks
 *     > 20 combined unique hardware units (hardwareUnitIds + hardwareUnitId).
 *  2. Repairs print builder: avoids repeating deviceType prefix when deviceName already starts with it,
 *     appends STRING_AGG hardware list, formats money cleanly (null -> '', 0 -> '0đ', 1500000 -> '1.500.000đ'),
 *     and zero-pads reportDay/reportMonth.
 *  3. Assignments Revoke vs Handover PDF: after a Khoa A -> Khoa B transfer, Handover PDF keeps
 *     fromDept = Khoa A while Revoke PDF resolves storing unit (`fromDept`) to IT Department from
 *     SystemSettings (`it_department_code`), rendering both DOCX templates cleanly with 0 leftover tags.
 *  4. Assignments validators: edge cases for dates, endDate < startDate, empty revoke body, and rowVersion.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import PizZip from 'pizzip';
import {
  createRepairSchema,
  updateRepairSchema,
  upsertRepairReportDetailSchema
} from '../../src/modules/itam/repairs/repairs.validators.js';
import { buildRepairTemplateData } from '../../src/modules/itam/repairs/repairs.service.js';
import {
  createAssignmentSchema,
  revokeAssignmentSchema,
  transferAssignmentSchema,
  updateAssignmentSchema
} from '../../src/modules/itam/assignments/assignments.validators.js';
import {
  HANDOVER_TEMPLATE_PATH,
  REVOKE_TEMPLATE_PATH,
  generateAssignmentPdf
} from '../../src/modules/itam/assignments/assignments.service.js';
import { renderDocxBuffer } from '../../src/shared/docxReportService.js';

test('T6.3 Unit - optionalDecimalSchema preserves null/empty/whitespace as null (never 0) and rejects invalid values in Vietnamese', () => {
  const emptyParsed = upsertRepairReportDetailSchema.parse({
    expectedRepairHours: '',
    estimatedCost: null,
    actualRepairHours: '   '
  });
  assert.equal(emptyParsed.expectedRepairHours, null);
  assert.equal(emptyParsed.estimatedCost, null);
  assert.equal(emptyParsed.actualRepairHours, null);

  const zeroAndDecimalParsed = upsertRepairReportDetailSchema.parse({
    expectedRepairHours: 0,
    estimatedCost: '0',
    actualRepairHours: '2.5'
  });
  assert.equal(zeroAndDecimalParsed.expectedRepairHours, 0);
  assert.equal(zeroAndDecimalParsed.estimatedCost, 0);
  assert.equal(zeroAndDecimalParsed.actualRepairHours, 2.5);

  const invalidStr = upsertRepairReportDetailSchema.safeParse({
    expectedRepairHours: 'abc'
  });
  assert.equal(invalidStr.success, false);
  assert.equal(invalidStr.error.issues[0].message, 'Giá trị phải là số hợp lệ.');

  const invalidBool = upsertRepairReportDetailSchema.safeParse({
    estimatedCost: true
  });
  assert.equal(invalidBool.success, false);
  assert.equal(invalidBool.error.issues[0].message, 'Giá trị phải là số hợp lệ.');

  const negativeNum = upsertRepairReportDetailSchema.safeParse({
    actualRepairHours: -0.5
  });
  assert.equal(negativeNum.success, false);
});

test('T6.3 Unit - createRepairSchema & updateRepairSchema enforce <= 20 combined units and date rules', () => {
  const over20Arr = createRepairSchema.safeParse({
    deviceId: 10,
    hardwareUnitIds: Array.from({ length: 21 }, (_, idx) => idx + 1),
    brokenDate: '01/12/2026'
  });
  assert.equal(over20Arr.success, false);
  assert.match(over20Arr.error.issues[0].message, /tối đa 20 linh kiện/);

  const over20Combined = createRepairSchema.safeParse({
    deviceId: 10,
    hardwareUnitId: 999,
    hardwareUnitIds: Array.from({ length: 20 }, (_, idx) => idx + 1),
    brokenDate: '2026-12-01'
  });
  assert.equal(over20Combined.success, false);
  assert.match(over20Combined.error.issues[0].message, /tối đa 20 linh kiện/);

  // Duplicate ID across hardwareUnitId and hardwareUnitIds still counts as 20 unique units -> valid
  const exact20Dup = createRepairSchema.safeParse({
    deviceId: 10,
    hardwareUnitId: 1,
    hardwareUnitIds: Array.from({ length: 20 }, (_, idx) => idx + 1),
    brokenDate: '2026-12-01'
  });
  assert.equal(exact20Dup.success, true);

  // Completed without repairDate -> rejected
  const missingRepairDate = updateRepairSchema.safeParse({
    deviceId: 10,
    hardwareUnitIds: [],
    brokenDate: '2026-12-01',
    repairDate: null,
    status: 'completed'
  });
  assert.equal(missingRepairDate.success, false);

  // repairDate < brokenDate across mixed dd/MM/yyyy and yyyy-MM-dd -> rejected
  const invertedDates = updateRepairSchema.safeParse({
    deviceId: 10,
    hardwareUnitIds: [],
    brokenDate: '15/02/2026',
    repairDate: '2026-02-14',
    status: 'completed'
  });
  assert.equal(invertedDates.success, false);
});

test('T6.3 Unit - buildRepairTemplateData avoids duplicated deviceType prefix, appends STRING_AGG units & formats currency/dates', () => {
  const fixedNow = new Date(2026, 2, 5); // 05/03/2026

  const dedup = buildRepairTemplateData(
    {
      repairId: 77,
      deviceCode: 'PC-01',
      deviceType: 'Máy tính',
      deviceName: 'Máy tính Văn phòng Khoa Nội',
      hardwareName: 'RAM 8GB (R-01), SSD 256GB (S-01)',
      estimatedCost: 1500000,
      expectedRepairHours: 2.5,
      actualRepairHours: null,
      brokenDate: new Date(Date.UTC(2026, 1, 15))
    },
    fixedNow
  );
  assert.equal(
    dedup.deviceName,
    'Máy tính Văn phòng Khoa Nội (Linh kiện: RAM 8GB (R-01), SSD 256GB (S-01))'
  );
  assert.equal(dedup.estimatedCost, '1.500.000đ');
  assert.equal(dedup.expectedRepairHours, '2.5');
  assert.equal(dedup.actualRepairHours, '');
  assert.equal(dedup.brokenDate, '15/02/2026');
  assert.equal(dedup.reportDay, '05');
  assert.equal(dedup.reportMonth, '03');
  assert.equal(dedup.reportYear, '2026');

  const prefixed = buildRepairTemplateData(
    {
      deviceType: 'Máy tính',
      deviceName: 'XETNGHIEM015VIP',
      hardwareName: 'Toàn bộ thiết bị',
      estimatedCost: null
    },
    fixedNow
  );
  assert.equal(prefixed.deviceName, 'Máy tính XETNGHIEM015VIP');
  assert.equal(prefixed.estimatedCost, '');
});

test('T6.2 Unit - generateAssignmentPdf uses Khoa A on Handover PDF and IT Dept (PCNTT) on Revoke PDF after a Transfer', async () => {
  const mockPool = {
    request() {
      const inputs = {};
      return {
        input(name, _type, value) {
          inputs[name] = value;
          return this;
        },
        async execute(spName) {
          if (spName === 'dbo.sp_DeviceAssignments_GetPrintDataById') {
            return {
              recordset: [
                {
                  assignmentId: inputs.pAssignmentId,
                  handoverDate: '01/04/2026',
                  revokeDate: '01/05/2026',
                  day: '01',
                  month: '05',
                  year: '2026',
                  note: 'Luân chuyển từ Khoa Nội sang Khoa Ngoại rồi thu hồi',
                  deviceCode: 'PC-TEST-01',
                  deviceName: 'Máy tính Trạm Test',
                  deviceTypeName: 'Máy tính',
                  purchaseDate: '10/01/2025',
                  warrantyDate: '10/01/2028',
                  hardwareSummary: 'CPU i5 (U-1), RAM 16GB (U-2)',
                  // PREV assignment from SP is Khoa Nội (before transfer to Khoa Ngoại)
                  fromDeptCode: 'KNOI',
                  fromDeptName: 'Khoa Nội Tổng Hợp',
                  toDeptCode: 'KNGOAI',
                  toDeptName: 'Khoa Ngoại Chấn Thương',
                  itRepName: 'KS. Nguyễn Hoàng Thắng',
                  deptRepName: inputs.pDeptRepName || '',
                  adminHeadName: 'CN. TP HCQT',
                  directorName: 'BS.CKII Giám Đốc'
                }
              ]
            };
          }
          if (spName === 'dbo.sp_SystemSettings_GetAll') {
            return {
              recordset: [{ settingKey: 'it_department_code', settingValue: 'PCNTT' }]
            };
          }
          if (spName === 'dbo.sp_Departments_GetDropdown') {
            return {
              recordset: [
                { id: 1, code: 'KNOI', name: 'Khoa Nội Tổng Hợp', isInactive: 0 },
                { id: 2, code: 'KNGOAI', name: 'Khoa Ngoại Chấn Thương', isInactive: 0 },
                { id: 295, code: 'PCNTT', name: 'Phòng Công Nghệ Thông Tin', isInactive: 0 }
              ]
            };
          }
          throw new Error(`Unexpected SP call: ${spName}`);
        }
      };
    }
  };

  let capturedHandoverDocx = null;
  const handoverRes = await generateAssignmentPdf(888, 'handover', {
    deptRepName: 'ĐD. Khoa Ngoại',
    pool: Promise.resolve(mockPool),
    async pdfRenderer({ templatePath, data }) {
      assert.equal(templatePath, HANDOVER_TEMPLATE_PATH);
      capturedHandoverDocx = renderDocxBuffer(templatePath, data);
      return { pdfBuffer: Buffer.from('%PDF-1.4\n%%EOF\n'), slotId: 1, elapsedMs: 5 };
    }
  });
  assert.equal(handoverRes.templateData.fromDeptCode, 'KNOI');
  assert.equal(handoverRes.templateData.fromDeptName, 'Khoa Nội Tổng Hợp');
  assert.equal(handoverRes.templateData.toDeptCode, 'KNGOAI');

  const handoverXml = new PizZip(capturedHandoverDocx).files['word/document.xml'].asText();
  assert.equal((handoverXml.match(/\{\{[^}]+\}\}/g) || []).length, 0);
  assert.ok(handoverXml.includes('Khoa Nội Tổng Hợp (Mã: KNOI)'));
  assert.ok(handoverXml.includes('Khoa Ngoại Chấn Thương (Mã: KNGOAI)'));

  let capturedRevokeDocx = null;
  const revokeRes = await generateAssignmentPdf(888, 'revoke', {
    deptRepName: 'ĐD. Khoa Ngoại',
    pool: Promise.resolve(mockPool),
    async pdfRenderer({ templatePath, data }) {
      assert.equal(templatePath, REVOKE_TEMPLATE_PATH);
      capturedRevokeDocx = renderDocxBuffer(templatePath, data);
      return { pdfBuffer: Buffer.from('%PDF-1.4\n%%EOF\n'), slotId: 2, elapsedMs: 5 };
    }
  });
  // Regression assertion: Revoke PDF storing unit MUST be IT Department (PCNTT), NOT Khoa Nội!
  assert.equal(revokeRes.templateData.fromDeptCode, 'PCNTT');
  assert.equal(revokeRes.templateData.fromDeptName, 'Phòng Công Nghệ Thông Tin');
  assert.equal(revokeRes.templateData.toDeptCode, 'KNGOAI');

  const revokeXml = new PizZip(capturedRevokeDocx).files['word/document.xml'].asText();
  assert.equal((revokeXml.match(/\{\{[^}]+\}\}/g) || []).length, 0);
  assert.ok(revokeXml.includes('Phòng Công Nghệ Thông Tin (Mã: PCNTT)'));
  assert.ok(!revokeXml.includes('Khoa Nội Tổng Hợp (Mã: KNOI)'));
});

test('T6.2 Unit - Assignments validators enforce date formats, endDate >= startDate, and optional revoke body', () => {
  const validCreate = createAssignmentSchema.safeParse({
    deviceId: 12,
    deptId: 5,
    startDate: '01/12/2026',
    note: 'Bàn giao mới'
  });
  assert.equal(validCreate.success, true);

  const badUpdate = updateAssignmentSchema.safeParse({
    deptId: 5,
    startDate: '10/12/2026',
    endDate: '05/12/2026'
  });
  assert.equal(badUpdate.success, false);
  assert.equal(badUpdate.error.issues[0].path[0], 'endDate');

  const emptyRevoke = revokeAssignmentSchema.safeParse(undefined);
  assert.equal(emptyRevoke.success, true);

  const validTransfer = transferAssignmentSchema.safeParse({
    newDeptId: 7,
    transferDate: '2026-12-05',
    rowVersion: 'AAAAAAAAAAE='
  });
  assert.equal(validTransfer.success, true);
});
