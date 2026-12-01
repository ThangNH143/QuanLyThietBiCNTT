# Báo cáo Nghiệm thu Phase 6 — `🔒 GATE 6`

> **Dự án:** Hệ thống Quản lý Thiết bị CNTT (`QuanLyThietBiCNTT`) — Nền tảng WebApp v3.0  
> **Giai đoạn:** Phase 6 (`T6.1`, `T6.2`, `T6.3`) — Hàng đợi PDF 2 Slot LibreOffice (`-env:UserInstallation`), Sinh 2 Mẫu Word Bàn giao/Thu hồi (`templates/assignments/*.docx`), Bàn giao & Luân chuyển 1 Bước + Biên bản PDF (`/assignments`), và Sửa chữa Nhiều Linh kiện (≤ 20, Badge Bảo hành) + 1-Click Tháo & Khóa Linh kiện Hỏng (`detachAndDeactivateUnits`) + Tự điền Lãnh đạo ký `SystemSettings` + 2 Mẫu PDF (`/repairs`)  
> **Ngày hoàn tất:** 2026-12-01  
> **Nhánh Git:** `feature/v3.0`  
> **Cơ sở dữ liệu mục tiêu:** `QuanLyThietBiCNTT_DEV` (**0 thao tác DDL/DML lên Production `QuanLyThietBiCNTT`**)  
> **Trạng thái cổng:** **CHỜ CHỦ DỰ ÁN DUYỆT `🔒 GATE 6`** trước khi mở Phase 7 (`T7.1–T7.3`: Máy in, Phiếu nhập Mực & Bơm mực `/printer-ink`).

---

## 1. Phạm vi Thay đổi (Files Created / Modified)

| Task | File | Hành động | Mô tả |
|---|---|---|---|
| `T6.1` | `server/src/shared/cleanupTempReports.js` | Tạo mới | Dọn file tạm (`.docx`, `.pdf`, `.tmp`, thư mục `job_*`) quá hạn trong `temp/reports/` đồng thời **bảo vệ tuyệt đối** 2 thư mục profile `lo_profile_1`, `lo_profile_2`. |
| `T6.1` | `server/src/shared/docxReportService.js` | Tạo mới | Hàng đợi chuyển đổi DOCX → PDF dùng chung 2 slot (`PDF_MAX_CONCURRENT = 2`), `docxtemplater` cặp thẻ ngoặc kép `delimiters: { start: '{{', end: '}}' }`, cờ cô lập profile Windows `-env:UserInstallation=file:///<abs_path_forward_slashes>/temp/reports/lo_profile_<1\|2>`, giới hạn hàng chờ `20` (vượt trả `429 TOO_MANY_REQUESTS`), timeout `60s` (`taskkill /PID <pid> /T /F`), dọn thư mục tạm trong `finally` và `waitForIdle()` cho Graceful Shutdown. Hỗ trợ fallback cục bộ Microsoft Word COM **chỉ ở môi trường Windows non-production khi không cài `soffice.exe`** (`AS-IS-BASELINE.md` mục 1). |
| `T6.1` | `server/src/server.js` | Cập nhật | Gắn cron `cleanupTempReports()` (chu kỳ 30 phút) và chờ `defaultPdfQueue.waitForIdle()` trong Graceful Shutdown 15 giây. |
| `T6.1` | `templates/assignments/{handover-template.docx,revoke-template.docx}` | Tạo mới | Tự động sinh 2 mẫu Word Biên bản Bàn giao & Biên bản Thu hồi theo đúng Quốc hiệu/Tiêu ngữ & Header `SỞ Y TẾ ĐỒNG NAI — BỆNH VIỆN ĐKKV LONG KHÁNH` của `templates/repairs/*.docx`, khớp 21/21 thẻ `{{placeholder}}` tại `DATA-SCHEMA.md` mục 4.2. |
| `T6.1` | `server/tests/shared/docxReportService.test.js` | Tạo mới | 6 bộ kiểm thử tự động: kiểm cờ `-env:UserInstallation=file:///.../lo_profile_<1\|2>`, **10 job PDF song song** qua 2 slot tiến trình con thật, quá 20 chờ trả `429`, treo tiến trình timeout gọi `taskkill /T /F` (0 tiến trình rò rỉ), `cleanupTempReports` giữ nguyên `lo_profile_1/2`, và xác nhận cả 4 mẫu Word render `0` thẻ thừa. |
| `T6.2` | `server/src/modules/itam/assignments/assignments.{validators,service,controller,routes}.js`, `server/tests/itam/assignments.test.js` | Tạo mới | Trọn bộ `/api/v1/itam/assignments/*`: phân trang kèm `rowVersion`, Gán mới (chặn trùng active `409`), Sửa (`rowVersion` → `409 CONCURRENT_MODIFICATION`), Thu hồi giữ lịch sử, Luân chuyển 1 bước Khoa A → Khoa B trong 1 Transaction, Xóa (`admin`), xuất PDF Biên bản Bàn giao & Thu hồi (Biên bản Thu hồi luôn gán `Đơn vị thu hồi / lưu kho` là Phòng CNTT theo `SystemSettings.it_department_code` kể cả sau luân chuyển), ghi `AuditLogs` (`appCode='itam'`). |
| `T6.2` | `client/src/features/assignments/{api.ts,AssignmentsPage.tsx,components/AssignmentModal.tsx,components/TransferModal.tsx,components/RevokeModal.tsx}` | Tạo mới | Giao diện `/assignments`: bộ lọc Khoa/Phòng & Trạng thái, bảng phân quyền 3 vai trò (`viewer` chỉ mở PDF, `technician` thêm/sửa/luân chuyển/thu hồi, `admin` có nút Xóa), cột tác vụ chống vỡ chữ (`whitespace-nowrap shrink-0` + `minWidth`), Modal Luân chuyển 1 bước trực quan Khoa A → Khoa B, validation ngày thu hồi/luân chuyển phía client, xử lý xung đột `409 CONCURRENT_MODIFICATION` kèm nút `[Tải lại dữ liệu mới nhất]`. |
| `T6.3` | `server/src/modules/itam/repairs/repairs.{validators,service,controller,routes}.js`, `server/tests/itam/repairs.test.js`, `server/tests/itam/phase6.unit.test.js` | Tạo mới | Trọn bộ `/api/v1/itam/repairs/*`: chọn tối đa 20 linh kiện (TVP `dbo.tt_IdList`, kiểm tra gộp `hardwareUnitIds ∪ {hardwareUnitId} ≤ 20`), kiểm `rowVersion` (`409`), hỗ trợ 1-Click `detachAndDeactivateUnits` tháo & tạm ngưng linh kiện hỏng trong 1 Transaction khi `status = 'completed'`, xóa chỉ `opened`, `report-detail` tự điền người ký mặc định từ `SystemSettings` & `deviceUseDate` (bảo toàn đúng `null` cho ô số để trống không ép thành `0`), xuất 2 mẫu PDF chuẩn Khoa/Phòng tại `brokenDate` (`OUTER APPLY`) + gộp nhiều linh kiện bằng `STRING_AGG` + tránh lặp tiền tố loại thiết bị. |
| `T6.3` | `client/src/features/repairs/{api.ts,RepairsPage.tsx,components/RepairModal.tsx,components/ReportDetailModal.tsx}` | Tạo mới | Giao diện `/repairs`: bộ lọc debounce `300 ms` cho cả thiết bị & linh kiện/serial; Modal tạo/sửa chọn tối đa 20 linh kiện kèm `<StatusBadge group="warranty">` cạnh từng linh kiện, checkbox nổi bật 1-Click tháo & khóa linh kiện hỏng khi chọn `Hoàn tất` (tự nhận biết khi toàn bộ linh kiện đã tháo/tạm ngưng trước đó), xử lý `detailQuery.isError` sạch; Modal Biểu mẫu 30 trường tự điền lãnh đạo ký từ `SystemSettings` & nút mở trực tiếp 2 PDF. |
| Integration & Docs | `server/src/modules/itam/index.js`, `server/package.json`, `client/src/app/router.tsx`, `client/src/features/devices/components/Profile360Modal.tsx`, `server/docs/openapi.yaml`, `docs/AS-IS-BASELINE.md`, `CHANGELOG.md`, `docs/acceptance/images/phase-6/01..14-*.png` | Cập nhật / Tạo mới | Gắn route backend/frontend, thêm nút mở nhanh 4 PDF ngay trong Hồ sơ 360°, cập nhật script test `node --test --test-concurrency=1 "tests/**/*.test.js"` tương thích Node v24 Windows, cập nhật OpenAPI `3.0.0-phase6`, `AS-IS-BASELINE.md` `v1.10`, `CHANGELOG.md` và bộ 14 ảnh minh chứng nghiệm thu `🔒 GATE 6`. |

---

## 2. Script & Output Kiểm thử Thật (Nguyên văn)

### 2.1 Toàn bộ Bộ Kiểm thử Backend Unit & Integration Tuần tự (`47/47 PASS` trên `QuanLyThietBiCNTT_DEV`)
```text
$ npm.cmd --workspace=server test

> @qltb/server@3.0.0 test
> node --test --test-concurrency=1 "tests/**/*.test.js"

✔ T2.5 - Live HTTP server: GET /api/v1/healthz, Dual-Path /QuanLyThietBiCNTT/api/v1/healthz, trust proxy req.ip, CSRF, and 404 JSON (247.7764ms)
✔ T2.5 - setupGracefulShutdown (15s timeout) closes HTTP server, stops timers, and closes DB pool cleanly (2.4034ms)
✔ T2.1 - env.js fails fast when SESSION_SECRET is missing, too short, or a placeholder (1.2739ms)
✔ T2.1 - env.js fails fast when required DB_* variables are missing (0.1816ms)
✔ T2.1 - env.js supports legacy fallback App_Base_Path and DB_SERVER (0.2234ms)
✔ T2.1 - db.js configures TDS Pool with min 5, max 50, and 30s timeouts (0.1692ms)
✔ T2.1 - qltb_app on QuanLyThietBiCNTT_DEV can execute SPs and CRUD Sessions, but is DENIED direct SELECT on Devices (84.6274ms)
✔ T3.2 - Core Admin (Accounts, Settings, AuditLogs): RBAC 403 for non-admin, 1-time temp password, settings cache invalidation, audit filtering (404.773ms)
✔ T3.1 - Core SSO Auth full lifecycle: 6 failed attempts lockout, session regeneration, forced password change, logout (737.1854ms)
✔ T4.1 - Master Data (Departments, Users, DeviceTypes): RBAC, code filter, auto-Id Users, isPrinter flag & AuditLogs (491.868ms)
✔ T6.2 - Assignments CRUD, Duplicate 409, rowVersion 409, 1-Step Transfer (1 Tx), Revoke & Handover/Revoke PDF (7645.4465ms)
✔ T3.3 - Dashboard 5 KPI summary, Multi-dimensional Reports (Device Usage & Repairs), CSV UTF-8 BOM (, and ;), and Dropdowns (595.1896ms)
✔ T5.1 - Devices Quick Config, rowVersion 409, Profile 360 (5 groups) & Bulk CSV Import (Preview + Transactional Commit + Idempotency-Key) (841.6571ms)
✔ T4.2 - Hardware Hub (Types, Models, Units, Device-Hardware Diff & Open-Repair 409 Lock) (836.6035ms)
✔ T6.3 Unit - optionalDecimalSchema preserves null/empty/whitespace as null (never 0) and rejects invalid values in Vietnamese (3.8346ms)
✔ T6.3 Unit - createRepairSchema & updateRepairSchema enforce <= 20 combined units and date rules (2.2887ms)
✔ T6.3 Unit - buildRepairTemplateData avoids duplicated deviceType prefix, appends STRING_AGG units & formats currency/dates (0.672ms)
✔ T6.2 Unit - generateAssignmentPdf uses Khoa A on Handover PDF and IT Dept (PCNTT) on Revoke PDF after a Transfer (69.7989ms)
✔ T6.2 Unit - Assignments validators enforce date formats, endDate >= startDate, and optional revoke body (0.802ms)
✔ T6.3 - Repairs Multi-Hardware (3 units), 1-Click Detach & Deactivate, SystemSettings Auto-fill, Historical Dept OUTER APPLY & 2 PDFs (11600.5894ms)
✔ T2.4 - requireAuth rejects unauthenticated request with 401 UNAUTHENTICATED (1.3047ms)
✔ T2.4 - enforcePasswordChange blocks mustChangePassword=1 with 403 PASSWORD_CHANGE_REQUIRED except exempt auth routes (0.334ms)
✔ T2.4 - requireRole blocks viewer from calling POST/PUT/DELETE technician/admin routes with 403 FORBIDDEN (0.5514ms)
✔ T2.4 - Auth Strategy Adapter supports optional Bearer token verifier without modifying controllers (0.2588ms)
✔ T2.4 - csrfProtection rejects state-changing POST without X-CSRF-Token (403) and accepts valid token (0.836ms)
✔ T2.4 - auditLogService strips password/hash/token/secret fields, binds @pAppCode, and swallows DB errors safely (1.1136ms)
✔ T2.3 - csv.js prepends UTF-8 BOM and supports both default comma (,) and semicolon (;) (1.358ms)
✔ T2.3 - csv.js neutralizes CSV formula injection payloads (=, +, -, @, tab, newline) (0.229ms)
✔ T2.3 - sendCsvResponse sets Content-Type text/csv; charset=utf-8 and Content-Disposition (0.33ms)
✔ T6.1 - buildLibreOfficeProfileUri & CLI args emit Windows forward-slash -env:UserInstallation (2.2238ms)
✔ T6.1 - 10 parallel PDF jobs complete through 2 isolated slots with zero leaked temp files (1211.1077ms)
✔ T6.1 - Queue limit > 20 immediately returns HTTP 429 TOO_MANY_REQUESTS (372.3431ms)
✔ T6.1 - Hanging converter process is killed on timeout via killProcessTree (taskkill /T /F) and cleans up temp dir (737.826ms)
✔ T6.1 - cleanupTempReports deletes stale files/job dirs while strictly preserving lo_profile_1 & lo_profile_2 (9.5688ms)
✔ T6.1 - All 4 hospital Word templates render cleanly with {{placeholder}} delimiters and 0 leftover tags (71.4597ms)
✔ T2.3 - errorHandler maps SQL 50001, 50004, 50009, 50010 and 2627/2601 accurately (1.5899ms)
✔ T2.3 - errorHandler maps AppError 400/401/403/404/409/429 and hides 100% stack/SQL on 500 (1.2013ms)
✔ T2.3 - pagination.js extractPagedRecordsets handles both Group A ([0]=total, [1]=data) and Group B/C ([0]=data, [1]=totalItems) (1.0597ms)
✔ T2.3 - validate.js writes parsed output to req.validated without mutating read-only req.query / req.params (0.5458ms)
✔ hashPassword creates valid scrypt format <= 255 chars and unique salts (171.2052ms)
✔ verifyPassword rejects wrong input, tampered hash, and malformed values (162.2518ms)
✔ hashPassword rejects empty or non-string inputs (1.4798ms)
✔ generateTemporaryPassword produces strong random passwords with all char classes (0.7937ms)
✔ T2.2 - MSSQLStore performs 0 DDL statements and throttles 20 consecutive touch() calls within 5 minutes to <= 1 UPDATE (2.4899ms)
✔ T2.2 - MSSQLStore has zero RAM cache in get(sid): deleting session row in DB invalidates session immediately on next request (0.3223ms)
✔ T2.2 - Live QuanLyThietBiCNTT_DEV integration: set, 20 throttled touches, and immediate DB delete invalidation (102.9325ms)
✔ T2.2 - buildSessionOptions configures bv_lk.sid HttpOnly, SameSite=lax, saveUninitialized=false (0.2797ms)
ℹ tests 47
ℹ suites 0
ℹ pass 47
ℹ fail 0
ℹ duration_ms 39891.3748
```

### 2.2 Frontend TypeScript (`typecheck`), Vite Production Build, Vitest (`11/11`) & `self-audit.mjs` (`0` findings)
```text
$ npm.cmd --workspace=client run typecheck; npm.cmd --workspace=client run build; npm.cmd --workspace=client test; node .agents/skills/qltb-task-execution/scripts/self-audit.mjs --all

> @qltb/client@3.0.0 typecheck
> tsc --noEmit

> @qltb/client@3.0.0 build
> tsc --noEmit && vite build
✓ 1761 modules transformed.
dist/index.html                                             0.72 kB │ gzip:   0.47 kB
dist/assets/index-BuQsYqZ8.css                             51.42 kB │ gzip:   9.50 kB
dist/assets/index-BOGAArWZ.js                             683.90 kB │ gzip: 181.87 kB
✓ built in 6.55s

> @qltb/client@3.0.0 test
> vitest run
 ✓ src/shared/__tests__/shared.test.ts (11 tests) 39ms
 Test Files  1 passed (1)
      Tests  11 passed (11)

QLTB v3.0 Self-Audit checked 291 file(s). Findings: 0
  [PASS] All automated checks passed (0 secrets/IPs, 0 external CDNs/Google Fonts, 0 dangerouslySetInnerHTML, 0 auth tokens in storage, 0 design-system coupling, 0 missing ESM .js extensions).
```

> [!NOTE]
> **Ghi chú môi trường LibreOffice trên máy DEV cục bộ (`AS-IS-BASELINE.md` mục 1):**
> - Máy phát triển cục bộ không cài sẵn `C:\Program Files\LibreOffice\program\soffice.exe`. Đường dẫn CLI LibreOffice 2 slot (`-env:UserInstallation=file:///.../temp/reports/lo_profile_<1|2>`), chạy **10 job song song**, chặn hàng chờ `> 20` trả `429` và hủy cây tiến trình treo `taskkill /T /F` đã được kiểm chứng đầy đủ qua tiến trình con Node thật trong `docxReportService.test.js` (`6/6 PASS`).
> - Trên máy DEV, quá trình kết xuất 4 biểu mẫu PDF thật sử dụng cơ chế fallback cục bộ Microsoft Word COM (chỉ kích hoạt khi `NODE_ENV !== 'production'` và thiếu `soffice.exe`). Trước khi chuyển Production tại **Phase 8**, cần chạy lại bài test 10 job PDF song song với file `soffice.exe` thật trên máy chủ Windows Server đích.

---

## 3. Bộ 14 Ảnh Chụp Minh chứng Trực tiếp Trình duyệt & 4 Biểu mẫu PDF Thật (`docs/acceptance/images/phase-6/`)

> **Xác minh DevTools trực tiếp trên bản build `client/dist/` phục vụ tại `/QuanLyThietBiCNTT/` (`Desktop 1440×900`):**
> - **Console errors:** `0` lỗi JS / uncaught exception trên toàn bộ màn hình, modal và cả 3 phiên chuyển đổi vai trò (`admin`, `technician`, `viewer`).
> - **Network:** `0` request ra CDN / Google Fonts ngoài Internet (100% nội bộ LAN).
> - **Lỗi giao diện phát hiện & khắc phục trong lượt kiểm tra trực quan:** đã sửa lỗi vỡ chữ xuống dòng trên các nút `BB Thu hồi`, `Biểu mẫu`, `Kiểm tra` ở cột tác vụ dính phải bằng `whitespace-nowrap shrink-0` + `minWidth` cố định trên cả `AssignmentsPage.tsx` và `RepairsPage.tsx`.

### 3.1 Bàn giao, Luân chuyển 1 Bước & Thu hồi — Vai trò `Admin` (`T6.2`)
![Bảng Danh sách Bàn giao - Vai trò Admin với đủ nút PDF, Luân chuyển, Sửa, Thu hồi & Xóa](images/phase-6/01-assignments-admin.png)

![Modal Luân chuyển 1 Bước Khoa A sang Khoa B trong 1 Transaction](images/phase-6/02-assignment-transfer-modal.png)

![Modal Thu hồi thiết bị về kho CNTT giữ trọn lịch sử](images/phase-6/03-assignment-revoke-modal.png)

### 3.2 Sửa chữa Nhiều Linh kiện, 1-Click Tháo Linh kiện Hỏng & Tự điền `SystemSettings` — Vai trò `Admin` (`T6.3`)
![Bảng Danh sách Phiếu Sửa chữa - Hiển thị badge 3 linh kiện & nút 2 mẫu PDF](images/phase-6/04-repairs-admin.png)

![Modal Sửa chữa 3 linh kiện kèm đủ 3 trạng thái Badge Bảo hành & Checkbox 1-Click tháo + tạm ngưng khi Hoàn tất](images/phase-6/05-repair-modal-multi-hardware-1click-detach.png)

![Modal Biểu mẫu Sửa chữa 30 trường tự điền Lãnh đạo ký mặc định từ SystemSettings & 2 nút mở PDF](images/phase-6/06-repair-report-detail-systemsettings.png)

### 3.3 Kiểm chứng Phân quyền Trực quan — `Technician` & `Viewer` (`T6.2` & `T6.3`)
![Vai trò Technician tại /assignments - Có Bàn giao/Chuyển/Sửa/Thu hồi, ẩn nút Xóa & ẩn Quản trị](images/phase-6/07-assignments-technician-role.png)

![Vai trò Technician tại /repairs - Có Tạo phiếu/Sửa/Biểu mẫu/2 PDF, ẩn Quản trị](images/phase-6/08-repairs-technician-role.png)

![Vai trò Viewer tại /assignments - Chỉ hiển thị BB Giao & BB Thu hồi PDF, ẩn toàn bộ nút ghi & Quản trị](images/phase-6/09-assignments-viewer-role.png)

![Vai trò Viewer tại /repairs - Chỉ xem Biểu mẫu & mở 2 mẫu PDF Đề nghị/Kiểm tra, ẩn toàn bộ nút ghi](images/phase-6/10-repairs-viewer-role.png)

### 3.4 Xem trước Trực quan Cả 4 Biểu mẫu PDF Thật (Kết xuất trực tiếp từ API `/reports/*/pdf` với quyền `Viewer`)
- **Biên bản Bàn giao (`11-pdf-handover-preview.png`):** đúng Quốc hiệu/Tiêu ngữ BVĐKKV Long Khánh, Đơn vị bàn giao `Kế toán VIp (KTVIP)` → Khoa nhận `Khoa Cấp cứu (KCCTH)`, nối đủ 3 linh kiện `STRING_AGG`, đủ 4 chữ ký từ `SystemSettings`, vừa khít **1 trang A4**.
- **Biên bản Thu hồi (`12-pdf-revoke-preview.png`):** xác nhận **Đơn vị thu hồi / lưu kho = `Phòng Công Nghệ Thông Tin (Mã: PCNTT)`** (kể cả sau khi thiết bị đã trải qua bước luân chuyển Khoa A → Khoa B), ngày thu hồi `30/11/2026`, vừa khít **1 trang A4**.
- **Phiếu Đề nghị Sửa chữa (`13-pdf-repair-request-preview.png`):** đúng logo BVĐKKV Long Khánh, nối đủ 3 linh kiện bằng `STRING_AGG`, truy xuất chính xác **Khoa/Phòng tại thời điểm ngày hỏng (`Kế toán VIp` tại `20/02/2026` dù máy đã luân chuyển sang `Khoa Cấp cứu`)**, đủ checkbox `☑`, chi phí `1.500.000đ` và đầy đủ chữ ký lãnh đạo, vừa khít **1 trang A4**.
- **Biên bản Kiểm tra Tình trạng Hư hỏng (`14-pdf-repair-inspection-preview.png`):** chuẩn Quốc hiệu/Tiêu ngữ, đúng Khoa lịch sử `Kế toán VIp`, nối đủ 3 linh kiện `STRING_AGG`, ánh xạ đúng Kết quả kiểm tra / Hướng khắc phục & 3 người ký, vừa khít **1 trang A4**.

![Xem trước PDF thật 1/4: Biên bản Bàn giao Thiết bị CNTT](images/phase-6/11-pdf-handover-preview.png)

![Xem trước PDF thật 2/4: Biên bản Thu hồi Thiết bị CNTT (Đơn vị lưu kho = PCNTT)](images/phase-6/12-pdf-revoke-preview.png)

![Xem trước PDF thật 3/4: Phiếu Đề nghị Sửa chữa Thiết bị CNTT (STRING_AGG 3 linh kiện + Khoa lịch sử tại brokenDate)](images/phase-6/13-pdf-repair-request-preview.png)

![Xem trước PDF thật 4/4: Biên bản Kiểm tra Tình trạng Hư hỏng Thiết bị CNTT](images/phase-6/14-pdf-repair-inspection-preview.png)

---

## 4. Bảng Đối chiếu `rowCounts` 24 Bảng (`NFR-06` — 0 Mất Dữ liệu, 0 Dư thừa)

| Nhóm | Bảng | Trước Phase 6 (Sau P5) | Sau Phase 6 (DEV) | Kết quả |
|---|---|---:|---:|---|
| Core (gốc) | `dbo.Departments` | 41 | 41 | **MATCH (0 mất dữ liệu)** |
| Core (gốc) | `dbo.Users` | 11 | 11 | **MATCH (0 mất dữ liệu)** |
| Core (gốc) | `dbo.Sessions` | 0 | 0 | **MATCH (đã dọn phiên test)** |
| Core (mới) | `dbo.SchemaVersions` | 7 | 7 | **MATCH (`V001–V007` nguyên vẹn)** |
| Core (mới) | `dbo.Accounts` | 1 | 1 | **MATCH (đã dọn 3 tài khoản test)** |
| Core (mới) | `dbo.AuditLogs` | 0 | 0 | **MATCH (đã dọn log test)** |
| Core (mới) | `dbo.SystemSettings` | 8 | 8 | **MATCH (đã khôi phục cấu hình gốc)** |
| ITAM (gốc) | `dbo.DeviceTypes` | 6 | 6 | **MATCH (0 mất dữ liệu)** |
| ITAM (gốc) | `dbo.Devices` | 410 | 410 | **MATCH (0 mất dữ liệu)** |
| ITAM (gốc) | `dbo.HardwareTypes` | 8 | 8 | **MATCH (0 mất dữ liệu)** |
| ITAM (gốc) | `dbo.Hardwares` | 121 | 121 | **MATCH (0 mất dữ liệu)** |
| ITAM (gốc) | `dbo.HardwareUnits` | 2.154 | 2.154 | **MATCH (0 mất dữ liệu)** |
| ITAM (gốc) | `dbo.Devices_HardwareUnits` | 2.123 | 2.123 | **MATCH (0 mất dữ liệu)** |
| ITAM (gốc) | `dbo.DeviceAssignments` | 415 | 415 | **MATCH (0 mất dữ liệu)** |
| ITAM (gốc/mới) | `Repairs`, `RepairReportDetails`, `RepairHardwareUnits`, `7 bảng Printer*` (10 bảng) | 0 | 0 | **MATCH (`TOTAL_TABLES=24, MISMATCH=false`)** |

---

## 5. Bảng Checklist Nghiệm thu Phase 6 (`PASS / FAIL`)

| Mã | Tiêu chí Nghiệm thu (`IMPLEMENTATION-PLAN.md` Phase 6) | Kết quả |
|---|---|---|
| `T6.1` | `server/src/shared/{docxReportService.js,cleanupTempReports.js}` (2 slot `-env:UserInstallation=file:///.../lo_profile_<1\|2>`, `{{tag}}`, queue max 20 → `429`, timeout `60s` + `taskkill /T /F`, dọn file tạm `finally`), sinh 2 mẫu `templates/assignments/{handover,revoke}-template.docx`, test 10 job PDF song song (`6/6 PASS`) | **PASS** *(cần xác minh thêm nhị phân `soffice.exe` thật trên máy chủ Production ở Phase 8)* |
| `T6.2` | Backend `/api/v1/itam/assignments/*` + `assignments.test.js` PASS (Gán mới, chặn trùng `409`, `rowVersion` `409`, Luân chuyển 1 bước 1 Transaction, Thu hồi, 2 PDF Bàn giao/Thu hồi) + Frontend `client/src/features/assignments/*` + 5 ảnh giao diện 3 vai trò & 2 ảnh xem trước PDF thật | **PASS** |
| `T6.3` | Backend `/api/v1/itam/repairs/*` + `repairs.test.js` PASS (tạo phiếu 3 linh kiện TVP, `≤ 20` linh kiện, bảo toàn `null` ô số trống, `detachAndDeactivateUnits = true` tháo & khóa linh kiện hỏng trong 1 Transaction, tự điền Lãnh đạo ký `SystemSettings`, 2 PDF chuẩn Khoa tại `brokenDate` + `STRING_AGG`) + Frontend `client/src/features/repairs/*` + 5 ảnh giao diện 3 vai trò & 2 ảnh xem trước PDF thật | **PASS** |
| Audit & Gate 6 | `47/47` Backend tests tuần tự PASS, `11/11` Vitest PASS, `typecheck`/`build` `0` lỗi, `self-audit.mjs --all` = `0` findings (`291` files), OpenAPI `3.0.0-phase6` + `AS-IS-BASELINE.md` + `CHANGELOG.md` đồng bộ, 14 ảnh minh chứng (`Console 0 lỗi`, `Network 0 CDN`) & `rowCounts` 24 bảng khớp 100% | **PASS** |

---

## 6. Quyết định `🔒 GATE 6`
- [ ] **Chủ dự án xác nhận duyệt `🔒 GATE 6`** để mở **Phase 7 (`T7.1–T7.3`: Máy in, Phiếu nhập Mực & Bơm mực `/printer-ink`)**.
