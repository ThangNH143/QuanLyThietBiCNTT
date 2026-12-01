# Báo cáo Nghiệm thu Phase 7 (`T7.1–T7.3`) — Module Máy in, Kho Vật tư Mực, Phiếu nhập kho & Báo cáo Tab 4 Dashboard

> **Dự án:** Hệ thống Quản lý Thiết bị CNTT (`QuanLyThietBiCNTT` v3.0 — Nền tảng WebApp Nội bộ BVĐKKV Long Khánh)  
> **Giai đoạn:** Phase 7 (`T7.1`, `T7.2`, `T7.3`) — theo `docs/IMPLEMENTATION-PLAN.md`  
> **Nhánh Git:** `feature/v3.0`  
> **Môi trường kiểm thử:** `QuanLyThietBiCNTT_DEV` (SQL Server 2019 compat `140`) · **0 thao tác lên Production `QuanLyThietBiCNTT`**  
> **Ngày hoàn tất:** 2026-12-01  
> **Trạng thái:** ✅ **ĐẠT 100% — DỪNG TẠI `🔒 GATE 7` CHỜ CHỦ DỰ ÁN PHÊ DUYỆT**

---

## 1. Tóm tắt Phạm vi đã Triển khai

1. **`T7.1` — Migration Seed Vật tư & Bộ 18 Stored Procedures Máy in/Mực:**
   - `db/sql/migrations/V008__seed_printer_supplies.sql`: nạp idempotent 10 vật tư chuẩn bệnh viện (`MUC-12A`, `MUC-85A`, `MUC-BR2385`, `HOP-12A`, `HOP-325`, `HOP-TN2385`, `DRUM-12A`, `DRUM-DR2385`, `SAYS-2900`, `RU-KEO-GIAY`) với tồn đầu kỳ `stockQuantity = 0`.
   - `db/sql/procedures/08_printer_ink.sql`: 18 Stored Procedures chuẩn SQL Server 2019 compat `140` (`SET ANSI_NULLS ON`, `SET QUOTED_IDENTIFIER ON`, `SET NOCOUNT ON`, `SET XACT_ABORT ON`, TVP `dbo.tt_SupplyQty`, `THROW 50001/50004/50009`):
     - Nhận diện máy in 100% qua `DeviceTypes.isPrinter = 1` (không hardcode `deviceTypeId`).
     - Phiếu nhập kho có `receiptCode` duy nhất khi `isCanceled = 0` (`Filtered Unique Index` + kiểm tra tường minh `50009`).
     - Mọi biến động tồn kho cộng/trừ tương đối (`stockQuantity = stockQuantity + @delta`, cho phép tồn âm `< 0`) và ghi sổ cái bất biến `dbo.PrinterStockMovements` (`stockBefore`, `qtyChange`, `stockAfter`).
     - Hủy mềm phiếu nhập kho và hủy mềm nhật ký dịch vụ bắt buộc `cancelReason`, tự động hoàn tồn qua sổ cái (`cancel_receipt` / `cancel_service`) và gọi `dbo.sp_PrinterProfiles_RecalculateCounters` tính lại bộ đếm Drum/Hộp mực theo ngưỡng đọc động từ `dbo.SystemSettings` (`printer_drum_warn_threshold`, `printer_cartridge_warn_threshold`).
   - `db/tests/08_printer_ink.test.sql`: 4 khối kiểm thử SQL cô lập trong `BEGIN TRANSACTION ... ROLLBACK`.
2. **`T7.2` — Backend REST API `/api/v1/itam/printer-ink/*` & Báo cáo Tab 4 Dashboard:**
   - `server/src/modules/itam/printer-ink/printerInk.{validators,service,controller,routes}.js`: trọn bộ 15 endpoint quản lý máy in, hồ sơ máy in, kho vật tư (chặn sửa trực tiếp `stockQuantity`), sổ cái biến động, phiếu nhập kho, nhật ký bơm mực/dịch vụ (có `pageCounter`) và thống kê theo Khoa/Phòng.
   - Gắn bảo vệ `Idempotency-Key` chống bấm đúp cho `POST /api/v1/itam/printer-ink/receipts` và `POST /api/v1/itam/printer-ink/logs` (thiếu trả `400`, trùng khóa cùng payload replay kết quả cũ không tạo bản ghi mới, trùng khóa khác payload trả `409`).
   - Siết chặt phân quyền RBAC: chỉ `admin` được gọi `PATCH /api/v1/itam/printer-ink/receipts/:id/cancel` (`technician` và `viewer` bị chặn `403 FORBIDDEN`).
   - Bổ sung API Báo cáo Tab 4: `GET /api/v1/itam/dashboard/reports/printer-ink` & `GET /api/v1/itam/dashboard/reports/printer-ink/export` (CSV UTF-8 BOM `,` & `;`, chống CSV Formula Injection).
   - Cập nhật đồng bộ đặc tả `server/docs/openapi.yaml` (`3.0.0-phase7`) và viết kiểm thử tích hợp `server/tests/itam/printerInk.test.js`.
3. **`T7.3` — Giao diện 4 Tabs `/printer-ink` & Kích hoạt Tab 4 Dashboard (`/reports/printer-ink`):**
   - `client/src/features/printer-ink/*`:
     - **Tab 1 (`PrintersTab.tsx`):** Danh sách máy in (`isPrinter = 1`), bộ đếm Drum/Hộp mực kèm `<StatusBadge group="ink">`, thao tác 1-Click `Bơm mực` (`QuickServiceModal.tsx` có `pageCounter` & banner cảnh báo đỏ khi xuất kho làm tồn âm) và `Hồ sơ` (`PrinterProfileModal.tsx`).
     - **Tab 2 (`ServiceLogsTab.tsx`):** Nhật ký dịch vụ máy in đa bộ lọc & Hủy mềm bắt buộc nhập lý do (`<ConfirmDialog requireReason>`).
     - **Tab 3 (`SuppliesTab.tsx`):** Kho vật tư mực tự đẩy vật tư tồn âm lên đầu, **tô đỏ nổi bật tồn âm (`< 0`)**, Modal thêm/sửa vật tư (`SupplyModal.tsx`) và Modal Sổ cái biến động (`MovementsModal.tsx`).
     - **Tab 4 (`ReceiptsTab.tsx`):** Phiếu nhập kho theo `receiptCode` duy nhất, Modal lập/xem chi tiết (`ReceiptModal.tsx` tự sinh `Idempotency-Key`), nút `Hủy phiếu` chỉ hiển thị với `admin` qua `<RequireRole allowedRoles={['admin']}>`.
   - `client/src/features/dashboard/PrinterInkReportTab.tsx` & `DashboardPage.tsx`: kích hoạt Tab 4 `4. BC Máy in & Mực` gồm 4 thẻ KPI, bảng tổng hợp theo Khoa/Phòng & theo Vật tư (tô đỏ tồn âm), bảng chi tiết phân trang, Xuất CSV (`,` & `;`) và In A4 (`<PrintHeader>`).

---

## 2. Danh sách File Thay đổi (Diff Inventory)

### File Tạo mới (20 files)
- **Database (`T7.1`):**
  - `db/sql/migrations/V008__seed_printer_supplies.sql`
  - `db/sql/procedures/08_printer_ink.sql`
  - `db/tests/08_printer_ink.test.sql`
- **Backend (`T7.2`):**
  - `server/src/modules/itam/printer-ink/printerInk.validators.js`
  - `server/src/modules/itam/printer-ink/printerInk.service.js`
  - `server/src/modules/itam/printer-ink/printerInk.controller.js`
  - `server/src/modules/itam/printer-ink/printerInk.routes.js`
  - `server/tests/itam/printerInk.test.js`
- **Frontend (`T7.3`):**
  - `client/src/features/printer-ink/api.ts`
  - `client/src/features/printer-ink/PrinterInkPage.tsx`
  - `client/src/features/printer-ink/PrintersTab.tsx`
  - `client/src/features/printer-ink/ServiceLogsTab.tsx`
  - `client/src/features/printer-ink/SuppliesTab.tsx`
  - `client/src/features/printer-ink/ReceiptsTab.tsx`
  - `client/src/features/printer-ink/components/PrinterProfileModal.tsx`
  - `client/src/features/printer-ink/components/QuickServiceModal.tsx`
  - `client/src/features/printer-ink/components/SupplyModal.tsx`
  - `client/src/features/printer-ink/components/MovementsModal.tsx`
  - `client/src/features/printer-ink/components/ReceiptModal.tsx`
  - `client/src/features/dashboard/PrinterInkReportTab.tsx`

### File Chỉnh sửa (11 files)
- `server/src/modules/itam/index.js`
- `server/src/modules/itam/dashboard/dashboard.validators.js`
- `server/src/modules/itam/dashboard/dashboard.service.js`
- `server/src/modules/itam/dashboard/dashboard.controller.js`
- `server/src/modules/itam/dashboard/dashboard.routes.js`
- `client/src/features/dashboard/api.ts`
- `client/src/features/dashboard/DashboardPage.tsx`
- `client/src/app/router.tsx`
- `server/docs/openapi.yaml`
- `docs/AS-IS-BASELINE.md`
- `CHANGELOG.md`

---

## 3. Bằng chứng Kiểm thử Nguyên văn (Verbatim Outputs)

### 3.1 Migration Runner `scripts/migrate.js` (2 lần liên tiếp — Idempotent trên DEV)
```text
--- RUN 1 ---
Applied V008__seed_printer_supplies.sql (SHA-256 recorded in dbo.SchemaVersions)
Executed db/sql/procedures/08_printer_ink.sql (38 batches)
Migrations applied: 1, skipped: 7, procedure files executed: 6

--- RUN 2 (Idempotency Check) ---
Migrations applied: 0, skipped: 8, procedure files executed: 6
```

### 3.2 Kiểm thử SQL `db/tests/08_printer_ink.test.sql` (4/4 khối `ROLLBACK PASS`)
```text
[SQL-TEST] Executing 08_printer_ink.test.sql (4 batches) on "QuanLyThietBiCNTT_DEV"...
[PASS] Block 1: Full Printer & Ink Lifecycle (Seed, Receipts, Ledger, Negative Stock, Soft-Cancel, Counter Recalc, Reports)
[PASS] Block 2: Non-printer profile rejected with THROW 50009
[PASS] Block 3: Duplicate active receiptCode rejected with THROW 50009
[PASS] Block 4: Empty cancelReason rejected with THROW 50001
[SQL-TEST] PASS: 08_printer_ink.test.sql
```

### 3.3 Bộ Kiểm thử Backend `npm --workspace=server test` (48/48 PASS, `fail 0`)
```text
> @qltb/server@3.0.0 test
> node --test --test-concurrency=1 "tests/**/*.test.js"

✔ T7.2 - Printer-Ink API (RBAC, Idempotency-Key, Admin-only Receipt Cancel, Negative Stock, Counter Recalc & Dashboard Tab 4 Report) (653.659ms)
...
ℹ tests 48
ℹ suites 0
ℹ pass 48
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 41784.9354
```

### 3.4 Client Typecheck, Production Build & Vitest (`11/11 PASS`)
```text
> @qltb/client@3.0.0 typecheck
> tsc --noEmit

> @qltb/client@3.0.0 build
> tsc --noEmit && vite build
✓ 1773 modules transformed.
dist/index.html                                             0.72 kB │ gzip:   0.47 kB
dist/assets/index-BU9MsnKn.css                             52.11 kB │ gzip:   9.64 kB
dist/assets/index-BSvQ-l8p.js                             757.11 kB │ gzip: 196.39 kB
✓ built in 6.22s

> @qltb/client@3.0.0 test
> vitest run
 ✓ src/shared/__tests__/shared.test.ts (11 tests) 39ms
 Test Files  1 passed (1)
      Tests  11 passed (11)
```

### 3.5 Cổng Tự Kiểm tra `self-audit.mjs --all` (`0 findings`)
```text
QLTB v3.0 Self-Audit checked 311 file(s). Findings: 0
  [PASS] All automated checks passed (0 secrets/IPs, 0 external CDNs/Google Fonts, 0 dangerouslySetInnerHTML, 0 auth tokens in storage, 0 design-system coupling, 0 missing ESM .js extensions).
```

### 3.6 Kiểm thử Trình duyệt Trực tiếp 3 Vai trò, CSV UTF-8 BOM & Đối chiếu 24 Bảng (`NFR-06`)
```text
[DB] Captured BEFORE rowCounts for 24 tables (PrinterSupplies=10, SchemaVersions=8).
[Server] Listening at http://127.0.0.1:56193/QuanLyThietBiCNTT
[CSV] Verified /reports/printer-ink/export?delimiter=comma -> HTTP 200, UTF-8 BOM OK (1065 bytes)
[CSV] Verified /reports/printer-ink/export?delimiter=semicolon -> HTTP 200, UTF-8 BOM OK (1065 bytes)
[Screenshot] Saved 01-printer-ink-tab1-printers-admin.png (147854 bytes)
[Screenshot] Saved 02-printer-ink-quick-service-modal.png (246963 bytes)
[Screenshot] Saved 03-printer-ink-tab2-logs-admin.png (189073 bytes)
[Screenshot] Saved 04-printer-ink-tab3-supplies-negative-stock.png (264243 bytes)
[Screenshot] Saved 05-printer-ink-tab4-receipts-admin.png (148697 bytes)
[Screenshot] Saved 06-dashboard-tab4-printer-ink-report.png (223260 bytes)
[RBAC] Technician Tab 4 verified: {"hasCreateReceiptBtn":true,"hasCancelReceiptBtn":false,"hasDetailBtn":true,"hasAdminMenu":false}
[Screenshot] Saved 07-printer-ink-receipts-technician-role.png (141132 bytes)
[RBAC] Viewer Tab 1 verified: {"foundRow":true,"hasRefillBtn":false,"hasProfileBtn":false,"hasAdminMenu":false}
[Screenshot] Saved 08-printer-ink-printers-viewer-role.png (139989 bytes)
[RBAC] Viewer Tab 3 verified: {"hasLedgerBtn":true,"hasAddSupplyBtn":false,"hasEditBtn":false}
[Screenshot] Saved 09-printer-ink-supplies-viewer-role.png (249006 bytes)
[RBAC] Viewer Dashboard Tab 4 verified: {"hasKpiGrid":true,"hasCsvSemicolon":true,"hasAdminMenu":false}
[Screenshot] Saved 10-dashboard-tab4-report-viewer-role.png (217039 bytes)
[Audit] Console errors: 0 | Page exceptions: 0 | External CDN requests: 0

=== 24-TABLE ROWCOUNTS (NFR-06) ===
Accounts                     | before=    1 | after=    1 | MATCH
AuditLogs                    | before=    0 | after=    0 | MATCH
Departments                  | before=   41 | after=   41 | MATCH
DeviceAssignments            | before=  415 | after=  415 | MATCH
Devices                      | before=  410 | after=  410 | MATCH
Devices_HardwareUnits        | before= 2123 | after= 2123 | MATCH
DeviceTypes                  | before=    6 | after=    6 | MATCH
Hardwares                    | before=  121 | after=  121 | MATCH
HardwareTypes                | before=    8 | after=    8 | MATCH
HardwareUnits                | before= 2154 | after= 2154 | MATCH
PrinterProfiles              | before=    0 | after=    0 | MATCH
PrinterServiceLogItems       | before=    0 | after=    0 | MATCH
PrinterServiceLogs           | before=    0 | after=    0 | MATCH
PrinterStockMovements        | before=    0 | after=    0 | MATCH
PrinterStockReceiptItems     | before=    0 | after=    0 | MATCH
PrinterStockReceipts         | before=    0 | after=    0 | MATCH
PrinterSupplies              | before=   10 | after=   10 | MATCH
RepairHardwareUnits          | before=    0 | after=    0 | MATCH
RepairReportDetails          | before=    0 | after=    0 | MATCH
Repairs                      | before=    0 | after=    0 | MATCH
SchemaVersions               | before=    8 | after=    8 | MATCH
Sessions                     | before=    0 | after=    0 | MATCH
SystemSettings               | before=    8 | after=    8 | MATCH
Users                        | before=   11 | after=   11 | MATCH
TOTAL_TABLES=24 MISMATCH=false
```

---

## 4. Minh chứng Ảnh chụp Giao diện 3 Vai trò (`1440×900`, 0 CDN, 0 lỗi Console)

### 4.1 Vai trò Quản trị viên (`admin`) — 4 Tabs `/printer-ink`, Modal Bơm mực 1-Click & Tab 4 Dashboard
1. **Tab 1 — Danh sách Máy in & Bộ đếm Drum/Hộp mực (cảnh báo `Drum: 3/3`, `Tồn: -2`, nút `Bơm mực` & `Hồ sơ`):**
   ![Tab 1 Máy in - Admin](images/phase-7/01-printer-ink-tab1-printers-admin.png)
2. **Modal Bơm mực 1-Click (`pageCounter = 17550`, tự chọn mực mặc định & banner đỏ cảnh báo tồn âm):**
   ![Modal Bơm mực 1-Click](images/phase-7/02-printer-ink-quick-service-modal.png)
3. **Tab 2 — Nhật ký Dịch vụ Máy in & Hủy mềm:**
   ![Tab 2 Nhật ký Dịch vụ - Admin](images/phase-7/03-printer-ink-tab2-logs-admin.png)
4. **Tab 3 — Kho Vật tư Mực (10 vật tư chuẩn `V008`, tô đỏ nổi bật `-2 Chai` + badge `Tồn âm` & nút `Sổ cái`):**
   ![Tab 3 Kho Vật tư tồn âm - Admin](images/phase-7/04-printer-ink-tab3-supplies-negative-stock.png)
5. **Tab 4 — Phiếu nhập kho theo `receiptCode` duy nhất (Admin có cả `Lập phiếu nhập kho`, `Chi tiết` & `Hủy phiếu`):**
   ![Tab 4 Phiếu nhập kho - Admin](images/phase-7/05-printer-ink-tab4-receipts-admin.png)
6. **Dashboard Tab 4 (`/reports/printer-ink`) — 4 thẻ KPI, Tổng hợp Khoa/Phòng & Vật tư (tô đỏ `-2 (Tồn âm)`), Xuất CSV (`,` & `;`) & In A4:**
   ![Dashboard Tab 4 Báo cáo Máy in & Mực - Admin](images/phase-7/06-dashboard-tab4-printer-ink-report.png)

### 4.2 Kiểm chứng Phân quyền Vai trò Kỹ thuật viên (`technician`) & Tra cứu (`viewer`)
7. **`technician` trên Tab 4 Phiếu nhập kho:** CÓ `+ Lập phiếu nhập kho` & `Chi tiết`, **ẨN hoàn toàn nút `Hủy phiếu`** (API cũng chặn `403`) và **ẨN nhóm menu `Quản trị`**:
   ![Tab 4 Phiếu nhập kho - Technician](images/phase-7/07-printer-ink-receipts-technician-role.png)
8. **`viewer` trên Tab 1 Danh sách Máy in:** Chỉ đọc (hiện badge `Kiểm tra Drum`), **ẨN nút `Bơm mực` & `Hồ sơ`** và **ẨN menu `Quản trị`**:
   ![Tab 1 Máy in - Viewer](images/phase-7/08-printer-ink-printers-viewer-role.png)
9. **`viewer` trên Tab 3 Kho Vật tư Mực:** Chỉ thấy nút `Sổ cái`, **ẨN `Thêm vật tư mực`, `Sửa`, `Tạm ngưng`**:
   ![Tab 3 Kho Vật tư - Viewer](images/phase-7/09-printer-ink-supplies-viewer-role.png)
10. **`viewer` trên Dashboard Tab 4 (`/reports/printer-ink`):** Xem đầy đủ báo cáo đa chiều, Xuất CSV & In A4, **ẨN menu `Quản trị`**:
    ![Dashboard Tab 4 - Viewer](images/phase-7/10-dashboard-tab4-report-viewer-role.png)

---

## 5. Bảng Đánh giá PASS/FAIL (Phase 7 & 12 Mục Tự Kiểm tra)

| # | Hạng mục Nghiệm thu | Kết quả | Ghi chú / Bằng chứng |
|---|---|---|---|
| 1 | `T7.1` Migration `V008__seed_printer_supplies.sql` idempotent (10 vật tư chuẩn) | **PASS** | `migrate.js` chạy 2 lần (`applied=1` → `applied=0`), `PrinterSupplies=10`, `SchemaVersions=8` |
| 2 | `T7.1` 18 SP `08_printer_ink.sql` (`isPrinter=1`, sổ cái tồn âm, hủy mềm hoàn kho & tính lại bộ đếm) | **PASS** | `08_printer_ink.test.sql`: 4/4 khối `ROLLBACK PASS` |
| 3 | `T7.2` Backend `/api/v1/itam/printer-ink/*` + `Idempotency-Key` + Hủy phiếu nhập chỉ `admin` (`403`) | **PASS** | `server/tests/itam/printerInk.test.js` & toàn bộ `48/48` Backend tests PASS |
| 4 | `T7.2` API Báo cáo Tab 4 (`/reports/printer-ink` & `/export` CSV UTF-8 BOM `,`/`;`) | **PASS** | Đã kiểm chứng HTTP `200`, byte BOM `0xEF 0xBB 0xBF` ở cả 2 delimiter |
| 5 | `T7.3` Giao diện 4 Tabs `/printer-ink` + Tab 4 Dashboard (`/reports/printer-ink`) | **PASS** | `tsc --noEmit` (0 lỗi), `vite build` (1773 modules), `11/11` Vitest PASS |
| 6 | Phân quyền UI & API 3 vai trò (`admin` / `technician` / `viewer`) | **PASS** | Đã xác minh trực tiếp qua Chrome CDP & ảnh `01..10` |
| 7 | 100% Offline LAN, 0 lỗi Console, 0 CDN ngoài, chuẩn BVĐKKV Long Khánh | **PASS** | `Console errors: 0`, `Page exceptions: 0`, `External CDN requests: 0` |
| 8 | Cổng Tự Kiểm tra `self-audit.mjs --all` (0 secrets/IPs, 0 coupling, 0 thiếu `.js`) | **PASS** | `311 file(s). Findings: 0` |
| 9 | An toàn dữ liệu (`NFR-06`, 0 thao tác lên Production `QuanLyThietBiCNTT`) | **PASS** | `TOTAL_TABLES=24 MISMATCH=false` trên `QuanLyThietBiCNTT_DEV` |
| 10 | Đồng bộ tài liệu sống (`openapi.yaml`, `AS-IS-BASELINE.md`, `CHANGELOG.md`) | **PASS** | Đã cập nhật `3.0.0-phase7` và `v1.11` |

---

## 🔒 GATE 7 — Cổng Duyệt Chuyển sang Phase 8 (Production Cutover & Go-Live)

- [x] Toàn bộ Task `T7.1`, `T7.2`, `T7.3` đạt `PASS` 100% kèm bằng chứng chạy thật trên `QuanLyThietBiCNTT_DEV`.
- [x] Đã đính kèm đầy đủ 10 ảnh chụp 4 Tabs `/printer-ink`, Modal Bơm mực 1-Click và Tab 4 Dashboard ở đủ 3 vai trò.
- [ ] **Chờ Chủ dự án kiểm tra & phê duyệt `🔒 GATE 7`** trước khi chuyển sang **Phase 8** (hoặc thực hiện `git commit` theo chỉ đạo của Chủ dự án).
