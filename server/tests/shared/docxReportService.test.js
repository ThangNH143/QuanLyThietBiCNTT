/**
 * server/tests/shared/docxReportService.test.js
 * Phase 6 Task T6.1 Tests:
 *  1. LibreOffice Windows `-env:UserInstallation=file:///.../lo_profile_<1|2>` URI & CLI flags
 *  2. 10 parallel PDF jobs through 2 isolated slots (real spawned child processes, maxActive <= 2,
 *     both lo_profile_1 & lo_profile_2 used, 100% temp cleanup in `finally`, 0 leaked processes)
 *  3. Queue limit (> 20 waiting jobs) returns 429 TOO_MANY_REQUESTS immediately
 *  4. Timeout kills hung child process tree (`taskkill /PID <pid> /T /F` on Windows) & frees slot + temp dir
 *  5. `cleanupTempReports.js` deletes expired temp files/job dirs while preserving `lo_profile_1/2`
 *  6. All 4 Word templates (`templates/assignments/{handover,revoke}-template.docx` &
 *     `templates/repairs/{repair-request,repair-inspection}-template.docx`) render cleanly with `{{tag}}`
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import PizZip from 'pizzip';
import {
  DOCX_DELIMITERS,
  buildLibreOfficeArgs,
  buildLibreOfficeProfileUri,
  createDocxReportQueue,
  killProcessTree,
  renderDocxBuffer
} from '../../src/shared/docxReportService.js';
import {
  cleanupTempReports,
  isProtectedProfileEntry
} from '../../src/shared/cleanupTempReports.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../../..');

const HANDOVER_TEMPLATE = path.join(PROJECT_ROOT, 'templates', 'assignments', 'handover-template.docx');
const REVOKE_TEMPLATE = path.join(PROJECT_ROOT, 'templates', 'assignments', 'revoke-template.docx');
const REPAIR_REQUEST_TEMPLATE = path.join(PROJECT_ROOT, 'templates', 'repairs', 'repair-request-template.docx');
const REPAIR_INSPECTION_TEMPLATE = path.join(PROJECT_ROOT, 'templates', 'repairs', 'repair-inspection-template.docx');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('T6.1 - buildLibreOfficeProfileUri & CLI args emit Windows forward-slash -env:UserInstallation', () => {
  assert.deepEqual(DOCX_DELIMITERS, { start: '{{', end: '}}' });

  const profileDir = path.join(PROJECT_ROOT, 'temp', 'reports', 'lo_profile_1');
  const uri = buildLibreOfficeProfileUri(profileDir);
  assert.ok(uri.startsWith('file:///'), `Expected file:/// prefix, got ${uri}`);
  assert.ok(!uri.includes('\\'), `Expected forward slashes only, got ${uri}`);
  assert.ok(uri.endsWith('/temp/reports/lo_profile_1'), `Unexpected URI suffix: ${uri}`);

  const args = buildLibreOfficeArgs({
    profileDir,
    outputDir: path.join(PROJECT_ROOT, 'temp', 'reports', 'job_demo'),
    docxPath: path.join(PROJECT_ROOT, 'temp', 'reports', 'job_demo', 'demo.docx')
  });

  assert.ok(args.includes('--headless'));
  assert.ok(args.includes(`-env:UserInstallation=${uri}`));
  assert.ok(args.includes('--convert-to'));
  assert.ok(args.includes('pdf'));
  assert.ok(args.includes('--outdir'));
});

test('T6.1 - 10 parallel PDF jobs complete through 2 isolated slots with zero leaked temp files', async () => {
  const tmpDir = makeTempDir('qltb-pdf-10jobs-');
  const mockSofficeScript = path.join(tmpDir, 'mock-soffice.mjs');

  // Real Node child script that behaves like headless soffice.exe:
  // parses --outdir & input docx path, sleeps briefly, writes a real %PDF-1.4 payload
  fs.writeFileSync(
    mockSofficeScript,
    `
import fs from 'node:fs';
import path from 'node:path';
const args = process.argv.slice(2);
const outIdx = args.indexOf('--outdir');
const outDir = outIdx >= 0 ? args[outIdx + 1] : '';
const docxPath = args[args.length - 1];
const userInst = args.find((a) => a.startsWith('-env:UserInstallation=')) || '';
if (!userInst.startsWith('-env:UserInstallation=file:///') || userInst.includes('\\\\')) {
  console.error('Invalid UserInstallation arg:', userInst);
  process.exit(2);
}
const base = path.basename(docxPath, '.docx');
setTimeout(() => {
  const pdfPath = path.join(outDir, base + '.pdf');
  const payload = '%PDF-1.4\\n% ' + userInst + '\\n%%EOF\\n';
  fs.writeFileSync(pdfPath, payload);
  process.exit(0);
}, 60);
`,
    'utf8'
  );

  let activeNow = 0;
  let maxObservedConcurrency = 0;
  const seenProfileArgs = new Set();

  const queue = createDocxReportQueue({
    maxConcurrent: 2,
    queueLimit: 20,
    timeoutMs: 10_000,
    sofficePath: process.execPath,
    tempReportsDir: tmpDir,
    allowWordFallback: false,
    spawnImpl(_cmd, args, options) {
      activeNow += 1;
      if (activeNow > maxObservedConcurrency) {
        maxObservedConcurrency = activeNow;
      }
      const userInst = args.find((a) => a.startsWith('-env:UserInstallation='));
      if (userInst) seenProfileArgs.add(userInst);

      const child = spawn(process.execPath, [mockSofficeScript, ...args], options);
      child.once('close', () => {
        activeNow -= 1;
      });
      return child;
    }
  });

  try {
    const jobs = Array.from({ length: 10 }, (_, idx) =>
      queue.renderDocxTemplateToPdf({
        templatePath: HANDOVER_TEMPLATE,
        outputBaseName: `parallel-job-${idx + 1}`,
        data: {
          assignmentId: String(idx + 1),
          handoverDate: '01/12/2026',
          revokeDate: '',
          day: '01',
          month: '12',
          year: '2026',
          note: `Song song #${idx + 1}`,
          deviceCode: `DEV-${idx + 1}`,
          deviceName: `Máy tính test ${idx + 1}`,
          deviceTypeName: 'Máy tính',
          purchaseDate: '01/01/2026',
          warrantyDate: '01/01/2028',
          hardwareSummary: 'CPU Core i5, RAM 16GB',
          fromDeptCode: 'PCNTT',
          fromDeptName: 'Phòng Công Nghệ Thông Tin',
          toDeptCode: 'KNOI',
          toDeptName: 'Khoa Nội',
          itRepName: 'KS. CNTT',
          deptRepName: '',
          adminHeadName: 'TP. HCQT',
          directorName: 'Giám đốc'
        }
      })
    );

    const results = await Promise.all(jobs);
    assert.equal(results.length, 10);
    for (const res of results) {
      assert.ok(Buffer.isBuffer(res.pdfBuffer));
      assert.equal(res.pdfBuffer.subarray(0, 4).toString('ascii'), '%PDF');
      assert.ok(res.slotId === 1 || res.slotId === 2);
    }

    assert.equal(maxObservedConcurrency, 2, 'Must enforce exactly 2 concurrent PDF slots');
    assert.equal(seenProfileArgs.size, 2, 'Must exercise both lo_profile_1 and lo_profile_2');
    for (const arg of seenProfileArgs) {
      assert.match(arg, /^-env:UserInstallation=file:\/\/\/.+\/lo_profile_[12]$/);
    }

    const stats = queue.getStats();
    assert.equal(stats.activeCount, 0);
    assert.equal(stats.waitingCount, 0);
    assert.equal(stats.totalCompleted, 10);
    assert.equal(stats.totalFailed, 0);

    // Verify `finally` deleted every job_* folder and left only lo_profile_1, lo_profile_2, and mock script
    const remaining = fs.readdirSync(tmpDir);
    const leakedJobs = remaining.filter((name) => name.startsWith('job_') || name.endsWith('.docx') || name.endsWith('.pdf'));
    assert.deepEqual(leakedJobs, [], 'No temporary job directories or files may remain after completion');
    assert.ok(remaining.includes('lo_profile_1'));
    assert.ok(remaining.includes('lo_profile_2'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('T6.1 - Queue limit > 20 immediately returns HTTP 429 TOO_MANY_REQUESTS', async () => {
  const tmpDir = makeTempDir('qltb-pdf-limit-');
  /** @type {Array<() => void>} */
  const gates = [];

  const queue = createDocxReportQueue({
    maxConcurrent: 2,
    queueLimit: 20,
    timeoutMs: 10_000,
    tempReportsDir: tmpDir,
    allowWordFallback: false,
    async customConverter({ pdfPath }) {
      await new Promise((resolve) => {
        gates.push(resolve);
      });
      fs.writeFileSync(pdfPath, '%PDF-1.4\n%%EOF\n');
    }
  });

  try {
    // 2 active + 20 queued = 22 accepted jobs
    const acceptedPromises = Array.from({ length: 22 }, (_, i) =>
      queue.renderDocxTemplateToPdf({
        templatePath: REVOKE_TEMPLATE,
        outputBaseName: `queued-${i}`,
        data: { assignmentId: String(i) }
      })
    );

    // Allow microtasks to enqueue all 22 jobs
    await new Promise((r) => setTimeout(r, 20));
    const midStats = queue.getStats();
    assert.equal(midStats.activeCount, 2);
    assert.equal(midStats.waitingCount, 20);

    // 23rd job MUST immediately reject with 429 TOO_MANY_REQUESTS
    await assert.rejects(
      () =>
        queue.renderDocxTemplateToPdf({
          templatePath: REVOKE_TEMPLATE,
          outputBaseName: 'overflow-23',
          data: { assignmentId: '23' }
        }),
      (err) => err?.statusCode === 429 && err?.code === 'TOO_MANY_REQUESTS'
    );

    // Drain all 22 jobs cleanly
    const drainTimer = setInterval(() => {
      while (gates.length > 0) {
        const fn = gates.shift();
        fn?.();
      }
    }, 5);

    try {
      const done = await Promise.all(acceptedPromises);
      assert.equal(done.length, 22);
    } finally {
      clearInterval(drainTimer);
    }

    assert.equal(queue.getStats().activeCount, 0);
    assert.equal(queue.getStats().waitingCount, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('T6.1 - Hanging converter process is killed on timeout via killProcessTree (taskkill /T /F) and cleans up temp dir', async () => {
  const tmpDir = makeTempDir('qltb-pdf-timeout-');
  const hangScript = path.join(tmpDir, 'hang-soffice.mjs');
  fs.writeFileSync(hangScript, 'setInterval(() => {}, 1000);\n', 'utf8');

  let spawnedPid = null;
  let killedPid = null;

  const queue = createDocxReportQueue({
    maxConcurrent: 2,
    queueLimit: 5,
    timeoutMs: 250,
    sofficePath: process.execPath,
    tempReportsDir: tmpDir,
    allowWordFallback: false,
    spawnImpl(_cmd, _args, options) {
      const child = spawn(process.execPath, [hangScript], options);
      spawnedPid = child.pid;
      return child;
    },
    async killTreeImpl(pid) {
      killedPid = pid;
      await killProcessTree(pid);
    }
  });

  try {
    await assert.rejects(
      () =>
        queue.renderDocxTemplateToPdf({
          templatePath: HANDOVER_TEMPLATE,
          outputBaseName: 'timeout-job',
          data: { assignmentId: '999' }
        }),
      (err) => err?.statusCode === 504
    );

    assert.ok(spawnedPid && spawnedPid > 0);
    assert.equal(killedPid, spawnedPid);

    // Confirm hung process is genuinely terminated
    await new Promise((r) => setTimeout(r, 150));
    let stillAlive = false;
    try {
      process.kill(spawnedPid, 0);
      stillAlive = true;
    } catch {
      stillAlive = false;
    }
    assert.equal(stillAlive, false, 'Timed-out child process must be killed with zero leak');

    // Confirm slot freed and job_* directory deleted
    assert.equal(queue.getStats().activeCount, 0);
    const leaked = fs.readdirSync(tmpDir).filter((n) => n.startsWith('job_'));
    assert.deepEqual(leaked, []);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('T6.1 - cleanupTempReports deletes stale files/job dirs while strictly preserving lo_profile_1 & lo_profile_2', () => {
  const tmpDir = makeTempDir('qltb-cleanup-');
  try {
    const profile1 = path.join(tmpDir, 'lo_profile_1');
    const profile2 = path.join(tmpDir, 'lo_profile_2');
    const staleJobDir = path.join(tmpDir, 'job_old_abc123');
    const stalePdf = path.join(tmpDir, 'old-report.pdf');
    const staleDocx = path.join(tmpDir, 'old-report.docx');
    const freshPdf = path.join(tmpDir, 'fresh-report.pdf');

    fs.mkdirSync(profile1, { recursive: true });
    fs.mkdirSync(profile2, { recursive: true });
    fs.mkdirSync(staleJobDir, { recursive: true });
    fs.writeFileSync(path.join(profile1, 'registrymodifications.xcu'), '<xml/>');
    fs.writeFileSync(path.join(staleJobDir, 'temp.docx'), 'old');
    fs.writeFileSync(stalePdf, '%PDF-1.4');
    fs.writeFileSync(staleDocx, 'docx');
    fs.writeFileSync(freshPdf, '%PDF-1.4');

    const oldTime = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2 hours ago
    fs.utimesSync(profile1, oldTime, oldTime);
    fs.utimesSync(profile2, oldTime, oldTime);
    fs.utimesSync(staleJobDir, oldTime, oldTime);
    fs.utimesSync(stalePdf, oldTime, oldTime);
    fs.utimesSync(staleDocx, oldTime, oldTime);

    assert.equal(isProtectedProfileEntry('lo_profile_1'), true);
    assert.equal(isProtectedProfileEntry('lo_profile_2'), true);
    assert.equal(isProtectedProfileEntry('job_old_abc123'), false);

    const summary = cleanupTempReports({
      dir: tmpDir,
      maxAgeMs: 30 * 60 * 1000
    });

    assert.equal(summary.removedFiles, 2);
    assert.equal(summary.removedDirs, 1);
    assert.ok(summary.skippedProtected.includes('lo_profile_1'));
    assert.ok(summary.skippedProtected.includes('lo_profile_2'));
    assert.equal(summary.errors.length, 0);

    assert.equal(fs.existsSync(profile1), true, 'lo_profile_1 MUST be preserved');
    assert.equal(fs.existsSync(profile2), true, 'lo_profile_2 MUST be preserved');
    assert.equal(fs.existsSync(freshPdf), true, 'Fresh PDF MUST be preserved');
    assert.equal(fs.existsSync(stalePdf), false);
    assert.equal(fs.existsSync(staleDocx), false);
    assert.equal(fs.existsSync(staleJobDir), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('T6.1 - All 4 hospital Word templates render cleanly with {{placeholder}} delimiters and 0 leftover tags', () => {
  const assignmentSample = {
    assignmentId: '501',
    handoverDate: '01/12/2026',
    revokeDate: '15/12/2026',
    day: '01',
    month: '12',
    year: '2026',
    note: 'Bàn giao đủ bộ phụ kiện',
    deviceCode: 'PC-NOI-01',
    deviceName: 'Máy tính Văn phòng',
    deviceTypeName: 'Máy tính',
    purchaseDate: '10/01/2025',
    warrantyDate: '10/01/2028',
    hardwareSummary: 'CPU Core i5 (PC-NOI-01-CPU-1), RAM 8GB (PC-NOI-01-RAM-1)',
    fromDeptCode: 'PCNTT',
    fromDeptName: 'Phòng Công Nghệ Thông Tin',
    toDeptCode: 'KNOI',
    toDeptName: 'Khoa Nội Tổng Hợp',
    itRepName: 'KS. Nguyễn Văn CNTT',
    deptRepName: 'ĐD. Trần Thị Khoa',
    adminHeadName: 'CN. Lê Văn HCQT',
    directorName: 'BS.CKII Phạm Giám Đốc'
  };

  for (const tpl of [HANDOVER_TEMPLATE, REVOKE_TEMPLATE]) {
    const buf = renderDocxBuffer(tpl, assignmentSample);
    const xml = new PizZip(buf).files['word/document.xml'].asText();
    assert.equal((xml.match(/\{\{[^}]+\}\}/g) || []).length, 0, `Leftover tags in ${tpl}`);
    assert.ok(xml.includes('BỆNH VIỆN ĐKKV LONG KHÁNH'));
    assert.ok(xml.includes('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM'));
    assert.ok(xml.includes('PC-NOI-01'));
    assert.ok(xml.includes('BS.CKII Phạm Giám Đốc'));
  }

  const repairSample = {
    repairId: '99',
    deviceCode: 'PC-NOI-01',
    deviceName: 'Máy tính Văn phòng — Linh kiện: RAM 8GB (R-01), SSD 256GB (S-01)',
    deviceType: 'Máy tính',
    serialNumber: 'SN1, SN2',
    hardwareName: 'RAM 8GB (R-01), SSD 256GB (S-01)',
    deptName: 'Khoa Nội Tổng Hợp',
    deviceUseDate: '01/02/2025',
    damageDescription: 'Máy không lên nguồn, lỗi RAM và SSD',
    surveyResult: 'Kiểm tra xác định hỏng thanh RAM 8GB và ổ SSD 256GB',
    surveyPerson1Name: 'KTV 1',
    surveyPerson1Date: '01/12/2026',
    surveyPerson2Name: 'KTV 2',
    surveyPerson2Date: '01/12/2026',
    surveyPerson3Name: '',
    surveyPerson3Date: '',
    repairMethodInternalChecked: '☑',
    repairMethodExternalChecked: '☐',
    expectedRepairHours: '2',
    expectedStartTime: '08:00',
    expectedEndTime: '10:00',
    estimatedCost: '1.500.000đ',
    actualRepairHours: '1.5',
    actualStartTime: '08:00',
    actualEndTime: '09:30',
    repairResultPassedChecked: '☑',
    repairResultFailedChecked: '☐',
    repairResultOther: '',
    repairContent: 'Thay mới RAM 8GB và SSD 256GB, cài đặt lại hệ điều hành',
    operationPassedChecked: '☑',
    operationFailedChecked: '☐',
    acceptancePassedChecked: '☑',
    acceptanceFailedChecked: '☐',
    acceptanceNote: 'Hoạt động ổn định',
    departmentRepresentativeName: 'ĐD. Khoa Nội',
    financeDeptHeadName: 'CN. TP TCKT',
    adminDeptHeadName: 'CN. TP HCQT',
    directorName: 'BS. Giám Đốc',
    repairTechnicianName: 'KTV 1',
    itRepresentativeName: 'KS. Đại Diện CNTT',
    inspectionResult: 'Máy không lên nguồn, lỗi RAM và SSD',
    repairSuggestion: 'Thay mới RAM 8GB và SSD 256GB',
    reportDay: '01',
    reportMonth: '12',
    reportYear: '2026'
  };

  for (const tpl of [REPAIR_REQUEST_TEMPLATE, REPAIR_INSPECTION_TEMPLATE]) {
    const buf = renderDocxBuffer(tpl, repairSample);
    const xml = new PizZip(buf).files['word/document.xml'].asText();
    assert.equal((xml.match(/\{\{[^}]+\}\}/g) || []).length, 0, `Leftover tags in ${tpl}`);
    assert.ok(xml.includes('Khoa Nội Tổng Hợp'));
    assert.ok(xml.includes('RAM 8GB (R-01), SSD 256GB (S-01)'));
  }
});
