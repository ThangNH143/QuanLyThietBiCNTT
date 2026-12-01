/**
 * server/src/shared/cleanupTempReports.js
 * Periodic cleanup utility for temporary DOCX/PDF files in `temp/reports/`.
 * Strictly preserves LibreOffice isolated profile folders (`lo_profile_1`, `lo_profile_2`, ...).
 * Reference: docs/ARCHITECTURE.md Section 2.3 & IMPLEMENTATION-PLAN.md T6.1.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, '../../..');
export const DEFAULT_TEMP_REPORTS_DIR = path.join(PROJECT_ROOT, 'temp', 'reports');
export const DEFAULT_MAX_AGE_MS = 30 * 60 * 1000; // 30 minutes

const PROTECTED_PROFILE_REGEX = /^lo_profile_\d+$/i;
const STALE_TEMP_FILE_REGEX = /\.(?:docx|pdf|tmp)$/i;
const STALE_JOB_DIR_REGEX = /^job_/i;

/**
 * Checks whether an entry name inside `temp/reports/` is a protected LibreOffice slot profile directory.
 * @param {string} entryName
 * @returns {boolean}
 */
export function isProtectedProfileEntry(entryName) {
  return PROTECTED_PROFILE_REGEX.test(String(entryName || '').trim());
}

/**
 * Removes expired temporary report files and orphaned job directories from `temp/reports/`,
 * while strictly preserving LibreOffice profile directories (`lo_profile_1`, `lo_profile_2`, ...).
 *
 * @param {object} [options={}]
 * @param {string} [options.dir=DEFAULT_TEMP_REPORTS_DIR]
 * @param {number} [options.maxAgeMs=DEFAULT_MAX_AGE_MS]
 * @param {number} [options.nowMs=Date.now()]
 * @returns {{ removedFiles: number, removedDirs: number, skippedProtected: string[], errors: string[] }}
 */
export function cleanupTempReports(options = {}) {
  const dir = path.resolve(options.dir || DEFAULT_TEMP_REPORTS_DIR);
  const maxAgeMs =
    typeof options.maxAgeMs === 'number' && options.maxAgeMs >= 0
      ? options.maxAgeMs
      : DEFAULT_MAX_AGE_MS;
  const nowMs = typeof options.nowMs === 'number' ? options.nowMs : Date.now();

  const summary = {
    removedFiles: 0,
    removedDirs: 0,
    skippedProtected: [],
    errors: []
  };

  if (!fs.existsSync(dir)) {
    return summary;
  }

  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    summary.errors.push(`readdir(${dir}): ${err.message}`);
    return summary;
  }

  for (const entry of entries) {
    const entryName = entry.name;
    if (isProtectedProfileEntry(entryName)) {
      summary.skippedProtected.push(entryName);
      continue;
    }

    const fullPath = path.join(dir, entryName);
    let stat;
    try {
      stat = fs.statSync(fullPath);
    } catch (err) {
      summary.errors.push(`stat(${entryName}): ${err.message}`);
      continue;
    }

    const ageMs = nowMs - stat.mtimeMs;
    if (ageMs < maxAgeMs) {
      continue;
    }

    try {
      if (entry.isDirectory()) {
        if (STALE_JOB_DIR_REGEX.test(entryName)) {
          fs.rmSync(fullPath, { recursive: true, force: true });
          summary.removedDirs += 1;
        }
      } else if (entry.isFile() && STALE_TEMP_FILE_REGEX.test(entryName)) {
        fs.unlinkSync(fullPath);
        summary.removedFiles += 1;
      }
    } catch (err) {
      summary.errors.push(`remove(${entryName}): ${err.message}`);
    }
  }

  return summary;
}

export default cleanupTempReports;
