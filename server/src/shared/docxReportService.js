/**
 * server/src/shared/docxReportService.js
 * Shared DOCX -> PDF Rendering Service with 2-Slot LibreOffice Profile-Isolated Queue.
 * Reference: docs/ARCHITECTURE.md Section 2.3, docs/DATA-SCHEMA.md Section 4.2,
 *            docs/IMPLEMENTATION-PLAN.md T6.1.
 *
 * Key Guarantees:
 *  1. `docxtemplater` strictly uses double curly delimiters `{ start: '{{', end: '}}' }`.
 *  2. Fixed 2-slot concurrency pool (`PDF_MAX_CONCURRENT = 2`), each bound to an isolated Windows
 *     LibreOffice profile passed via:
 *     `-env:UserInstallation=file:///<abs_path_forward_slashes>/temp/reports/lo_profile_<1|2>`
 *     so concurrent `soffice.exe` instances never deadlock on `%APPDATA%\LibreOffice`.
 *  3. Hard waiting queue cap (`PDF_QUEUE_LIMIT = 20`); requests exceeding the cap immediately fail
 *     with HTTP `429 TOO_MANY_REQUESTS`.
 *  4. Per-job execution timeout (`PDF_TIMEOUT_MS = 60000`); hanging processes are terminated cleanly
 *     via `taskkill /PID <pid> /T /F` on Windows (`SIGKILL` on POSIX).
 *  5. Isolated per-job temp directory is ALWAYS deleted inside `finally`, while `lo_profile_1/2`
 *     directories are preserved.
 *  6. On local Windows DEV workstations where `soffice.exe` is not installed (see AS-IS-BASELINE.md #1),
 *     an optional non-production fallback invokes local Microsoft Word COM inside a timeout-guarded
 *     child process through the exact same queue and cleanup lifecycle. Whenever `soffice.exe` exists
 *     at `LIBREOFFICE_PATH`, LibreOffice is ALWAYS used exclusively.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import env from '../config/env.js';
import AppError from './AppError.js';
import { DEFAULT_TEMP_REPORTS_DIR } from './cleanupTempReports.js';

export const DOCX_DELIMITERS = Object.freeze({
  start: '{{',
  end: '}}'
});

const WORD_EXECUTABLE_CANDIDATES = [
  'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE',
  'C:\\Program Files (x86)\\Microsoft Office\\root\\Office16\\WINWORD.EXE',
  'C:\\Program Files\\Microsoft Office\\Office16\\WINWORD.EXE',
  'C:\\Program Files (x86)\\Microsoft Office\\Office16\\WINWORD.EXE'
];

let loggedWordFallbackNotice = false;

/**
 * Converts an absolute local directory path into a LibreOffice `file:///` URI with forward slashes.
 * Example (Windows): `G:\QuanLyThietBiCNTT\temp\reports\lo_profile_1`
 *                 -> `file:///G:/QuanLyThietBiCNTT/temp/reports/lo_profile_1`
 *
 * @param {string} absProfileDir
 * @returns {string}
 */
export function buildLibreOfficeProfileUri(absProfileDir) {
  const resolved = path.resolve(absProfileDir);
  const forwardSlashes = resolved.replace(/\\/g, '/').replace(/^\/+/, '');
  const encoded = forwardSlashes
    .split('/')
    .map((segment, index) => {
      // Keep Windows drive letter colon unencoded (`G:`)
      if (index === 0 && /^[A-Za-z]:$/.test(segment)) {
        return segment;
      }
      return encodeURIComponent(segment);
    })
    .join('/');
  return `file:///${encoded}`;
}

/**
 * Builds the exact CLI arguments for headless LibreOffice DOCX -> PDF conversion with
 * isolated per-slot `-env:UserInstallation=file:///...` profile flag.
 *
 * @param {{ profileDir: string, outputDir: string, docxPath: string }} params
 * @returns {string[]}
 */
export function buildLibreOfficeArgs({ profileDir, outputDir, docxPath }) {
  const profileUri = buildLibreOfficeProfileUri(profileDir);
  return [
    '--headless',
    '--nologo',
    '--nofirststartwizard',
    '--norestore',
    `-env:UserInstallation=${profileUri}`,
    '--convert-to',
    'pdf',
    '--outdir',
    outputDir,
    docxPath
  ];
}

/**
 * Forcefully kills a child process and its entire child process tree.
 * Uses `taskkill /PID <pid> /T /F` on Windows (`ARCHITECTURE.md` 2.3).
 *
 * @param {number | undefined} pid
 * @param {{ platform?: string, execFileImpl?: typeof execFile }} [options={}]
 * @returns {Promise<void>}
 */
export function killProcessTree(pid, options = {}) {
  if (!pid || !Number.isInteger(pid) || pid <= 0) {
    return Promise.resolve();
  }

  const platform = options.platform || process.platform;
  const execFileFn = options.execFileImpl || execFile;

  if (platform === 'win32') {
    return new Promise((resolve) => {
      execFileFn(
        'taskkill',
        ['/PID', String(pid), '/T', '/F'],
        { windowsHide: true, timeout: 3_000 },
        (err) => {
          if (err) {
            try {
              process.kill(pid, 'SIGKILL');
            } catch {
              // Process already exited
            }
          }
          resolve();
        }
      );
    });
  }

  return new Promise((resolve) => {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // Process already exited
      }
    }
    resolve();
  });
}

/**
 * Renders a `.docx` template buffer in-memory using `PizZip` + `Docxtemplater`
 * with mandatory double curly delimiters `{{tag}}`.
 *
 * @param {string} templatePath
 * @param {Record<string, any>} data
 * @returns {Buffer}
 */
export function renderDocxBuffer(templatePath, data = {}) {
  if (!templatePath || !fs.existsSync(templatePath)) {
    throw new AppError(
      `Không tìm thấy tệp mẫu biểu mẫu Word: ${path.basename(String(templatePath || ''))}`,
      500,
      'INTERNAL_ERROR'
    );
  }

  const templateBinary = fs.readFileSync(templatePath, 'binary');
  const zip = new PizZip(templateBinary);

  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: {
      start: DOCX_DELIMITERS.start,
      end: DOCX_DELIMITERS.end
    },
    nullGetter() {
      return '';
    }
  });

  doc.render(data || {});

  return doc.getZip().generate({
    type: 'nodebuffer',
    compression: 'DEFLATE'
  });
}

/**
 * Sanitizes an output file base name to safe ASCII alphanumeric/dash/underscore characters.
 * @param {string} rawName
 * @returns {string}
 */
export function sanitizeBaseName(rawName) {
  const cleaned = String(rawName || 'report')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'report';
}

function hasLocalMicrosoftWord() {
  if (process.platform !== 'win32') {
    return false;
  }
  return WORD_EXECUTABLE_CANDIDATES.some((candidate) => fs.existsSync(candidate));
}

function escapePowerShellSingleQuoted(str) {
  return String(str).replace(/'/g, "''");
}

/**
 * Runs an external converter process with strict timeout enforcement and tree termination (`taskkill /T /F`).
 */
function runChildWithTimeout({
  command,
  args,
  timeoutMs,
  spawnImpl = spawn,
  killTreeImpl = killProcessTree
}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timedOut = false;
    let stderrText = '';
    let stdoutText = '';

    const child = spawnImpl(command, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    if (child.stdout) {
      child.stdout.on('data', (chunk) => {
        if (stdoutText.length < 4000) {
          stdoutText += chunk.toString('utf8');
        }
      });
    }

    if (child.stderr) {
      child.stderr.on('data', (chunk) => {
        if (stderrText.length < 4000) {
          stderrText += chunk.toString('utf8');
        }
      });
    }

    const timer = setTimeout(async () => {
      if (settled) return;
      timedOut = true;
      settled = true;
      try {
        await killTreeImpl(child.pid);
      } catch {
        // Best-effort tree kill
      }
      try {
        if (!child.killed) {
          child.kill('SIGKILL');
        }
      } catch {
        // Process already terminated
      }
      reject(
        new AppError(
          `Quá thời gian kết xuất PDF (${Math.round(timeoutMs / 1000)} giây). Tiến trình đã được hủy an toàn.`,
          504,
          'INTERNAL_ERROR'
        )
      );
    }, timeoutMs);
    timer.unref?.();

    child.once('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(
        new AppError(
          `Không thể khởi chạy tiến trình chuyển đổi PDF: ${err.message}`,
          500,
          'INTERNAL_ERROR'
        )
      );
    });

    child.once('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (timedOut) return;

      if (code !== 0) {
        reject(
          new AppError(
            `Tiến trình chuyển đổi PDF thất bại (mã thoát ${code}). ${stderrText.trim() || stdoutText.trim()}`.trim(),
            500,
            'INTERNAL_ERROR'
          )
        );
        return;
      }

      resolve({ stdout: stdoutText, stderr: stderrText, code });
    });
  });
}

/**
 * Creates a 2-slot Profile-Isolated PDF conversion queue (`ARCHITECTURE.md` Section 2.3).
 *
 * @param {object} [config={}]
 * @param {number} [config.maxConcurrent]
 * @param {number} [config.queueLimit]
 * @param {number} [config.timeoutMs]
 * @param {string} [config.sofficePath]
 * @param {string} [config.tempReportsDir]
 * @param {boolean} [config.allowWordFallback]
 * @param {typeof spawn} [config.spawnImpl]
 * @param {typeof killProcessTree} [config.killTreeImpl]
 * @param {(ctx: { slotId: number, profileDir: string, profileUri: string, args: string[], docxPath: string, pdfPath: string, outputDir: string, timeoutMs: number }) => Promise<void>} [config.customConverter]
 */
export function createDocxReportQueue(config = {}) {
  const maxConcurrent = Math.max(
    1,
    Number.isInteger(config.maxConcurrent) ? config.maxConcurrent : env.PDF_MAX_CONCURRENT || 2
  );
  const queueLimit = Math.max(
    0,
    Number.isInteger(config.queueLimit) ? config.queueLimit : env.PDF_QUEUE_LIMIT ?? 20
  );
  const timeoutMs = Math.max(
    50,
    Number.isInteger(config.timeoutMs) ? config.timeoutMs : env.PDF_TIMEOUT_MS || 60_000
  );
  const sofficePath = config.sofficePath ?? env.LIBREOFFICE_PATH;
  const tempReportsDir = path.resolve(config.tempReportsDir || DEFAULT_TEMP_REPORTS_DIR);
  const allowWordFallback =
    config.allowWordFallback !== undefined
      ? Boolean(config.allowWordFallback)
      : process.platform === 'win32' && env.NODE_ENV !== 'production';
  const spawnImpl = config.spawnImpl || spawn;
  const killTreeImpl = config.killTreeImpl || killProcessTree;
  const customConverter = typeof config.customConverter === 'function' ? config.customConverter : null;

  /** @type {number[]} */
  const availableSlots = Array.from({ length: maxConcurrent }, (_, idx) => idx + 1);
  /** @type {Set<number>} */
  const activeSlots = new Set();
  /** @type {Array<{ resolve: (slotId: number) => void, reject: (err: Error) => void }>} */
  const waitingQueue = [];
  /** @type {Array<() => void>} */
  const idleWaiters = [];

  // Serialize Word COM fallback safely when `soffice.exe` is absent on DEV workstations so
  // two WINWORD instances never collide on Normal.dotm.
  let wordComChain = Promise.resolve();

  let totalCompleted = 0;
  let totalFailed = 0;

  function notifyIdleIfReady() {
    if (activeSlots.size === 0 && waitingQueue.length === 0) {
      while (idleWaiters.length > 0) {
        const cb = idleWaiters.shift();
        cb?.();
      }
    }
  }

  function acquireSlot() {
    if (availableSlots.length > 0) {
      const slotId = availableSlots.shift();
      activeSlots.add(slotId);
      return Promise.resolve(slotId);
    }

    if (waitingQueue.length >= queueLimit) {
      return Promise.reject(
        new AppError(
          `Hệ thống xuất PDF đang quá tải (hàng chờ đạt giới hạn ${queueLimit} tác vụ). Vui lòng thử lại sau giây lát.`,
          429,
          'TOO_MANY_REQUESTS'
        )
      );
    }

    return new Promise((resolve, reject) => {
      waitingQueue.push({ resolve, reject });
    });
  }

  function releaseSlot(slotId) {
    activeSlots.delete(slotId);
    if (waitingQueue.length > 0) {
      const next = waitingQueue.shift();
      activeSlots.add(slotId);
      next.resolve(slotId);
    } else {
      availableSlots.push(slotId);
      availableSlots.sort((a, b) => a - b);
      notifyIdleIfReady();
    }
  }

  async function convertViaWordComFallback({ docxPath, pdfPath }) {
    if (!loggedWordFallbackNotice && env.NODE_ENV !== 'test') {
      loggedWordFallbackNotice = true;
      console.warn(
        `[PDF Queue] LibreOffice not found at "${sofficePath}". Using local Windows Microsoft Word COM fallback (DEV only).`
      );
    }

    const psDocx = escapePowerShellSingleQuoted(docxPath);
    const psPdf = escapePowerShellSingleQuoted(pdfPath);
    const script = [
      "$ErrorActionPreference = 'Stop'",
      '$word = $null',
      '$doc = $null',
      'try {',
      '  $word = New-Object -ComObject Word.Application',
      '  $word.Visible = $false',
      '  $word.DisplayAlerts = 0',
      `  $doc = $word.Documents.Open('${psDocx}', $false, $true, $false)`,
      `  $doc.ExportAsFixedFormat('${psPdf}', 17)`,
      '} finally {',
      '  if ($doc -ne $null) { try { $doc.Close(0) } catch {} ; [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc) }',
      '  if ($word -ne $null) { try { $word.Quit(0) } catch {} ; [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) }',
      '}'
    ].join('; ');

    const run = async () => {
      await runChildWithTimeout({
        command: 'powershell.exe',
        args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
        timeoutMs,
        spawnImpl,
        killTreeImpl
      });
    };

    const nextTask = wordComChain.then(run, run);
    wordComChain = nextTask.catch(() => {});
    await nextTask;
  }

  async function convertDocxFileToPdf({ slotId, docxPath, pdfPath, outputDir }) {
    const profileDir = path.join(tempReportsDir, `lo_profile_${slotId}`);
    fs.mkdirSync(profileDir, { recursive: true });

    const profileUri = buildLibreOfficeProfileUri(profileDir);
    const args = buildLibreOfficeArgs({
      profileDir,
      outputDir,
      docxPath
    });

    if (customConverter) {
      await customConverter({
        slotId,
        profileDir,
        profileUri,
        args,
        docxPath,
        pdfPath,
        outputDir,
        timeoutMs
      });
      return;
    }

    const hasLibreOffice = Boolean(sofficePath && fs.existsSync(sofficePath));
    if (hasLibreOffice || config.spawnImpl) {
      await runChildWithTimeout({
        command: sofficePath,
        args,
        timeoutMs,
        spawnImpl,
        killTreeImpl
      });
      return;
    }

    if (allowWordFallback && hasLocalMicrosoftWord()) {
      await convertViaWordComFallback({ docxPath, pdfPath });
      return;
    }

    throw new AppError(
      `Không tìm thấy LibreOffice tại "${sofficePath}". Vui lòng cài đặt LibreOffice hoặc cấu hình biến môi trường LIBREOFFICE_PATH.`,
      503,
      'INTERNAL_ERROR'
    );
  }

  /**
   * Renders a `.docx` template with `{{placeholder}}` data and converts it to a PDF `Buffer`.
   * Always cleans up temporary `.docx`/`.pdf` job files in `finally`.
   *
   * @param {object} params
   * @param {string} params.templatePath
   * @param {Record<string, any>} params.data
   * @param {string} [params.outputBaseName='report']
   * @returns {Promise<{ pdfBuffer: Buffer, slotId: number, elapsedMs: number }>}
   */
  async function renderDocxTemplateToPdf({ templatePath, data, outputBaseName = 'report' }) {
    const startedAt = Date.now();

    // Render DOCX in memory before acquiring a LibreOffice slot so invalid templates fail fast
    const docxBuffer = renderDocxBuffer(templatePath, data);

    const slotId = await acquireSlot();
    const safeBase = sanitizeBaseName(outputBaseName);
    const jobId = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const jobDir = path.join(tempReportsDir, `job_${safeBase}_${jobId}`);
    const docxPath = path.join(jobDir, `${safeBase}.docx`);
    const pdfPath = path.join(jobDir, `${safeBase}.pdf`);

    try {
      fs.mkdirSync(jobDir, { recursive: true });
      fs.writeFileSync(docxPath, docxBuffer);

      await convertDocxFileToPdf({
        slotId,
        docxPath,
        pdfPath,
        outputDir: jobDir
      });

      if (!fs.existsSync(pdfPath)) {
        throw new AppError(
          'Tiến trình chuyển đổi hoàn tất nhưng không tạo được tệp PDF đầu ra.',
          500,
          'INTERNAL_ERROR'
        );
      }

      const pdfBuffer = fs.readFileSync(pdfPath);
      if (pdfBuffer.length < 4 || pdfBuffer.subarray(0, 4).toString('ascii') !== '%PDF') {
        throw new AppError('Tệp PDF đầu ra không hợp lệ.', 500, 'INTERNAL_ERROR');
      }

      totalCompleted += 1;
      return {
        pdfBuffer,
        slotId,
        elapsedMs: Date.now() - startedAt
      };
    } catch (err) {
      totalFailed += 1;
      throw err;
    } finally {
      // Mandatory cleanup of job temp directory (.docx + .pdf) — NEVER deletes lo_profile_1/2
      try {
        fs.rmSync(jobDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      } catch {
        // Periodic cleanupTempReports will sweep any locked file later
      }
      releaseSlot(slotId);
    }
  }

  /**
   * Waits until all active & queued PDF jobs complete (used during 15s Graceful Shutdown).
   * @param {number} [maxWaitMs=12000]
   * @returns {Promise<boolean>}
   */
  function waitForIdle(maxWaitMs = 12_000) {
    if (activeSlots.size === 0 && waitingQueue.length === 0) {
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      let done = false;
      const onIdle = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(true);
      };
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        const idx = idleWaiters.indexOf(onIdle);
        if (idx >= 0) idleWaiters.splice(idx, 1);
        resolve(false);
      }, maxWaitMs);
      timer.unref?.();
      idleWaiters.push(onIdle);
    });
  }

  function getStats() {
    return {
      maxConcurrent,
      queueLimit,
      timeoutMs,
      activeCount: activeSlots.size,
      waitingCount: waitingQueue.length,
      activeSlots: Array.from(activeSlots).sort((a, b) => a - b),
      totalCompleted,
      totalFailed
    };
  }

  return {
    renderDocxTemplateToPdf,
    waitForIdle,
    getStats
  };
}

export const defaultPdfQueue = createDocxReportQueue();

export async function renderDocxTemplateToPdf(params) {
  return defaultPdfQueue.renderDocxTemplateToPdf(params);
}

export default {
  DOCX_DELIMITERS,
  buildLibreOfficeProfileUri,
  buildLibreOfficeArgs,
  killProcessTree,
  renderDocxBuffer,
  sanitizeBaseName,
  createDocxReportQueue,
  defaultPdfQueue,
  renderDocxTemplateToPdf
};
