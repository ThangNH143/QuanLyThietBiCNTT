# Báo cáo Nghiệm thu Phase 3 — `🔒 GATE 3`

> **Dự án:** Hệ thống Quản lý Thiết bị CNTT (`QuanLyThietBiCNTT`) — Nền tảng WebApp v3.0  
> **Giai đoạn:** Phase 3 (`T3.1`, `T3.2`, `T3.3`) — SSO Auth (`/login` + `?next=` + Modal ép đổi mật khẩu khóa cứng), Quản trị Core chỉ Admin (`Accounts`, `SystemSettings`, `AuditLogs`) & Trang chủ Dashboard 5 Thẻ KPI + Trung tâm Báo cáo Đa chiều (Tab 1–3, Ma trận Khoa/Phòng × Loại máy, In A4 ngang `<PrintHeader>` & Xuất CSV UTF-8 BOM `,` và `;`)  
> **Ngày hoàn tất:** 2026-11-28  
> **Nhánh Git:** `feature/v3.0`  
> **Cơ sở dữ liệu mục tiêu:** `QuanLyThietBiCNTT_DEV` (**0 thao tác DDL/DML lên Production `QuanLyThietBiCNTT`**)  
> **Trạng thái cổng:** **CHỜ CHỦ DỰ ÁN DUYỆT `🔒 GATE 3`** trước khi mở Phase 4 (`T4.1–T4.2`: Danh mục nền `Departments`, `Users`, `DeviceTypes` & Cụm 4 Tab Linh kiện `/hardware`).

---

## 1. Phạm vi Thay đổi (Files Created / Modified)

| Task | File | Hành động | Mô tả |
|---|---|---|---|
| `T3.1` | `server/src/modules/core/auth/{auth.validators,auth.service,auth.controller,auth.routes}.js` | Tạo mới | Triển khai trọn bộ `/api/v1/core/auth/{csrf,me,login,logout,change-password}` gọi `dbo.sp_Auth_*`: thông báo đăng nhập sai luôn chung, khóa tạm 15 phút sau 5 lần sai (`429 TOO_MANY_REQUESTS`), `req.session.regenerate()` + xoay CSRF token khi đăng nhập, tái kiểm tra trạng thái khóa trực tiếp từ DB tại `/me`, hủy phiên `dbo.Sessions` khi đăng xuất, ghi `AuditLogs` (`appCode='core'`, `0` mật khẩu/token). |
| `T3.1` | `client/src/shared/authContext.tsx`, `client/src/features/auth/{LoginPage,ChangePasswordModal}.tsx`, `client/src/app/{router,providers}.tsx` | Cập nhật / Tạo mới | • `authContext.tsx`: nâng cấp sang xác thực SSO thật (`/core/auth/csrf` + `/core/auth/me`, lưu CSRF chỉ trong RAM JS, tự điều hướng `/login?next=...` khi `401`, tự bật Modal ép đổi mật khẩu khi `mustChangePassword = 1` hoặc `403 PASSWORD_CHANGE_REQUIRED`).<br>• `LoginPage.tsx`: giao diện đăng nhập BVĐKKV Long Khánh hỗ trợ `?next=` an toàn cho deep-link QR di động.<br>• `ChangePasswordModal.tsx`: khi `forced = true` sử dụng `<Modal preventClose={true}>` khóa cứng **không có nút đóng (`X`)**, không có nút Hủy, không đóng bằng `Esc`. |
| `T3.1` | `server/tests/core/auth.test.js` | Tạo mới | Kiểm thử tích hợp đầy đủ trên `QuanLyThietBiCNTT_DEV`: 6 lần đăng nhập sai liên tiếp (1..5 trả `401` thông báo chung, lần 6 trả `429` khóa tạm 15p), đổi session ID (`bv_lk.sid`), chặn `403 PASSWORD_CHANGE_REQUIRED` cho tới khi đổi mật khẩu, đăng xuất hủy phiên (`401`). |
| `T3.2` | `server/src/modules/core/accounts/{accounts.validators,accounts.service,accounts.controller,accounts.routes}.js` | Tạo mới | Toàn bộ API quản trị tài khoản `/api/v1/core/accounts/*` (`requireRole('admin')`): phân trang, tạo mới & reset mật khẩu sinh mật khẩu tạm ngẫu nhiên chỉ trả 1 lần duy nhất (`mustChangePassword = 1`), khóa/mở khóa xóa phiên tức thì trong `dbo.Sessions`, gỡ khóa tạm, ghi `AuditLogs` sạch 100% không lộ mật khẩu. |
| `T3.2` | `server/src/modules/core/settings/{settings.validators,settings.service,settings.controller,settings.routes}.js` | Tạo mới | API `/api/v1/core/settings` (`GET`/`PUT`, `requireRole('admin')`) kèm bộ nhớ đệm nhẹ tự xóa ngay (`clearSettingsCache()`) sau mỗi lần Admin lưu. |
| `T3.2` | `server/src/modules/core/audit-logs/{auditLog.validators,auditLog.service,auditLog.controller,auditLog.routes}.js` | Cập nhật / Tạo mới | Bổ sung `getAuditLogsPaged` gọi `dbo.sp_AuditLogs_GetPaged` và route `GET /api/v1/core/audit-logs` (`requireRole('admin')`) lọc theo `appCode`, `username`, `action`, `entityType`, `startDate`, `endDate`, `search`. |
| `T3.2` | `server/src/modules/core/index.js`, `client/src/features/admin/{api.ts,AccountsPage.tsx,SettingsPage.tsx,AuditLogsPage.tsx}`, `server/tests/core/admin.test.js` | Cập nhật / Tạo mới | Gắn router `/auth`, `/accounts`, `/settings`, `/audit-logs` + dropdown `/departments/dropdown`, `/users/dropdown`; dựng đủ 3 trang quản trị Admin (`/admin/accounts` kèm Modal hiện mật khẩu tạm 1 lần, `/admin/settings` 2 khối rõ ràng, `/admin/audit-logs` kèm `<Drawer>` soi JSON) và bảo vệ bằng `<AdminOnlyGuard>` + ẩn nhóm `⚙️ Quản trị` ở `technician`/`viewer`. |
| `T3.3` | `server/src/modules/itam/dashboard/{dashboard.validators,dashboard.service,dashboard.controller,dashboard.routes}.js`, `server/src/modules/itam/index.js` | Tạo mới / Cập nhật | API `/api/v1/itam/dashboard/{summary,reports/device-usage,reports/device-usage/export,reports/repairs,reports/repairs/export}` + `/api/v1/itam/device-types/dropdown` (`requireRole('viewer')`); xuất CSV UTF-8 BOM chống Formula Injection hỗ trợ cả dấu `,` và `?delimiter=semicolon` (`;`). |
| `T3.3` | `client/src/features/dashboard/{api.ts,DashboardPage.tsx,DeviceUsageReportTab.tsx,RepairReportTab.tsx}`, `server/tests/itam/dashboard.test.js` | Tạo mới | Trang chủ **5 thẻ KPI** trên hàng đầu (`Tổng TB hoạt động` kèm phụ đề `Tạm ngưng`, `Đang sử dụng`, `Trong kho`, `Đang sửa chữa`, `Sắp hết bảo hành`) + Phân bố 6 loại thiết bị + 2 màn hình Báo cáo Đa chiều (Ma trận Khoa/Phòng × Loại máy, 4 KPI sửa chữa, `<PrintHeader>` in A4 ngang, 2 nút Xuất CSV `,` & CSV Excel VN `;`). |
| Docs | `server/docs/openapi.yaml`, `docs/AS-IS-BASELINE.md` (v1.7), `CHANGELOG.md`, `docs/acceptance/PHASE-3-REPORT.md` | Cập nhật / Tạo mới | Đồng bộ toàn bộ endpoint Phase 3 vào OpenAPI 3.1.0, cập nhật hiện trạng `AS-IS-BASELINE.md`, ghi nhật ký `[3.0.0-phase3]` và xuất báo cáo `🔒 GATE 3`. |

---

## 2. Script & Output Kiểm thử Thật (Nguyên văn)

### 2.1 Toàn bộ Bộ Kiểm thử Backend Unit & Integration (`31/31 PASS` trên `QuanLyThietBiCNTT_DEV`)
```text
$ node --test server/tests/config/config.test.js server/tests/shared/passwordHash.test.js server/tests/shared/sessionStore.test.js server/tests/shared/errorHandler.test.js server/tests/shared/csv.test.js server/tests/security.test.js server/tests/app.test.js server/tests/core/auth.test.js server/tests/core/admin.test.js server/tests/itam/dashboard.test.js
✔ T2.5 - Live HTTP server: GET /api/v1/healthz, Dual-Path /QuanLyThietBiCNTT/api/v1/healthz, trust proxy req.ip, CSRF, and 404 JSON (232.2784ms)
✔ T2.5 - setupGracefulShutdown (15s timeout) closes HTTP server, stops timers, and closes DB pool cleanly (4.8005ms)
✔ T2.1 - env.js fails fast when SESSION_SECRET is missing, too short, or a placeholder (5.6981ms)
✔ T2.1 - env.js fails fast when required DB_* variables are missing (0.394ms)
✔ T2.1 - env.js supports legacy fallback App_Base_Path and DB_SERVER (0.2843ms)
✔ T2.1 - db.js configures TDS Pool with min 5, max 50, and 30s timeouts (0.1923ms)
✔ T2.1 - qltb_app on QuanLyThietBiCNTT_DEV can execute SPs and CRUD Sessions, but is DENIED direct SELECT on Devices (190.6059ms)
✔ T3.2 - Core Admin (Accounts, Settings, AuditLogs): RBAC 403 for non-admin, 1-time temp password, settings cache invalidation, audit filtering (860.515ms)
✔ T3.1 - Core SSO Auth full lifecycle: 6 failed attempts lockout, session regeneration, forced password change, logout (1426.9417ms)
✔ T3.3 - Dashboard 5 KPI summary, Multi-dimensional Reports (Device Usage & Repairs), CSV UTF-8 BOM (, and ;), and Dropdowns (734.5011ms)
✔ T2.4 - requireAuth rejects unauthenticated request with 401 UNAUTHENTICATED (1.4899ms)
✔ T2.4 - enforcePasswordChange blocks mustChangePassword=1 with 403 PASSWORD_CHANGE_REQUIRED except exempt auth routes (0.4222ms)
✔ T2.4 - requireRole blocks viewer from calling POST/PUT/DELETE technician/admin routes with 403 FORBIDDEN (0.9359ms)
✔ T2.4 - Auth Strategy Adapter supports optional Bearer token verifier without modifying controllers (0.2737ms)
✔ T2.4 - csrfProtection rejects state-changing POST without X-CSRF-Token (403) and accepts valid token (1.4818ms)
✔ T2.4 - auditLogService strips password/hash/token/secret fields, binds @pAppCode, and swallows DB errors safely (1.3466ms)
✔ T2.3 - csv.js prepends UTF-8 BOM and supports both default comma (,) and semicolon (;) (1.3521ms)
✔ T2.3 - csv.js neutralizes CSV formula injection payloads (=, +, -, @, tab, newline) (1.9623ms)
✔ T2.3 - sendCsvResponse sets Content-Type text/csv; charset=utf-8 and Content-Disposition (1.2004ms)
✔ T2.3 - errorHandler maps SQL 50001, 50004, 50009, 50010 and 2627/2601 accurately (2.5421ms)
✔ T2.3 - errorHandler maps AppError 400/401/403/404/409/429 and hides 100% stack/SQL on 500 (1.69ms)
✔ T2.3 - pagination.js extractPagedRecordsets handles both Group A ([0]=total, [1]=data) and Group B/C ([0]=data, [1]=totalItems) (1.3653ms)
✔ T2.3 - validate.js writes parsed output to req.validated without mutating read-only req.query / req.params (0.7925ms)
✔ hashPassword creates valid scrypt format <= 255 chars and unique salts (191.9534ms)
✔ verifyPassword rejects wrong input, tampered hash, and malformed values (144.2405ms)
✔ hashPassword rejects empty or non-string inputs (0.8588ms)
✔ generateTemporaryPassword produces strong random passwords with all char classes (0.6167ms)
✔ T2.2 - MSSQLStore performs 0 DDL statements and throttles 20 consecutive touch() calls within 5 minutes to <= 1 UPDATE (2.3899ms)
✔ T2.2 - MSSQLStore has zero RAM cache in get(sid): deleting session row in DB invalidates session immediately on next request (0.3055ms)
✔ T2.2 - Live QuanLyThietBiCNTT_DEV integration: set, 20 throttled touches, and immediate DB delete invalidation (107.2196ms)
✔ T2.2 - buildSessionOptions configures bv_lk.sid HttpOnly, SameSite=lax, saveUninitialized=false (0.3158ms)
ℹ tests 31
ℹ pass 31
ℹ fail 0
```

### 2.2 Frontend TypeScript (`typecheck`), Vite Production Build, Vitest (`11/11`) & `self-audit.mjs` (`0` findings)
```text
$ npm.cmd --workspace=client run typecheck && npm.cmd --workspace=client run build && npm.cmd --workspace=client test && node .agents/skills/qltb-task-execution/scripts/self-audit.mjs --all

> @qltb/client@3.0.0 typecheck
> tsc --noEmit

> @qltb/client@3.0.0 build
> tsc --noEmit && vite build
✓ 1737 modules transformed.
dist/index.html                                             0.72 kB │ gzip:   0.47 kB
dist/assets/index-DlKMi00r.css                             48.44 kB │ gzip:   8.99 kB
dist/assets/index-CpPo8PIO.js                             477.38 kB │ gzip: 141.66 kB
✓ built in 6.12s

> @qltb/client@3.0.0 test
> vitest run
 ✓ src/shared/__tests__/shared.test.ts (11 tests) 45ms
 Test Files  1 passed (1)
      Tests  11 passed (11)

QLTB v3.0 Self-Audit checked 214 file(s). Findings: 0
  [PASS] All automated checks passed (0 secrets/IPs, 0 external CDNs/Google Fonts, 0 dangerouslySetInnerHTML, 0 auth tokens in storage, 0 design-system coupling, 0 missing ESM .js extensions).
```

---

## 3. Bộ 10 Ảnh Chụp Minh chứng Trực tiếp trên Trình duyệt (`Desktop 1440×900 ≥ 1366px`)

> **Xác minh DevTools tại `http://localhost:3000/QuanLyThietBiCNTT/`:**
> - **Console:** `0` lỗi JS uncaught.
> - **Network:** `0` request ra CDN / Google Fonts ngoài Internet (100% nội bộ `http://localhost:3000`).

### 3.1 Trang Đăng nhập SSO Nội bộ (`/login`) & Modal Ép Đổi Mật khẩu Lần đầu (Khóa cứng không có nút đóng)
![Trang Đăng nhập BVĐKKV Long Khánh](images/phase-3/01-login-page.png)

![Modal Bắt buộc Đổi mật khẩu lần đầu - Khóa cứng không có nút đóng](images/phase-3/02-forced-change-password-modal.png)

### 3.2 Trang chủ Dashboard 5 Thẻ KPI & 2 Màn hình Báo cáo Đa chiều (Tab 1–3)
- Đối chiếu KPI thật từ DB DEV: **`totalDevices (410) + inactiveDevices (0) = 410`**; **Tổng ma trận Báo cáo Sử dụng (`410`) khớp 100% danh sách chi tiết (`410`)**.

![Trang chủ Dashboard 5 thẻ KPI - Vai trò Admin](images/phase-3/03-dashboard-kpi-admin.png)

![Báo cáo Tình trạng Sử dụng Thiết bị - Ma trận Khoa/Phòng x Loại máy](images/phase-3/04-report-device-usage.png)

![Báo cáo Tổng hợp Sửa chữa Thiết bị](images/phase-3/05-report-repairs.png)

### 3.3 Bộ 3 Màn hình Quản trị Core Chỉ Admin (`/admin/accounts`, `/admin/settings`, `/admin/audit-logs`)
![Quản lý Tài khoản Đăng nhập SSO](images/phase-3/06-admin-accounts.png)

![Cấu hình Hệ thống Tập trung - 2 khối rõ ràng](images/phase-3/07-admin-settings.png)

![Nhật ký Kiểm toán Hệ thống Audit Logs đa-WebApp](images/phase-3/08-admin-audit-logs.png)

### 3.4 Kiểm chứng Phân quyền Trực quan — Ẩn Hoàn Toàn `⚙️ Quản trị` ở `Technician` & `Viewer`
![Vai trò Technician - Ẩn hoàn toàn menu Quản trị](images/phase-3/09-role-technician-no-admin-menu.png)

![Vai trò Viewer - Xem đầy đủ Báo cáo toàn bệnh viện và ẩn menu Quản trị](images/phase-3/10-role-viewer-no-admin-menu.png)

---

## 4. Bảng Đối chiếu `rowCounts` 24 Bảng (`NFR-06` — 0 Mất Dữ liệu)

| Nhóm | Bảng | Trước Phase 3 (Sau 2B) | Sau Phase 3 (DEV) | Ghi chú |
|---|---|---:|---:|---|
| Core (gốc) | `dbo.Departments` | 41 | 41 | **0 mất dữ liệu** |
| Core (gốc) | `dbo.Users` | 11 | 11 | **0 mất dữ liệu** |
| Core (gốc) | `dbo.Sessions` | 0 | 0 | Đã dọn sạch phiên test |
| Core (mới) | `dbo.SchemaVersions` | 7 | 7 | `V001–V007` giữ nguyên SHA-256 |
| Core (mới) | `dbo.Accounts` | 1 | 1 | Đã dọn sạch tài khoản kiểm thử tạm |
| Core (mới) | `dbo.AuditLogs` | 0 | 0 | Đã dọn sạch log kiểm thử tạm |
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

## 5. Bảng Checklist Nghiệm thu Phase 3 (`PASS / FAIL`)

| Mã | Tiêu chí Nghiệm thu (`IMPLEMENTATION-PLAN.md` Phase 3) | Kết quả |
|---|---|---|
| `T3.1` | Backend `/api/v1/core/auth/{csrf,me,login,logout,change-password}` + Frontend `LoginPage.tsx` (`?next=`) & `ChangePasswordModal.tsx` (ép đổi mật khẩu khóa cứng không nút đóng); `auth.test.js` PASS (6 lần sai → thông báo chung + khóa tạm 15p, đổi session ID, `403 PASSWORD_CHANGE_REQUIRED`, logout hủy phiên) | **PASS** |
| `T3.2` | Backend `/api/v1/core/{accounts,settings,audit-logs}/*` + Frontend `{AccountsPage,SettingsPage,AuditLogsPage}.tsx`; `admin.test.js` PASS (mật khẩu tạm hiện 1 lần, lưu `SystemSettings` xóa cache ngay, lọc `AuditLogs` theo `appCode`, `technician`/`viewer` bị `403` và bị ẩn hoàn toàn menu `⚙️ Quản trị`) | **PASS** |
| `T3.3` | Backend `/api/v1/itam/dashboard/*` + Frontend Dashboard **5 thẻ KPI** trên hàng đầu (`410 + 0 = 410`) + Báo cáo Sử dụng Thiết bị (tổng ma trận = tổng chi tiết `410`) + Báo cáo Sửa chữa + In A4 ngang `<PrintHeader>` + Xuất CSV UTF-8 BOM hỗ trợ `,` & `?delimiter=semicolon` | **PASS** |
| Audit & Docs | `31/31` Backend tests PASS, `11/11` Vitest PASS, `typecheck`/`build` `0` lỗi, `self-audit.mjs --all` = `0` findings (214 files), cập nhật `server/docs/openapi.yaml`, `AS-IS-BASELINE.md` (v1.7) & `CHANGELOG.md`, 10 ảnh chụp 3 vai trò (`Console 0 lỗi`, `Network 0 CDN`) | **PASS** |

---

## 6. Quyết định `🔒 GATE 3`
- [ ] **Chủ dự án phê duyệt `🔒 GATE 3`** (SSO Auth, Quản trị Core & Dashboard Báo cáo 4 Tabs) để mở **Phase 4 (`T4.1 – T4.2`: Danh mục nền `Departments`, `Users`, `DeviceTypes` & Cụm 4 Tab Linh kiện `/hardware`)**.
