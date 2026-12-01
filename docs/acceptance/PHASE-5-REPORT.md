# Báo cáo Nghiệm thu Phase 5 — `🔒 GATE 5`

> **Dự án:** Hệ thống Quản lý Thiết bị CNTT (`QuanLyThietBiCNTT`) — Nền tảng WebApp v3.0  
> **Giai đoạn:** Phase 5 (`T5.1`, `T5.2`, `T5.3`) — Màn hình Thiết bị (`/devices`): Lọc đa chiều (`usageStatus`, `warrantyStatus`), Quick Config 1 Bước (`warrantyDate`, `deptId`, `hardwareItems`, `rowVersion` → `409 CONCURRENT_MODIFICATION`, `warnings`), Nhân bản 1-Click (`Clone`), Hồ sơ 360° (5 nhóm dữ liệu, tự mở qua `/devices?profileId=<id>` trên Desktop & Mobile QR `390×844` kèm chuyển hướng `/login?next=`), Nhập hàng loạt CSV (8 cột chuẩn UTF-8 BOM, Dry-run Preview tối đa 500 dòng, Commit 1 Transaction + `Idempotency-Key`) & In Tem QR 100% Offline (`qrcode` nội bộ, khổ A4 `3×8` & tem nhiệt `50×30mm`)  
> **Ngày hoàn tất:** 2026-12-01  
> **Nhánh Git:** `feature/v3.0`  
> **Cơ sở dữ liệu mục tiêu:** `QuanLyThietBiCNTT_DEV` (**0 thao tác DDL/DML lên Production `QuanLyThietBiCNTT`**)  
> **Trạng thái cổng:** **CHỜ CHỦ DỰ ÁN DUYỆT `🔒 GATE 5`** trước khi mở Phase 6 (`T6.1–T6.3`: Hàng đợi PDF 2 slot LibreOffice, Bàn giao/Luân chuyển 1 bước + Biên bản PDF & Sửa chữa nhiều linh kiện + 2 Mẫu PDF).

---

## 1. Phạm vi Thay đổi (Files Created / Modified)

| Task | File | Hành động | Mô tả |
|---|---|---|---|
| `T5.1` | `server/src/modules/itam/devices/devices.{validators,service,controller,routes}.js` | Tạo mới | Triển khai đầy đủ `/api/v1/itam/devices/*`: lọc đa chiều (`usageStatus`, `warrantyStatus`, `deptId`, `deviceTypeId`, khoảng ngày mua), dropdown (`availableForAssign`), Quick Config 1 Bước `POST`/`PUT` (`dbo.sp_Devices_SaveWithQuickConfig`, TVP `dbo.tt_HardwareItem`, chỉ bổ sung không tự gỡ, trả `warnings`, kiểm `rowVersion` → `409 CONCURRENT_MODIFICATION`), `GET /:id/profile-360` (5 recordsets + `activeHardwareItems`), `PATCH /:id/toggle` (`rowVersion`), `DELETE /:id` (`admin`), `GET /import/template` (8 cột UTF-8 BOM `,`/`;`), `POST /import/preview` (Dry-run ≤ 500 dòng lỗi từng cột) và `POST /import/commit` (1 SQL Transaction + `Idempotency-Key` cache 5 phút), ghi `AuditLogs` (`appCode='itam'`). |
| `T5.1` | `server/src/modules/itam/index.js`, `server/tests/itam/devices.test.js` | Cập nhật / Tạo mới | Gắn router `/devices`; kiểm thử tích hợp đầy đủ trên `QuanLyThietBiCNTT_DEV` (RBAC 3 vai trò, Quick Config tạo 2 linh kiện, cảnh báo `KEEP_EXISTING_UNITS`, `409 CONCURRENT_MODIFICATION` trên cả `PUT` và `PATCH /toggle`, Hồ sơ 360° 5 nhóm, Template CSV 8 cột UTF-8 BOM, Dry-run Preview bắt lỗi từng cột, Commit 1 Transaction + replay `Idempotency-Key`, xóa an toàn `409`/`200`). |
| `T5.2` | `client/src/features/devices/{api.ts,DevicesPage.tsx,components/DeviceModal.tsx,components/Profile360Modal.tsx}`, `client/src/app/router.tsx` | Tạo mới / Cập nhật | • `DevicesPage.tsx`: bộ lọc đa chiều, bảng chọn nhiều dòng cho In Tem QR, các nút tác vụ theo RBAC (`360°`, `QR`, `Clone`, `Sửa`, `Tạm ngưng`, `Xóa`), đồng bộ deep-link `?profileId=<id>`.<br>• `DeviceModal.tsx`: hỗ trợ 3 chế độ `create` / `edit` / `clone` (Nhân bản 1-Click sao chép cấu hình linh kiện), khối chỉ đọc linh kiện đang gắn ở chế độ Sửa, thêm nhanh mẫu phần cứng inline, xác nhận luân chuyển Khoa/Phòng và banner đỏ cảnh báo **`409 CONCURRENT_MODIFICATION`** kèm nút `[Tải lại dữ liệu mới nhất]`.<br>• `Profile360Modal.tsx`: hiển thị đủ 5 nhóm dữ liệu trên 4 Tabs không gọi lại API, tối ưu hiển thị cả Desktop (`1440×900`) lẫn di động quét QR (`390×844`). |
| `T5.3` | `client/src/features/devices/components/{BulkImportModal.tsx,QrPrintModal.tsx}` | Tạo mới | • `BulkImportModal.tsx`: tải mẫu CSV UTF-8 BOM (`,` và `;`), chọn file `.csv` hoặc dán trực tiếp, bảng Dry-run Preview tô xanh dòng hợp lệ / tô đỏ dòng lỗi + gạch chân từng ô cột sai trước khi Commit (`Idempotency-Key`).<br>• `QrPrintModal.tsx`: tái sử dụng `<QrLabelPreview>` + gói `qrcode` đóng gói nội bộ (100% offline, 0 CDN), chuyển đổi mượt giữa khổ **Tờ A4 3×8 tem** và **Tem nhiệt đơn 50×30mm**, mã QR trỏ thẳng `/devices?profileId=<id>`. |
| Docs | `server/docs/openapi.yaml` (`3.0.0-phase5`), `docs/AS-IS-BASELINE.md` (`v1.9`), `CHANGELOG.md`, `docs/acceptance/PHASE-5-REPORT.md` | Cập nhật / Tạo mới | Đồng bộ toàn bộ endpoint `/itam/devices/*` vào OpenAPI 3.1.0, cập nhật hiện trạng `AS-IS-BASELINE.md`, ghi nhật ký `[3.0.0-phase5]` và lập báo cáo `🔒 GATE 5`. |

---

## 2. Script & Output Kiểm thử Thật (Nguyên văn)

### 2.1 Toàn bộ Bộ Kiểm thử Backend Unit & Integration (`34/34 PASS` trên `QuanLyThietBiCNTT_DEV`)
```text
$ node --test server/tests/config/config.test.js server/tests/shared/passwordHash.test.js server/tests/shared/sessionStore.test.js server/tests/shared/errorHandler.test.js server/tests/shared/csv.test.js server/tests/security.test.js server/tests/app.test.js server/tests/core/auth.test.js server/tests/core/admin.test.js server/tests/core/masterData.test.js server/tests/itam/dashboard.test.js server/tests/itam/hardware.test.js server/tests/itam/devices.test.js
✔ T2.5 - Live HTTP server: GET /api/v1/healthz, Dual-Path /QuanLyThietBiCNTT/api/v1/healthz, trust proxy req.ip, CSRF, and 404 JSON (175.951ms)
✔ T2.5 - setupGracefulShutdown (15s timeout) closes HTTP server, stops timers, and closes DB pool cleanly (3.3389ms)
✔ T2.1 - env.js fails fast when SESSION_SECRET is missing, too short, or a placeholder (1.4784ms)
✔ T2.1 - env.js fails fast when required DB_* variables are missing (0.5886ms)
✔ T2.1 - env.js supports legacy fallback App_Base_Path and DB_SERVER (0.3021ms)
✔ T2.1 - db.js configures TDS Pool with min 5, max 50, and 30s timeouts (0.2307ms)
✔ T2.1 - qltb_app on QuanLyThietBiCNTT_DEV can execute SPs and CRUD Sessions, but is DENIED direct SELECT on Devices (101.377ms)
✔ T3.2 - Core Admin (Accounts, Settings, AuditLogs): RBAC 403 for non-admin, 1-time temp password, settings cache invalidation, audit filtering (590.8532ms)
✔ T3.1 - Core SSO Auth full lifecycle: 6 failed attempts lockout, session regeneration, forced password change, logout (988.1944ms)
✔ T4.1 - Master Data (Departments, Users, DeviceTypes): RBAC, code filter, auto-Id Users, isPrinter flag & AuditLogs (615.2639ms)
✔ T3.3 - Dashboard 5 KPI summary, Multi-dimensional Reports (Device Usage & Repairs), CSV UTF-8 BOM (, and ;), and Dropdowns (505.5066ms)
✔ T5.1 - Devices Quick Config, rowVersion 409, Profile 360 (5 groups) & Bulk CSV Import (Preview + Transactional Commit + Idempotency-Key) (927.5855ms)
✔ T4.2 - Hardware Hub (Types, Models, Units, Device-Hardware Diff & Open-Repair 409 Lock) (3891.2511ms)
✔ T2.4 - requireAuth rejects unauthenticated request with 401 UNAUTHENTICATED (1.7583ms)
✔ T2.4 - enforcePasswordChange blocks mustChangePassword=1 with 403 PASSWORD_CHANGE_REQUIRED except exempt auth routes (0.3977ms)
✔ T2.4 - requireRole blocks viewer from calling POST/PUT/DELETE technician/admin routes with 403 FORBIDDEN (1.0492ms)
✔ T2.4 - Auth Strategy Adapter supports optional Bearer token verifier without modifying controllers (15.4234ms)
✔ T2.4 - csrfProtection rejects state-changing POST without X-CSRF-Token (403) and accepts valid token (0.8424ms)
✔ T2.4 - auditLogService strips password/hash/token/secret fields, binds @pAppCode, and swallows DB errors safely (12.5646ms)
✔ T2.3 - csv.js prepends UTF-8 BOM and supports both default comma (,) and semicolon (;) (4.6778ms)
✔ T2.3 - csv.js neutralizes CSV formula injection payloads (=, +, -, @, tab, newline) (0.2652ms)
✔ T2.3 - sendCsvResponse sets Content-Type text/csv; charset=utf-8 and Content-Disposition (0.3623ms)
✔ T2.3 - errorHandler maps SQL 50001, 50004, 50009, 50010 and 2627/2601 accurately (3.0112ms)
✔ T2.3 - errorHandler maps AppError 400/401/403/404/409/429 and hides 100% stack/SQL on 500 (1.5009ms)
✔ T2.3 - pagination.js extractPagedRecordsets handles both Group A ([0]=total, [1]=data) and Group B/C ([0]=data, [1]=totalItems) (1.6535ms)
✔ T2.3 - validate.js writes parsed output to req.validated without mutating read-only req.query / req.params (0.6223ms)
✔ hashPassword creates valid scrypt format <= 255 chars and unique salts (260.6433ms)
✔ verifyPassword rejects wrong input, tampered hash, and malformed values (198.7602ms)
✔ hashPassword rejects empty or non-string inputs (7.5763ms)
✔ generateTemporaryPassword produces strong random passwords with all char classes (0.6556ms)
✔ T2.2 - MSSQLStore performs 0 DDL statements and throttles 20 consecutive touch() calls within 5 minutes to <= 1 UPDATE (2.237ms)
✔ T2.2 - MSSQLStore has zero RAM cache in get(sid): deleting session row in DB invalidates session immediately on next request (0.2819ms)
✔ T2.2 - Live QuanLyThietBiCNTT_DEV integration: set, 20 throttled touches, and immediate DB delete invalidation (82.9699ms)
✔ T2.2 - buildSessionOptions configures bv_lk.sid HttpOnly, SameSite=lax, saveUninitialized=false (0.2767ms)
ℹ tests 34
ℹ pass 34
ℹ fail 0
```

### 2.2 Frontend TypeScript (`typecheck`), Vite Production Build, Vitest (`11/11`) & `self-audit.mjs` (`0` findings)
```text
$ npm.cmd --workspace=client run typecheck; npm.cmd --workspace=client run build; npm.cmd --workspace=client test; node .agents/skills/qltb-task-execution/scripts/self-audit.mjs --all

> @qltb/client@3.0.0 typecheck
> tsc --noEmit

> @qltb/client@3.0.0 build
> tsc --noEmit && vite build
✓ 1752 modules transformed.
dist/index.html                                             0.72 kB │ gzip:   0.47 kB
dist/assets/index-CrKUndeS.css                             50.96 kB │ gzip:   9.43 kB
dist/assets/index-BC8TXujv.js                             613.61 kB │ gzip: 167.84 kB
✓ built in 8.34s

> @qltb/client@3.0.0 test
> vitest run
 ✓ src/shared/__tests__/shared.test.ts (11 tests) 42ms
 Test Files  1 passed (1)
      Tests  11 passed (11)

QLTB v3.0 Self-Audit checked 266 file(s). Findings: 0
  [PASS] All automated checks passed (0 secrets/IPs, 0 external CDNs/Google Fonts, 0 dangerouslySetInnerHTML, 0 auth tokens in storage, 0 design-system coupling, 0 missing ESM .js extensions).
```

---

## 3. Bộ 11 Ảnh Chụp Minh chứng Trực tiếp trên Trình duyệt (`Desktop 1440×900` & `Mobile QR 390×844`)

> **Xác minh DevTools tại `http://localhost:3000/QuanLyThietBiCNTT/`:**
> - **Console:** `0` lỗi JS uncaught trên toàn bộ các màn hình, Modal & 3 phiên chuyển đổi vai trò.
> - **Network:** `0` request ra CDN / Google Fonts ngoài Internet (100% nội bộ `http://localhost:3000`, QR sinh hoàn toàn offline dạng `data:image/png;base64,...`).

### 3.1 Danh sách Thiết bị, Modal Quick Config 1 Bước, Clone 1-Click & Cảnh báo Xung đột `409` (`T5.2`)
![Bảng Danh sách Thiết bị CNTT - Vai trò Admin](images/phase-5/01-devices-table-admin.png)

![Modal Thêm Thiết bị - Quick Config 1 Bước (RAM x2 + chọn Khoa/Phòng)](images/phase-5/02-quick-config-modal.png)

![Modal Nhân bản 1-Click (Clone cấu hình 5 linh kiện từ XETNGHIEM015VIP)](images/phase-5/03-clone-1-click-modal.png)

![Cảnh báo Xung đột Ghi đè Đồng thời 409 CONCURRENT_MODIFICATION kèm nút Tải lại](images/phase-5/04-concurrent-409-alert.png)

### 3.2 Hồ sơ Thiết bị 360° — Desktop (`1440×900`) & Mobile Quét QR (`390×844` qua `/login?next=`) (`T5.2`)
- Đã kiểm chứng luồng quét QR chưa đăng nhập: mở `/devices?profileId=1393` ở khung `390×844` → tự chuyển `/login?next=%2Fdevices%3FprofileId%3D1393` → đăng nhập `viewer` → tự mở lại đúng Hồ sơ 360° của `XETNGHIEM015VIP`!

![Hồ sơ Thiết bị 360° trên Desktop 1440x900](images/phase-5/05-profile-360-desktop.png)

![Hồ sơ Thiết bị 360° trên Mobile 390x844 sau khi đăng nhập qua deep-link ?next=](images/phase-5/06-profile-360-mobile-390x844.png)

### 3.3 Modal Nhập Hàng loạt CSV Dry-run & In Tem QR Offline 2 Khổ (`T5.3`)
![Modal Nhập CSV Dry-run Preview - Dòng hợp lệ xanh / Dòng lỗi đỏ từng cột](images/phase-5/07-bulk-import-csv-dryrun.png)

![Xem trước In Tem QR 100% Offline - Khổ Tờ A4 lưới 3x8](images/phase-5/08-qr-print-a4-grid.png)

![Xem trước In Tem QR 100% Offline - Khổ Tem nhiệt đơn 50x30mm](images/phase-5/09-qr-print-thermal-50x30.png)

### 3.4 Kiểm chứng Phân quyền Trực quan — `Technician` & `Viewer`
![Vai trò Technician tại /devices - Có Thêm/Import/Clone/Sửa/Tạm ngưng, ẩn nút Xóa & ẩn Quản trị](images/phase-5/10-devices-technician-role.png)

![Vai trò Viewer tại /devices - Chỉ có Xem 360° & In Tem QR, ẩn toàn bộ nút ghi & ẩn Quản trị](images/phase-5/11-devices-viewer-role.png)

---

## 4. Bảng Đối chiếu `rowCounts` 24 Bảng (`NFR-06` — 0 Mất Dữ liệu)

| Nhóm | Bảng | Trước Phase 5 (Sau P4) | Sau Phase 5 (DEV) | Ghi chú |
|---|---|---:|---:|---|
| Core (gốc) | `dbo.Departments` | 41 | 41 | **0 mất dữ liệu** |
| Core (gốc) | `dbo.Users` | 11 | 11 | **0 mất dữ liệu** |
| Core (gốc) | `dbo.Sessions` | 0 | 0 | Đã dọn sạch phiên test |
| Core (mới) | `dbo.SchemaVersions` | 7 | 7 | `V001–V007` giữ nguyên SHA-256 |
| Core (mới) | `dbo.Accounts` | 1 | 1 | Đã dọn sạch 3 tài khoản kiểm thử tạm |
| Core (mới) | `dbo.AuditLogs` | 0 | 0 | Đã dọn sạch log kiểm thử tạm |
| Core (mới) | `dbo.SystemSettings` | 8 | 8 | Đủ 8 khóa cấu hình mặc định |
| ITAM (gốc) | `dbo.DeviceTypes` | 6 | 6 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.Devices` | 410 | 410 | **0 mất dữ liệu** (đã dọn sạch `P5-409-TEST`) |
| ITAM (gốc) | `dbo.HardwareTypes` | 8 | 8 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.Hardwares` | 121 | 121 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.HardwareUnits` | 2.154 | 2.154 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.Devices_HardwareUnits` | 2.123 | 2.123 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.DeviceAssignments` | 415 | 415 | **0 mất dữ liệu** |
| ITAM (gốc/mới) | `Repairs`, `RepairReportDetails`, `RepairHardwareUnits`, `7 bảng Printer*` | 0 | 0 | Giữ nguyên |

---

## 5. Bảng Checklist Nghiệm thu Phase 5 (`PASS / FAIL`)

| Mã | Tiêu chí Nghiệm thu (`IMPLEMENTATION-PLAN.md` Phase 5) | Kết quả |
|---|---|---|
| `T5.1` | Backend `/api/v1/itam/devices/*` hỗ trợ lọc đa chiều (`usageStatus`, `warrantyStatus`), Quick Config 1 Bước (`POST`/`PUT` + `warrantyDate` + `deptId` + `hardwareItems` + `warnings` + `rowVersion` → `409 CONCURRENT_MODIFICATION`), `GET /:id/profile-360` (5 nhóm), CSV Template 8 cột UTF-8 BOM, Dry-run Preview ≤ 500 dòng & Commit 1 Transaction + `Idempotency-Key`; `devices.test.js` PASS | **PASS** |
| `T5.2` | Frontend `DevicesPage.tsx`, `DeviceModal.tsx`, `Profile360Modal.tsx`: Quick Config 1 Bước, Clone 1-Click, cảnh báo sửa đồng thời `409 CONCURRENT_MODIFICATION`, Hồ sơ 360° tự mở qua `/devices?profileId=<id>` trên Desktop (`1440×900`) & Mobile QR (`390×844`) kèm luồng chuyển hướng `/login?next=` | **PASS** |
| `T5.3` | Frontend `BulkImportModal.tsx` (Dry-run Preview xanh hợp lệ / đỏ lỗi từng cột + Commit `Idempotency-Key`) & `QrPrintModal.tsx` (sinh QR 100% offline bằng gói `qrcode`, 0 request Internet, 2 khổ in A4 `3×8` & Tem nhiệt `50×30mm`) | **PASS** |
| Audit & Docs | `34/34` Backend tests PASS, `11/11` Vitest PASS, `typecheck`/`build` `0` lỗi, `self-audit.mjs --all` = `0` findings (`266` files), cập nhật `server/docs/openapi.yaml` (`3.0.0-phase5`), `AS-IS-BASELINE.md` (`v1.9`) & `CHANGELOG.md`, 11 ảnh chụp đủ 3 vai trò (`Console 0 lỗi`, `Network 0 CDN`) | **PASS** |

---

## 6. Quyết định `🔒 GATE 5`
- [ ] **Chủ dự án phê duyệt `🔒 GATE 5`** (Thiết bị `/devices`: Quick Config 1 Bước, Clone 1-Click, Bulk Import CSV Dry-run, Hồ sơ 360° Desktop/Mobile & Tem QR Offline) để mở **Phase 6 (`T6.1 – T6.3`: Hàng đợi PDF 2 slot LibreOffice, Bàn giao/Luân chuyển 1 bước + Biên bản PDF & Sửa chữa nhiều linh kiện + 2 Mẫu PDF)**.
