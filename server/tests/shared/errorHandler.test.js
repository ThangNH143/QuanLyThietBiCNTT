/**
 * server/tests/shared/errorHandler.test.js
 * Task T2.3 Acceptance Tests:
 * 1. errorHandler maps all required HTTP & error codes:
 *    - 400 VALIDATION_ERROR (from Zod validate middleware and SQL THROW 50001)
 *    - 401 UNAUTHENTICATED (from AppError)
 *    - 403 FORBIDDEN & 403 PASSWORD_CHANGE_REQUIRED (from AppError)
 *    - 404 NOT_FOUND (from AppError and SQL THROW 50004)
 *    - 409 BUSINESS_RULE_VIOLATION (from SQL THROW 50009 and Unique constraint 2627/2601)
 *    - 409 CONCURRENT_MODIFICATION (from SQL THROW 50010)
 *    - 429 TOO_MANY_REQUESTS (from AppError)
 *    - 500 INTERNAL_ERROR (hides 100% of err.stack and internal SQL details)
 * 2. pagination.js extractPagedRecordsets handles both Group A (count-first) and Group B/C (data-first).
 * 3. validate.js stores validated payload in req.validated without overwriting req.query or req.params.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import AppError from '../../src/shared/AppError.js';
import { extractPagedRecordsets, parsePagination } from '../../src/shared/pagination.js';
import { validate } from '../../src/middleware/validate.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
  return res;
}

test('T2.3 - errorHandler maps SQL 50001, 50004, 50009, 50010 and 2627/2601 accurately', () => {
  const cases = [
    {
      err: { number: 50001, message: 'Mã thiết bị không được để trống.' },
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      expectedMsg: 'Mã thiết bị không được để trống.'
    },
    {
      err: { number: 50004, message: 'Không tìm thấy thiết bị.' },
      expectedStatus: 404,
      expectedCode: 'NOT_FOUND',
      expectedMsg: 'Không tìm thấy thiết bị.'
    },
    {
      err: { number: 50009, message: 'Thiết bị đang có phiếu sửa chữa mở.' },
      expectedStatus: 409,
      expectedCode: 'BUSINESS_RULE_VIOLATION',
      expectedMsg: 'Thiết bị đang có phiếu sửa chữa mở.'
    },
    {
      err: { number: 50010, message: 'Thiết bị đã được người khác cập nhật.' },
      expectedStatus: 409,
      expectedCode: 'CONCURRENT_MODIFICATION',
      expectedMsg: 'Thiết bị đã được người khác cập nhật.'
    },
    {
      err: { originalError: { info: { number: 2627, message: 'Violation of UNIQUE KEY constraint UQ_Devices_Code' } } },
      expectedStatus: 409,
      expectedCode: 'BUSINESS_RULE_VIOLATION',
      expectedMsg: 'Dữ liệu bị trùng lặp với bản ghi đã tồn tại trong hệ thống.'
    },
    {
      err: { number: 2601, message: 'Cannot insert duplicate key row in object dbo.HardwareUnits' },
      expectedStatus: 409,
      expectedCode: 'BUSINESS_RULE_VIOLATION',
      expectedMsg: 'Dữ liệu bị trùng lặp với bản ghi đã tồn tại trong hệ thống.'
    }
  ];

  for (const tc of cases) {
    const req = { requestId: 'req-sql-test' };
    const res = createMockRes();
    errorHandler(tc.err, req, res, () => {});

    assert.equal(res.statusCode, tc.expectedStatus);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, tc.expectedCode);
    assert.equal(res.body.error.message, tc.expectedMsg);
    assert.equal(res.body.error.requestId, 'req-sql-test');
  }
});

test('T2.3 - errorHandler maps AppError 400/401/403/404/409/429 and hides 100% stack/SQL on 500', () => {
  const appCases = [
    new AppError('Dữ liệu sai', 400, 'VALIDATION_ERROR', [{ field: 'code', message: 'Bắt buộc' }]),
    new AppError('Chưa đăng nhập', 401, 'UNAUTHENTICATED'),
    new AppError('Không đủ quyền', 403, 'FORBIDDEN'),
    new AppError('Cần đổi mật khẩu lần đầu', 403, 'PASSWORD_CHANGE_REQUIRED'),
    new AppError('Không tồn tại', 404, 'NOT_FOUND'),
    new AppError('Xung đột nghiệp vụ', 409, 'BUSINESS_RULE_VIOLATION'),
    new AppError('Xung đột phiên bản', 409, 'CONCURRENT_MODIFICATION'),
    new AppError('Quá nhiều yêu cầu', 429, 'TOO_MANY_REQUESTS')
  ];

  for (const appErr of appCases) {
    const res = createMockRes();
    errorHandler(appErr, { requestId: 'req-app' }, res, () => {});
    assert.equal(res.statusCode, appErr.statusCode);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, appErr.code);
    assert.equal(res.body.error.message, appErr.message);
  }

  // 500 error must NEVER leak stack trace or sensitive SQL details
  const unexpectedErr = new Error('SELECT * FROM dbo.Accounts WHERE passwordHash = secret; at server.js:99');
  unexpectedErr.stack = 'Error: secret stack trace at G:\\QuanLyThietBiCNTT\\server\\src\\server.js:99:12';
  const res500 = createMockRes();
  errorHandler(unexpectedErr, { requestId: 'req-500' }, res500, () => {});

  assert.equal(res500.statusCode, 500);
  assert.equal(res500.body.success, false);
  assert.equal(res500.body.error.code, 'INTERNAL_ERROR');
  assert.equal(res500.body.error.message, 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.');
  assert.equal('stack' in res500.body.error, false);
  assert.ok(!JSON.stringify(res500.body).includes('passwordHash'));
  assert.ok(!JSON.stringify(res500.body).includes('server.js:99'));
});

test('T2.3 - pagination.js extractPagedRecordsets handles both Group A ([0]=total, [1]=data) and Group B/C ([0]=data, [1]=totalItems)', () => {
  // Group A: recordsets[0] = [{ total: 410 }], recordsets[1] = data (even when data has 1 item!)
  const groupAResult = {
    recordsets: [
      [{ total: 410 }],
      [{ id: 1, code: 'PC-01', name: 'Máy tính 01' }]
    ]
  };
  const extractedA = extractPagedRecordsets(groupAResult, { page: 1, limit: 20 });
  assert.equal(extractedA.totalItems, 410);
  assert.equal(extractedA.items.length, 1);
  assert.equal(extractedA.items[0].code, 'PC-01');
  assert.equal(extractedA.pagination.totalPages, 21);

  // Group B/C: recordsets[0] = data, recordsets[1] = [{ totalItems: 415 }]
  const groupBCResult = {
    recordsets: [
      [
        { id: 10, deviceCode: 'PC-01', deptName: 'Khoa Nội' },
        { id: 11, deviceCode: 'PC-02', deptName: 'Khoa Ngoại' }
      ],
      [{ totalItems: 415, total: 415 }]
    ]
  };
  const extractedBC = extractPagedRecordsets(groupBCResult, { page: 2, limit: 20 });
  assert.equal(extractedBC.totalItems, 415);
  assert.equal(extractedBC.items.length, 2);
  assert.equal(extractedBC.pagination.page, 2);
  assert.equal(extractedBC.pagination.totalPages, 21);

  // Empty data case in Group A and Group C
  const emptyA = extractPagedRecordsets({ recordsets: [[{ total: 0 }], []] });
  assert.equal(emptyA.totalItems, 0);
  assert.deepEqual(emptyA.items, []);

  const emptyC = extractPagedRecordsets({ recordsets: [[], [{ totalItems: 0 }]] });
  assert.equal(emptyC.totalItems, 0);
  assert.deepEqual(emptyC.items, []);

  // Clamp limit to max 100
  const parsed = parsePagination({ page: '3', limit: '999' });
  assert.equal(parsed.page, 3);
  assert.equal(parsed.limit, 100);
  assert.equal(parsed.offset, 200);
});

test('T2.3 - validate.js writes parsed output to req.validated without mutating read-only req.query / req.params', () => {
  const fakeSchema = {
    safeParse(input) {
      if (!input.code) {
        return {
          success: false,
          error: { issues: [{ path: ['code'], message: 'Mã là bắt buộc' }] }
        };
      }
      return {
        success: true,
        data: { code: String(input.code).trim().toUpperCase() }
      };
    }
  };

  const mw = validate({ query: fakeSchema });

  // Simulate Express 5 read-only getter on req.query
  const reqOk = {};
  Object.defineProperty(reqOk, 'query', {
    get() {
      return { code: '  pcntt  ' };
    },
    set() {
      throw new TypeError('Cannot set property query of #<IncomingMessage> which has only a getter');
    }
  });

  let nextErr = null;
  mw(reqOk, {}, (err) => {
    nextErr = err;
  });

  assert.equal(nextErr, undefined);
  assert.equal(reqOk.validated.query.code, 'PCNTT');

  // Failing validation passes 400 VALIDATION_ERROR AppError to next(err)
  const reqFail = { query: {} };
  mw(reqFail, {}, (err) => {
    nextErr = err;
  });
  assert.ok(nextErr instanceof AppError);
  assert.equal(nextErr.statusCode, 400);
  assert.equal(nextErr.code, 'VALIDATION_ERROR');
  assert.deepEqual(nextErr.details, [{ field: 'code', message: 'Mã là bắt buộc' }]);
});
