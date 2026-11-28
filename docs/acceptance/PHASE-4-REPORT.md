# Báo cáo Nghiệm thu Phase 4 — `🔒 GATE 4`

> **Dự án:** Hệ thống Quản lý Thiết bị CNTT (`QuanLyThietBiCNTT`) — Nền tảng WebApp v3.0  
> **Giai đoạn:** Phase 4 (`T4.1`, `T4.2`) — Danh mục Nền Core (`Departments` + lọc `code`, `Users` tự sinh `Id` có `UPDLOCK/HOLDLOCK`), Danh mục Loại Thiết bị ITAM (`DeviceTypes` + cờ `isPrinter`) & Cụm 4 Tab Linh kiện (`/hardware`: Cá thể linh kiện, Mẫu phần cứng, Loại phần cứng, Gán / Gỡ linh kiện theo thuật toán Diff bảo toàn `attachedDate` & chặn gỡ khi đang có phiếu sửa mở `409`)  
> **Ngày hoàn tất:** 2026-11-28  
> **Nhánh Git:** `feature/v3.0`  
> **Cơ sở dữ liệu mục tiêu:** `QuanLyThietBiCNTT_DEV` (**0 thao tác DDL/DML lên Production `QuanLyThietBiCNTT`**)  
> **Trạng thái cổng:** **CHỜ CHỦ DỰ ÁN DUYỆT `🔒 GATE 4`** trước khi mở Phase 5 (`T5.1–T5.3`: Thiết bị `/devices` Quick Config 1 Bước, Clone 1-Click, Bulk Import CSV Dry-run, Hồ sơ 360° & Tem QR Offline).

---

## 1. Phạm vi Thay đổi (Files Created / Modified)

| Task | File | Hành động | Mô tả |
|---|---|---|---|
| `T4.1` | `server/src/modules/core/departments/departments.{validators,service,controller,routes}.js` | Tạo mới | Full REST CRUD + dropdown cho `/api/v1/core/departments/*`: hỗ trợ lọc `code` (`@pCodeSearch`), `name`, `note`, `status`/`isInactive`; GET `viewer`+, ghi `admin` + `AuditLogs` (`appCode='core'`). |
| `T4.1` | `server/src/modules/core/users/users.{validators,service,controller,routes}.js` | Tạo mới | Full REST CRUD + dropdown cho `/api/v1/core/users/*` (`dbo.Users`): tạo mới không bắt buộc `id` (SP tự sinh `Id` an toàn với `UPDLOCK/HOLDLOCK`), hỗ trợ lọc theo `deptId`, `search`, `status`, gắn `AuditLogs` (`appCode='core'`). |
| `T4.1` | `server/src/modules/itam/device-types/deviceTypes.{validators,service,controller,routes}.js` | Tạo mới | Full REST CRUD + dropdown cho `/api/v1/itam/device-types/*`: hỗ trợ cờ `isPrinter` (lọc & cập nhật chỉ `admin`), gắn `AuditLogs` (`appCode='itam'`). |
| `T4.1` | `server/src/modules/core/index.js`, `server/tests/core/masterData.test.js` | Cập nhật / Tạo mới | Gắn router `/departments` và `/users`; kiểm thử tích hợp trên DEV (RBAC `403` cho `viewer`/`technician`, lọc `code`, tự sinh `Id` cho `Users`, cờ `isPrinter`, chặn xóa ràng buộc `409`). |
| `T4.1` | `client/src/features/master-data/{api.ts,DepartmentsPage.tsx,DeviceTypesPage.tsx}` | Tạo mới | Giao diện `/departments` tích hợp 2 Tab (**Khoa / Phòng** & **Danh mục Nhân sự `dbo.Users`**) và `/device-types` (hiển thị badge `Máy in (isPrinter)`), ẩn toàn bộ nút ghi với `viewer`/`technician` bằng `<RequireRole allowedRoles={['admin']}>`. |
| `T4.2` | `server/src/modules/itam/hardware-types/hardwareTypes.{validators,service,controller,routes}.js` | Tạo mới | Full REST CRUD + dropdown cho `/api/v1/itam/hardware-types/*` (`GET`: `viewer`, `POST/PUT/PATCH`: `technician`, `DELETE`: `admin`). |
| `T4.2` | `server/src/modules/itam/hardwares/hardwares.{validators,service,controller,routes}.js` | Tạo mới | Full REST CRUD + dropdown cho `/api/v1/itam/hardwares/*`; bắt buộc gửi đủ `hardwareTypeId` cả khi tạo lẫn cập nhật (`PUT` thiếu `hardwareTypeId` trả `400`). |
| `T4.2` | `server/src/modules/itam/hardware-units/hardwareUnits.{validators,service,controller,routes}.js` | Tạo mới | Full REST CRUD + dropdown cho `/api/v1/itam/hardware-units/*`: `serialNumber` không bắt buộc (cho phép nhiều `NULL`, chặn trùng `409`), tự sinh `code` ≤ 60 ký tự khi bỏ trống, làm sạch tuyệt đối `warrantyDate` (`0` dòng `1900-01-01`), trả kèm thiết bị đang gắn & `warrantyStatus`. |
| `T4.2` | `server/src/modules/itam/device-hardware/deviceHardware.{validators,service,controller,routes}.js` | Tạo mới | Full REST cho `/api/v1/itam/device-hardware/*`: phân trang thiết bị kèm mảng linh kiện đang gắn, `/devices/ungrouped`, `/hardware-units/available`, `/:deviceId/assigned`, `PUT /:deviceId` dùng TVP `dbo.tt_IdList` theo thuật toán **diff** bảo toàn `attachedDate` và `DELETE /:deviceId/units/:hardwareUnitId` gỡ mềm chặn `409` khi đang có phiếu sửa mở. |
| `T4.2` | `server/src/modules/itam/index.js`, `server/tests/itam/hardware.test.js` | Cập nhật / Tạo mới | Gắn trọn bộ 5 router ITAM Phase 4; kiểm thử tích hợp đầy đủ RBAC 3 vai trò, `hardwareTypeId`, 2 `HardwareUnits` không Serial tự sinh mã, bảo hành sạch `0` dòng `1900-01-01`, bảo toàn `attachedDate` khi diff & chặn `409` khi gỡ linh kiện đang sửa mở. |
| `T4.2` | `client/src/features/hardware/{api.ts,HardwarePage.tsx,HardwareUnitsTab.tsx,HardwaresTab.tsx,HardwareTypesTab.tsx,DeviceHardwareTab.tsx}`, `client/src/app/router.tsx` | Tạo mới / Cập nhật | Giao diện Cụm Linh kiện `/hardware` đủ **4 Tabs** (`Cá thể linh kiện`, `Mẫu phần cứng`, `Loại phần cứng`, `Gán / Gỡ linh kiện`) kèm Modal thêm/sửa/diff và phân quyền trực quan 3 vai trò; đấu nối 3 route `/departments`, `/device-types`, `/hardware` vào `router.tsx`. |
| Docs | `server/docs/openapi.yaml`, `docs/AS-IS-BASELINE.md` (v1.8), `CHANGELOG.md`, `docs/acceptance/PHASE-4-REPORT.md` | Cập nhật / Tạo mới | Đồng bộ toàn bộ endpoint Phase 4 vào OpenAPI 3.1.0, cập nhật hiện trạng `AS-IS-BASELINE.md`, ghi nhật ký `[3.0.0-phase4]` và xuất báo cáo `🔒 GATE 4`. |

---

## 2. Script & Output Kiểm thử Thật (Nguyên văn)

### 2.1 Toàn bộ Bộ Kiểm thử Backend Unit & Integration (`33/33 PASS` trên `QuanLyThietBiCNTT_DEV`)
```text
$ node --test server/tests/config/config.test.js server/tests/shared/passwordHash.test.js server/tests/shared/sessionStore.test.js server/tests/shared/errorHandler.test.js server/tests/shared/csv.test.js server/tests/security.test.js server/tests/app.test.js server/tests/core/auth.test.js server/tests/core/admin.test.js server/tests/core/masterData.test.js server/tests/itam/dashboard.test.js server/tests/itam/hardware.test.js
✔ T2.5 - Live HTTP server: GET /api/v1/healthz, Dual-Path /QuanLyThietBiCNTT/api/v1/healthz, trust proxy req.ip, CSRF, and 404 JSON (234.0935ms)
✔ T2.5 - setupGracefulShutdown (15s timeout) closes HTTP server, stops timers, and closes DB pool cleanly (2.3544ms)
✔ T2.1 - env.js fails fast when SESSION_SECRET is missing, too short, or a placeholder (13.1848ms)
✔ T2.1 - env.js fails fast when required DB_* variables are missing (0.2728ms)
✔ T2.1 - env.js supports legacy fallback App_Base_Path and DB_SERVER (0.2479ms)
✔ T2.1 - db.js configures TDS Pool with min 5, max 50, and 30s timeouts (0.1889ms)
✔ T2.1 - qltb_app on QuanLyThietBiCNTT_DEV can execute SPs and CRUD Sessions, but is DENIED direct SELECT on Devices (246.078ms)
✔ T3.2 - Core Admin (Accounts, Settings, AuditLogs): RBAC 403 for non-admin, 1-time temp password, settings cache invalidation, audit filtering (932.7185ms)
✔ T3.1 - Core SSO Auth full lifecycle: 6 failed attempts lockout, session regeneration, forced password change, logout (1409.5934ms)
✔ T4.1 - Master Data (Departments, Users, DeviceTypes): RBAC, code filter, auto-Id Users, isPrinter flag & AuditLogs (1120.8732ms)
✔ T3.3 - Dashboard 5 KPI summary, Multi-dimensional Reports (Device Usage & Repairs), CSV UTF-8 BOM (, and ;), and Dropdowns (906.6021ms)
✔ T4.2 - Hardware Hub (Types, Models, Units, Device-Hardware Diff & Open-Repair 409 Lock) (1437.1216ms)
✔ T2.4 - requireAuth rejects unauthenticated request with 401 UNAUTHENTICATED (4.1195ms)
✔ T2.4 - enforcePasswordChange blocks mustChangePassword=1 with 403 PASSWORD_CHANGE_REQUIRED except exempt auth routes (4.3001ms)
✔ T2.4 - requireRole blocks viewer from calling POST/PUT/DELETE technician/admin routes with 403 FORBIDDEN (0.764ms)
✔ T2.4 - Auth Strategy Adapter supports optional Bearer token verifier without modifying controllers (0.3136ms)
✔ T2.4 - csrfProtection rejects state-changing POST without X-CSRF-Token (403) and accepts valid token (1.6749ms)
✔ T2.4 - auditLogService strips password/hash/token/secret fields, binds @pAppCode, and swallows DB errors safely (2.9446ms)
✔ T2.3 - csv.js prepends UTF-8 BOM and supports both default comma (,) and semicolon (;) (1.452ms)
✔ T2.3 - csv.js neutralizes CSV formula injection payloads (=, +, -, @, tab, newline) (0.2449ms)
✔ T2.3 - sendCsvResponse sets Content-Type text/csv; charset=utf-8 and Content-Disposition (0.4128ms)
✔ T2.3 - errorHandler maps SQL 50001, 50004, 50009, 50010 and 2627/2601 accurately (1.5446ms)
✔ T2.3 - errorHandler maps AppError 400/401/403/404/409/429 and hides 100% stack/SQL on 500 (4.3938ms)
✔ T2.3 - pagination.js extractPagedRecordsets handles both Group A ([0]=total, [1]=data) and Group B/C ([0]=data, [1]=totalItems) (2.1124ms)
✔ T2.3 - validate.js writes parsed output to req.validated without mutating read-only req.query / req.params (0.7383ms)
✔ hashPassword creates valid scrypt format <= 255 chars and unique salts (255.7335ms)
✔ verifyPassword rejects wrong input, tampered hash, and malformed values (157.1673ms)
✔ hashPassword rejects empty or non-string inputs (1.7102ms)
✔ generateTemporaryPassword produces strong random passwords with all char classes (0.7221ms)
✔ T2.2 - MSSQLStore performs 0 DDL statements and throttles 20 consecutive touch() calls within 5 minutes to <= 1 UPDATE (2.5689ms)
✔ T2.2 - MSSQLStore has zero RAM cache in get(sid): deleting session row in DB invalidates session immediately on next request (0.3968ms)
✔ T2.2 - Live QuanLyThietBiCNTT_DEV integration: set, 20 throttled touches, and immediate DB delete invalidation (99.8488ms)
✔ T2.2 - buildSessionOptions configures bv_lk.sid HttpOnly, SameSite=lax, saveUninitialized=false (0.303ms)
ℹ tests 33
ℹ pass 33
ℹ fail 0
```

### 2.2 Frontend TypeScript (`typecheck`), Vite Production Build, Vitest (`11/11`) & `self-audit.mjs` (`0` findings)
```text
$ npm.cmd --workspace=client run typecheck; npm.cmd --workspace=client run build; npm.cmd --workspace=client test; node .agents/skills/qltb-task-execution/scripts/self-audit.mjs --all

> @qltb/client@3.0.0 typecheck
> tsc --noEmit

> @qltb/client@3.0.0 build
> tsc --noEmit && vite build
✓ 1746 modules transformed.
dist/index.html                                             0.72 kB │ gzip:   0.47 kB
dist/assets/index-Ctwnp9LE.css                             49.24 kB │ gzip:   9.15 kB
dist/assets/index-Drrp0SR6.js                             554.70 kB │ gzip: 154.87 kB
✓ built in 6.16s

> @qltb/client@3.0.0 test
> vitest run
 ✓ src/shared/__tests__/shared.test.ts (11 tests) 41ms
 Test Files  1 passed (1)
      Tests  11 passed (11)

QLTB v3.0 Self-Audit checked 254 file(s). Findings: 0
  [PASS] All automated checks passed (0 secrets/IPs, 0 external CDNs/Google Fonts, 0 dangerouslySetInnerHTML, 0 auth tokens in storage, 0 design-system coupling, 0 missing ESM .js extensions).
```

---

## 3. Bộ 10 Ảnh Chụp Minh chứng Trực tiếp trên Trình duyệt (`Desktop 1440×900 ≥ 1366px`)

> **Xác minh DevTools tại `http://localhost:3000/QuanLyThietBiCNTT/`:**
> - **Console:** `0` lỗi JS uncaught trên toàn bộ 6 màn hình & 3 phiên chuyển đổi vai trò.
> - **Network:** `0` request ra CDN / Google Fonts ngoài Internet (100% nội bộ `http://localhost:3000`).

### 3.1 Danh mục Khoa / Phòng, Nhân sự (`dbo.Users`) & Loại Thiết bị (`isPrinter`) — Quyền Admin (`T4.1`)
![Danh mục Khoa / Phòng - Vai trò Admin (41 bản ghi, đầy đủ CRUD)](images/phase-4/01-departments-admin.png)

![Danh mục Nhân sự dbo.Users - Vai trò Admin (11 bản ghi, hỗ trợ tự sinh Id)](images/phase-4/02-users-admin.png)

![Danh mục Loại Thiết bị - Vai trò Admin (6 bản ghi, cờ isPrinter cho Máy In)](images/phase-4/03-device-types-admin.png)

### 3.2 Cụm 4 Tab Linh kiện (`/hardware`) — Quyền Admin (`T4.2`)
![Tab 1: Cá thể linh kiện - 2.154 bản ghi, bảo hành sạch 0 dòng 1900-01-01](images/phase-4/04-hardware-units-admin.png)

![Tab 2: Mẫu phần cứng - 121 bản ghi](images/phase-4/05-hardwares-models-admin.png)

![Tab 3: Loại phần cứng - 8 bản ghi](images/phase-4/06-hardware-types-admin.png)

![Tab 4: Gán / Gỡ linh kiện - Nhóm theo thiết bị 410 máy, hiển thị ngày gắn & nút Gán/Gỡ](images/phase-4/07-device-hardware-assign-admin.png)

### 3.3 Kiểm chứng Phân quyền Trực quan — `Technician` & `Viewer`
![Vai trò Technician tại Khoa / Phòng - Chế độ chỉ xem, ẩn nút thêm/sửa/xóa và ẩn menu Quản trị](images/phase-4/08-departments-technician-readonly.png)

![Vai trò Technician tại Cụm Linh kiện - Được Thêm/Sửa/Tạm ngưng, ẩn hoàn toàn nút Xóa của Admin](images/phase-4/09-hardware-units-technician.png)

![Vai trò Viewer tại Cụm Linh kiện - 100% chỉ xem, ẩn toàn bộ nút thao tác ghi và menu Quản trị](images/phase-4/10-hardware-viewer-readonly.png)

---

## 4. Bảng Đối chiếu `rowCounts` 24 Bảng (`NFR-06` — 0 Mất Dữ liệu)

| Nhóm | Bảng | Trước Phase 4 (Sau P3) | Sau Phase 4 (DEV) | Ghi chú |
|---|---|---:|---:|---|
| Core (gốc) | `dbo.Departments` | 41 | 41 | **0 mất dữ liệu** |
| Core (gốc) | `dbo.Users` | 11 | 11 | **0 mất dữ liệu** |
| Core (gốc) | `dbo.Sessions` | 0 | 0 | Đã dọn sạch phiên test |
| Core (mới) | `dbo.SchemaVersions` | 7 | 7 | `V001–V007` giữ nguyên SHA-256 |
| Core (mới) | `dbo.Accounts` | 1 | 1 | Đã dọn sạch 3 tài khoản kiểm thử tạm |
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

## 5. Bảng Checklist Nghiệm thu Phase 4 (`PASS / FAIL`)

| Mã | Tiêu chí Nghiệm thu (`IMPLEMENTATION-PLAN.md` Phase 4) | Kết quả |
|---|---|---|
| `T4.1` | Backend `/api/v1/core/{departments,users}/*` + `/api/v1/itam/device-types/*` và Frontend `{DepartmentsPage (2 Tabs: Khoa/Phòng + Nhân sự dbo.Users), DeviceTypesPage}`; `masterData.test.js` PASS (lọc `code`, tự sinh `Id` có `UPDLOCK/HOLDLOCK`, bật/tắt `isPrinter` chỉ `admin`, `technician`/`viewer` bị `403`, xóa ràng buộc trả `409`) | **PASS** |
| `T4.2` | Backend `/api/v1/itam/{hardware-types,hardwares,hardware-units,device-hardware}/*` và Frontend Cụm 4 Tab `/hardware`; `hardware.test.js` PASS (sửa Mẫu phần cứng bắt buộc & gửi đủ `hardwareTypeId`, tạo 2 `HardwareUnits` không Serial & tự sinh mã ≤ 60 ký tự, bảo hành sạch `0` dòng `1900-01-01`, thuật toán diff bảo toàn `attachedDate`, chặn gỡ khi đang sửa mở trả `409`, phân quyền đúng `viewer` / `technician` / `admin`) | **PASS** |
| Audit & Docs | `33/33` Backend tests PASS, `11/11` Vitest PASS, `typecheck`/`build` `0` lỗi, `self-audit.mjs --all` = `0` findings (254 files), cập nhật `server/docs/openapi.yaml`, `AS-IS-BASELINE.md` (v1.8) & `CHANGELOG.md`, 10 ảnh chụp đủ 3 vai trò (`Console 0 lỗi`, `Network 0 CDN`) | **PASS** |

---

## 6. Quyết định `🔒 GATE 4`
- [ ] **Chủ dự án phê duyệt `🔒 GATE 4`** (Danh mục nền `Departments`, `Users`, `DeviceTypes` & Cụm 4 Tab Linh kiện `/hardware`) để mở **Phase 5 (`T5.1 – T5.3`: Màn hình Thiết bị `/devices` — Quick Config 1 Bước, Clone 1-Click, Bulk Import CSV Dry-run, Hồ sơ 360° & Tem QR Offline)**.
