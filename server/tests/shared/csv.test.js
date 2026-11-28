/**
 * server/tests/shared/csv.test.js
 * Task T2.3 Acceptance Tests for server/src/shared/csv.js:
 * 1. Prepends UTF-8 BOM (`\uFEFF`) by default so Vietnamese characters render properly in Excel.
 * 2. Default delimiter is comma `,`, and `?delimiter=semicolon` (or `;`) outputs semicolon `;` for `vi-VN` Excel.
 * 3. Neutralizes CSV Formula Injection payloads starting with `=`, `+`, `-`, `@`, `\t`, `\r`, `\n` by prefixing `'`.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UTF8_BOM,
  resolveCsvDelimiter,
  sanitizeCsvCell,
  toCsvString,
  sendCsvResponse
} from '../../src/shared/csv.js';

test('T2.3 - csv.js prepends UTF-8 BOM and supports both default comma (,) and semicolon (;)', () => {
  const columns = [
    { key: 'code', header: 'Mã TB' },
    { key: 'name', header: 'Tên thiết bị' },
    { key: 'dept', header: 'Khoa/Phòng' }
  ];
  const rows = [
    { code: 'MT-01', name: 'Máy tính, Màn hình 24 inch', dept: 'Phòng Công Nghệ Thông Tin' }
  ];

  // Default comma delimiter
  const csvComma = toCsvString(columns, rows);
  assert.ok(csvComma.startsWith(UTF8_BOM), 'CSV must start with UTF-8 BOM \\uFEFF');
  assert.ok(csvComma.includes('Mã TB,Tên thiết bị,Khoa/Phòng\r\n'));
  assert.ok(csvComma.includes('MT-01,"Máy tính, Màn hình 24 inch",Phòng Công Nghệ Thông Tin'));

  // Semicolon delimiter for Vietnamese Windows Excel (?delimiter=semicolon)
  assert.equal(resolveCsvDelimiter('semicolon'), ';');
  assert.equal(resolveCsvDelimiter({ delimiter: 'semicolon' }), ';');
  assert.equal(resolveCsvDelimiter(undefined), ',');

  const csvSemicolon = toCsvString(columns, rows, { delimiter: 'semicolon' });
  assert.ok(csvSemicolon.startsWith(UTF8_BOM));
  assert.ok(csvSemicolon.includes('Mã TB;Tên thiết bị;Khoa/Phòng\r\n'));
  assert.ok(csvSemicolon.includes('MT-01;Máy tính, Màn hình 24 inch;Phòng Công Nghệ Thông Tin'));
});

test('T2.3 - csv.js neutralizes CSV formula injection payloads (=, +, -, @, tab, newline)', () => {
  const payloads = [
    '=CMD|\' /C calc\'!A0',
    '+SUM(A1:A2)',
    '-1+1',
    '@SUM(1+1)',
    '\t=1+1',
    '\r=1+1',
    '\n=1+1'
  ];

  for (const payload of payloads) {
    const safe = sanitizeCsvCell(payload);
    assert.ok(
      safe.startsWith("'"),
      `Expected formula payload ${JSON.stringify(payload)} to be prefixed with single quote, got ${JSON.stringify(safe)}`
    );
  }

  // Normal Vietnamese text and numeric primitives remain untouched
  assert.equal(sanitizeCsvCell('Bệnh viện ĐKKV Long Khánh'), 'Bệnh viện ĐKKV Long Khánh');
  assert.equal(sanitizeCsvCell(1500000), '1500000');
  assert.equal(sanitizeCsvCell(null), '');
});

test('T2.3 - sendCsvResponse sets Content-Type text/csv; charset=utf-8 and Content-Disposition', () => {
  const headers = {};
  let sentStatus = 0;
  let sentBody = '';

  const mockRes = {
    setHeader(k, v) {
      headers[k] = v;
    },
    status(code) {
      sentStatus = code;
      return this;
    },
    send(body) {
      sentBody = body;
      return this;
    }
  };

  sendCsvResponse(mockRes, {
    filename: 'bao-cao-thiet-bi.csv',
    columns: [{ key: 'code', header: 'Mã' }],
    rows: [{ code: '=cmd' }],
    delimiter: 'semicolon'
  });

  assert.equal(sentStatus, 200);
  assert.equal(headers['Content-Type'], 'text/csv; charset=utf-8');
  assert.equal(headers['Content-Disposition'], 'attachment; filename="bao-cao-thiet-bi.csv"');
  assert.equal(sentBody, `${UTF8_BOM}Mã\r\n'=cmd`);
});
