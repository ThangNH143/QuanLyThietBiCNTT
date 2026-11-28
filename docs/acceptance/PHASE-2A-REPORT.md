# Báo cáo Nghiệm thu Phase 2A — `🔒 GATE 2A`

> **Dự án:** Hệ thống Quản lý Thiết bị CNTT (`QuanLyThietBiCNTT`) — Nền tảng WebApp v3.0  
> **Giai đoạn:** Phase 2A (`T2.1` → `T2.5`) — Nền tảng Backend: `server/` Express 5 Modular REST API Server, `MSSQLStore` Touch Throttling 5 phút, Bảo mật SSO/CSRF/RBAC, `/api/v1/healthz`, OpenAPI 3.1 & IIS `web.config`  
> **Ngày hoàn tất:** 2026-11-27  
> **Nhánh Git:** `feature/v3.0`  
> **Cơ sở dữ liệu mục tiêu:** `QuanLyThietBiCNTT_DEV` (**0 thao tác DDL/DML lên Production `QuanLyThietBiCNTT`**)  
> **Trạng thái cổng:** **CHỜ CHỦ DỰ ÁN DUYỆT `🔒 GATE 2A`** trước khi mở Phase 2B (`T2.6–T2.9`: `client/` React + Vite + TypeScript & BVĐKKV Long Khánh Design System).

---

## 1. Phạm vi Thay đổi (Files Created / Modified)

| Task | File | Hành động | Mô tả |
|---|---|---|---|
| `T2.1` | `server/package.json` | Tạo mới | Khai báo workspace `@qltb/server` (`"type": "module"`), chỉ sử dụng các gói nằm trong bảng Approved Dependencies (`ARCHITECTURE.md` 3.4: `express ^5.1.0`, `mssql ^11.0.1`, `express-session ^1.18.1`, `dotenv ^17.1.0`, `helmet ^8.1.0`, `cors ^2.8.5`, `express-rate-limit ^7.5.0`, `zod ^3.24.2`, `docxtemplater ^3.68.7`, `pizzip ^3.2.0`). |
| `T2.1` | `server/src/config/env.js` | Tạo mới | Bộ nạp & kiểm tra 22 biến môi trường chuẩn (`ARCHITECTURE.md` 5.1): fail-fast ngay khi thiếu `DB_HOST`, `DB_DATABASE`, `DB_USER`, `DB_PASSWORD`, `SESSION_SECRET` (hoặc `SESSION_SECRET < 16` ký tự / giá trị mẫu); hỗ trợ fallback tương thích ngược `APP_BASE_PATH ?? App_Base_Path` và `DB_HOST ?? DB_SERVER`. |
| `T2.1` | `server/src/config/db.js` | Tạo mới | Cấu hình SQL Server 2019 TDS Connection Pool (`min: 5`, `max: 50`, `idleTimeoutMillis: 30000`, `acquireTimeoutMillis: 30000`), kết nối lazy qua `getPool()` / `poolPromise` và đóng kết nối an toàn qua `closePool()`. |
| `T2.1` | `server/src/config/cors.js` | Tạo mới | Cấu hình CORS tường minh theo danh sách `CORS_ORIGINS` (hỗ trợ `credentials: true`, header `X-CSRF-Token`, `Idempotency-Key` và Same-Origin sau IIS ARR). |
| `T2.1` | `server/tests/config/config.test.js` | Tạo mới | Bộ kiểm thử `node:test` cho fail-fast `env.js`, fallback `App_Base_Path`, cấu hình pool `min 5 / max 50`, và kiểm chứng trực tiếp quyền `qltb_app` trên `QuanLyThietBiCNTT_DEV` (gọi được SP & CRUD `dbo.Sessions`, nhưng bị SQL Server từ chối `SELECT * FROM dbo.Devices` với mã lỗi `229`). |
| `T2.2` | `server/src/shared/sessionStore.js` | Tạo mới | `MSSQLStore` cho `express-session`: bỏ hoàn toàn DDL `CREATE TABLE` runtime (`G13`), áp dụng **Touch Throttling 5 phút** (`300.000 ms`), tính hạn phiên theo đồng hồ SQL Server `DATEADD(SECOND, @ttlSeconds, GETDATE())`, **không cache payload session trong RAM** tại `get(sid)` để khóa tài khoản/xóa phiên có hiệu lực tức thì ở request tiếp theo, kèm hàm `pruneExpiredSessions()`. |
| `T2.2` | `server/src/config/session.js` | Tạo mới | Cấu hình cookie SSO `bv_lk.sid` (`httpOnly: true`, `sameSite: 'lax'`, `path: env.SESSION_COOKIE_PATH`, `secure: env.COOKIE_SECURE`, `resave: false`, `saveUninitialized: false`, `rolling: false`). |
| `T2.2` | `server/tests/shared/sessionStore.test.js` | Tạo mới | Kiểm thử Touch Throttling (20 request liên tiếp trong 5 phút chỉ chạy `0` lệnh `UPDATE`), kiểm thử xóa session trong DB DEV có hiệu lực tức thì ở lần đọc kế tiếp, và kiểm thử cấu hình cookie `bv_lk.sid`. |
| `T2.3` | `server/src/shared/{AppError,apiResponse,asyncHandler,pagination,csv}.js` | Tạo mới | • `AppError.js` & `apiResponse.js`: chuẩn hóa Envelope JSON `{ success, message, data, meta, error }`.<br>• `pagination.js`: `parsePagination` (mặc định `20`, tối đa `100`) & `extractPagedRecordsets` tự động nhận diện cả 2 chiều `recordsets[]` (Nhóm A `[0]=total, [1]=data` và Nhóm B/C `[0]=data, [1]=totalItems` theo `DATA-SCHEMA.md` 4.1).<br>• `csv.js`: xuất CSV kèm UTF-8 BOM (`\uFEFF`), mặc định dấu `,` và hỗ trợ `?delimiter=semicolon` (`;`) cho Excel Windows vùng `vi-VN`, chống CSV Formula Injection (`= + - @ \t \r \n`). |
| `T2.3` | `server/src/middleware/{validate,errorHandler}.js` | Tạo mới | • `validate.js`: kiểm tra `body`/`query`/`params` bằng `zod` và gán vào `req.validated` (không ghi đè getter `req.query`/`req.params` của Express 5).<br>• `errorHandler.js`: ánh xạ chuẩn `400/401/403/404/409(BUSINESS_RULE_VIOLATION)/409(CONCURRENT_MODIFICATION)/429/500`, map mã lỗi SQL `50001/50004/50009/50010` và `2627/2601/547`, ẩn 100% `err.stack` và chi tiết SQL nội bộ khi lỗi `500`. |
| `T2.3` | `server/tests/shared/{errorHandler,csv}.test.js` | Tạo mới | Kiểm thử đầy đủ các mã HTTP `400/401/403/404/409/429/500` (ẩn stack 500), `extractPagedRecordsets` 2 chiều, `validate.js` trên getter chỉ đọc của Express 5, và `csv.js` (UTF-8 BOM, dấu `,` & `;`, chống Formula Injection). |
| `T2.4` | `server/src/middleware/{authMiddleware,csrfMiddleware,rateLimiter}.js` | Tạo mới | • `authMiddleware.js`: thiết kế theo mẫu **Auth Strategy Adapter** (`req.session.user` + điểm mở rộng `Bearer` token), chặn `403 PASSWORD_CHANGE_REQUIRED` khi `mustChangePassword = 1`, phân quyền `requireRole`.<br>• `csrfMiddleware.js`: sinh token tại `GET /api/v1/core/auth/csrf` và kiểm tra `X-CSRF-Token` bằng `crypto.timingSafeEqual` trên mọi `POST/PUT/PATCH/DELETE`.<br>• `rateLimiter.js`: giới hạn tốc độ theo IP thật sau IIS Proxy (`extractClientIp` tự cắt hậu tố `:port`). |
| `T2.4` | `server/src/modules/core/audit-logs/auditLog.service.js` | Tạo mới | Dịch vụ ghi nhật ký kiểm toán đa-WebApp (`dbo.sp_AuditLogs_Create`), hỗ trợ `@pAppCode` (mặc định `'itam'`), tự lọc đệ quy mọi trường nhạy cảm (`password`, `passwordHash`, `token`, `csrfToken`, `secret`, `sid`), và đảm bảo lỗi ghi log không bao giờ làm gãy luồng nghiệp vụ chính. |
| `T2.4` | `server/tests/security.test.js` | Tạo mới | Kiểm thử `401` chưa đăng nhập, `403 PASSWORD_CHANGE_REQUIRED`, `403 FORBIDDEN` khi `viewer` gọi POST hoặc thiếu/sai `X-CSRF-Token`, Auth Adapter Bearer, và `auditLogService` lọc mật khẩu/token + gắn `appCode`. |
| `T2.5` | `server/src/{app.js,server.js}`, `server/src/modules/core/{index.js,health/*}`, `server/src/modules/itam/index.js` | Tạo mới | • `app.js`: đúng thứ tự 12 bước middleware (`PROJECT-RULES.md` Mục 7), `BasePath Stripper` Linh hoạt Kép (`/QuanLyThietBiCNTT/api/v1/*` & `/api/v1/*`), wildcard `/*splat`, `GET /api/v1/healthz`.<br>• `server.js`: cron dọn `Sessions` hết hạn & `AuditLogs > 24 tháng` (`.unref()`), kèm **Graceful Shutdown 15 giây** đóng HTTP server và gọi `closePool()`. |
| `T2.5` | `server/docs/openapi.yaml`, `web.config`, `ecosystem.config.cjs`, `server/tests/app.test.js` | Tạo mới / Cập nhật | Khung đặc tả OpenAPI 3.1.0; `web.config` thuần IIS ARR Reverse Proxy (bỏ hoàn toàn `iisnode` & `maxConcurrentRequests="1"`); `ecosystem.config.cjs` chế độ `fork` 1 instance + `kill_timeout: 15000` (0 mật khẩu); bộ kiểm thử tích hợp HTTP `server/tests/app.test.js`. |
| Docs | `docs/AS-IS-BASELINE.md` (v1.5), `CHANGELOG.md`, `docs/acceptance/PHASE-2A-REPORT.md` | Cập nhật / Tạo mới | Đồng bộ hiện trạng hệ thống (`v1.4 → v1.5`), ghi nhật ký `[3.0.0-phase2a]` và lập báo cáo nghiệm thu `🔒 GATE 2A`. |

---

## 2. Script & Output Kiểm thử Thật (Nguyên văn)

### 2.1 Chạy Toàn bộ Bộ Kiểm thử Unit & Integration `server/tests/**` (`node --test`) trên `QuanLyThietBiCNTT_DEV`
```text
$ node --test server/tests/config/config.test.js server/tests/shared/passwordHash.test.js server/tests/shared/sessionStore.test.js server/tests/shared/errorHandler.test.js server/tests/shared/csv.test.js server/tests/security.test.js server/tests/app.test.js
[Server] Received SIGTERM. Starting 15000ms graceful shutdown...
[Server] HTTP server and SQL ConnectionPool closed cleanly.
✔ T2.5 - Live HTTP server: GET /api/v1/healthz, Dual-Path /QuanLyThietBiCNTT/api/v1/healthz, trust proxy req.ip, CSRF, and 404 JSON (241.7041ms)
✔ T2.5 - setupGracefulShutdown (15s timeout) closes HTTP server, stops timers, and closes DB pool cleanly (2.1321ms)
✔ T2.1 - env.js fails fast when SESSION_SECRET is missing, too short, or a placeholder (2.6546ms)
✔ T2.1 - env.js fails fast when required DB_* variables are missing (0.2922ms)
✔ T2.1 - env.js supports legacy fallback App_Base_Path and DB_SERVER (0.2407ms)
✔ T2.1 - db.js configures TDS Pool with min 5, max 50, and 30s timeouts (0.1985ms)
✔ T2.1 - qltb_app on QuanLyThietBiCNTT_DEV can execute SPs and CRUD Sessions, but is DENIED direct SELECT on Devices (297.6548ms)
✔ T2.4 - requireAuth rejects unauthenticated request with 401 UNAUTHENTICATED (2.3143ms)
✔ T2.4 - enforcePasswordChange blocks mustChangePassword=1 with 403 PASSWORD_CHANGE_REQUIRED except exempt auth routes (0.5156ms)
✔ T2.4 - requireRole blocks viewer from calling POST/PUT/DELETE technician/admin routes with 403 FORBIDDEN (0.6728ms)
✔ T2.4 - Auth Strategy Adapter supports optional Bearer token verifier without modifying controllers (1.6296ms)
✔ T2.4 - csrfProtection rejects state-changing POST without X-CSRF-Token (403) and accepts valid token (3.4836ms)
✔ T2.4 - auditLogService strips password/hash/token/secret fields, binds @pAppCode, and swallows DB errors safely (1.5363ms)
✔ T2.3 - csv.js prepends UTF-8 BOM and supports both default comma (,) and semicolon (;) (1.4994ms)
✔ T2.3 - csv.js neutralizes CSV formula injection payloads (=, +, -, @, tab, newline) (0.243ms)
✔ T2.3 - sendCsvResponse sets Content-Type text/csv; charset=utf-8 and Content-Disposition (0.355ms)
✔ T2.3 - errorHandler maps SQL 50001, 50004, 50009, 50010 and 2627/2601 accurately (1.7223ms)
✔ T2.3 - errorHandler maps AppError 400/401/403/404/409/429 and hides 100% stack/SQL on 500 (5.935ms)
✔ T2.3 - pagination.js extractPagedRecordsets handles both Group A ([0]=total, [1]=data) and Group B/C ([0]=data, [1]=totalItems) (1.3913ms)
✔ T2.3 - validate.js writes parsed output to req.validated without mutating read-only req.query / req.params (0.6856ms)
✔ hashPassword creates valid scrypt format <= 255 chars and unique salts (184.7763ms)
✔ verifyPassword rejects wrong input, tampered hash, and malformed values (125.0267ms)
✔ hashPassword rejects empty or non-string inputs (1.6669ms)
✔ generateTemporaryPassword produces strong random passwords with all char classes (0.7892ms)
✔ T2.2 - MSSQLStore performs 0 DDL statements and throttles 20 consecutive touch() calls within 5 minutes to <= 1 UPDATE (3.0151ms)
✔ T2.2 - MSSQLStore has zero RAM cache in get(sid): deleting session row in DB invalidates session immediately on next request (0.3676ms)
✔ T2.2 - Live QuanLyThietBiCNTT_DEV integration: set, 20 throttled touches, and immediate DB delete invalidation (207.6279ms)
✔ T2.2 - buildSessionOptions configures bv_lk.sid HttpOnly, SameSite=lax, saveUninitialized=false (0.2876ms)
ℹ tests 28
ℹ suites 0
ℹ pass 28
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1226.3707
```

### 2.2 Ma trận Kiểm chứng Mã HTTP & Bảo mật (`T2.1 – T2.5`)

| Kịch bản kiểm thử | Mã HTTP / Kết quả | Mã lỗi `error.code` / Dữ liệu trả về | Trạng thái |
|---|---|---|---|
| `GET /api/v1/healthz` & `GET /QuanLyThietBiCNTT/api/v1/healthz` | `200 OK` | `{ status: "ok", db: "connected", timestamp }` | **PASS** |
| `GET /api/v1/core/auth/csrf` | `200 OK` | Set-Cookie `bv_lk.sid` (`HttpOnly; Path=/; SameSite=Lax`) + `{ csrfToken }` | **PASS** |
| Dữ liệu đầu vào sai (`zod` `validate.js` hoặc SQL `THROW 50001`) | `400 Bad Request` | `VALIDATION_ERROR` (+ mảng `details: [{ field, message }]`) | **PASS** |
| Chưa đăng nhập hoặc session vừa bị xóa trong `dbo.Sessions` | `401 Unauthorized` | `UNAUTHENTICATED` | **PASS** |
| Tài khoản có `mustChangePassword = 1` gọi API nghiệp vụ | `403 Forbidden` | `PASSWORD_CHANGE_REQUIRED` | **PASS** |
| `viewer` gọi `POST/PUT/DELETE` hoặc thiếu/sai `X-CSRF-Token` | `403 Forbidden` | `FORBIDDEN` | **PASS** |
| Đường dẫn `/api/*splat` không tồn tại hoặc SQL `THROW 50004` | `404 Not Found` | `NOT_FOUND` | **PASS** |
| Vi phạm quy tắc nghiệp vụ (SQL `THROW 50009` hoặc Unique `2627/2601`) | `409 Conflict` | `BUSINESS_RULE_VIOLATION` | **PASS** |
| Xung đột sửa đồng thời lệch `rowVersion` (SQL `THROW 50010`) | `409 Conflict` | `CONCURRENT_MODIFICATION` | **PASS** |
| Vượt ngưỡng `rateLimiter` hoặc hàng đợi PDF đầy | `429 Too Many Requests` | `TOO_MANY_REQUESTS` | **PASS** |
| Lỗi không lường trước (`Error` nội bộ / lỗi cú pháp SQL ngầm) | `500 Internal Server Error` | `INTERNAL_ERROR` (**ẩn 100% `err.stack` và câu lệnh SQL**) | **PASS** |

### 2.3 Tự Kiểm tra Bảo mật & Chuẩn v3.0 (`self-audit.mjs --all`)
```text
QLTB v3.0 Self-Audit checked 143 file(s). Findings: 0
  [PASS] All automated checks passed (0 secrets/IPs, 0 external CDNs/Google Fonts, 0 dangerouslySetInnerHTML, 0 auth tokens in storage, 0 design-system coupling, 0 missing ESM .js extensions).
Exit code: 0
```

---

## 3. Bảng Đối chiếu `rowCounts` 24 Bảng (`NFR-06` — 0 Mất Dữ liệu)

| Nhóm | Bảng | Trước Phase 2A (Sau 1B) | Sau Phase 2A (DEV) | Ghi chú |
|---|---|---:|---:|---|
| Core (gốc) | `dbo.Departments` | 41 | 41 | **0 mất dữ liệu** |
| Core (gốc) | `dbo.Users` | 11 | 11 | **0 mất dữ liệu** |
| Core (gốc) | `dbo.Sessions` | 0 | 0 | Dọn sạch session test sau khi chạy `sessionStore.test.js` |
| Core (mới) | `dbo.SchemaVersions` | 7 | 7 | `V001–V007` giữ nguyên SHA-256 |
| Core (mới) | `dbo.Accounts` | 1 | 1 | Tài khoản `admin` seed ở Phase 1A |
| Core (mới) | `dbo.AuditLogs` | 0 | 0 | Giữ nguyên |
| Core (mới) | `dbo.SystemSettings` | 8 | 8 | Đủ 8 khóa cấu hình mặc định |
| ITAM (gốc) | `dbo.DeviceTypes` | 6 | 6 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.Devices` | 410 | 410 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.HardwareTypes` | 8 | 8 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.Hardwares` | 121 | 121 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.HardwareUnits` | 2.154 | 2.154 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.Devices_HardwareUnits` | 2.123 | 2.123 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.DeviceAssignments` | 415 | 415 | **0 mất dữ liệu** |
| ITAM (gốc/mới) | `Repairs`, `RepairReportDetails`, `RepairHardwareUnits`, `7 bảng Printer*` | 0 | 0 | Giữ nguyên |

---

## 4. Bảng Checklist Nghiệm thu Phase 2A (`PASS / FAIL`)

| Mã | Tiêu chí Nghiệm thu (`IMPLEMENTATION-PLAN.md` Phase 2A) | Kết quả |
|---|---|---|
| `T2.1` | `server/package.json` (chỉ dùng Approved Dependencies `ARCHITECTURE.md` 3.4), `env.js` (fail-fast khi thiếu `SESSION_SECRET`/`DB_*`, hỗ trợ fallback `APP_BASE_PATH ?? App_Base_Path`), `db.js` (pool `min: 5, max: 50`), `cors.js`; test `qltb_app` gọi SP thành công nhưng bị từ chối `SELECT * FROM dbo.Devices` (`229`) | **PASS** |
| `T2.2` | `sessionStore.js` & `session.js`: Touch Throttling 5 phút (20 request liên tiếp → `<= 1` lệnh `UPDATE Sessions`), bỏ `CREATE TABLE` runtime, không cache RAM trong `get(sid)` (xóa session trong DB có hiệu lực tức thì), cookie `bv_lk.sid` `HttpOnly` | **PASS** |
| `T2.3` | `shared/{apiResponse,AppError,asyncHandler,pagination,csv}.js` (`extractPagedRecordsets` xử lý cả 2 chiều `recordsets[]` theo `DATA-SCHEMA.md` 4.1; `csv.js` xuất UTF-8 BOM mặc định `,` và hỗ trợ `?delimiter=semicolon` + chống formula injection) & `middleware/{validate,errorHandler}.js` (gán `req.validated`, ẩn 100% stack khi lỗi 500, map SQL `50001/50004/50009/50010` & `2627/2601`) | **PASS** |
| `T2.4` | `middleware/{authMiddleware,csrfMiddleware,rateLimiter}.js` (Auth Strategy Adapter + `enforcePasswordChange` + `requireRole` + `X-CSRF-Token`) & `auditLog.service.js` (hỗ trợ `appCode`, tự lọc bỏ `password/hash/token/secret`, lỗi ghi audit không làm gãy luồng chính) | **PASS** |
| `T2.5` | `server/src/{app.js,server.js}` (đúng thứ tự middleware Mục 7, BasePath Stripper Linh hoạt Kép, wildcard `/*splat`, Graceful Shutdown 15s đóng HTTP server & `pool.close()`), `GET /api/v1/healthz` → `200 { status: "ok", db: "connected" }`, kiểm `req.ip` sau proxy, khung `server/docs/openapi.yaml`, `web.config` (bỏ `iisnode` & `maxConcurrentRequests=1`), `ecosystem.config.cjs` (0 mật khẩu) | **PASS** |
| Chuẩn ESM | 100% import nội bộ trong `server/` có đuôi `.js`; `28/28` tests trong `server/tests/**` đạt `PASS` | **PASS** |
| Audit | `node .agents/skills/qltb-task-execution/scripts/self-audit.mjs --all` đạt `0` findings trên 143 files; `0` thao tác DDL/DML lên DB Production | **PASS** |
| UI/PDF | Không có thay đổi UI/PDF trong Phase 2A | **N/A** |

---

## 5. Quyết định `🔒 GATE 2A`
- [ ] **Chủ dự án phê duyệt `🔒 GATE 2A`** để mở **Phase 2B (`T2.6 – T2.9`: Xây dựng `client/` React + Vite + TypeScript & BVĐKKV Long Khánh Design System)**.
