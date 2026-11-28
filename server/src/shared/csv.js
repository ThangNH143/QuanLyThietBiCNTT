/**
 * server/src/shared/csv.js
 * Server-side CSV builder with UTF-8 BOM (`\uFEFF`), Formula Injection protection,
 * and dual delimiter support (default `,` and `?delimiter=semicolon` -> `;` for Vietnamese Windows Excel).
 * Reference: docs/API-CONTRACTS.md Section 1.4 & docs/PROJECT-RULES.md Section 4.6.
 */

export const UTF8_BOM = '\uFEFF';
const FORMULA_TRIGGER_REGEX = /^[=+\-@\t\r\n]/;

/**
 * Resolves the CSV delimiter character from a query string value or options object.
 * Supports `,` (default) and `;` (`?delimiter=semicolon` or `;` for `vi-VN` Excel).
 *
 * @param {string | { delimiter?: string } | undefined | null} input
 * @returns {',' | ';'}
 */
export function resolveCsvDelimiter(input) {
  const raw =
    typeof input === 'object' && input !== null
      ? input.delimiter
      : input;
  const normalized = String(raw ?? '').trim().toLowerCase();
  if (normalized === 'semicolon' || normalized === ';') {
    return ';';
  }
  return ',';
}

/**
 * Sanitizes a single cell value against CSV Formula Injection (`=`, `+`, `-`, `@`, `\t`, `\r`, `\n`).
 * Prepends a single quote `'` when a string starts with any formula trigger character.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function sanitizeCsvCell(value) {
  if (value === null || value === undefined) {
    return '';
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString();
  }

  const str = String(value);
  if (str.length === 0) {
    return '';
  }

  if (FORMULA_TRIGGER_REGEX.test(str) || FORMULA_TRIGGER_REGEX.test(str.trimStart())) {
    return `'${str}`;
  }

  return str;
}

/**
 * Escapes and quotes a sanitized CSV cell according to RFC 4180 for the active delimiter.
 * @param {unknown} value
 * @param {',' | ';'} [delimiter=',']
 * @returns {string}
 */
export function formatCsvCell(value, delimiter = ',') {
  const sanitized = sanitizeCsvCell(value);
  const needsQuotes =
    sanitized.includes(delimiter) ||
    sanitized.includes('"') ||
    sanitized.includes('\r') ||
    sanitized.includes('\n');

  if (!needsQuotes) {
    return sanitized;
  }

  return `"${sanitized.replace(/"/g, '""')}"`;
}

/**
 * Builds a complete CSV string with UTF-8 BOM (`\uFEFF`) from column definitions and data rows.
 *
 * @param {Array<{ key: string, header?: string, label?: string, format?: (val: any, row: any) => any } | string>} columns
 * @param {Array<Record<string, any>>} [rows=[]]
 * @param {{ delimiter?: string, includeBom?: boolean }} [options={}]
 * @returns {string}
 */
export function toCsvString(columns = [], rows = [], options = {}) {
  const delimiter = resolveCsvDelimiter(options.delimiter);
  const includeBom = options.includeBom !== false;

  const normalizedCols = columns.map((col) =>
    typeof col === 'string'
      ? { key: col, header: col }
      : {
          key: col.key,
          header: col.header ?? col.label ?? col.key,
          format: col.format
        }
  );

  const lines = [];

  if (normalizedCols.length > 0) {
    const headerLine = normalizedCols
      .map((col) => formatCsvCell(col.header, delimiter))
      .join(delimiter);
    lines.push(headerLine);
  }

  for (const row of rows) {
    const rowLine = normalizedCols
      .map((col) => {
        const rawVal = row ? row[col.key] : '';
        const formattedVal = typeof col.format === 'function' ? col.format(rawVal, row) : rawVal;
        return formatCsvCell(formattedVal, delimiter);
      })
      .join(delimiter);
    lines.push(rowLine);
  }

  const body = lines.join('\r\n');
  return includeBom ? `${UTF8_BOM}${body}` : body;
}

/**
 * Sends a CSV file download HTTP response with UTF-8 BOM and appropriate headers.
 *
 * @param {import('express').Response} res
 * @param {object} options
 * @param {string} options.filename
 * @param {Array<{ key: string, header?: string, label?: string, format?: (val: any, row: any) => any } | string>} options.columns
 * @param {Array<Record<string, any>>} [options.rows=[]]
 * @param {string} [options.delimiter]
 */
export function sendCsvResponse(res, { filename = 'export.csv', columns = [], rows = [], delimiter } = {}) {
  const safeFilename = String(filename || 'export.csv').replace(/["\r\n]/g, '');
  const csvContent = toCsvString(columns, rows, { delimiter, includeBom: true });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
  return res.status(200).send(csvContent);
}

export default {
  UTF8_BOM,
  resolveCsvDelimiter,
  sanitizeCsvCell,
  formatCsvCell,
  toCsvString,
  sendCsvResponse
};
