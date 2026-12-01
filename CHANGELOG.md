# 6. CHANGELOG.md — Nhật ký Thay đổi Dự án (`QuanLyThietBiCNTT`)

> Mọi thay đổi quan trọng về Cơ sở dữ liệu, Stored Procedure, Kiến trúc Backend, Bảo mật và Giao diện đều được ghi nhận tại đây theo chuẩn [Keep a Changelog](https://keepachangelog.com/vi/1.0.0/).

---

## [3.0.0-phase8] — 2026-12-01 (Hoàn tất Phase 8: Kiểm thử Tải 200 CCU, Audit Bảo mật OWASP & OpenAPI 3.1, Soạn & Diễn tập Runbook Cutover — Dừng tại `🔒 GATE 8` chờ duyệt Go-Live Production)

> **Trạng thái:** hoàn tất trọn bộ `T8.1` → `T8.3` trên nhánh `feature/v3.0` cho DB `QuanLyThietBiCNTT_DEV`; **0 thao tác lên Production `QuanLyThietBiCNTT`**; Load Test 50 → 100 → 200 CCU trên 18 endpoint `/api/v1/*` đạt `p95 = 346.21 ms < 500 ms`, `387.6 RPS`, `0` lỗi 4xx/5xx, `CPU Node = 16.70% < 60%`, `0` truy vấn `> 1 giây`, tải lạnh React SPA Offline LAN `p95 = 46.35 ms < 300 ms` (tải ấm `3.76 ms < 20 ms`); `npm audit` = **`0 vulnerabilities`** (`0` critical/high/moderate/low); `53/53` Backend tests (gồm `5/5` OWASP & OpenAPI parity `121/121` route), `11/11` Client Vitest `v4.1.12`, `tsc --noEmit`, `vite build`, và SQL `ROLLBACK` regression tests đạt `PASS`; `self-audit.mjs --all` = **`0 findings`**; diễn tập Cutover & Rollback khẩn cấp về tag `pre-v3.0` đạt `2.14 giây` (`< 180 giây`), EJS cũ trả `200` (`NFR-08`) và `24/24` bảng khớp `rowCounts` (`NFR-06`, `MISMATCH=false`).

### Added
- `scripts/loadtest/{full-suite.js,server-worker.js}` — bộ kiểm thử tải 50 → 100 → 200 CCU cô lập tiến trình Express API Server để đo chính xác CPU/RAM Node, bao phủ 18 endpoint đọc/lọc/báo cáo `/api/v1/*` (20 phiên `bv_lk.sid` thật trên `dbo.Sessions`), đo tải gói React SPA Offline LAN (Cold & Warm) và kiểm tra slow query SQL (`T8.1`).
- `server/tests/securityAudit.test.js` — bộ kiểm thử bảo mật tự động (`5/5 PASS`) rà soát OWASP Top 10: RBAC `117/117` route phi-công-khai, đối chiếu `121/121` endpoint với `server/docs/openapi.yaml`, `0` Dynamic SQL & `0` nội suy SQL, live HTTP audit (Helmet CSP, `bv_lk.sid` HttpOnly/SameSite, CSRF `403`, CORS `403`, ẩn stack `500`, CSV Formula Injection), và xác minh quyền tối thiểu `qltb_app` trực tiếp trên SQL Server (`T8.2`).
- `docs/RUNBOOK-GO-LIVE.md` (`v1.1`) — tài liệu vận hành Cutover Production theo **NSSM (Windows Service)** chi tiết từng bước và câu lệnh (Backup + `RESTORE VERIFYONLY`, kiểm tra 22 biến `.env`, `migrate.js --prod --backup-confirmed`, `seed-admin.js`, build `client/dist`, cài đặt/cập nhật dịch vụ NSSM với Graceful Shutdown 15s & xoay vòng log 10 MB + IIS `web.config`, Smoke Test 7 mục, Rollback khẩn cấp về `pre-v3.0` trong `< 3 phút`, và lộ trình hậu Go-Live sau ≥ 2 tuần) (`T8.3`).
- `docs/acceptance/PHASE-8-REPORT.md` — báo cáo nghiệm thu tổng kết `🔒 GATE 8` chờ Chủ dự án ký duyệt Go-Live Production.

### Performance
- `db/sql/procedures/03_sp_devices_units.sql` — tối ưu `sp_Devices_GetPaged` (đọc 1 lần vào `#MatchedDevices` + phân trang `OFFSET/FETCH` trước `OUTER APPLY STRING_AGG`: `56.86 ms → 11.89 ms`, nhanh hơn 4,8×) và `sp_HardwareUnits_GetAll` (phân trang `PageUnits` trước khi join & kiểm tra `isUnderRepair`: `36.02 ms → 12.60 ms`, nhanh hơn 2,9×) (`T8.1`).
- `db/sql/procedures/06_sp_auth_audit_dash.sql` — tối ưu `sp_Dashboard_GetSummary` (materialized `#DashDevices` 1 lần thay vì quét `vw_DeviceCurrentStatus` 3 lần) và `sp_Reports_DeviceUsage` (materialized `#FilteredDevices` + `LEFT JOIN HwAgg` set-based: `51.74 ms → 30.36 ms`, nhanh hơn 1,7×) (`T8.1`).
- `server/src/modules/core/auth/auth.controller.js` — chỉ cập nhật lại `req.session.user` trên `GET /api/v1/core/auth/me` khi thuộc tính tài khoản thật sự thay đổi, loại bỏ ghi đè `MERGE dbo.Sessions` không cần thiết khi nhiều người dùng truy cập đồng thời (`T8.1`).

### Security
- `package-lock.json`, `server/package.json`, `client/package.json` — vá sạch 20/20 lỗ hổng `npm audit` xuống `0 vulnerabilities` (cập nhật non-breaking cho `proxy-addr`, `path-to-regexp`, `form-data`, `axios`, `body-parser`, `@xmldom/xmldom`, `minimatch`, `brace-expansion`, `jws`; nâng `vitest` lên `^4.1.12` vá `tinypool` critical và nâng `zod` lên `^4.6.7` vá `GHSA-mrhx-c7xc-m3w5` high) (`T8.2`).
- `server/src/modules/{core,itam}/*/*.validators.js` (14 files) — cập nhật tùy chọn `{ required_error / invalid_type_error }` sang `{ error }` tương thích Zod v4 để bảo toàn 100% thông báo lỗi validation tiếng Việt (`T8.2`).

### Changed
- `server/docs/openapi.yaml` — hoàn thiện phiên bản phát hành `3.0.0` (bổ sung `/core/healthz` & mã lỗi `503`), đạt 100% khớp 1-1 toàn bộ `121/121` endpoint thực tế (`T8.2`).

### Docs (nhật ký chỉnh sửa theo `PROJECT-RULES.md` mục 9)
- `docs/RUNBOOK-GO-LIVE.md` v1.0 → v1.1 — mục 0, 2, 5, 6, 7, 8: chuyển quy trình vận hành dịch vụ Production sang **NSSM (Windows Service)** thay cho PM2 (gồm cài mới/cập nhật `AppParameters "server\src\server.js"`, Graceful Shutdown 15s `AppStopMethodConsole 15000`, xoay vòng log 10 MB và Rollback `< 3 phút` về `index.js`) — Lý do: khớp chuẩn vận hành Windows Service theo yêu cầu Chủ dự án — Ảnh hưởng: triển khai Production sau `🔒 GATE 8`.
- `docs/AS-IS-BASELINE.md` v1.11 → v1.12 — mục đầu trang & mục 5: ghi nhận hoàn tất Phase 8 (`T8.1–T8.3`) — Lý do: đồng bộ hiện trạng hệ thống — Ảnh hưởng: đóng `🔒 GATE 8`.
- `CHANGELOG.md` — thêm mục `[3.0.0-phase8]` này.

---

## [3.0.0-phase7] — 2026-12-01 (Hoàn tất Phase 7: Module Máy in, Kho Vật tư Mực, Phiếu nhập kho & Báo cáo Tab 4 Dashboard — Chờ duyệt `🔒 GATE 7`)

> **Trạng thái:** hoàn tất trọn bộ `T7.1` → `T7.3` trên nhánh `feature/v3.0` cho DB `QuanLyThietBiCNTT_DEV`; **0 thao tác lên Production `QuanLyThietBiCNTT`**; `migrate.js` chạy 2 lần idempotent (`SchemaVersions = 8`, `V008` nạp 10 vật tư chuẩn `stockQuantity = 0`); SQL test `08_printer_ink.test.sql` đạt `4/4` khối `ROLLBACK PASS`; `48/48` Backend tests tuần tự (`npm --workspace=server test`), `11/11` Vitest, `tsc --noEmit`, `vite build` đạt `PASS`; kiểm thử trình duyệt trực tiếp 3 vai trò (`admin`/`technician`/`viewer`) trên Desktop `1440×900` đạt `0` lỗi Console & `0` CDN ngoài Internet kèm đủ **10 ảnh minh chứng** (`docs/acceptance/images/phase-7/01..10-*.png`); `self-audit.mjs --all` đạt `0` findings trên `311` files; `rowCounts` 24 bảng khớp 100% (`NFR-06`, `MISMATCH=false`).

### Added
- `db/sql/migrations/V008__seed_printer_supplies.sql` — migration nạp idempotent 10 vật tư mực/trống/hộp mực/sấy/rulo bệnh viện phổ biến (`MUC-12A`, `MUC-85A`, `MUC-BR2385`, `HOP-12A`, `HOP-325`, `HOP-TN2385`, `DRUM-12A`, `DRUM-DR2385`, `SAYS-2900`, `RU-KEO-GIAY`) với `stockQuantity = 0` (`T7.1`).
- `db/sql/procedures/08_printer_ink.sql` — 18 Stored Procedures chuẩn SQL Server 2019 compat `140` (`sp_PrinterProfiles_RecalculateCounters`, `sp_Printers_{GetPaged,UpsertProfile}`, `sp_PrinterSupplies_{GetPaged,GetDropdown,Create,Update,ToggleStatus}`, `sp_PrinterStockReceipts_{GetPaged,GetById,Create,Cancel}`, `sp_PrinterStockMovements_GetPaged`, `sp_PrinterServiceLogs_{GetPaged,GetById,Create,Cancel,GetStatsByDepartment}`, `sp_Reports_PrinterInk`): nhận diện máy in 100% qua `DeviceTypes.isPrinter = 1` (không hardcode ID), đảm bảo `receiptCode` duy nhất khi `isCanceled = 0`, mọi biến động tồn kho cộng/trừ tương đối (cho phép tồn âm) và ghi sổ cái bất biến `dbo.PrinterStockMovements`, hủy mềm bắt buộc `cancelReason` tự động hoàn kho và tính lại bộ đếm Drum/Hộp mực theo ngưỡng trong `dbo.SystemSettings` (`T7.1`).
- `db/tests/08_printer_ink.test.sql` — 4 khối kiểm thử SQL cô lập trong `BEGIN TRANSACTION ... ROLLBACK` (chu trình đầy đủ nhập/xuất tồn âm/cảnh báo Drum/hủy mềm hoàn kho & tính lại bộ đếm, chặn trùng `receiptCode`, chặn hủy 2 lần, chặn máy không phải `isPrinter = 1`) (`T7.1`).
- `server/src/modules/itam/printer-ink/printerInk.{validators,service,controller,routes}.js` & `server/tests/itam/printerInk.test.js` — trọn bộ REST API `/api/v1/itam/printer-ink/*` gắn `Idempotency-Key` chống bấm đúp cho `POST /receipts` và `POST /logs` (thiếu trả `400`, trùng payload trả replay, khác payload trả `409`), phân quyền chặt `PATCH /receipts/:id/cancel` chỉ `admin` (`technician` bị `403 FORBIDDEN`), ghi đầy đủ `AuditLogs` (`appCode = 'itam'`) (`T7.2`).
- `client/src/features/printer-ink/{api.ts,PrinterInkPage.tsx,PrintersTab.tsx,ServiceLogsTab.tsx,SuppliesTab.tsx,ReceiptsTab.tsx,components/PrinterProfileModal.tsx,components/QuickServiceModal.tsx,components/SupplyModal.tsx,components/MovementsModal.tsx,components/ReceiptModal.tsx}` — giao diện 4 Tabs `/printer-ink`: (1) Danh sách Máy in & Bơm mực 1-Click có `pageCounter` + cảnh báo tồn âm & Drum/Hộp mực, (2) Nhật ký Dịch vụ & Hủy mềm kèm `requireReason`, (3) Kho Vật tư tô đỏ nổi bật tồn âm (`< 0`) + Modal Sổ cái bất biến, (4) Phiếu nhập kho theo `receiptCode` duy nhất (nút Hủy phiếu chỉ hiện với `admin`) (`T7.3`).
- `client/src/features/dashboard/PrinterInkReportTab.tsx` — kích hoạt Báo cáo Đa chiều Máy in & Tiêu hao Vật tư Mực (Tab 4 Dashboard `/reports/printer-ink`) gồm 4 thẻ KPI, bảng tổng hợp theo Khoa/Phòng & theo Vật tư (tô đỏ tồn âm), bảng chi tiết phân trang, Xuất CSV UTF-8 BOM (`,` & `;`) và In báo cáo A4 (`<PrintHeader>`) (`T7.3`).
- `docs/acceptance/PHASE-7-REPORT.md` & `docs/acceptance/images/phase-7/01..10-*.png` — hồ sơ nghiệm thu `🔒 GATE 7` kèm 10 ảnh chụp trực quan 4 Tabs `/printer-ink` + Modal Bơm mực 1-Click + Tab 4 Dashboard ở đủ 3 vai trò (`admin`, `technician`, `viewer`) và đối chiếu `rowCounts` 24 bảng.

### Changed
- `server/src/modules/itam/index.js` — gắn router `/printer-ink`.
- `server/src/modules/itam/dashboard/dashboard.{validators,service,controller,routes}.js` — bổ sung `GET /api/v1/itam/dashboard/reports/printer-ink` & `GET /api/v1/itam/dashboard/reports/printer-ink/export` (CSV UTF-8 BOM `,`/`;`).
- `client/src/features/dashboard/{api.ts,DashboardPage.tsx}` — kích hoạt Tab 4 `4. BC Máy in & Mực`, bỏ placeholder Phase 7 và bổ sung lối tắt nhanh tới `/reports/printer-ink` & `/printer-ink`.
- `client/src/app/router.tsx` — gắn `<PrinterInkPage />` tại `/printer-ink`, gỡ `UpcomingPhasePlaceholder` và cập nhật `ROUTE_TITLES`.
- `server/docs/openapi.yaml` — nâng phiên bản lên `3.0.0-phase7` và bổ sung đầy đủ tài liệu cho toàn bộ endpoint `/itam/printer-ink/*` và `/itam/dashboard/reports/printer-ink[/export]`.

### Docs (nhật ký chỉnh sửa theo `PROJECT-RULES.md` mục 9)
- `docs/AS-IS-BASELINE.md` v1.10 → v1.11 — mục đầu trang & mục 5: ghi nhận hoàn tất Phase 7 (`V008`, `08_printer_ink.sql`, 10 vật tư chuẩn, `/printer-ink` & Tab 4 Dashboard) — Lý do: đồng bộ hiện trạng hệ thống — Ảnh hưởng: chuẩn bị chốt `🔒 GATE 7`.
- `CHANGELOG.md` — thêm mục `[3.0.0-phase7]` này.

---

## [3.0.0-phase6] — 2026-12-01 (Hoàn tất Phase 6: Hàng đợi PDF 2 Slot & 2 Mẫu Word Bàn giao/Thu hồi, Bàn giao/Luân chuyển 1 Bước + PDF `/assignments`, Sửa chữa Nhiều Linh kiện + 1-Click Tháo Linh kiện Hỏng + 2 Mẫu PDF `/repairs` — Chờ duyệt `🔒 GATE 6`)

> **Trạng thái:** hoàn tất trọn bộ `T6.1` → `T6.3` trên nhánh `feature/v3.0` cho DB `QuanLyThietBiCNTT_DEV`; **0 thao tác lên Production `QuanLyThietBiCNTT`**; `47/47` Backend tests tuần tự (`npm --workspace=server test`), `11/11` Vitest, `tsc --noEmit`, `vite build` đạt `PASS`; kiểm thử trình duyệt trực tiếp 3 vai trò (`admin`/`technician`/`viewer`) trên Desktop `1440×900` đạt `0` lỗi Console & `0` CDN ngoài Internet kèm đủ **14 ảnh minh chứng** (10 ảnh giao diện & 4 ảnh xem trước trực quan cả 4 biểu mẫu PDF thật trong `docs/acceptance/images/phase-6/`); `self-audit.mjs --all` đạt `0` findings trên `291` files; `rowCounts` 24 bảng khớp 100% (`NFR-06`). Lưu ý: máy phát triển local không cài `soffice.exe` (`AS-IS-BASELINE.md` mục 1) nên đường dẫn CLI LibreOffice 2 slot được kiểm thử qua tiến trình con mô phỏng thật (`10` job song song, `429` vượt queue `20`, timeout `taskkill /T /F`) còn kết xuất PDF thật trên máy DEV dùng fallback Microsoft Word COM (chỉ bật ở non-production khi thiếu `soffice.exe`).

### Added
- `server/src/shared/{docxReportService.js,cleanupTempReports.js}` & `server/tests/shared/docxReportService.test.js` — hàng đợi kết xuất DOCX → PDF dùng chung `2` slot với cặp thẻ ngoặc kép `delimiters: { start: '{{', end: '}}' }`, cờ cô lập profile trên Windows `-env:UserInstallation=file:///<abs_path_forward_slashes>/temp/reports/lo_profile_<1|2>`, hàng chờ tối đa `20` (vượt ngưỡng trả `429 TOO_MANY_REQUESTS`), timeout `60s` (`taskkill /PID <pid> /T /F`), dọn file tạm trong `finally`, và cron `cleanupTempReports.js` bảo vệ tuyệt đối `lo_profile_1/2` (`T6.1`).
- `templates/assignments/{handover-template.docx,revoke-template.docx}` — tự động sinh 2 file mẫu Word chuẩn Quốc hiệu/Tiêu ngữ & Header `BỆNH VIỆN ĐKKV LONG KHÁNH` khớp 100% đủ 21 thẻ `{{placeholder}}` tại `docs/DATA-SCHEMA.md` mục 4.2 (`T6.1`).
- `server/src/modules/itam/assignments/assignments.{validators,service,controller,routes}.js`, `server/tests/itam/assignments.test.js` & `client/src/features/assignments/{api.ts,AssignmentsPage.tsx,components/AssignmentModal.tsx,components/TransferModal.tsx,components/RevokeModal.tsx}` — trọn bộ REST API & giao diện `/assignments`: Gán mới (chặn trùng active `409`), Sửa (`rowVersion` → `409 CONCURRENT_MODIFICATION`), Thu hồi giữ lịch sử, Luân chuyển 1 bước Khoa A → Khoa B trong 1 Transaction và xuất PDF Biên bản Bàn giao / Thu hồi (`T6.2`).
- `server/src/modules/itam/repairs/repairs.{validators,service,controller,routes}.js`, `server/tests/itam/repairs.test.js` & `client/src/features/repairs/{api.ts,RepairsPage.tsx,components/RepairModal.tsx,components/ReportDetailModal.tsx}` — trọn bộ REST API & giao diện `/repairs`: tạo/sửa phiếu chọn tối đa 20 linh kiện (TVP `dbo.tt_IdList`) kèm badge Bảo hành `<StatusBadge>`, checkbox 1-Click `"Tháo linh kiện hỏng trong phiếu khỏi máy & đánh dấu Tạm ngưng"` (`detachAndDeactivateUnits` trong 1 Transaction khi `status = 'completed'`), Modal biểu mẫu 30 trường tự điền tên Lãnh đạo ký mặc định từ `SystemSettings` & `deviceUseDate`, xuất 2 mẫu PDF chuẩn Khoa/Phòng tại ngày hỏng (`OUTER APPLY`) + gộp nhiều linh kiện bằng `STRING_AGG` (`T6.3`).
- `server/tests/itam/phase6.unit.test.js` — bộ kiểm thử đơn vị & hồi quy không phụ thuộc mạng/DB (`5/5 PASS`) kiểm chứng `optionalDecimalSchema`, ràng buộc `≤ 20` linh kiện hợp nhất, chống lặp tiền tố loại thiết bị trên PDF sửa chữa, và đúng `Đơn vị thu hồi / lưu kho` (`PCNTT`) trên Biên bản Thu hồi sau luân chuyển.
- `docs/acceptance/PHASE-6-REPORT.md` & `docs/acceptance/images/phase-6/01..14-*.png` — hồ sơ nghiệm thu `🔒 GATE 6` kèm bộ 14 ảnh chụp trực quan (10 ảnh giao diện 3 vai trò + 4 ảnh xem trước biểu mẫu PDF thật) và đối chiếu `rowCounts` 24 bảng.

### Fixed (Rà soát & khắc phục lỗi trong Phase 6)
- `server/src/modules/itam/repairs/repairs.validators.js` — sửa lỗi `optionalDecimalSchema` (`z.union([z.coerce.number(), ...])`) ép nhầm chuỗi rỗng `""` / `"   "` / `null` thành `0` khiến `expectedRepairHours`, `estimatedCost`, `actualRepairHours` bị lưu `0` và in `0đ` lên PDF; chuyển sang `z.preprocess` giữ nguyên `null`, bảo toàn giá trị `0` thật, trả thông báo tiếng Việt khi sai kiểu, và kiểm tra giới hạn `≤ 20` cho tập hợp hợp nhất `hardwareUnitIds ∪ {hardwareUnitId}`.
- `server/src/modules/itam/assignments/assignments.service.js` — sửa lỗi `generateAssignmentPdf(id, 'revoke')` in nhầm tên Khoa cũ trước luân chuyển vào mục `"Đơn vị thu hồi / lưu kho"` trên `revoke-template.docx`; luôn truy xuất đơn vị lưu kho là Phòng CNTT theo `SystemSettings.it_department_code` khi xuất Biên bản Thu hồi, trong khi giữ nguyên `Khoa A → Khoa B` cho Biên bản Bàn giao.
- `server/src/modules/itam/repairs/repairs.service.js` — tránh lặp tiền tố `deviceType` trong `buildRepairTemplateData` khi `deviceName` đã bắt đầu bằng `deviceType` và chuẩn hóa `reportDay`/`reportMonth` đủ 2 chữ số (`padStart(2, '0')`).
- `client/src/features/repairs/{RepairsPage.tsx,components/RepairModal.tsx,components/ReportDetailModal.tsx}` & `client/src/features/assignments/{AssignmentsPage.tsx,components/RevokeModal.tsx,components/TransferModal.tsx}` — bổ sung debounce `300 ms` cho ô tìm kiếm `hardwareKeyword`, xử lý trạng thái `detailQuery.isError` & reset form sạch tránh dữ liệu cũ, ẩn checkbox 1-Click tháo linh kiện khi toàn bộ linh kiện trong phiếu đã tháo/tạm ngưng trước đó, bổ sung kiểm tra client-side + hiển thị `fieldErrors` cho `RevokeModal` / `TransferModal`, và cố định `whitespace-nowrap shrink-0` + `minWidth` trên cột tác vụ dính phải của bảng `/assignments` & `/repairs` để loại bỏ hiện tượng vỡ chữ nút bấm.

### Changed
- `server/src/server.js` — gắn cron định kỳ `cleanupTempReports()` (30 phút) và chờ `defaultPdfQueue.waitForIdle()` trong Graceful Shutdown 15 giây.
- `server/src/modules/itam/index.js` — gắn router `/assignments` và `/repairs`.
- `server/package.json` — cập nhật script `test` dùng `node --test --test-concurrency=1 "tests/**/*.test.js"` tương thích Node.js v24 Windows và tránh xung đột đếm chính xác `410` giữa `dashboard.test.js` và các test tích hợp ghi tạm trên cùng DB DEV.
- `client/src/app/router.tsx` — thay thế placeholder `/assignments` & `/repairs` bằng `<AssignmentsPage />` & `<RepairsPage />` và cập nhật `ROUTE_TITLES`.
- `client/src/features/devices/components/Profile360Modal.tsx` — bổ sung nút mở nhanh Biên bản Bàn giao/Thu hồi PDF & 2 mẫu PDF Sửa chữa ngay trong Tabs 2–3 của Hồ sơ 360°.
- `server/docs/openapi.yaml` — nâng phiên bản lên `3.0.0-phase6` và bổ sung đầy đủ toàn bộ endpoint `/itam/assignments/*` & `/itam/repairs/*`.

### Docs (nhật ký chỉnh sửa theo `PROJECT-RULES.md` mục 9)
- `docs/AS-IS-BASELINE.md` v1.9 → v1.10 — mục đầu trang & mục 5: ghi nhận triển khai Phase 6 (`T6.1–T6.3`) — Lý do: đồng bộ hiện trạng hệ thống — Ảnh hưởng: chuẩn bị chốt `🔒 GATE 6`.
- `CHANGELOG.md` — thêm mục `[3.0.0-phase6]` này.

---

## [3.0.0-phase5] — 2026-12-01 (Hoàn tất Phase 5: Màn hình Thiết bị `/devices` — Quick Config 1 Bước, Clone 1-Click, `rowVersion` 409, Hồ sơ 360° Desktop/Mobile QR, Bulk CSV Import Dry-run & In Tem QR Offline — Chờ duyệt `🔒 GATE 5`)

> **Trạng thái:** hoàn tất trọn bộ `T5.1` → `T5.3` trên nhánh `feature/v3.0` cho DB `QuanLyThietBiCNTT_DEV`; **0 thao tác lên Production `QuanLyThietBiCNTT`**; `34/34` Backend tests (`node --test`), `11/11` Vitest, `tsc --noEmit`, `vite build` đạt `PASS`; kiểm thử trình duyệt trực tiếp 3 vai trò (`admin`/`technician`/`viewer`) trên Desktop `1440×900` & Mobile QR `390×844` đạt `0` lỗi Console & `0` CDN ngoài Internet; `self-audit.mjs --all` đạt `0` findings trên 267 files; `rowCounts` 24 bảng khớp 100% (`NFR-06`).

### Added
- `server/src/modules/itam/devices/devices.{validators,service,controller,routes}.js` & `server/tests/itam/devices.test.js` — triển khai trọn bộ REST API `/api/v1/itam/devices/*`: lọc đa chiều (`usageStatus`, `warrantyStatus`, `deptId`, `deviceTypeId`, khoảng ngày mua), Quick Config 1 Bước `POST`/`PUT` (`dbo.sp_Devices_SaveWithQuickConfig`, TVP `dbo.tt_HardwareItem`, chỉ bổ sung không tự gỡ, trả `warnings`, kiểm `rowVersion` → `409 CONCURRENT_MODIFICATION`), `GET /:id/profile-360` (5 nhóm dữ liệu), `PATCH /:id/toggle` (`rowVersion`), `DELETE /:id` (`admin`), `GET /import/template` (8 cột UTF-8 BOM `,`/`;`), `POST /import/preview` (Dry-run ≤ 500 dòng bắt lỗi từng cột) và `POST /import/commit` (1 SQL Transaction + `Idempotency-Key` chống gửi đúp) (`T5.1`).
- `client/src/features/devices/{api.ts,DevicesPage.tsx,components/DeviceModal.tsx,components/Profile360Modal.tsx}` — màn hình Danh sách Thiết bị `/devices` kèm Modal Quick Config 1 Bước (hỗ trợ thêm nhanh mẫu phần cứng inline, xác nhận luân chuyển Khoa/Phòng, cảnh báo xung đột `409 CONCURRENT_MODIFICATION` kèm nút `[Tải lại dữ liệu mới nhất]`), Nhân bản 1-Click (`Clone`) và Hồ sơ 360° 4 Tabs tự mở qua `/devices?profileId=<id>` trên cả Desktop (`1440×900`) lẫn điện thoại quét QR (`390×844`, tự giữ `?next=` qua `/login`) (`T5.2`).
- `client/src/features/devices/components/{BulkImportModal.tsx,QrPrintModal.tsx}` — Modal Nhập Hàng loạt CSV Dry-run Preview (tô xanh dòng hợp lệ, tô đỏ & gạch chân từng cột lỗi trước khi Commit có `Idempotency-Key`) và Modal In Tem QR 100% Offline dùng gói `qrcode` nội bộ hỗ trợ 2 khổ in **Tờ A4 3×8 tem** và **Tem nhiệt đơn 50×30mm** (`T5.3`).
- `docs/acceptance/PHASE-5-REPORT.md` & `docs/acceptance/images/phase-5/01..11-*.png` — hồ sơ nghiệm thu `🔒 GATE 5` kèm bộ 11 ảnh chụp trực quan Desktop/Mobile & đủ 3 vai trò.

### Changed
- `server/src/modules/itam/index.js` — gắn router `/devices`.
- `client/src/app/router.tsx` — thay thế placeholder `/devices` bằng `<DevicesPage />` và cập nhật `ROUTE_TITLES`.
- `server/docs/openapi.yaml` — nâng phiên bản đặc tả lên `3.0.0-phase5` và bổ sung đầy đủ toàn bộ endpoint `/itam/devices/*`.

### Docs (nhật ký chỉnh sửa theo `PROJECT-RULES.md` mục 9)
- `docs/AS-IS-BASELINE.md` v1.8 → v1.9 — mục đầu trang & mục 5: ghi nhận hoàn tất Phase 5 (`T5.1–T5.3`) — Lý do: đồng bộ hiện trạng hệ thống sau Phase 5 — Ảnh hưởng: chuẩn bị mở Phase 6 sau `🔒 GATE 5`.
- `CHANGELOG.md` — thêm mục `[3.0.0-phase5]` này.

---

## [3.0.0-phase4] — 2026-11-28 (Hoàn tất Phase 4: Danh mục Nền `Departments`, `Users`, `DeviceTypes` + `isPrinter` & Cụm 4 Tab Linh kiện `/hardware` — Chờ duyệt `🔒 GATE 4`)

> **Trạng thái:** hoàn tất trọn bộ `T4.1` → `T4.2` trên nhánh `feature/v3.0` cho DB `QuanLyThietBiCNTT_DEV`; **0 thao tác lên Production `QuanLyThietBiCNTT`**; `33/33` Backend tests (`node --test`), `11/11` Vitest, `tsc --noEmit`, `vite build` đạt `PASS`; kiểm thử trình duyệt trực tiếp 3 vai trò (`admin`/`technician`/`viewer`) đạt `0` lỗi Console & `0` CDN ngoài Internet; `self-audit.mjs --all` đạt `0` findings trên 254 files; `rowCounts` 24 bảng khớp 100% (`NFR-06`).

### Added
- `server/src/modules/core/departments/*`, `server/src/modules/core/users/*`, `server/src/modules/itam/device-types/*`, `client/src/features/master-data/{api.ts,DepartmentsPage.tsx,DeviceTypesPage.tsx}` & `server/tests/core/masterData.test.js` — triển khai trọn bộ CRUD + dropdown cho Khoa/Phòng (hỗ trợ lọc `code`), Nhân sự `dbo.Users` (tích hợp Tab/Modal trong `/departments`, tự sinh `Id` có `UPDLOCK/HOLDLOCK` khi không truyền `id` từ HIS) và Loại Thiết bị (hỗ trợ cờ `isPrinter`); phân quyền `viewer`/`technician` chỉ xem (`403` khi ghi), `admin` toàn quyền (`T4.1`).
- `server/src/modules/itam/{hardware-types,hardwares,hardware-units,device-hardware}/*`, `client/src/features/hardware/{api.ts,HardwarePage.tsx,HardwareUnitsTab.tsx,HardwaresTab.tsx,HardwareTypesTab.tsx,DeviceHardwareTab.tsx}` & `server/tests/itam/hardware.test.js` — triển khai trọn bộ Cụm 4 Tab Linh kiện (`/hardware`: Cá thể linh kiện, Mẫu phần cứng, Loại phần cứng, Gán / Gỡ linh kiện): bắt buộc gửi đủ `hardwareTypeId` khi sửa Mẫu phần cứng, tạo `HardwareUnits` không bắt buộc `serialNumber` & tự sinh mã ≤ 60 ký tự, bảo hành sạch `0` dòng `1900-01-01`, gắn/gỡ theo thuật toán diff (TVP `dbo.tt_IdList`) bảo toàn `attachedDate` và chặn gỡ (`409`) khi linh kiện đang nằm trong phiếu sửa chữa mở (`T4.2`).
- `docs/acceptance/PHASE-4-REPORT.md` & `docs/acceptance/images/phase-4/01..10-*.png` — hồ sơ nghiệm thu `🔒 GATE 4` kèm bộ 10 ảnh chụp trực quan đủ 3 vai trò.

### Changed
- `server/src/modules/core/index.js` & `server/src/modules/itam/index.js` — gắn đầy đủ các router CRUD `departments`, `users`, `device-types`, `hardware-types`, `hardwares`, `hardware-units`, `device-hardware`.
- `client/src/app/router.tsx` — thay thế 3 placeholder bằng `<DepartmentsPage />`, `<DeviceTypesPage />`, `<HardwarePage />` và cập nhật `ROUTE_TITLES`.
- `server/docs/openapi.yaml` — bổ sung đầy đủ toàn bộ endpoint Phase 4 (`T4.1–T4.2`).

### Docs (nhật ký chỉnh sửa theo `PROJECT-RULES.md` mục 9)
- `docs/AS-IS-BASELINE.md` v1.7 → v1.8 — mục đầu trang & mục 5: ghi nhận hoàn tất Phase 4 (`T4.1–T4.2`) — Lý do: đồng bộ hiện trạng hệ thống sau Phase 4 — Ảnh hưởng: chuẩn bị mở Phase 5 sau `🔒 GATE 4`.
- `CHANGELOG.md` — thêm mục `[3.0.0-phase4]` này.

---

## [3.0.0-phase3] — 2026-11-28 (Hoàn tất Phase 3: SSO Auth `/login` + Ép Đổi Mật khẩu Lần đầu, Quản trị Core `Accounts/Settings/AuditLogs` & Dashboard 5 Thẻ KPI + Trung tâm Báo cáo Đa chiều — Chờ duyệt `🔒 GATE 3`)

> **Trạng thái:** hoàn tất trọn bộ `T3.1` → `T3.3` trên nhánh `feature/v3.0` cho DB `QuanLyThietBiCNTT_DEV`; **0 thao tác lên Production `QuanLyThietBiCNTT`**; `31/31` Backend tests (`node --test`), `11/11` Vitest, `tsc --noEmit`, `vite build` đạt `PASS`; kiểm thử trình duyệt trực tiếp 3 vai trò (`admin`/`technician`/`viewer` + tài khoản ép đổi mật khẩu) đạt `0` lỗi Console & `0` CDN ngoài Internet; `self-audit.mjs --all` đạt `0` findings trên 215 files.

### Added
- `server/src/modules/core/auth/{auth.validators,auth.service,auth.controller,auth.routes}.js`, `client/src/features/auth/{LoginPage,ChangePasswordModal}.tsx` & `server/tests/core/auth.test.js` — triển khai trọn bộ SSO Auth (`/api/v1/core/auth/{csrf,me,login,logout,change-password}`): hỗ trợ `?next=` bảo toàn deep-link QR di động, thông báo đăng nhập sai chung, khóa tạm 15 phút sau 5 lần sai (`429 TOO_MANY_REQUESTS`), `req.session.regenerate()` + xoay CSRF token khi đăng nhập, Modal ép đổi mật khẩu lần đầu (`mustChangePassword = 1`) khóa cứng không có nút đóng (`T3.1`).
- `server/src/modules/core/{accounts,settings,audit-logs}/*`, `client/src/features/admin/{api.ts,AccountsPage.tsx,SettingsPage.tsx,AuditLogsPage.tsx}` & `server/tests/core/admin.test.js` — module Quản trị Core chỉ dành cho `admin` (`403 FORBIDDEN` cho `technician`/`viewer` và ẩn hoàn toàn nhóm menu `⚙️ Quản trị` trên Sidebar): quản lý tài khoản kèm mật khẩu tạm chỉ hiện 1 lần, khóa tài khoản hủy phiên tức thì trong `dbo.Sessions`, lưu `SystemSettings` xóa bộ nhớ đệm ngay, lọc `AuditLogs` theo `appCode`, tài khoản, hành động và khoảng ngày (`T3.2`).
- `server/src/modules/itam/dashboard/*`, `client/src/features/dashboard/{api.ts,DashboardPage.tsx,DeviceUsageReportTab.tsx,RepairReportTab.tsx}` & `server/tests/itam/dashboard.test.js` — Trang chủ Dashboard **5 thẻ KPI** trên hàng đầu (`Tổng TB hoạt động` kèm phụ đề `Tạm ngưng`, `Đang sử dụng`, `Trong kho`, `Đang sửa chữa`, `Sắp hết bảo hành`: `410 + 0 = 410`) + 2 màn hình Báo cáo Đa chiều (Báo cáo Sử dụng Thiết bị với Ma trận Khoa/Phòng × Loại máy khớp 100% danh sách chi tiết `410`, Báo cáo Sửa chữa với 4 KPI giờ/chi phí) kèm `<PrintHeader>` in A4 ngang và xuất CSV UTF-8 BOM hỗ trợ cả dấu `,` lẫn `?delimiter=semicolon` (`;`) (`T3.3`).
- `docs/acceptance/PHASE-3-REPORT.md` & `docs/acceptance/images/phase-3/01..10-*.png` — hồ sơ nghiệm thu `🔒 GATE 3` kèm bộ 10 ảnh chụp trực quan đủ 3 vai trò.

### Changed
- `client/src/shared/authContext.tsx`, `client/src/app/{router,providers}.tsx` — chuyển sang phiên đăng nhập SSO thật (`/core/auth/me` + `<AuthenticatedShellLayout>` + `<AdminOnlyGuard>` + `<ChangePasswordModal forced />`).
- `server/src/modules/core/index.js` & `server/src/modules/itam/index.js` — gắn các router Phase 3 cùng 3 endpoint dropdown chỉ đọc (`/core/departments/dropdown`, `/core/users/dropdown`, `/itam/device-types/dropdown`) phục vụ bộ lọc Báo cáo & Tài khoản.
- `server/docs/openapi.yaml` — nâng phiên bản đặc tả lên `3.0.0-phase3` và bổ sung đầy đủ toàn bộ endpoint Auth, Accounts, Settings, AuditLogs, Dropdowns và Dashboard/Reports.

### Docs (nhật ký chỉnh sửa theo `PROJECT-RULES.md` mục 9)
- `docs/AS-IS-BASELINE.md` v1.6 → v1.7 — mục đầu trang & mục 5: ghi nhận hoàn tất Phase 3 (`T3.1–T3.3`) — Lý do: đồng bộ hiện trạng hệ thống sau Phase 3 — Ảnh hưởng: chuẩn bị mở Phase 4 sau `🔒 GATE 3`.
- `CHANGELOG.md` — thêm mục `[3.0.0-phase3]` này.

---

## [3.0.0-phase2b] — 2026-11-28 (Hoàn tất Phase 2B: Nền tảng `client/` React 19 + Vite 6 + TypeScript SPA 100% Offline LAN, Bộ UI/UX BVĐKKV Long Khánh `<HospitalShell>` + 15 Component Dùng Chung, Tầng `shared/apiClient.ts` & Đo Tải Nền 50/100/200 CCU — Chờ duyệt `🔒 GATE 2B`)

> **Trạng thái:** hoàn tất trọn bộ `T2.6` → `T2.9` trên nhánh `feature/v3.0` cho DB `QuanLyThietBiCNTT_DEV`; **0 thao tác lên Production `QuanLyThietBiCNTT`**; `tsc --noEmit` & `vite build` đạt `0` lỗi; `11/11` Vitest unit tests (`client/src/shared/__tests__/shared.test.ts`) và `28/28` Backend tests đạt `PASS`; kiểm thử trình duyệt trực tiếp tại `http://localhost:3000/QuanLyThietBiCNTT/` đạt `0` lỗi Console & `0` request CDN/Google Fonts ngoài Internet; đạt `0` findings với `self-audit.mjs --all` trên 183 files.

### Added
- `client/package.json`, `client/vite.config.ts`, `client/tsconfig.json`, `client/index.html`, `client/public/logo-benhvien.png`, `client/src/main.tsx` & `client/src/design-system/tokens.css` — khởi tạo React 19 + Vite 6 + TypeScript (`strict: true`) + Tailwind CSS v4 đóng gói **100% Offline LAN** (`@fontsource/inter` WOFF2 tiếng Việt, `lucide-react`, `qrcode` trong `client/dist/assets/`, `0` CDN ngoài Internet); cấu hình `base: VITE_BASE_PATH` và proxy Linh hoạt Kép (`'/QuanLyThietBiCNTT/api'` & `'/api'` → `http://localhost:3000`); tự động bắt sự kiện `vite:preloadError` ở `main.tsx` để reload mượt khi máy chủ cập nhật bản build mới; khóa cứng bộ token nhận diện Y tế BVĐKKV Long Khánh (`#00548F` Sidebar, `#005A9C` Header bảng & gạch dọc tiêu đề, `#0B8A5C` Nút hành động chính, `#DC2626` Nút nguy hiểm/đăng xuất, `#F4F7FA` Nền canvas) (`T2.6`).
- `client/src/design-system/layout/{HospitalShell,Sidebar,Topbar}.tsx`, `client/src/design-system/components/{PageHeader,FilterCard,DataTable,Pagination,Modal,Drawer,ConfirmDialog,StatusBadge,SearchableSelect,DateInput,Toast,RequireRole,PrintHeader,QrLabelPreview,AppErrorBoundary}.tsx`, `client/src/design-system/index.ts` & `client/src/app/{navigation.ts,providers.tsx,ShowcasePage.tsx,router.tsx,App.tsx}` — dựng khung `<HospitalShell>` (Sidebar `#00548F` có thu gọn về thanh icon `68px` cho màn hình 1366px và Drawer di động, Topbar gạch dọc `#005A9C` + nút Đăng xuất đỏ `#DC2626`) và trọn bộ **15 component dùng chung đa-WebApp** tách độc lập 100% khỏi `client/src/features/` (`<DataTable>` có sticky header/column và **Empty/Loading State luôn căn giữa đúng viewport** `sticky left-0 w-full`, `<FilterCard>` tự debounce `300 ms`, `<SearchableSelect>` lọc tiếng Việt không dấu mượt trong `<Modal>`, `<DateInput>` `dd/MM/yyyy`, `<StatusBadge>` Pastel Pill chuẩn WCAG AA, `<QrLabelPreview>` sinh QR 100% offline khổ A4 `3×8` & tem nhiệt `50×30mm`, `<AppErrorBoundary>`); kèm trang Showcase UI Kit và thanh **Dev Role Switcher (`Admin` / `Technician` / `Viewer`)** (`T2.7`).
- `client/src/shared/{apiClient.ts,authContext.tsx,formatters.ts,qrLabel.ts,types.ts}` & `client/src/shared/__tests__/shared.test.ts` — tầng giao tiếp API tự ghép `${import.meta.env.BASE_URL}api/v1/...`, gửi `credentials: 'include'`, lưu & gắn `X-CSRF-Token` **chỉ trong RAM JS** (`0` `localStorage`/`sessionStorage`), hỗ trợ `Idempotency-Key`, tự xử lý `401 UNAUTHENTICATED` (kèm `?next=` bảo toàn deep-link quét QR di động `/devices?profileId=<id>`), `403 PASSWORD_CHANGE_REQUIRED`, `409 CONCURRENT_MODIFICATION`, và ánh xạ `400 VALIDATION_ERROR` ra `fieldErrors`; bộ kiểm thử `vitest` đạt `11/11 PASS` (`T2.8`).
- `scripts/loadtest/baseline.js` — kịch bản đo tải nền 50 / 100 / 200 kết nối đồng thời tới `/api/v1/healthz`, `/QuanLyThietBiCNTT/api/v1/healthz`, `/api/v1/core/healthz` & `/QuanLyThietBiCNTT/` trên `QuanLyThietBiCNTT_DEV` (`T2.9`):
  - **50 CCU (500 reqs):** `p50 = 59.49 ms`, `p95 = 124.89 ms`, `p99 = 130.78 ms`, `RPS = 738.8 req/s`, `0` lỗi 5xx.
  - **100 CCU (1.000 reqs):** `p50 = 86.47 ms`, `p95 = 361.49 ms`, `p99 = 406.29 ms`, `RPS = 794.6 req/s`, `0` lỗi 5xx.
  - **200 CCU (2.000 reqs):** `p50 = 252.06 ms`, `p95 = 409.94 ms`, `p99 = 428.21 ms`, `RPS = 732.1 req/s`, `0` lỗi 5xx.
- `docs/acceptance/PHASE-2B-REPORT.md` & `docs/acceptance/images/phase-2b/01..06-*.png` — hồ sơ nghiệm thu `🔒 GATE 2B` kèm 6 ảnh chụp trực quan trên trình duyệt Desktop `1440×900` (`≥ 1366px`).

### Fixed & Changed
- `server/src/app.js` — mở rộng SPA fallback `app.get(['/', '/*splat'], ...)` để phục vụ `client/dist/index.html` trên cả đường dẫn gốc `/QuanLyThietBiCNTT/` và các đường dẫn con (`T2.6`).
- `server/src/config/cors.js` — cho phép các request Same-Origin có kèm header `Origin` trùng với `Host` của máy chủ (khi trình duyệt tải `<script type="module" crossorigin>`, stylesheet và font `.woff2` nội bộ) (`T2.6`).
- `server/src/modules/core/health/health.service.js` — bổ sung cơ chế gộp single-flight cho các truy vấn kiểm tra sức khỏe đồng thời (`T2.9`).

### Docs (nhật ký chỉnh sửa theo `PROJECT-RULES.md` mục 9)
- `docs/AS-IS-BASELINE.md` v1.5 → v1.6 — mục đầu trang & mục 5: ghi nhận hoàn tất Phase 2B (`T2.6–T2.9`, `client/` React SPA + 15 component BVĐKKV Long Khánh UI Kit + 11/11 tests `vitest` PASS + mốc đo tải nền 50/100/200 CCU) — Lý do: đồng bộ hiện trạng hệ thống sau Phase 2B — Ảnh hưởng: chuẩn bị mở Phase 3 sau `🔒 GATE 2B`.
- `CHANGELOG.md` — thêm mục `[3.0.0-phase2b]` này.

---

## [3.0.0-phase2a] — 2026-11-27 (Hoàn tất Phase 2A: Nền tảng `server/` Express 5 Modular API Core, `MSSQLStore` Touch Throttling 5p, Bảo mật SSO/CSRF/RBAC, `/api/v1/healthz`, OpenAPI 3.1 & IIS `web.config` — Chờ duyệt `🔒 GATE 2A`)

> **Trạng thái:** hoàn tất trọn bộ `T2.1` → `T2.5` trên nhánh `feature/v3.0` cho DB `QuanLyThietBiCNTT_DEV`; **0 thao tác lên Production `QuanLyThietBiCNTT`**; `28/28` unit & integration tests (`node --test server/tests/`) đạt `PASS`; đạt `0` findings với `self-audit.mjs --all` trên 143 files.

### Added
- `server/package.json` & `server/src/config/{env.js,db.js,cors.js}` + `server/tests/config/config.test.js` — cấu hình môi trường fail-fast (`SESSION_SECRET`, `DB_HOST`, `DB_DATABASE`, `DB_USER`, `DB_PASSWORD`) có tương thích ngược `APP_BASE_PATH ?? App_Base_Path` và `DB_HOST ?? DB_SERVER`; TDS Connection Pool (`min: 5, max: 50, idleTimeoutMillis: 30000, acquireTimeoutMillis: 30000`, kết nối lazy + `closePool()`); CORS tường minh theo `CORS_ORIGINS`; kiểm thử phân quyền `qltb_app` trên `QuanLyThietBiCNTT_DEV` gọi SP & CRUD `dbo.Sessions` thành công nhưng bị từ chối `SELECT` trực tiếp `dbo.Devices` (SQL Error `229`) (`T2.1`).
- `server/src/shared/sessionStore.js`, `server/src/config/session.js` & `server/tests/shared/sessionStore.test.js` — `MSSQLStore` tối ưu cho 200 CCU: bỏ hoàn toàn DDL `CREATE TABLE` runtime (`G13`), Touch Throttling **5 phút** (20 request liên tiếp trong 5 phút chỉ chạy `0` lệnh `UPDATE Sessions`), tính hạn phiên theo đồng hồ SQL Server `DATEADD(SECOND, @ttlSeconds, GETDATE())`, không cache payload session trên RAM trong `get(sid)` để khóa tài khoản/xóa phiên có hiệu lực tức thì ở request kế tiếp; cấu hình cookie SSO `bv_lk.sid` (`HttpOnly`, `sameSite: 'lax'`, `saveUninitialized: false`) (`T2.2`).
- `server/src/shared/{AppError,apiResponse,asyncHandler,pagination,csv}.js`, `server/src/middleware/{validate,errorHandler}.js` & `server/tests/shared/{errorHandler,csv}.test.js` — Envelope JSON chuẩn `{ success, message, data, meta, error }`; `extractPagedRecordsets` xử lý tự động cả 2 chiều `recordsets[]` (Nhóm A `[0]=total, [1]=data` và Nhóm B/C `[0]=data, [1]=totalItems` theo `DATA-SCHEMA.md` 4.1); `csv.js` xuất UTF-8 BOM (`\uFEFF`) mặc định dấu `,`, hỗ trợ `?delimiter=semicolon` (`;`) cho Excel Windows vùng `vi-VN` và chống CSV Formula Injection (`= + - @ \t \r \n`); `validate.js` ghi dữ liệu `zod` vào `req.validated` không ghi đè `req.query`/`req.params` chỉ đọc của Express 5; `errorHandler.js` ánh xạ đầy đủ `400/401/403/404/409(BUSINESS_RULE_VIOLATION)/409(CONCURRENT_MODIFICATION)/429/500`, mã SQL `50001/50004/50009/50010` + `2627/2601/547` và ẩn 100% `err.stack`/SQL khi lỗi `500` (`T2.3`).
- `server/src/middleware/{authMiddleware,csrfMiddleware,rateLimiter}.js`, `server/src/modules/core/audit-logs/auditLog.service.js` & `server/tests/security.test.js` — `authMiddleware` theo mẫu **Auth Strategy Adapter** (mặc định `req.session.user` + điểm mở rộng `Bearer` token), chặn `403 PASSWORD_CHANGE_REQUIRED` khi `mustChangePassword = 1`, phân quyền `requireRole`; `csrfMiddleware` sinh & kiểm tra `X-CSRF-Token` bằng `crypto.timingSafeEqual`; `rateLimiter` giới hạn theo IP thật sau proxy; `auditLogService` gọi `dbo.sp_AuditLogs_Create` có `@pAppCode`, tự lọc đệ quy `password/passwordHash/token/csrfToken/secret/sid` và không làm gãy luồng chính nếu lỗi ghi log (`T2.4`).
- `server/src/{app.js,server.js}`, `server/src/modules/core/{index.js,health/*}`, `server/src/modules/itam/index.js`, `server/docs/openapi.yaml` & `server/tests/app.test.js` — khung Express 5 Modular API Server đúng thứ tự 12 bước middleware (`PROJECT-RULES.md` Mục 7), `BasePath Stripper` Linh hoạt Kép (`/QuanLyThietBiCNTT/api/v1/*` & `/api/v1/*`), wildcard `/*splat`, `GET /api/v1/healthz` (`200 { status: "ok", db: "connected" }`), **Graceful Shutdown 15 giây** đóng HTTP server + dừng cron + `closePool()`, và đặc tả nền tảng OpenAPI 3.1 (`T2.5`).
- `docs/acceptance/PHASE-2A-REPORT.md` — báo cáo nghiệm thu `🔒 GATE 2A`.

### Changed
- `web.config` — loại bỏ hoàn toàn handler `iisnode` và `maxConcurrentRequests="1"`, chuyển sang cấu hình thuần IIS ARR URL Rewrite Proxy `^(.*)$ → http://localhost:3000/{R:1}` (`T2.5`).
- `ecosystem.config.cjs` — cập nhật entrypoint `./server/src/server.js`, chế độ `fork` (`instances: 1`), `kill_timeout: 15000` khớp Graceful Shutdown 15s, `0` mật khẩu/IP ghi cứng (`T2.5`).

### Docs (nhật ký chỉnh sửa theo `PROJECT-RULES.md` mục 9)
- `docs/AS-IS-BASELINE.md` v1.4 → v1.5 — mục đầu trang & mục 5: ghi nhận hoàn tất Phase 2A (`T2.1–T2.5`, 28/28 tests PASS) — Lý do: đồng bộ hiện trạng hệ thống sau Phase 2A — Ảnh hưởng: chuẩn bị mở Phase 2B sau `🔒 GATE 2A`.
- `CHANGELOG.md` — thêm mục `[3.0.0-phase2a]` này.

---

## [3.0.0-phase1b] — 2026-11-27 (Hoàn tất Phase 1B: 101 Stored Procedures `02..06_sp_*.sql`, View `vw_DeviceCurrentStatus` & 7 Bộ Test SQL `ROLLBACK` — Chờ duyệt `🔒 GATE 1B`)

> **Trạng thái:** hoàn tất trọn bộ `T1.8` → `T1.14` trên nhánh `feature/v3.0` cho DB `QuanLyThietBiCNTT_DEV`; **0 thao tác lên Production `QuanLyThietBiCNTT`**; `101/101` SP & `1/1` View đạt chuẩn `SET ANSI_NULLS ON; SET QUOTED_IDENTIFIER ON;`, `SET NOCOUNT ON; SET XACT_ABORT ON;`, `0` Dynamic SQL, `0` `ON DELETE CASCADE`; đạt `0` findings với `self-audit.mjs --all` trên 111 files.

### Added
- `db/sql/procedures/02_sp_master_data.sql` & `db/tests/02_master_data.test.sql` — 36 Stored Procedures danh mục nền (`Departments` có `@pCodeSearch`, `DeviceTypes` có `isPrinter`, `HardwareTypes`, `Hardwares`, `Users` tự sinh `Id` với `WITH (UPDLOCK, HOLDLOCK)` khi `@pId IS NULL` và lọc theo `SystemSettings.it_department_code`); mọi SP `*_Delete` kiểm tra khóa ngoại trực tiếp bằng `IF EXISTS (...) THROW 50009` (bỏ Dynamic SQL `sp_CheckRecordReference`) (`T1.8`).
- `db/sql/procedures/03_sp_devices_units.sql` & `db/tests/{03_devices_read,03_devices_quick_config,03_hardware_units}.test.sql` — View `dbo.vw_DeviceCurrentStatus` (4 trạng thái `usageStatus` + 4 trạng thái `warrantyStatus` theo `SystemSettings.warranty_expiring_days`) và 24 Stored Procedures cho Thiết bị (`sp_Devices_GetPaged` Nhóm A, `sp_Devices_GetProfile360` 5 recordsets, `sp_Devices_Delete` kiểm đủ 5 bảng liên kết, `sp_Devices_SaveWithQuickConfig` TVP `tt_HardwareItem` chỉ bổ sung không tự gỡ + sinh mã `UPDLOCK/HOLDLOCK` + kiểm `rowVersion` → `50010`), Cá thể linh kiện (`sp_HardwareUnits_*` mã `VARCHAR(60)` tự sinh `LK-<id>`, `serialNumber NULL`) và Gán/Gỡ linh kiện (`sp_DeviceHardwareUnits_UpdateAssigned` thuật toán diff bảo toàn `attachedDate`, `_Detach` soft-detach chặn `50009` khi đang sửa mở) (`T1.9`, `T1.10`, `T1.11`).
- `db/sql/procedures/04_sp_assignments.sql` & `db/tests/04_assignments.test.sql` — 8 Stored Procedures Bàn giao & Luân chuyển (`sp_DeviceAssignments_Get_Paged` Nhóm B, `_Create` chặn gán trùng active `50009`, `_Update`, `_Revoke`, `_Transfer` đóng cũ mở mới trong 1 Transaction có kiểm `rowVersion` → `50010`, `_Delete`, `_GetPrintDataById` nối linh kiện bằng `STRING_AGG` và lấy người ký từ `SystemSettings` khớp 21 thẻ `{{placeholder}}` mục 4.2) (`T1.12`).
- `db/sql/procedures/05_sp_repairs_print.sql` & `db/tests/05_repairs.test.sql` — 14 Stored Procedures Sửa chữa & In PDF (`sp_Repairs_Create/Update` hỗ trợ TVP `tt_IdList` → `RepairHardwareUnits`, `rowVersion` → `50010`, tham số cuối `@pDetachAndDeactivateUnits BIT = 0` tự tháo linh kiện hỏng khỏi máy và đặt `HardwareUnits.isInactive = 1` trong 1 Transaction khi `completed`; `_Delete` xóa con tường minh chỉ cho phép khi `opened`; `_GetPrintDataById` dùng `OUTER APPLY` lấy Khoa/Phòng theo `brokenDate` + `STRING_AGG`; `sp_RepairReportDetails_GetSurveyUsers` theo `SystemSettings.it_department_code`) (`T1.13`).
- `db/sql/procedures/06_sp_auth_audit_dash.sql` & `db/tests/06_auth_reports.test.sql` — 19 Stored Procedures cho Core Auth (`sp_Auth_*` khóa tạm 15 phút sau 5 lần sai), Tài khoản (`sp_Accounts_*`), Cấu hình (`sp_SystemSettings_GetAll/Upsert` có `@pAppCode`), Nhật ký (`sp_AuditLogs_Create/GetPaged/Purge` có `@pAppCode`), Dashboard (`sp_Dashboard_GetSummary` 4 recordsets) và Báo cáo Đa chiều (`sp_Reports_DeviceUsage`, `sp_Reports_RepairSummary`) (`T1.14`).
- `docs/acceptance/PHASE-1B-REPORT.md` — báo cáo nghiệm thu `🔒 GATE 1B`.

### Docs (nhật ký chỉnh sửa theo `PROJECT-RULES.md` mục 9)
- `docs/AS-IS-BASELINE.md` v1.3 → v1.4 — mục đầu trang & mục 5: đồng bộ hiện trạng DB DEV sau khi hoàn tất Phase 1A (`V001–V007`, 24 bảng) và Phase 1B (`02..06_sp_*.sql`, 101 SP + 1 View `dbo.vw_DeviceCurrentStatus`, 7 file test `ROLLBACK`) — Lý do: tuân thủ quy tắc Tài liệu sống Mục 9.4 — Ảnh hưởng: chuẩn bị mở Phase 2A sau `🔒 GATE 1B`.
- `CHANGELOG.md` — thêm mục `[3.0.0-phase1b]` này.

---

## [3.0.0-phase1a] — 2026-11-27 (Hoàn tất Phase 1A: 7 Migrations `V001–V007`, 24 Bảng, Làm sạch `warrantyDate`, `passwordHash.js` & `seed-admin.js` — Chờ duyệt `🔒 GATE 1A`)

> **Trạng thái:** hoàn tất trọn bộ `T1.1` → `T1.6 & T1.7` trên DB `QuanLyThietBiCNTT_DEV` (nhánh `feature/v3.0`); **0 thao tác lên Production `QuanLyThietBiCNTT`**; 10/10 route ứng dụng EJS cũ `pre-v3.0` chạy `HTTP 200` trên DB DEV sau `V001–V007` (`NFR-08`); đạt `0` findings với `self-audit.mjs --all`.

### Added
- `db/sql/migrations/V001__schema_versions_types_sessions.sql` — idempotent `dbo.SchemaVersions` & `dbo.Sessions`, dọn sạch **4.277** phiên `Sessions` hết hạn (`→ 0`), tạo 3 Table Types `tt_IdList`, `tt_HardwareItem`, `tt_SupplyQty` kèm quyền `EXECUTE` cho `qltb_app` (`T1.1`).
- `db/sql/migrations/V002__accounts_audit_settings.sql` — tạo 3 bảng Core Platform `dbo.Accounts` (+ `UX_Accounts_UserId`), `dbo.AuditLogs` (`appCode DEFAULT 'itam'`), `dbo.SystemSettings` (`appCode DEFAULT 'global'`, seed idempotent 8 khóa cấu hình mặc định) (`T1.2`).
- `server/src/shared/passwordHash.js`, `scripts/seed-admin.js`, `server/tests/shared/passwordHash.test.js` — băm/xác thực mật khẩu chuẩn `crypto.scrypt` + `timingSafeEqual` (4/4 test PASS), script seed tài khoản `admin` ban đầu (`mustChangePassword = 1`, idempotent) (`T1.2`).
- `db/sql/migrations/V003__devicetypes_devices_hardwareunits.sql` — thêm `DeviceTypes.isPrinter` (`1` cho `'IN'`), `Devices.warrantyDate` & `rowVersion`; làm sạch **2.153** dòng `HardwareUnits.warrantyDate = '1900-01-01' → NULL`, nới `code` lên `VARCHAR(60)`, tra động DROP UQ `serialNumber` → `VARCHAR(100) NULL` + `UX_HardwareUnits_SerialNumber_NotNull` (`T1.3`).
- `db/sql/migrations/V004__hardware_history_and_repair_units.sql` — thêm `attachedDate`/`detachedDate` vào `Devices_HardwareUnits`, tra động DROP `UQ_Devices_Hardware_Unit` → `UX_Devices_HardwareUnits_ActiveUnit`; tạo `dbo.RepairHardwareUnits` (`T1.4`).
- `db/sql/migrations/V005__assignments_repairs_constraints.sql` — thêm `rowVersion` & `UX_DeviceAssignments_ActiveDevice` cho `DeviceAssignments`; thêm `rowVersion`, `CK_Repairs_Status` và `FK_Repairs_Users` cho `Repairs` (`T1.5`).
- `db/sql/migrations/V006__printer_ink_tables.sql` — tạo đủ 7 bảng Máy in/Mực (`PrinterSupplies`, `PrinterStockReceipts` + `UX_PrinterStockReceipts_Code_Active`, `PrinterStockReceiptItems`, `PrinterStockMovements`, `PrinterProfiles`, `PrinterServiceLogs`, `PrinterServiceLogItems`), `0` `ON DELETE CASCADE` (`T1.6`).
- `db/sql/migrations/V007__indexes.sql` — tạo 23 Non-Clustered Indexes trên FK, trạng thái, ngày và `IX_AuditLogs_AppCode_CreatedAt` (`T1.7`).
- `docs/acceptance/PHASE-1A-REPORT.md` — báo cáo nghiệm thu `🔒 GATE 1A`.

### Docs (nhật ký chỉnh sửa theo `PROJECT-RULES.md` mục 9)
- `CHANGELOG.md` — thêm mục `[3.0.0-phase1a]` này.

---

## [3.0.0-phase0] — 2026-11-27 (Hoàn tất Phase 0: Môi trường DEV, Xuất Baseline & Migration Runner — Chờ duyệt `🔒 GATE 0`)

> **Trạng thái:** hoàn tất 3 Task `T0.1`, `T0.2`, `T0.3` trên nhánh `feature/v3.0` và DB `QuanLyThietBiCNTT_DEV`; **tuyệt đối không đụng DB Production (`QuanLyThietBiCNTT`)**; đạt `0` findings với `self-audit.mjs --all`.

### Added
- `db/sql/baseline/` (`01_server_version.json` … `09_views_triggers_types.json`, `10_preflight_checks.json`, và `procedures/*.sql` gồm đủ **81 Stored Procedures**) — bản xuất chỉ đọc nguyên trạng `QuanLyThietBiCNTT_DEV` khớp 100% `docs/AS-IS-BASELINE.md` (`T0.2`).
- `.env.example` — mẫu cấu hình đủ **22 biến môi trường** theo `docs/ARCHITECTURE.md` mục 5.1, 0 bí mật/IP thật (`T0.3`).
- `scripts/migrate.js` — runner migration SQL Server 2019 ESM: tự động bootstrap `dbo.SchemaVersions`, chạy `db/sql/migrations/Vnnn__*.sql` theo SHA-256 trong transaction (chặn sửa file đã chạy), chạy `db/sql/procedures/*.sql` tách theo `GO`, khóa cứng chỉ cho phép DB kết thúc bằng `_DEV` trừ khi có đồng thời `--prod --backup-confirmed` (`T0.3`).
- `docs/acceptance/PHASE-0-REPORT.md` — báo cáo nghiệm thu `🔒 GATE 0` kèm bằng chứng kiểm thử nguyên văn và đối chiếu `rowCounts` 12 bảng lõi (`NFR-06`).

### Changed
- `package.json` — bổ sung `"workspaces": ["server", "client"]` và bộ scripts gốc (`migrate`, `seed:admin`, `dev`, `dev:server`, `dev:client`, `build`, `test`, `audit:self`) (`T0.3`).

### Docs (nhật ký chỉnh sửa theo `PROJECT-RULES.md` mục 9)
- `docs/AS-IS-BASELINE.md` v1.2 → v1.3 — mục 1 & 5: đánh dấu hoàn tất T0.1–T0.3 (DB DEV, 2 login, tag `pre-v3.0`, nhánh `feature/v3.0`, baseline `db/sql/baseline/`) — Lý do: đồng bộ hiện trạng sau Phase 0 — Ảnh hưởng: mở Phase 1A sau `🔒 GATE 0`.
- `CHANGELOG.md` — thêm mục `[3.0.0-phase0]` này.

---

## [3.0.3-plan] — 2026-11-20 (Rà soát Chuyên sâu Tầng Code Thật & Bổ sung 3 Thực hành Tốt nhất từ Hệ thống ITAM / WebApp Bệnh viện Thực tế)

> **Trạng thái:** chỉ cập nhật tài liệu thiết kế (`docs/*.md` v3.2 / v5.3, `CHANGELOG.md`); **chưa thay đổi** DB Production hay logic code ứng dụng.

### Decisions (quyết định chốt sau phiên `/grill-me` rà soát nâng cao 2026-11-20)
36. **Bổ sung CRUD Danh mục Nhân sự (`/api/v1/core/users`) cho Admin (Xử lý cột `Users.Id` không có `IDENTITY`):** Bổ sung `sp_Users_GetPaged/Create/Update/ToggleStatus` và API `/api/v1/core/users` để Admin chủ động thêm/sửa/tạm ngưng nhân sự mới ngay trên Web mà không cần mở SSMS; khi không truyền `@pId` từ HIS, `sp_Users_Create` tự sinh an toàn `@newId = ISNULL(MAX(Id), 0) + 1 FROM dbo.Users WITH (UPDLOCK, HOLDLOCK)`.
37. **Khép kín luồng 1-Click *"Sửa chữa Hoàn tất → Tự tháo & Khóa Linh kiện Hỏng"* (Chuẩn Snipe-IT / GLPI):** Bổ sung tham số cuối `@pDetachAndDeactivateUnits BIT = 0` vào `sp_Repairs_Update` (giữ tương thích ngược 100% với `pre-v3.0`) và checkbox trên Modal `/repairs` để khi phiếu sửa chuyển sang `completed`, kỹ thuật viên có thể tháo linh kiện hỏng khỏi máy (`Devices_HardwareUnits.isInactive = 1, detachedDate = ...`) và đặt `HardwareUnits.isInactive = 1` trong cùng **1 Transaction**.
38. **Chống Trắng trang trên 200 Máy trạm LAN khi Deploy Bản mới, Graceful Shutdown 15s & Tương thích CSV Excel Vùng Tiếng Việt (`vi-VN`):**
    - Thêm `<AppErrorBoundary>` vào `client/src/design-system/components/` và bắt sự kiện `vite:preloadError` ở `client/src/main.tsx` để tự động reload mượt mà khi máy chủ vừa lên bản build mới.
    - Bổ sung quy trình **Graceful Shutdown 15 giây** tại `server/src/server.js` (`SIGINT`/`SIGTERM` → chờ request & job PDF đang chạy → `pool.close()`).
    - Trong `server/src/shared/csv.js`, giữ mặc định xuất UTF-8 BOM dấu phẩy `,` và hỗ trợ thêm tùy chọn `?delimiter=semicolon` (dấu `;`) cho các máy trạm Windows tại bệnh viện đặt Regional Format `vi-VN`.
    - Đồng bộ 3 chi tiết từ code thật: cặp thẻ ngoặc kép `{{placeholder}}` (`delimiters: { start: '{{', end: '}}' }`) trong `docxReportService.js`, cờ `-env:UserInstallation=file:///...` cô lập 2 profile LibreOffice trên Windows, và đưa kiểm tra khóa ngoại `IF EXISTS (...) THROW 50009` trực tiếp vào từng SP `sp_<Entity>_Delete` (thay thế hoàn toàn Dynamic SQL `sp_CheckRecordReference`).

### Docs (nhật ký chỉnh sửa theo `PROJECT-RULES.md` mục 9)
- `DATA-SCHEMA.md` v3.1 → v3.2 — mục 4, 4.1, 4.2: bổ sung `sp_Users_GetPaged/Create/Update/ToggleStatus` (sinh `Id` với `UPDLOCK/HOLDLOCK`), tham số `@pDetachAndDeactivateUnits BIT = 0` trong `sp_Repairs_Update`, kiểm tra khóa ngoại tường minh trong mọi `sp_<Entity>_Delete`, và chuẩn hóa thẻ `{{tag}}` ngoặc kép cho `docxtemplater` — Lý do: đồng bộ code thật & nghiệp vụ ITAM bệnh viện — Ảnh hưởng: T1.8, T1.9, T1.11, T1.13, T6.1–T6.3.
- `ARCHITECTURE.md` v3.1 → v3.2 — mục 2.3, 3.2, 5: bổ sung cờ `-env:UserInstallation=file:///...` cho 2 slot LibreOffice trên Windows, quy trình Graceful Shutdown 15s, và component `<AppErrorBoundary>` + `vite:preloadError` (nâng tổng số component dùng chung lên 15) — Lý do: đảm bảo độ bền vận hành 200 máy trạm LAN — Ảnh hưởng: T2.5, T2.7, T6.1.
- `API-CONTRACTS.md` v3.1 → v3.2 — mục 1.4, 2.2, 3.4, 3.5: bổ sung API CRUD `/api/v1/core/users`, cờ `detachAndDeactivateUnits` trong `PUT /api/v1/itam/repairs/:id`, tùy chọn `?delimiter=semicolon` cho CSV, và thẻ `{{placeholder}}` — Lý do: đồng bộ hợp đồng API với 3 quyết định mới — Ảnh hưởng: T2.3, T4.1, T6.2, T6.3.
- `PRD.md` v3.1 → v3.2 — mục 2.2, 3.1, 3.6: cập nhật phân quyền & yêu cầu chức năng cho Danh mục Nhân sự (`Users`) và tùy chọn 1-Click tháo linh kiện hỏng khi hoàn tất sửa chữa — Lý do: đồng bộ yêu cầu nghiệp vụ — Ảnh hưởng: Phase 1B, 4, 6.
- `UI-DESIGN.md` v3.1 → v3.2 — mục 3, 4.4: thêm `<AppErrorBoundary>` vào bảng component `design-system/`, bổ sung wireframe quản lý Danh mục Nhân sự và checkbox tháo linh kiện hỏng trên Modal `/repairs` — Lý do: đồng bộ giao diện — Ảnh hưởng: T2.7, T4.1, T6.3.
- `IMPLEMENTATION-PLAN.md` v5.2 → v5.3 — mục T1.8, T1.9, T1.13, T2.3, T2.5, T2.7, T4.1, T6.1, T6.3: cập nhật chi tiết thực thi & tiêu chí nghiệm thu cho toàn bộ các bổ sung trên — Lý do: kế hoạch thi công khớp 100% với đặc tả v3.2 — Ảnh hưởng: Phase 1B, 2A, 2B, 4, 6.
- `PROMPTS-PLAYBOOK.md` v1.0 (MỚI) — tạo sổ tay tổng hợp toàn bộ Prompt Copy-Paste 1-Click & Model khuyến nghị cho cả 11 Giai đoạn (`Phase 0 → Phase 8`), 33 Task lẻ (`T0.1 → T8.3`, gồm cả phương án tách đôi `Phase 1B`) và 3 mẫu điều khiển nhanh (`Duyệt Gate`, `SOP-D`, `SOP-A`) — Lý do: giúp chủ dự án copy-paste trực tiếp khi mở đoạn chat mới cho từng Phase/Task — Ảnh hưởng: điều phối thi công toàn dự án.
- `CHANGELOG.md` — thêm mục `[3.0.3-plan]` này.

---

## [3.0.2-plan] — 2026-11-20 (Rà soát & Khép kín 100% Đặc tả Tiền Thi công v3.0: Full DDL, `npm workspaces`, Approved Packages, Bảng `.env`, Thứ tự `recordsets[]`, Dọn Mật khẩu Cứng `ecosystem.config.cjs`)

> **Trạng thái:** đã dọn sạch IP & mật khẩu SQL ghi cứng khỏi `ecosystem.config.cjs` (`self-audit.mjs --all` đạt `PASS 0 findings`) và bổ sung/đồng bộ toàn bộ bộ tài liệu `docs/*.md` + `project_context.md`; **chưa thay đổi** DB Production hay logic code ứng dụng.

### Decisions (quyết định chốt sau phiên `/grill-me` rà soát tiền thi công 2026-11-20)
32. **Cấu trúc Quản lý Gói Monorepo (`npm workspaces` tại Root):** Khai báo `"workspaces": ["server", "client"]` trong `package.json` gốc, dùng chung 1 `package-lock.json` và `node_modules/` để `scripts/migrate.js` (T0.3) và `scripts/seed-admin.js` (T1.2) chạy xuyên suốt từ Phase 0–1 không lặp thư viện; phê duyệt sẵn danh sách gói `npm` chuẩn tại `ARCHITECTURE.md` mục 3.4.
33. **Chiến lược Định tuyến Sub-path IIS "Linh hoạt Kép" (Dual-Path Tolerant) & Tương thích ngược `.env`:** Frontend (`apiClient.ts`) gọi API qua `${import.meta.env.BASE_URL}api/v1/...`; Vite Dev Server (`vite.config.ts`) proxy đồng thời cả `'/QuanLyThietBiCNTT/api'` và `'/api'` về `localhost:3000`; Express `BasePath Stripper` cắt idempotent tiền tố `APP_BASE_PATH` nếu còn (và giữ nguyên nếu IIS ARR đã cắt); `server/src/config/env.js` hỗ trợ fallback đọc cả `APP_BASE_PATH` và `App_Base_Path`.
34. **Dọn sạch Bí mật trong `ecosystem.config.cjs` trước khi gắn Tag `pre-v3.0`:** Xóa ngay IP và mật khẩu SQL plaintext khỏi `ecosystem.config.cjs` (để Node/PM2 đọc từ `.env`), giúp `self-audit.mjs --all` đạt `0` findings ngay từ đầu và bản snapshot `pre-v3.0` không lưu mật khẩu cứng; bổ sung bước đổi mật khẩu SQL login cũ vào `T0.1`.
35. **Chuẩn hóa Mẫu Word Biên bản Bàn giao/Thu hồi (`T6.1`) & 5 Thẻ KPI Dashboard:** Chốt bộ thẻ `{placeholder}` của `sp_DeviceAssignments_GetPrintDataById` tại `DATA-SCHEMA.md` 4.2 để AI tự sinh 2 file `.docx` theo khung hành chính BVĐKKV Long Khánh ở `T6.1`; thống nhất hàng đầu Trang chủ Dashboard hiển thị **5 thẻ KPI** (`Tổng TB hoạt động`, `Đang sử dụng`, `Trong kho`, `Đang sửa chữa`, `Sắp hết bảo hành`) giữa `PRD.md`, `UI-DESIGN.md` và `API-CONTRACTS.md`.

### Security & Fixed
- `ecosystem.config.cjs` — gỡ bỏ IP nội bộ và thông tin tài khoản/mật khẩu SQL Server ghi cứng (đạt `0` findings khi quét `node .agents/skills/qltb-task-execution/scripts/self-audit.mjs --all`).
- `project_context.md` — bổ sung khung cảnh báo `> [!WARNING]` ở đầu file khẳng định đây là tài liệu lịch sử v1.x (`G17`), ngăn AI Agent đọc nhầm quy ước route legacy cũ.
- Khắc phục toàn bộ các điểm thiếu đặc tả (`B1–B7`) và bất đồng bộ nhỏ giữa các tài liệu (`C1–C8`, `D1–D5`) từ báo cáo rà soát tiền thi công.

### Docs (nhật ký chỉnh sửa theo `PROJECT-RULES.md` mục 9)
- `DATA-SCHEMA.md` v3.0 → v3.1 — mục 2.1, 2.3, 2.4, 2.5, **thêm mục 4.1 & 4.2**: bổ sung khối DDL `CREATE TABLE` đầy đủ kiểu dữ liệu, độ dài và `CHECK` constraint cho `Accounts`, `AuditLogs`, `SchemaVersions` (kèm cơ chế bootstrap tự động trong `migrate.js`), `RepairHardwareUnits`, 7 bảng `Printer*`, 3 Table Types; thêm bảng ánh xạ thứ tự `recordsets[]` của toàn bộ SP phân trang (`extractPagedRecordsets`) và hợp đồng thẻ `{placeholder}` in PDF Bàn giao/Thu hồi — Lý do: tuân thủ tuyệt đối quy tắc Zero-Guessing — Ảnh hưởng: Phase 0, 1A, 1B, 2A, 6, 7.
- `ARCHITECTURE.md` v3.0 → v3.1 — mục 3.2, 3.3, **thêm mục 3.4**, mục 4, 5, **thêm mục 5.1**: bổ sung cấu trúc `npm workspaces`, chế độ định tuyến Sub-path Linh hoạt Kép, bảng Approved Dependencies cho `root`/`server`/`client`, bảng đặc tả 22 biến môi trường `.env`, đồng bộ tên `QrPrintModal.tsx` và đủ 14 component `design-system/` — Lý do: khóa chặt kiến trúc kỹ thuật trước Phase 0 & Phase 2 — Ảnh hưởng: Phase 0–8.
- `API-CONTRACTS.md` v3.0 → v3.1 — mục 3.3 & 3.4: bổ sung đặc tả 8 cột chuẩn của file CSV Bulk Import Thiết bị (`code,name,deviceTypeCode,purchaseDate,warrantyDate,deptCode,hardwareSpec,note`), luồng xác thực deep-link QR di động (`?next=`) và tham chiếu `{placeholder}` PDF Bàn giao/Thu hồi — Lý do: đủ hợp đồng API cho Phase 5 & Phase 6 — Ảnh hưởng: T5.1, T5.3, T6.1, T6.2.
- `PRD.md` v3.0 → v3.1 — mục 1.2, 3.2, 4.1: đồng bộ 5 thẻ KPI hàng đầu trên Dashboard, 11 Cổng Nghiệm thu (`🔒 GATE 0 → 8`) và tham chiếu `ARCHITECTURE.md` 2.3 & 6 — Lý do: thống nhất 100% với `UI-DESIGN.md` và `IMPLEMENTATION-PLAN.md` — Ảnh hưởng: T3.3, toàn bộ Gate.
- `UI-DESIGN.md` v3.0 → v3.1 — mục 3: đồng bộ bảng 14 component trong `client/src/design-system/` và bổ sung cơ chế **Dev Role Switcher (`admin`/`technician`/`viewer`)** cho trang Showcase UI Kit ở Phase 2B — Lý do: giúp nghiệm thu trực quan 3 vai trò tại `🔒 GATE 2B` trước khi dựng `/login` ở Phase 3 — Ảnh hưởng: T2.7, Gate 2B.
- `IMPLEMENTATION-PLAN.md` v5.1 → v5.2 — mục T0.1, T0.3, T1.6/T1.7, T2.6, T2.7, T2.8, **tách rõ T2.9**, Gate 2B, T6.1, Phụ lục A: bổ sung checklist bảo mật/PATH/đổi mật khẩu SQL ở T0.1, bootstrap `SchemaVersions` & `npm workspaces` ở T0.3, làm rõ đánh số `T1.6 & T1.7 (Gộp)` và `T2.9`, Dev Role Switcher ở T2.7, tự sinh 2 mẫu Word Bàn giao/Thu hồi ở T6.1 — Lý do: lộ trình rõ ràng, không còn điểm nghẽn giữa các Phase — Ảnh hưởng: Phase 0–8.
- `PROJECT-RULES.md` v3.0 → v3.1 — mục 3.2, 12.4: liên kết trực tiếp tới bảng thứ tự `recordsets[]` (`DATA-SCHEMA.md` 4.1), bảng Approved Dependencies (`ARCHITECTURE.md` 3.4) và bảng biến `.env` (`ARCHITECTURE.md` 5.1) — Lý do: đồng bộ quy tắc kiểm tra với đặc tả mới — Ảnh hưởng: mọi Task.
- `AS-IS-BASELINE.md` v1.1 → v1.2 — mục 1, 2.3, 3.3, 5: sửa tham chiếu `pre-v2.6` → `pre-v3.0`, `feature/v2.6` → `feature/v3.0`, `T8.5` → `🔒 GATE 8`, và ghi nhận `ecosystem.config.cjs` đã dọn sạch mật khẩu plaintext — Lý do: xóa bỏ toàn bộ tham chiếu cũ còn sót — Ảnh hưởng: T0.1, Gate 8.
- `CHANGELOG.md` — thêm mục `[3.0.2-plan]` này.

---

## [3.0.1-plan] — 2026-11-20 (Bổ sung Phụ lục A Hướng dẫn Chọn Model Gemini 4, Lệnh `/` & Mở Chat theo Giai đoạn vào `IMPLEMENTATION-PLAN.md`)

> **Trạng thái:** chỉ cập nhật tài liệu (`docs/IMPLEMENTATION-PLAN.md`, `CHANGELOG.md`); chưa thay đổi DB Production hay source code ứng dụng.

### Docs (nhật ký chỉnh sửa theo `PROJECT-RULES.md` mục 9)
- `IMPLEMENTATION-PLAN.md` v5.0 → v5.1 — **thêm Phụ lục A**: bổ sung bảng chọn Model Gemini 4 (`Argon`, `Neon`, `Hydrogen`, `Orchestrator`, không dùng Carbon), lệnh `/` (`/plan`, `/boost`, `/goal`, `/browser`, `/teamwork`, `/compact`, `/grill-me`, `/learn`) và mẫu câu mở chat nhanh cho từng chặng trong 11 giai đoạn (`Phase 0 → 8`) cùng 4 loại nhiệm vụ ngoài kế hoạch — Lý do: giúp chủ dự án tra cứu nhanh và khởi chạy chính xác khi mở đoạn chat mới cho từng Phase/Task — Ảnh hưởng: toàn bộ quá trình điều phối thi công.
- `CHANGELOG.md` — thêm mục `[3.0.1-plan]` này.

---

## [3.0.0-plan] — 2026-11-20 (Chốt **Lộ trình B**: Chuyển sang Nền tảng Express 5 Modular API Server + ReactJS/Vite/TypeScript SPA 100% Offline LAN & Hệ thống UI/UX Thống nhất BVĐKKV Long Khánh)

> **Trạng thái:** chỉ cập nhật **toàn bộ bộ tài liệu thiết kế (`docs/*.md` v3.0 / v5.0), `AGENTS.md` và bộ 5 Workspace Skills** theo định hướng Lộ trình B của chủ dự án; **chưa thay đổi** DB Production hay source code ứng dụng.

### Decisions (quyết định kiến trúc chiến lược phiên 2026-11-20)
31. **Chốt Lộ trình B — Xây nền tảng WebApp dùng chung cho toàn Bệnh viện ĐKKV Long Khánh:**
    - **Backend (`server/`):** Express 5 Modular REST API Server phân vùng rõ `/api/v1/core/*` (lõi dùng chung đa-WebApp: SSO Auth, Tài khoản, Khoa/Phòng, Nhân sự, `SystemSettings`, `AuditLogs`, `healthz`) và `/api/v1/itam/*` (Quản lý Thiết bị CNTT), sẵn sàng cắm thêm `/api/v1/<future-app>/*` (Báo cáo CĐHA/Lâm sàng/TCKT, Helpdesk, Kho...) mà không đụng mã nguồn cũ; tài liệu hóa bằng `server/docs/openapi.yaml`.
    - **Xác thực & SSO Đa-WebApp:** Dùng Cookie phiên `HttpOnly` (`bv_lk.sid`, lưu SQL Server `dbo.Sessions` + Touch Throttling 5 phút, không cache RAM) + `X-CSRF-Token` (miễn nhiễm XSS `localStorage`, khóa tài khoản có hiệu lực tức thì, hỗ trợ SSO cùng host IIS bằng `SESSION_COOKIE_PATH=/`); kèm Auth Adapter sẵn sàng cho Mobile/External client.
    - **Frontend (`client/`):** React 19 + Vite + TypeScript (`strict: true`) + Tailwind CSS + TanStack Query + React Hook Form + Zod, đóng gói **100% Offline LAN** (tự gói Font tiếng Việt WOFF2 `@fontsource`, `lucide-react`, `qrcode` — 0 CDN/Google Fonts), phục vụ Same-Origin từ `server/` sau IIS ARR dưới `/QuanLyThietBiCNTT`.
    - **Bộ UI/UX Thống nhất Y tế (`client/src/design-system/`):** Tham khảo trực tiếp mẫu WebApp Báo cáo bệnh viện của chủ dự án (`Sổ Chẩn đoán hình ảnh`) kết hợp chuẩn UX y tế hiện đại — Sidebar trái xanh dương y tế `#00548F`, Topbar trắng có gạch dọc nhấn `#005A9C` và nút Đăng xuất đỏ, nút tác vụ chính xanh ngọc `#0B8A5C`, bảng dữ liệu header xanh `#005A9C` chữ trắng in hoa (sticky header/column + **Empty State căn giữa viewport**), tách độc lập 100% khỏi `features/` để tái sử dụng cho mọi WebApp sau này.
    - **Mở rộng CSDL An toàn:** Bổ sung cột `appCode` trên `AuditLogs` (mặc định `'itam'`) và `SystemSettings` (mặc định `'global'`), quy ước WebApp tương lai dùng SQL Schema riêng (vd `helpdesk.*`) và mở rộng phân quyền đa-app bằng `AccountAppRoles` theo mô hình Expand-Contract. Tầng DB/SP Phase 1 vẫn giữ tương thích ngược 100% với bản EJS cũ (`pre-v3.0`).

### Docs & AI Config (nhật ký chỉnh sửa theo `PROJECT-RULES.md` mục 9)
- `PRD.md` v2.6 → v3.0 — mục 1–4: cập nhật bối cảnh nền tảng đa-WebApp Lộ trình B, map lại SPA Route & API Prefix `/api/v1/*`, bổ sung `NFR-10` (khả năng tái sử dụng đa-WebApp) và giữ trọn 100% nghiệp vụ v2.6 — Lý do: đồng bộ định hướng Lộ trình B — Ảnh hưởng: toàn bộ lộ trình.
- `ARCHITECTURE.md` v2.6 → v3.0 — viết lại toàn diện kiến trúc Monorepo `server/` (Express 5 Modular API Server) + `client/` (React/Vite/TS Offline SPA + `design-system/`) + IIS Same-Origin đa-WebApp + hướng dẫn 4 bước cắm thêm WebApp mới — Lý do: thiết kế nền tảng API Server & UI Kit dùng chung — Ảnh hưởng: Phase 2A–8.
- `DATA-SCHEMA.md` v2.6 → v3.0 — mục 0, 2, 3, 4: phân nhóm rõ 7 bảng Core Platform vs 17 bảng ITAM, bổ sung `appCode` trên `AuditLogs` & `SystemSettings`, quy ước tách Schema cho WebApp tương lai — Lý do: sẵn sàng đa-WebApp từ Day 1 mà không làm rối `dbo` — Ảnh hưởng: T1.2, T1.6, T1.14.
- `API-CONTRACTS.md` v2.6 → v3.0 — chuẩn hóa toàn bộ giao ước REST `/api/v1/core/*` & `/api/v1/itam/*`, Envelope JSON chuẩn, luồng SPA CSRF (`/core/auth/csrf`, `/core/auth/me`), OpenAPI 3.1 và hướng dẫn mở rộng API cho WebApp mới — Lý do: chuyển sang API Server độc lập — Ảnh hưởng: Phase 2A–7.
- `UI-DESIGN.md` v2.6 → v3.0 — thiết kế lại hoàn chỉnh **Hệ thống UI/UX Y tế BVĐKKV Long Khánh (`design-system/`)** dựa trên ảnh mẫu WebApp Báo cáo bệnh viện của chủ dự án (`#00548F`, `#005A9C`, `#0B8A5C`, `#F4F7FA`, `<HospitalShell>`, `<FilterCard>`, `<DataTable>` empty state căn giữa, wireframe đầy đủ cho ITAM & hướng dẫn tái sử dụng đa-WebApp) — Lý do: đồng bộ nhận diện bệnh viện cho dự án hiện tại và tương lai — Ảnh hưởng: Phase 2B–7.
- `PROJECT-RULES.md` v2.9 → v3.0 — cập nhật mục 1, 2, 4, 5, 6, 7, 8, 12, 13, 14 cho stack `server/` + `client/` React/TypeScript/Vite (giữ nguyên 100% Hiến pháp Chống Suy Đoán Mục 0, 10 điều cấm, SOP 0/A/B/C/D & Bộ Prompt Mẫu gọi skill v3.0) — Lý do: khớp chuẩn kỹ thuật Lộ trình B — Ảnh hưởng: mọi Task.
- `IMPLEMENTATION-PLAN.md` v4.2 → v5.0 — đồng bộ toàn bộ 11 chặng (`Phase 0 → 8`, tag `pre-v3.0`, nhánh `feature/v3.0`, Phase 2A dựng `server/`, Phase 2B dựng `client/` + BVĐKKV UI Kit, Phase 3–8 hoàn thiện & Cutover) — Lý do: lộ trình thi công chi tiết cho Lộ trình B — Ảnh hưởng: toàn bộ triển khai.
- `AGENTS.md` & `.agents/skills/*` — nâng cấp `AGENTS.md`, `qltb-task-execution` (nâng cấp `self-audit.mjs` quét thêm CDN/Google Fonts, `dangerouslySetInnerHTML`, `localStorage` token, tách biệt `design-system/` vs `features/`), `qltb-mssql-sp-migration`, `qltb-express5-api`, `qltb-bugfix-refinement`, và thay `qltb-offline-ui-verify` bằng `qltb-react-ui-verify`.
- `AS-IS-BASELINE.md` v1.0 → v1.1 — mục 4 (Gap List G1, G7, G8, G10, G14, G16, G17): cập nhật phương án giải quyết khớp Lộ trình B v3.0 (`pre-v3.0`, `server/` `/api/v1/*`, `client/` React/Vite offline) — Lý do: bảo đảm đồng bộ 100% không còn mâu thuẫn giữa Baseline và tài liệu thiết kế v3.0 — Ảnh hưởng: Phase 0–8.
- `CHANGELOG.md` — thêm mục `[3.0.0-plan]` này.

---

## [2.9.0-plan] — 2026-11-20 (Khởi tạo `AGENTS.md`, Bộ 5 Workspace Skills tại `.agents/skills/`, Script `self-audit.mjs` & Cập nhật Bộ Prompt Mẫu Mục 14)

> **Trạng thái:** chỉ thêm file cấu hình AI (`AGENTS.md`, `.agents/skills/*`) và cập nhật tài liệu (`docs/PROJECT-RULES.md`, `CHANGELOG.md`); **chưa thay đổi** DB Production hay source code ứng dụng.

### Added
- `AGENTS.md` (Workspace Rule luôn tự động nạp ở mọi phiên chat mới, ~4 KB < giới hạn 24 KB): khóa cứng Quy tắc Chống Suy Đoán 4 Lớp, cấm đụng DB Production, kỷ luật 2 Nhịp & `🔒 GATE`, ràng buộc kỹ thuật lõi và bảng ánh xạ 5 Workspace Skills.
- Bộ 5 Workspace Skills trong `.agents/skills/`:
  - `qltb-task-execution` (kèm script kiểm tra tự động `scripts/self-audit.mjs` quét bí mật/IP thật, link CDN ngoài, inline `onclick=`, nạp trùng Bootstrap/jQuery ở view con, thiếu đuôi `.js` ESM).
  - `qltb-mssql-sp-migration` (chuẩn SQL Server 2019 compat `140`, guard `_DEV`, migration idempotent bất biến, khuôn đầu SP, TVP, `THROW`, `rowVersion`, test `ROLLBACK`).
  - `qltb-express5-api` (chuẩn ES Modules, Express 5 `req.validated`/`/*splat`, layering, route REST+legacy G1, `zod`, RBAC, CSRF, `auditLogService`, LibreOffice queue, CSV an toàn).
  - `qltb-offline-ui-verify` (chuẩn 2 Nhịp `SOP-C`, 100% `public/vendor/`, `AppCore`, Select2 `dropdownParent`, ẩn nút 3 vai trò, kiểm thử trình duyệt & chụp screenshot).
  - `qltb-bugfix-refinement` (truy vết dọc 4 lớp `SOP-A` + tinh chỉnh bảo toàn phần đã `PASS` `SOP-D`).

### Docs (nhật ký chỉnh sửa tài liệu theo `PROJECT-RULES.md` mục 9)
- `PROJECT-RULES.md` v2.8 → v2.9 — mục 14: cập nhật toàn bộ 5 nhóm Prompt Mẫu (1A, 1B, 2, 3, 4, 5) để gọi đích danh `AGENTS.md`, 5 Workspace Skills và script `self-audit.mjs` — Lý do: đồng bộ bộ prompt với cấu hình tự động mới và rút gọn thao tác giao việc — Ảnh hưởng: mọi phiên làm việc tiếp theo.
- `CHANGELOG.md` — thêm mục `[2.9.0-plan]` này.

---

## [2.8.0-plan] — 2026-11-20 (Bổ sung Quy trình AI Agent Thực thi Kế hoạch `SOP-0`, Mô hình 2 Nhịp cho Tính năng/UI-UX, `SOP-D` Chỉnh sửa Chưa Đúng Ý & Bộ Prompt Mẫu Chuẩn Mục 14)

> **Trạng thái:** chỉ cập nhật **tài liệu quy chuẩn** (`docs/PROJECT-RULES.md`, `docs/IMPLEMENTATION-PLAN.md`, `CHANGELOG.md`); **chưa thay đổi** DB Production hay source code ứng dụng.

### Decisions (bổ sung)
30. **Chuẩn hóa Luồng Thực thi AI Agent & Bộ Prompt Mẫu (`PROJECT-RULES.md` mục 11 & 14):** Quy định chu trình 6 bước `SOP-0` cho từng Task/Phase trong `IMPLEMENTATION-PLAN.md` (dừng bắt buộc tại `🔒 GATE`), áp dụng mô hình **2 Nhịp có Cổng Duyệt** cho mọi yêu cầu thêm chức năng (`SOP-B`) hoặc thiết kế/đổi UI-UX (`SOP-C`) (*Nhịp 1 chỉ đọc 4 lớp + đề xuất đặc tả/wireframe → Dừng chờ duyệt → Nhịp 2 mới code*), bổ sung `SOP-D` khoanh vùng chỉnh sửa khi kết quả chưa đúng ý (không đập đi làm lại phần đã `PASS`), và cung cấp sẵn **Bộ Prompt Mẫu Copy-Paste (Mục 14)** để chủ dự án điều phối AI chính xác trong mọi phiên làm việc.

### Docs (nhật ký chỉnh sửa tài liệu theo `PROJECT-RULES.md` mục 9)
- `PROJECT-RULES.md` v2.7 → v2.8 — thêm mục lục nhanh, mở rộng mục 11 (thêm sơ đồ Mermaid luồng AI Agent, `11.0 SOP-0` thực thi Task/Phase, chuẩn hóa 2 Nhịp cho `11.2 SOP-B` & `11.3 SOP-C`, thêm `11.4 SOP-D` chỉnh sửa kết quả chưa đúng ý) và **thêm mục 14** (5 nhóm Prompt Mẫu Copy-Paste: 1 Task, 1 Phase + Gate, Thêm chức năng & UI/UX 2 nhịp, Sửa lỗi, Chỉnh sửa chưa đúng ý, Duyệt Gate mở bước tiếp) — Lý do: giúp AI Agent bám sát từng bước quy trình và giúp chủ dự án giao việc nhanh, nhất quán không bị sai lệch quy chuẩn — Ảnh hưởng: toàn bộ quá trình thi công & bảo trì về sau.
- `IMPLEMENTATION-PLAN.md` v4.1 → v4.2 — mục 0: cập nhật liên kết sang `PROJECT-RULES.md` v2.8 (`SOP-0` Mục 11.0 và Bộ Prompt Mẫu Mục 14) — Lý do: đồng bộ tài liệu kế hoạch với bộ quy tắc v2.8 — Ảnh hưởng: toàn bộ lộ trình thực thi.
- `CHANGELOG.md` — thêm mục `[2.8.0-plan]` này.

---

## [2.7.0-plan] — 2026-11-20 (Bổ sung Hiến pháp Chống Suy Đoán 4 Lớp, Bộ SOP Sửa lỗi / Thêm chức năng / UI-UX & Chuẩn Bảo trì - Nâng cấp trong `PROJECT-RULES.md`)

> **Trạng thái:** chỉ cập nhật **tài liệu quy chuẩn** (`docs/PROJECT-RULES.md`, `docs/IMPLEMENTATION-PLAN.md`, `CHANGELOG.md`); **chưa thay đổi** DB Production hay source code ứng dụng.

### Decisions (bổ sung)
29. **Hiến pháp Chống Suy Đoán & Kiểm tra 4 Lớp bắt buộc (`PROJECT-RULES.md` mục 0, 6, 11, 12, 13):** Mọi AI Agent và lập trình viên **tuyệt đối không được suy đoán** tên bảng/cột/SP/tham số/route/key JSON/DOM ID hay luồng nghiệp vụ; trước mọi thao tác sửa lỗi, thêm chức năng hoặc đổi UI/UX phải kiểm tra trực tiếp đủ **4 lớp** (*Tài liệu → Mã nguồn chuỗi dọc + Blast Radius → DB/SP thật → UI/DOM hiện hữu*), dừng hỏi khi phát hiện mâu thuẫn, áp dụng đúng quy trình SOP (SOP-A Bug-fix, SOP-B Spec-first Feature/Upgrade, SOP-C UI/UX), tuân thủ chuẩn bảo trì sạch mã/tương thích ngược (*Expand → Migrate → Verify → Contract*) và tự kiểm đủ 12 mục Cổng Tự Kiểm tra trước khi báo hoàn thành.

### Docs (nhật ký chỉnh sửa tài liệu theo `PROJECT-RULES.md` mục 9)
- `PROJECT-RULES.md` v2.6 → v2.7 — **thêm mục 0, 11, 12, 13** và mở rộng mục 5, 6, 8, 9: bổ sung quy tắc Zero-Assumption & Kiểm tra 4 Lớp bắt buộc, Cổng Dừng Hỏi (Stop-and-Ask), danh sách 10 hành vi bị CẤM tuyệt đối với AI, 3 bộ SOP (Sửa lỗi / Thêm-Nâng cấp chức năng / Thay đổi UI-UX), Bản đồ đặt tên module 1-1, chuẩn Clean Code/DRY, chiến lược nâng cấp tương thích ngược (Expand-Migrate-Verify-Contract), quản trị cấu hình/dependencies và Cổng Tự Kiểm tra 12 mục trước bàn giao — Lý do: bảo đảm dự án dễ bảo trì, nâng cấp lâu dài và ngăn tuyệt đối tình trạng AI tự suy đoán không đối chiếu tài liệu/code/DB/UI — Ảnh hưởng: toàn bộ các Task Phase 0–8 và mọi phiên bảo trì/nâng cấp sau này.
- `IMPLEMENTATION-PLAN.md` v4.0 → v4.1 — mục 0: bổ sung liên kết bắt buộc tới `PROJECT-RULES.md` v2.7 (Mục 0, 6, 11, 12, 13) trước khi thực thi bất kỳ Task nào — Lý do: đồng bộ quy trình thi công với bộ quy tắc v2.7 — Ảnh hưởng: toàn bộ lộ trình thực thi.
- `CHANGELOG.md` — thêm mục `[2.7.0-plan]` này.

---

## [2.6.0-plan] — 2026-11-20 (Đối chiếu 100% Code + DB thật, Chốt mọi Câu hỏi Mở, Bổ sung 5 Tính năng ITAM Bệnh viện & Quy chuẩn Báo cáo Nghiệm thu)

> **Trạng thái:** chỉ cập nhật **tài liệu thiết kế & tạo 2 script SQL baseline chỉ đọc**; **chưa thay đổi** DB Production hay source code ứng dụng. Toàn bộ 8 file docs + 2 script baseline đã hoàn thiện 100% (0 ô `CHƯA XÁC MINH`, 0 câu hỏi mở), sẵn sàng triển khai ngay khi chủ dự án yêu cầu.

### Decisions (quyết định chốt chính thức phiên 2026-11-20)
24. **Phạm vi `viewer` (Chốt câu hỏi mở #1 `PRD 4.6`):** `viewer` xem toàn bộ dữ liệu toàn bệnh viện (không giới hạn theo Khoa/Phòng).
25. **Chuẩn Route G1 (Sửa Quyết định 13 v2.4 theo code thật):** Xác minh code thật cho thấy cả 6 route danh mục/thiết bị/linh kiện **đã có song song cả REST và legacy** (và `hardwareTypes.js`, `hardwares.js` đã gọi REST). Chốt: **giữ song song cả 2 bộ route trên backend** để tương thích ngược tuyệt đối; khi chuẩn hóa giao diện JS (Phase 4–5) thì chuyển toàn bộ Frontend gọi về **1 chuẩn REST sạch (`PUT /:id`, `PATCH /:id/toggle`, `DELETE /:id`)**.
26. **Lộ trình HTTP → HTTPS trên IIS (Chốt câu hỏi mở #3 `PRD 4.6` / `T2.8`):** Giai đoạn đầu chạy **HTTP nội bộ trong mạng LAN (`COOKIE_SECURE=false`)** — rủi ro được ghi nhận và chấp nhận trong LAN nội bộ; sau khi hoàn thiện toàn bộ dự án sẽ triển khai **chứng chỉ CA nội bộ trên IIS** và bật `COOKIE_SECURE=true`.
27. **Bổ sung 5 tính năng ITAM Bệnh viện thực dụng (tham khảo Snipe-IT / GLPI):**
    - `dbo.SystemSettings`: Admin tự cấu hình tên người ký mặc định biểu mẫu sửa chữa (`Giám đốc`, `TP.TC-KT`, `TP.HCQT-TCCB`, `Đại diện CNTT`), mã Phòng CNTT (`PCNTT` thay hardcode `deptId = 295`), ngưỡng cảnh báo bảo hành (`30` ngày) và ngưỡng bơm mực (`3` lần/Drum, `5` lần/Hộp mực — **chốt câu hỏi mở #5 `PRD 4.6`**).
    - **Quản lý Hạn bảo hành (`warrantyDate`):** Làm sạch `2.153` dòng rác `HardwareUnits.warrantyDate = '1900-01-01'` → `NULL`, thêm `Devices.warrantyDate`, hiển thị badge Còn/Sắp hết/Hết bảo hành trên Thiết bị, Hồ sơ 360° & Sửa chữa.
    - **Nhân bản 1-Click (`Clone`) + Nhập hàng loạt từ Excel/CSV (`Dry-run Preview + Commit`):** Phục vụ nhập nhanh 50–100 máy in hoặc lô máy tính đồng bộ.
    - **Luân chuyển 1 bước (`Khoa A → Khoa B`) + In Biên bản Bàn giao / Thu hồi (DOCX → PDF):** Dùng chung hàng đợi LibreOffice tại `docxReportService.js`.
    - **In Tem dán Tài sản kèm Mã QR 100% Offline (`public/vendor/qrcode/`):** Trỏ tới `/devices?profileId=<id>` tự mở Hồ sơ 360° khi quét bằng điện thoại trong LAN.
28. **Quy chuẩn Báo cáo Nghiệm thu Bắt buộc ở mọi Task & Giai đoạn nhỏ (`PROJECT-RULES` mục 10, `IMPLEMENTATION-PLAN` v4.0):** Mọi Task và mọi Phase Gate (`PHASE-<N>-REPORT.md`) đều phải có bằng chứng định lượng: danh sách file/diff, script & output kiểm thử nguyên văn, và **ảnh chụp màn hình (Screenshot)** giao diện/phân quyền/DevTools/PDF.

### Added
- Tạo 2 script SQL **chỉ đọc** phục vụ Phase 0 Baseline:
  - `scripts/baseline/export-schema.sql`
  - `scripts/baseline/preflight-checks.sql`
- Hoàn tất khảo sát thực tế DB (SQL Server 2019 RTM 15.0.2000.5, compat `140`) & source code thật: phát hiện `4.277` phiên `Sessions` rác hết hạn, `2.153/2.154` dòng `HardwareUnits.warrantyDate = '1900-01-01'`, `2.154/2.154` `code = serialNumber`, `0` dòng `Repairs`, `0` trùng bàn giao active, `0` SP `QUOTED_IDENTIFIER OFF`, và phân loại rõ `7` SP `sp_DeviceHardwareUnits_*` đang dùng vs `5` SP chết + `10` SP backup + `6` SP cũ.

### Fixed (sửa mâu thuẫn & điểm khuyết trong bộ docs v2.5)
- Sửa mâu thuẫn `G1` về route REST/legacy và `G3` về 5 SP chết vs 7 SP đang dùng của `sp_DeviceHardwareUnits_*`.
- Bổ sung cách hiển thị nhiều linh kiện trên mẫu in PDF (`STRING_AGG` trong `sp_Repairs_GetPrintDataById`).
- Bổ sung thuật toán **diff** cho `sp_DeviceHardwareUnits_UpdateAssigned` để bảo toàn `attachedDate` của linh kiện không thay đổi.
- Chốt toàn bộ 6 câu hỏi mở ở `PRD.md` mục 4.6 (còn `0` câu hỏi mở).

### Docs (nhật ký chỉnh sửa tài liệu theo `PROJECT-RULES.md` mục 9)
- `AS-IS-BASELINE.md` v0.2 → v1.0 — mục 1–5: điền 100% số liệu thật từ SQL Server 2019 và source code thật (0 ô `CHƯA XÁC MINH`), thêm G18 (`warrantyDate 1900-01-01`) & G19 (`SystemSettings`), chốt toàn bộ G1–G19 — Lý do: hoàn thiện baseline thật trước khi code — Ảnh hưởng: Phase 0–8.
- `PRD.md` v2.5 → v2.6 — mục 1–4: chốt 6/6 câu hỏi mở, thêm FR-SET-01 (`SystemSettings`), FR-DEV-04 (Clone/Bulk Import CSV), FR-DEV-05 (In tem QR offline), FR-ASG-02/03 (Luân chuyển 1 bước + Biên bản Bàn giao PDF), Bảo hành, NFR-09 (báo cáo nghiệm thu kèm hình ảnh & script) — Lý do: hoàn thiện nghiệp vụ ITAM bệnh viện theo quyết định chủ dự án — Ảnh hưởng: T1.2, T1.3, T1.12, T3.3, T5.x, T6.2–T6.3, T7.x.
- `ARCHITECTURE.md` v2.4 → v2.6 — mục 1–4: thêm `public/vendor/qrcode/`, luồng Bulk Import CSV, Luân chuyển + Biên bản PDF dùng chung LibreOffice Queue, `SystemSettings`, lộ trình HTTP LAN → HTTPS CA nội bộ, thư mục `docs/acceptance/` — Lý do: đồng bộ kiến trúc với PRD v2.6 — Ảnh hưởng: T2.5–T2.7, T5.x, T6.2.
- `DATA-SCHEMA.md` v2.5 → v2.6 — mục 0–4: thêm bảng `dbo.SystemSettings` (8 khóa seed), cột `Devices.warrantyDate`, làm sạch `2.153` dòng `1900-01-01`, thuật toán diff `UpdateAssigned`, `sp_DeviceAssignments_Transfer`, `sp_DeviceAssignments_GetPrintDataById`, `STRING_AGG` nhiều linh kiện cho `sp_Repairs_GetPrintDataById`, bỏ hardcode `deptId = 295` — Lý do: đồng bộ DB thật & tính năng mới — Ảnh hưởng: Phase 1, 3, 5, 6, 7.
- `API-CONTRACTS.md` v2.5 → v2.6 — mục 1.3, 2.1–2.8: sửa quy ước route G1 theo code thật (backend giữ song song REST + legacy, frontend chuẩn hóa REST), thêm API `/settings`, `/devices/import/*`, `/assignments/:id/transfer`, `/assignments/:id/reports/{handover,revoke}/pdf` — Lý do: đồng bộ code thật & PRD v2.6 — Ảnh hưởng: Phase 3–7.
- `PROJECT-RULES.md` v2.2 → v2.6 — mục 2, 3, 4, 5, **thêm mục 10**: quy tắc `SystemSettings`, G1 route song song, và Quy chuẩn Báo cáo Nghiệm thu bắt buộc (kèm ảnh chụp + script + output) cho mọi Task & Phase — Lý do: chuẩn hóa kiểm soát chất lượng thi công — Ảnh hưởng: mọi Task.
- `UI-DESIGN.md` v2.5 → v2.6 — mục 2–4: thêm wireframe `/settings`, Modal Import CSV Dry-run, Xem trước In Tem QR, nút Clone/Luân chuyển/Biên bản PDF và Badge Bảo hành — Lý do: đủ thiết kế UI cho 5 tính năng mới — Ảnh hưởng: T3.3, T5.2–T5.3, T6.2–T6.3.
- `IMPLEMENTATION-PLAN.md` v3.2 → v4.0 — viết lại phân rã chi tiết 11 chặng (`Phase 0, 1A, 1B, 2A, 2B, 3, 4, 5, 6, 7, 8`) với cổng `🔒 GATE` và tiêu chí bằng chứng nghiệm thu (hình ảnh, script, output) cho từng Task & từng Giai đoạn — Lý do: đáp ứng yêu cầu chia nhỏ & nghiệm thu nghiêm ngặt của chủ dự án — Ảnh hưởng: toàn bộ lộ trình thực thi.
- `CHANGELOG.md` — thêm mục `[2.6.0-plan]` này.

---

## [2.5.0-plan] — 2026-11-18 (Rà soát & hoàn thiện `PRD.md` và `UI-DESIGN.md` để trọn bộ docs)

> **Trạng thái:** chỉ thay đổi **tài liệu**; chưa có thay đổi nào lên code hay DB. Bộ docs v2.x đã đủ 9 file để giao AI Agent thực thi từ Phase 0. *(Người sửa: Claude, phiên 2026-11-18, theo yêu cầu của chủ dự án.)*

### Decisions (bổ sung)
19. **KPI Dashboard thống nhất:** `totalDevices` = `in_use + in_stock + under_repair` (**không** gồm Tạm ngưng); thêm `inactiveDevices` riêng.
20. **Cảnh báo bơm mực = đếm từ nhật ký** *(từ v2.6 ngưỡng 3 lần/Drum và 5 lần/Hộp mực cấu hình được qua `SystemSettings`)*.
21. **`viewer` thấy toàn bộ dữ liệu** *(đã chốt chính thức ở v2.6)*.
22. **Màn hình hiện có giữ bố cục**; UI-DESIGN thiết kế màn hình mới/nâng cấp và quy tắc chung.
23. **Nút không đủ quyền ẩn hẳn**; server kiểm tra quyền độc lập.

---

## [2.4.0-plan] — 2026-11-18 (Đối chiếu bộ docs v2.3 với `git ls-files` & `project_context.md`)

### Decisions (bổ sung)
13. *(Đã cập nhật tại Quyết định 25 v2.6 sau khi xác minh trực tiếp code `routes/*.js`.)*
14. **Tương thích ngược bắt buộc ở Phase 1–2:** SP hiện hữu giữ tên, tham số, cột và thứ tự recordset.
15. **Sửa tại chỗ các helper đã có** (`apiResponse`, `asyncHandler`, `errorHandler`, `pagination`, `sessionStore`, `cleanupTempReports`, `docxReportService`).
16. **Không dùng `ON DELETE CASCADE`**; xóa con tường minh trong SP.
17. **Báo cáo sửa chữa dùng cột thật** `actualRepairHours` (fallback `expectedRepairHours`) và `estimatedCost`.
18. **7 SP `sp_DeviceHardwareUnits_*` đang dùng** không xóa *(từ v2.6 tách rõ 7 SP đang dùng vs 5 SP chết tham chiếu bảng không tồn tại)*.

---

## [2.3.0-plan] — 2026-11-18 (Rà soát schema, bảo mật, sổ cái tồn kho mực & quy trình migration)

### Decisions
1. **Bỏ cache RAM của session (`get`)**, giữ Touch Throttling 5 phút; PM2 chạy **fork, 1 tiến trình**.
2. **Trạng thái thiết bị suy ra** từ view `vw_DeviceCurrentStatus` (`inactive` > `under_repair` > `in_use` > `in_stock`).
3. **Một phiếu sửa chữa có nhiều linh kiện** qua `RepairHardwareUnits`.
4. **Lịch sử gắn linh kiện:** gắn = `INSERT`, gỡ = `isInactive = 1` + `detachedDate`, Filtered Unique Index `WHERE isInactive = 0`.
5. **Quick Config khi Sửa chỉ bổ sung**, không tự gỡ/xóa; nhận `hardwareItems: [{ hardwareId, qty }]`.
6. **Tồn kho mực có sổ cái `PrinterStockMovements`**; cho phép âm; hủy mềm kèm lý do; `receiptCode` duy nhất; bộ đếm tính lại từ nhật ký.
7. **Migration** bằng `db/sql/migrations/Vnnn__*.sql` (`SchemaVersions` + SHA-256) và `db/sql/procedures/*.sql` (`CREATE OR ALTER`).
8. **Tham số danh sách dùng TVP** (`tt_IdList`, `tt_HardwareItem`, `tt_SupplyQty`).
9. **Chống ghi đè đồng thời** bằng `rowVersion` (`50010` → `409 CONCURRENT_MODIFICATION`).
10. **Xuất CSV phía server** (BOM UTF-8 + chống formula injection); in giới hạn 5.000 dòng.
11. **Đăng nhập:** thông báo thất bại chung, khóa tạm 15 phút sau 5 lần sai, rate limit theo IP thật, bắt buộc đổi mật khẩu lần đầu.
12. **Máy in nhận diện bằng `DeviceTypes.isPrinter`**, không hard-code `deviceTypeId = 1`.

---

## [2.2.0-plan] — 2026-11-17 (Tối ưu LAN 200 CCU, Báo cáo Đa chiều & Phiếu nhập Mực đơn giản)
- Nội bộ hóa thư viện Frontend về `public/vendor/`, tối ưu `MSSQLStore` & SQL Pool, gỡ `maxConcurrentRequests="1"` ở `web.config`, hàng đợi LibreOffice PDF, tích hợp Báo cáo Đa chiều 4 Tab trên Dashboard và thiết kế Phiếu nhập kho vật tư mực đơn giản (`PrinterStockReceipts`).

---

## [2.1.0-plan] — 2026-11-17 (Rút gọn Quy trình Linh kiện 1-Bước & Thiết kế Module Máy in - Bơm mực)
- Thiết kế `1-Step Quick Hardware Config`, bỏ bắt buộc `serialNumber`, gom cụm Tab Linh kiện và thiết kế Module `🖨️ Máy in & Bơm mực` (`/printer-ink`).

---

## [2.0.0-plan] — 2026-11-17 (Khởi tạo Bộ Tài liệu Chuẩn hóa Dự án)
- Khởi tạo bộ 6 tài liệu kiến trúc/đặc tả chuẩn trong `docs/` và `IMPLEMENTATION-PLAN.md`.

---

## [1.2.0] — 2026-05-25 (Module Báo cáo Sửa chữa DOCX → PDF & Dọn file tạm)
- Bổ sung bảng `RepairReportDetails`, 5 Stored Procedure, luồng xuất 2 mẫu PDF qua `docxtemplater` + LibreOffice Headless và `utils/cleanupTempReports.js`.

---

## [1.1.0] — 2026-05-15 (Chuẩn hóa Bước 1 Nền tảng Phân trang & API Response)
- Thêm `utils/apiResponse.js`, `utils/pagination.js`, `utils/asyncHandler.js`, `middleware/errorHandler.js`, `public/js/common/pagination.js`.
