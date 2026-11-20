# PROMPTS-PLAYBOOK.md — Sổ tay Prompt Copy-Paste & Chọn Model cho Từng Phase / Từng Task (`QuanLyThietBiCNTT` v3.0)

> **Dự án:** Hệ thống Quản lý Thiết bị CNTT (`QuanLyThietBiCNTT`) — Khung Nền tảng WebApp BVĐKKV Long Khánh  
> **Phiên bản:** 1.0 (Đồng bộ 100% với `docs/IMPLEMENTATION-PLAN.md` v5.3 & `[3.0.3-plan]`)  
> **Cập nhật lần cuối:** 2026-11-20  
> **Cách sử dụng nhanh:** Mở file này ở khung soạn thảo bên trái, mở **Đoạn Chat Mới** ở khung bên phải → **Chọn đúng Model khuyến nghị** → Bấm nút **Copy** ở góc phải hộp `text` của Phase (hoặc Task lẻ) tương ứng và dán vào chat.  
> *(Lưu ý: File `AGENTS.md` ở gốc dự án và 5 Skills trong `.agents/skills/` sẽ tự động nạp 100% ở mọi đoạn chat mới).*

---

## Mục lục Nhanh
- [Phần 1 — Prompt Copy-Paste theo TỪNG PHASE (11 Chặng `Phase 0 → Phase 8`)](#phần-1--prompt-copy-paste-theo-từng-phase-11-chặng-phase-0--phase-8)
- [Phần 2 — Prompt Copy-Paste theo TỪNG TASK LẺ (`T0.1 → T8.3`)](#phần-2--prompt-copy-paste-theo-từng-task-lẻ-t01--t83)
- [Phần 3 — Prompt Duyệt Gate, Tinh chỉnh (`SOP-D`), Sửa lỗi (`SOP-A`) & Nâng cấp (`SOP-B/C`)](#phần-3--prompt-duyệt-gate-tinh-chỉnh-sop-d-sửa-lỗi-sop-a--nâng-cấp-sop-bc)

---

## Phần 1 — Prompt Copy-Paste theo TỪNG PHASE (11 Chặng `Phase 0 → Phase 8`)

> **Khi nào dùng Phần 1:** Khi bạn muốn mở **1 đoạn chat mới cho mỗi Phase**, để AI tự làm tuần tự các Task trong Phase đó, xuất báo cáo `docs/acceptance/PHASE-<N>-REPORT.md` và dừng lại tại `🔒 GATE <N>` chờ bạn duyệt.  
> *(Mẹo: Nếu giữa Phase đoạn chat dài, bạn có thể gõ `/compact` để nén gọn ngữ cảnh rồi nhắn AI làm tiếp Task kế trong Phase).*

---

### 🟢 CHẶNG 1/11: `PHASE 0` — Môi trường DEV, Baseline & Migration Runner (`T0.1 → T0.3`)
- **Model chọn:** **`Gemini 4 Hydrogen (Medium)`** *(hoặc `Gemini 4 Neon (Medium)`)*
- **Lệnh `/`:** Không cần

```text
Áp dụng skill qltb-task-execution (kết hợp qltb-mssql-sp-migration) và tuân thủ tuyệt đối @AGENTS.md + @docs/PROJECT-RULES.md, hãy triển khai trọn Giai đoạn: Phase 0 (T0.1, T0.2, T0.3) trong @docs/IMPLEMENTATION-PLAN.md.

Quy tắc bắt buộc cho Phase 0:
1. Kiểm tra đủ 4 lớp (@docs/ARCHITECTURE.md mục 3.4, 4, 5, 5.1; @docs/DATA-SCHEMA.md mục 2.1 #6; @docs/AS-IS-BASELINE.md; @scripts/baseline/export-schema.sql; @scripts/baseline/preflight-checks.sql) trước khi thực hiện.
2. Tuyệt đối KHÔNG chạy bất kỳ lệnh DDL/DML nào lên DB Production (QuanLyThietBiCNTT).
3. Với T0.1: Hãy kiểm tra PATH git, hướng dẫn tôi các lệnh SQL & Git chính xác (đổi mật khẩu SQL login cũ, backup QuanLyThietBiCNTT -> restore ra QuanLyThietBiCNTT_DEV, tạo 2 login qltb_migrator & qltb_app, commit tài liệu v3.0, tạo tag pre-v3.0 và nhánh feature/v3.0). Nếu DB QuanLyThietBiCNTT_DEV chưa có thì DỪNG chờ tôi chạy xong T0.1 rồi mới làm tiếp T0.2 và T0.3.
4. Với T0.2: Chạy chỉ đọc xuất baseline từ QuanLyThietBiCNTT_DEV vào db/sql/baseline/ và đối chiếu khớp 100% @docs/AS-IS-BASELINE.md.
5. Với T0.3: Cập nhật package.json gốc với npm workspaces (["server", "client"]), tạo .env.example đủ 22 biến (0 bí mật thật), và viết scripts/migrate.js (tự động bootstrap bảng dbo.SchemaVersions trước khi chạy V*.sql theo SHA-256 trong transaction; chạy procedures/*.sql tách theo GO; khóa cứng chỉ cho phép DB kết thúc bằng _DEV trừ khi có --prod --backup-confirmed). Test đủ 3 kịch bản (chạy _DEV thành công, từ chối non-_DEV, báo lỗi sai checksum).
6. Chạy node .agents/skills/qltb-task-execution/scripts/self-audit.mjs --all (đạt 0 findings), lập báo cáo docs/acceptance/PHASE-0-REPORT.md, cập nhật CHANGELOG.md và DỪNG BẮT BUỘC TẠI 🔒 GATE 0 chờ tôi duyệt.
```

---

### 🟢 CHẶNG 2/11: `PHASE 1A` — Database Migrations `V001 → V007` & `seed-admin.js` (`T1.1 → T1.6/T1.7`)
- **Model chọn:** **`Gemini 4 Neon (High)`** *(hoặc `Gemini 4 Argon (Medium)`)*
- **Lệnh `/`:** `/goal`

```text
/goal Áp dụng skill qltb-task-execution và qltb-mssql-sp-migration, tuân thủ @AGENTS.md + @docs/PROJECT-RULES.md và đối chiếu @docs/acceptance/PHASE-0-REPORT.md, hãy triển khai trọn Giai đoạn: Phase 1A (T1.1 đến T1.6 & T1.7) trong @docs/IMPLEMENTATION-PLAN.md trên DB QuanLyThietBiCNTT_DEV.

Quy tắc bắt buộc cho Phase 1A:
1. Đọc kỹ @docs/DATA-SCHEMA.md (mục 0, 1, 2.1..2.5, 3) và @docs/AS-IS-BASELINE.md — dùng đúng 100% khối CREATE TABLE, kiểu dữ liệu, độ dài cột, DEFAULT, CHECK constraint và Filtered Unique Index đã chốt. Tuyệt đối KHÔNG suy đoán và KHÔNG dùng ON DELETE CASCADE.
2. Thực hiện tuần tự từng Task trên QuanLyThietBiCNTT_DEV (cấm đụng Production, cấm sửa file Vnnn đã ghi SchemaVersions):
   - T1.1 (V001): SchemaVersions (idempotent), 3 Table Types (tt_IdList, tt_HardwareItem, tt_SupplyQty) & dọn 4.277 dòng Sessions hết hạn.
   - T1.2 (V002): Tạo Accounts, AuditLogs (có appCode DEFAULT 'itam'), SystemSettings (có appCode DEFAULT 'global' + seed idempotent 8 khóa mặc định); viết server/src/shared/passwordHash.js (crypto.scrypt + timingSafeEqual), scripts/seed-admin.js (mustChangePassword = 1, in mật khẩu tạm 1 lần) và server/tests/shared/passwordHash.test.js.
   - T1.3 (V003): Thêm DeviceTypes.isPrinter (1 cho 'IN'), Devices.warrantyDate & rowVersion; trên HardwareUnits làm sạch 2.153 dòng warrantyDate = '1900-01-01' -> NULL, nới code lên VARCHAR(60), tra động DROP UQ cũ trên serialNumber -> đổi sang VARCHAR(100) NULL -> tạo UX_HardwareUnits_SerialNumber_NotNull.
   - T1.4 (V004): Thêm attachedDate, detachedDate vào Devices_HardwareUnits + UX_Devices_HardwareUnits_ActiveUnit; tạo bảng RepairHardwareUnits.
   - T1.5 (V005): Thêm rowVersion và UX_DeviceAssignments_ActiveDevice cho DeviceAssignments; thêm rowVersion, CK_Repairs_Status ('opened','in-progress','completed','canceled') và FK_Repairs_Users cho Repairs.
   - T1.6 & T1.7 (V006 & V007): Tạo 7 bảng Máy in/Mực (PrinterSupplies, PrinterStockReceipts, PrinterStockReceiptItems, PrinterStockMovements, PrinterProfiles, PrinterServiceLogs, PrinterServiceLogItems) và toàn bộ Non-Clustered Indexes (gồm AuditLogs(appCode, createdAt DESC)).
3. Sau mỗi migration chạy node scripts/migrate.js 2 lần liên tiếp (lần 2 skip 100%) và chạy test SQL ROLLBACK chứng minh ràng buộc hoạt động đúng.
4. Cuối Phase 1A: đối chiếu rowCounts 12 bảng gốc (0 mất dữ liệu, warrantyDate '1900-01-01' giảm từ 2.153 -> 0, đủ 24 bảng), chứng minh app EJS cũ pre-v3.0 vẫn chạy bình thường trên DB DEV, chạy self-audit.mjs (0 findings), xuất docs/acceptance/PHASE-1A-REPORT.md, cập nhật CHANGELOG.md và DỪNG BẮT BUỘC TẠI 🔒 GATE 1A.
```

---

### 🟢 CHẶNG 3/11: `PHASE 1B` — Chuẩn hóa Toàn bộ Stored Procedures & Test SQL (`T1.8 → T1.14`)
- **Model chọn:** **`Gemini 4 Argon (High)`** *(hoặc `Gemini 4 Neon (XHigh)`)*
- **Lệnh `/`:** `/boost` *(Gợi ý: Nếu muốn chia 2 lượt cho nhẹ ngữ cảnh thì xem Phần 2 bên dưới: Lượt 1 chạy `T1.8–T1.11`, Lượt 2 chạy `T1.12–T1.14`)*

```text
/boost Áp dụng skill qltb-task-execution và qltb-mssql-sp-migration, tuân thủ @AGENTS.md + @docs/PROJECT-RULES.md và đối chiếu @docs/acceptance/PHASE-1A-REPORT.md, hãy triển khai trọn Giai đoạn: Phase 1B (T1.8 đến T1.14) trong @docs/IMPLEMENTATION-PLAN.md trên DB QuanLyThietBiCNTT_DEV.

Quy tắc bắt buộc cho Phase 1B:
1. Kiểm tra đủ 4 lớp: đọc kỹ @docs/DATA-SCHEMA.md (mục 0, 2.5, 4, 4.1, 4.2), @docs/AS-IS-BASELINE.md (mục 3.2), toàn bộ file SP gốc trong db/sql/baseline/ và các file services/*.js hiện hữu trước khi viết/sửa bất kỳ SP nào.
2. Mọi SP bắt buộc có SET ANSI_NULLS ON; SET QUOTED_IDENTIFIER ON; ở đầu và SET NOCOUNT ON; SET XACT_ABORT ON; trong thân; dùng CREATE OR ALTER; mã lỗi THROW 50001/50004/50009/50010; không dùng Dynamic SQL.
3. Bảo toàn tương thích ngược 100% với app EJS cũ (pre-v3.0): giữ nguyên tên SP hiện hữu, tham số mới đặt ở cuối có mặc định (= NULL / = 0), cột mới đặt cuối SELECT, @pRowVersion IS NULL thì bỏ qua kiểm tra rowVersion, và tuân thủ đúng bảng thứ tự recordsets[] tại @docs/DATA-SCHEMA.md mục 4.1.
4. Thực hiện tuần tự và viết kèm test SQL ROLLBACK (db/tests/02..06_*.test.sql) cho từng nhóm:
   - T1.8 (02_sp_master_data.sql): Departments (thêm @pCodeSearch), DeviceTypes (isPrinter), HardwareTypes, Hardwares, Users (sp_Users_GetPaged/GetDropdown/Create/Update/ToggleStatus — tự sinh Id có UPDLOCK/HOLDLOCK khi @pId IS NULL, lọc theo SystemSettings.it_department_code); mọi SP _Delete kiểm tra khóa ngoại trực tiếp bằng IF EXISTS (...) THROW 50009 (thay thế hoàn toàn sp_CheckRecordReference).
   - T1.9 (03_sp_devices_units.sql phần 1): View vw_DeviceCurrentStatus (4 trạng thái + warrantyStatus theo SystemSettings.warranty_expiring_days), sp_Devices_GetPaged, sp_Devices_GetProfile360 (5 recordsets), sửa sp_Devices_Delete kiểm tra đủ bảng cũ + bảng mới (Devices_HardwareUnits, DeviceAssignments, Repairs, PrinterProfiles, PrinterServiceLogs).
   - T1.10 (03_sp_devices_units.sql phần 2): sp_Devices_SaveWithQuickConfig (@pWarrantyDate, TVP tt_HardwareItem, chỉ bổ sung không tự gỡ, sinh mã UPDLOCK/HOLDLOCK, kiểm rowVersion) — test đủ 7 kịch bản.
   - T1.11 (03_sp_devices_units.sql phần 3): HardwareUnits (VARCHAR(60), tự sinh code, serialNumber NULL, warrantyDate), sp_DeviceHardwareUnits_UpdateAssigned (thuật toán diff bảo toàn attachedDate), _Detach (soft-detach chặn 50009 khi đang sửa mở).
   - T1.12 (04_sp_assignments.sql): Create/Update/Revoke/Transfer (1 Transaction đóng cũ + mở mới) + sp_DeviceAssignments_GetPrintDataById (STRING_AGG + người ký từ SystemSettings khớp bộ thẻ {{placeholder}} mục 4.2).
   - T1.13 (05_sp_repairs_print.sql): Create/Update (TVP tt_IdList -> RepairHardwareUnits, rowVersion, tham số cuối @pDetachAndDeactivateUnits BIT = 0 tự tháo linh kiện hỏng khỏi máy & đặt HardwareUnits.isInactive = 1 trong 1 Transaction khi completed), Delete (xóa con tường minh, chỉ opened), GetPrintDataById (OUTER APPLY theo brokenDate + STRING_AGG), GetSurveyUsers (theo it_department_code).
   - T1.14 (06_sp_auth_audit_dash.sql): sp_Auth_*, sp_Accounts_*, sp_SystemSettings_GetAll/Upsert (@pAppCode), sp_AuditLogs_Create/GetPaged/Purge (@pAppCode), sp_Dashboard_GetSummary, sp_Reports_DeviceUsage, sp_Reports_RepairSummary.
5. Cuối Phase 1B: chạy node scripts/migrate.js nạp sạch toàn bộ SP, chạy 100% db/tests/02..06_*.test.sql PASS, kiểm tra 0 SP có QUOTED_IDENTIFIER OFF, chạy thử app EJS cũ pre-v3.0 chứng minh NFR-08 không lỗi, chạy self-audit.mjs (0 findings), xuất docs/acceptance/PHASE-1B-REPORT.md, cập nhật CHANGELOG.md và DỪNG BẮT BUỘC TẠI 🔒 GATE 1B.
```

---

### 🟢 CHẶNG 4/11: `PHASE 2A` — Nền tảng Backend `server/` Express 5 Modular API Core (`T2.1 → T2.5`)
- **Model chọn:** **`Gemini 4 Argon (High)`** *(hoặc `Gemini 4 Neon (High)`)*
- **Lệnh `/`:** `/plan`

```text
/plan Áp dụng skill qltb-task-execution và qltb-express5-api, tuân thủ @AGENTS.md + @docs/PROJECT-RULES.md và đối chiếu @docs/acceptance/PHASE-1B-REPORT.md, hãy triển khai trọn Giai đoạn: Phase 2A (T2.1 đến T2.5) trong @docs/IMPLEMENTATION-PLAN.md.

Quy tắc bắt buộc cho Phase 2A:
1. Đọc kỹ @docs/ARCHITECTURE.md (mục 2, 3.3, 3.4, 5, 5.1), @docs/API-CONTRACTS.md (mục 1, 2.1), @docs/DATA-SCHEMA.md (mục 4.1) và @docs/PROJECT-RULES.md (mục 1, 2, 4, 7). Chỉ cài các gói trong bảng Approved Dependencies (@docs/ARCHITECTURE.md mục 3.4) qua npm workspaces.
2. Mọi import nội bộ trong server/ bắt buộc có đuôi .js; không gán đè req.query/req.params trong Express 5 (đặt dữ liệu zod vào req.validated); wildcard viết /*splat.
3. Thực hiện tuần tự T2.1 -> T2.5 kèm unit/integration tests (node --test):
   - T2.1: server/package.json, server/src/config/{env.js,db.js,cors.js} (env.js fail-fast nếu thiếu biến bắt buộc và hỗ trợ fallback APP_BASE_PATH ?? App_Base_Path; db.js pool min 5 max 50; test login qltb_app gọi được SP nhưng bị từ chối SELECT trực tiếp bảng).
   - T2.2: server/src/shared/sessionStore.js & server/src/config/session.js (Touch Throttling 5 phút, bỏ CREATE TABLE runtime, không cache RAM để khóa tài khoản có hiệu lực tức thì, cookie bv_lk.sid HttpOnly).
   - T2.3: server/src/shared/{apiResponse,AppError,asyncHandler,pagination,csv}.js (pagination.js có extractPagedRecordsets xử lý cả 2 chiều recordset theo DATA-SCHEMA 4.1; csv.js xuất UTF-8 BOM mặc định dấu , và hỗ trợ ?delimiter=semicolon + chống formula injection) & server/src/middleware/{validate,errorHandler}.js (ẩn 100% stack khi lỗi 500, map SQL 50001/50004/50009/50010 & 2627/2601).
   - T2.4: server/src/middleware/{authMiddleware,csrfMiddleware,rateLimiter}.js (Auth Strategy Adapter + enforcePasswordChange) & server/src/modules/core/audit-logs/auditLog.service.js (hỗ trợ appCode, tự lọc bỏ password/hash/token, lỗi ghi audit không làm gãy luồng chính).
   - T2.5: server/src/{app.js,server.js} (đúng thứ tự middleware Mục 7, BasePath Stripper Linh hoạt Kép, Graceful Shutdown 15s đóng HTTP server & pool.close()), GET /api/v1/healthz, khung server/docs/openapi.yaml, cập nhật web.config (bỏ iisnode & maxConcurrentRequests=1) và ecosystem.config.cjs (0 mật khẩu).
4. Chạy toàn bộ node --test server/tests/** PASS, chạy node .agents/skills/qltb-task-execution/scripts/self-audit.mjs --all (0 findings), xuất docs/acceptance/PHASE-2A-REPORT.md, cập nhật CHANGELOG.md và DỪNG BẮT BUỘC TẠI 🔒 GATE 2A.
```

---

### 🟢 CHẶNG 5/11: `PHASE 2B` — Nền tảng Frontend `client/` React + Vite + TS & BVĐKKV Long Khánh UI Kit (`T2.6 → T2.9`)
- **Model chọn:** **`Gemini 4 Argon (High)`** *(hoặc `Gemini 4 Hydrogen (High)`)*
- **Lệnh `/`:** `/plan` *(Đính kèm thêm ảnh mẫu WebApp Báo cáo BVĐKKV Long Khánh vào khung chat nếu có)*

```text
/plan Áp dụng skill qltb-task-execution và qltb-react-ui-verify, tuân thủ @AGENTS.md + @docs/PROJECT-RULES.md và đối chiếu @docs/acceptance/PHASE-2A-REPORT.md, hãy triển khai trọn Giai đoạn: Phase 2B (T2.6, T2.7, T2.8, T2.9) trong @docs/IMPLEMENTATION-PLAN.md.

Quy tắc bắt buộc cho Phase 2B:
1. Đọc kỹ @docs/UI-DESIGN.md (mục 1, 2, 3), @docs/ARCHITECTURE.md (mục 3.1..3.4, 5) và @docs/API-CONTRACTS.md (mục 1.2..1.4).
2. 100% Offline LAN (0 CDN & 0 Google Fonts ngoài Internet): đóng gói toàn bộ font tiếng Việt WOFF2 (@fontsource), lucide-react, qrcode, Tailwind CSS vào client/dist/assets/. Cấm dùng dangerouslySetInnerHTML và cấm lưu auth/CSRF token vào localStorage/sessionStorage.
3. Thư mục client/src/design-system/ phải độc lập 100% (tuyệt đối KHÔNG import từ client/src/features/) và tuân thủ đúng bộ màu nhận diện BVĐKKV Long Khánh (#00548F Sidebar, #005A9C Header bảng & gạch dọc tiêu đề, #0B8A5C Nút hành động chính, #DC2626 Nút nguy hiểm/đăng xuất, #F4F7FA Nền canvas).
4. Thực hiện tuần tự T2.6 -> T2.9:
   - T2.6: Khởi tạo client/package.json (theo Approved Dependencies), client/vite.config.ts (base: VITE_BASE_PATH, proxy Linh hoạt Kép '/QuanLyThietBiCNTT/api' & '/api' -> http://localhost:3000), tsconfig.json (strict: true), index.html (0 CDN), main.tsx (nạp font WOFF2 + tokens.css + bắt vite:preloadError tự reload chống trắng trang), tokens.css.
   - T2.7: Xây dựng <HospitalShell> (layout/HospitalShell.tsx, Sidebar.tsx có thu gọn 68px & Drawer di động, Topbar.tsx) và đủ 15 component dùng chung trong design-system/components/ (PageHeader, FilterCard, DataTable với sticky header/column & empty/loading state luôn căn giữa viewport, Pagination, Modal, Drawer, ConfirmDialog, StatusBadge, SearchableSelect, DateInput, Toast, RequireRole, PrintHeader, QrLabelPreview, AppErrorBoundary). Tạo trang Showcase UI Kit kèm thanh Dev Role Switcher (admin / technician / viewer).
   - T2.8: Xây dựng client/src/shared/{apiClient.ts,authContext.tsx,formatters.ts,qrLabel.ts,types.ts} kèm unit tests vitest (tự ghép BASE_URL, gắn X-CSRF-Token trong RAM, xử lý 401 kèm ?next= cho QR di động, 403 PASSWORD_CHANGE_REQUIRED, 409 CONCURRENT_MODIFICATION).
   - T2.9: Viết và chạy scripts/loadtest/baseline.js đo tải nền 50/100/200 kết nối đồng thời trên DEV, ghi mốc p50/p95/RPS.
5. Chạy npm run typecheck, npm run build, unit tests vitest, self-audit.mjs (0 findings), mở trình duyệt chụp đủ bộ ảnh nghiệm thu trên Desktop >= 1366px (khung HospitalShell, Sidebar thu gọn, bảng nhiều cột có empty state căn giữa viewport, 3 chế độ vai trò qua Dev Role Switcher, DevTools Console 0 lỗi & Network 0 CDN) lưu vào docs/acceptance/images/phase-2b/, xuất docs/acceptance/PHASE-2B-REPORT.md, cập nhật CHANGELOG.md và DỪNG BẮT BUỘC TẠI 🔒 GATE 2B.
```

---

### 🟢 CHẶNG 6/11: `PHASE 3` — SSO Auth, Quản trị Core & Trang chủ Dashboard Báo cáo (`T3.1 → T3.3`)
- **Model chọn:** **`Gemini 4 Neon (High)`** *(hoặc `Gemini 4 Hydrogen (High)`)*
- **Lệnh `/`:** `/goal`

```text
/goal Áp dụng skill qltb-task-execution, qltb-express5-api và qltb-react-ui-verify, tuân thủ @AGENTS.md + @docs/PROJECT-RULES.md và đối chiếu @docs/acceptance/PHASE-2B-REPORT.md, hãy triển khai trọn Giai đoạn: Phase 3 (T3.1, T3.2, T3.3) trong @docs/IMPLEMENTATION-PLAN.md.

Quy tắc bắt buộc cho Phase 3:
1. Kiểm tra đủ 4 lớp: đọc @docs/PRD.md (mục 3.1, 3.2), @docs/API-CONTRACTS.md (mục 2.1, 2.2, 3.1), @docs/UI-DESIGN.md (mục 4.1, 4.2, 4.4) và thân các SP trong db/sql/procedures/06_sp_auth_audit_dash.sql trước khi code.
2. Thực hiện tuần tự T3.1 -> T3.3:
   - T3.1 (SSO Auth): server/src/modules/core/auth/* (/api/v1/core/auth/{csrf,me,login,logout,change-password}), client/src/features/auth/{LoginPage.tsx,ChangePasswordModal.tsx} và server/tests/core/auth.test.js. Hỗ trợ điều hướng ?next= sau khi đăng nhập, thông báo sai chung, khóa tạm 15 phút sau 5 lần sai, session.regenerate(), Modal ép đổi mật khẩu lần đầu (mustChangePassword = 1) khóa cứng không có nút đóng.
   - T3.2 (Quản trị Core — chỉ admin): server/src/modules/core/{accounts,settings,audit-logs}/*, client/src/features/admin/{AccountsPage,SettingsPage,AuditLogsPage}.tsx và tests API. Mật khẩu tạm khi tạo/reset chỉ hiện 1 lần; lưu SystemSettings xóa cache ngay; lọc AuditLogs theo appCode/tài khoản/hành động/thời gian; ẩn hoàn toàn nhóm menu ⚙️ Quản trị ở technician và viewer.
   - T3.3 (Dashboard 5 thẻ KPI & Báo cáo Đa chiều Tab 1–3): server/src/modules/itam/dashboard/* và client/src/features/dashboard/* (Trang chủ 5 thẻ KPI trên hàng đầu: Tổng TB hoạt động kèm phụ đề Tạm ngưng, Đang sử dụng, Trong kho, Đang sửa chữa, Sắp hết bảo hành + 2 màn hình Báo cáo Sử dụng Thiết bị & Báo cáo Sửa chữa theo đúng bố cục mẫu WebApp Báo cáo BVĐKKV Long Khánh + Xem trước In A4 ngang <PrintHeader> + Xuất Excel CSV UTF-8 BOM hỗ trợ cả dấu , và ?delimiter=semicolon).
3. Chạy node --test, npm run typecheck, npm run build, self-audit.mjs (0 findings), cập nhật server/docs/openapi.yaml, chụp đủ bộ ảnh trên trình duyệt ở cả 3 vai trò (admin/technician/viewer + Console 0 lỗi + Network 0 CDN) lưu vào docs/acceptance/images/phase-3/, xuất docs/acceptance/PHASE-3-REPORT.md, cập nhật CHANGELOG.md và DỪNG BẮT BUỘC TẠI 🔒 GATE 3.
```

---

### 🟢 CHẶNG 7/11: `PHASE 4` — Danh mục Nền (`Departments`, `Users`, `DeviceTypes`) & Cụm 4 Tab Linh kiện (`T4.1 → T4.2`)
- **Model chọn:** **`Gemini 4 Hydrogen (Medium)`** *(hoặc `Gemini 4 Neon (Medium)`)*
- **Lệnh `/`:** `/goal`

```text
/goal Áp dụng skill qltb-task-execution, qltb-express5-api và qltb-react-ui-verify, tuân thủ @AGENTS.md + @docs/PROJECT-RULES.md và đối chiếu @docs/acceptance/PHASE-3-REPORT.md, hãy triển khai trọn Giai đoạn: Phase 4 (T4.1, T4.2) trong @docs/IMPLEMENTATION-PLAN.md.

Quy tắc bắt buộc cho Phase 4:
1. Kiểm tra đủ 4 lớp: đọc @docs/PRD.md (mục 2.2, 3.1, 3.4), @docs/API-CONTRACTS.md (mục 2.2, 3.2), @docs/UI-DESIGN.md (mục 4.4) và các SP trong db/sql/procedures/{02_sp_master_data,03_sp_devices_units}.sql trước khi code.
2. Thực hiện tuần tự T4.1 -> T4.2:
   - T4.1: server/src/modules/core/departments/*, server/src/modules/core/users/* (CRUD + dropdown, tự sinh Id có UPDLOCK/HOLDLOCK khi không truyền id từ HIS), server/src/modules/itam/device-types/* (cờ isPrinter), client/src/features/master-data/{DepartmentsPage,DeviceTypesPage}.tsx (kèm Tab/Modal quản lý Danh mục Nhân sự dbo.Users cho admin) và tests API.
   - T4.2: server/src/modules/itam/{hardware-types,hardwares,hardware-units,device-hardware}/*, client/src/features/hardware/* (4 Tabs: Cá thể linh kiện, Mẫu phần cứng, Loại phần cứng, Gán/Gỡ linh kiện) và tests API. Bảo đảm sửa Mẫu phần cứng gửi đủ hardwareTypeId, tạo HardwareUnits không bắt buộc Serial & tự sinh mã tối đa 60 ký tự, hiển thị bảo hành sạch (0 dòng 1900-01-01), gắn/gỡ theo thuật toán diff bảo toàn attachedDate và chặn gỡ khi đang có phiếu sửa mở (409).
3. Chạy node --test, npm run typecheck, npm run build, self-audit.mjs (0 findings), cập nhật server/docs/openapi.yaml, chụp đủ ảnh minh chứng 3 vai trò (admin/technician/viewer + Console 0 lỗi + Network 0 CDN) lưu vào docs/acceptance/images/phase-4/, xuất docs/acceptance/PHASE-4-REPORT.md, cập nhật CHANGELOG.md và DỪNG BẮT BUỘC TẠI 🔒 GATE 4.
```

---

### 🟢 CHẶNG 8/11: `PHASE 5` — Thiết bị (`/devices`): Quick Config 1 Bước, 360°, Clone, Bulk Import CSV & Tem QR (`T5.1 → T5.3`)
- **Model chọn:** **`Gemini 4 Argon (High)`** *(hoặc `Gemini 4 Neon (XHigh)`)*
- **Lệnh `/`:** `/boost`

```text
/boost Áp dụng skill qltb-task-execution, qltb-express5-api và qltb-react-ui-verify, tuân thủ @AGENTS.md + @docs/PROJECT-RULES.md và đối chiếu @docs/acceptance/PHASE-4-REPORT.md, hãy triển khai trọn Giai đoạn: Phase 5 (T5.1, T5.2, T5.3) trong @docs/IMPLEMENTATION-PLAN.md.

Quy tắc bắt buộc cho Phase 5:
1. Kiểm tra đủ 4 lớp: đọc @docs/PRD.md (mục 3.3), @docs/API-CONTRACTS.md (mục 3.3 + bảng 8 cột CSV Bulk Import), @docs/UI-DESIGN.md (mục 4.3) và thân các SP trong db/sql/procedures/03_sp_devices_units.sql trước khi code.
2. Thực hiện tuần tự T5.1 -> T5.3:
   - T5.1 (Backend Thiết bị): server/src/modules/itam/devices/* & server/tests/itam/devices.test.js. Hỗ trợ lọc đa chiều (gồm usageStatus, warrantyStatus), Quick Config 1 Bước (POST/PUT kèm warrantyDate, deptId, hardwareItems, rowVersion -> 409 CONCURRENT_MODIFICATION, trả warnings), GET /:id/profile-360 (5 nhóm dữ liệu), GET /import/template (8 cột chuẩn UTF-8 BOM: code,name,deviceTypeCode,purchaseDate,warrantyDate,deptCode,hardwareSpec,note), POST /import/preview (Dry-run tối đa 500 dòng) và POST /import/commit (1 Transaction + Idempotency-Key).
   - T5.2 (Giao diện Thiết bị, Quick Config, Clone & Hồ sơ 360°): client/src/features/devices/{DevicesPage.tsx,components/DeviceModal.tsx,components/Profile360Modal.tsx}. Hỗ trợ Nhân bản 1-Click (Clone), cảnh báo khi 2 tab sửa đồng thời (409), và tự động mở Hồ sơ 360° khi truy cập /devices?profileId=<id> (hiển thị tối ưu cả trên Desktop >= 1366px lẫn khung nhìn điện thoại quét QR 390x844; nếu chưa đăng nhập thì chuyển qua /login?next= rồi tự mở lại đúng 360°).
   - T5.3 (Modal Import CSV Dry-run & In Tem QR Offline): client/src/features/devices/components/{BulkImportModal.tsx,QrPrintModal.tsx}. Hiển thị rõ dòng hợp lệ (xanh) / dòng lỗi từng cột (đỏ) trước khi Commit; sinh mã QR 100% offline bằng gói qrcode nội bộ (0 request ra Internet) với 2 khổ in: Tờ A4 3x8 tem và Tem nhiệt đơn 50x30mm.
3. Chạy node --test, npm run typecheck, npm run build, self-audit.mjs (0 findings), cập nhật server/docs/openapi.yaml, chụp đủ bộ ảnh trên trình duyệt (Bảng Thiết bị, Modal Quick Config, Clone, Cảnh báo 409, Hồ sơ 360° Desktop & Mobile 390x844, Modal Import CSV Dry-run, Xem trước Tem QR A4 & 50x30mm, 3 vai trò, Console 0 lỗi, Network 0 CDN) lưu vào docs/acceptance/images/phase-5/, xuất docs/acceptance/PHASE-5-REPORT.md, cập nhật CHANGELOG.md và DỪNG BẮT BUỘC TẠI 🔒 GATE 5.
```

---

### 🟢 CHẶNG 9/11: `PHASE 6` — Hàng đợi PDF LibreOffice, Bàn giao/Luân chuyển & Sửa chữa Nhiều Linh kiện (`T6.1 → T6.3`)
- **Model chọn:** **`Gemini 4 Neon (XHigh)`** *(hoặc `Gemini 4 Argon (High)`)*
- **Lệnh `/`:** `/boost`

```text
/boost Áp dụng skill qltb-task-execution, qltb-express5-api và qltb-react-ui-verify, tuân thủ @AGENTS.md + @docs/PROJECT-RULES.md và đối chiếu @docs/acceptance/PHASE-5-REPORT.md, hãy triển khai trọn Giai đoạn: Phase 6 (T6.1, T6.2, T6.3) trong @docs/IMPLEMENTATION-PLAN.md.

Quy tắc bắt buộc cho Phase 6:
1. Kiểm tra đủ 4 lớp: đọc @docs/ARCHITECTURE.md (mục 2.3), @docs/DATA-SCHEMA.md (mục 4, 4.2), @docs/API-CONTRACTS.md (mục 3.4, 3.5), @docs/UI-DESIGN.md (mục 4.4), các file mẫu hiện có trong templates/repairs/*.docx, services/docxReportService.js, services/repairPrintService.js và thân các SP trong db/sql/procedures/{04_sp_assignments,05_sp_repairs_print}.sql.
2. Thực hiện tuần tự T6.1 -> T6.3:
   - T6.1 (Hàng đợi PDF 2 Slot & 2 Mẫu Word Bàn giao/Thu hồi): Viết server/src/shared/{docxReportService.js,cleanupTempReports.js} dùng cặp thẻ ngoặc kép delimiters: { start: '{{', end: '}}' }, hàng đợi 2 slot với cờ cô lập profile trên Windows -env:UserInstallation=file:///<abs_path_forward_slashes>/temp/reports/lo_profile_<1|2>, hàng chờ tối đa 20 (vượt trả 429), timeout 60s (taskkill /T /F), dọn file tạm trong finally. Tự động sinh 2 file templates/assignments/{handover-template.docx,revoke-template.docx} theo đúng khung Quốc hiệu/Tiêu ngữ & Header BVĐKKV Long Khánh của templates/repairs/*.docx và bộ thẻ {{placeholder}} tại @docs/DATA-SCHEMA.md mục 4.2. Viết test chạy 10 job PDF song song.
   - T6.2 (Bàn giao & Luân chuyển 1 Bước + Biên bản PDF): server/src/modules/itam/assignments/*, client/src/features/assignments/* và tests API. Hỗ trợ Gán mới (chặn trùng active 409), Sửa (rowVersion), Thu hồi, Luân chuyển 1 bước Khoa A -> Khoa B trong 1 Transaction, và xuất PDF Biên bản Bàn giao / Thu hồi.
   - T6.3 (Sửa chữa Nhiều Linh kiện, 1-Click Tháo Linh kiện Hỏng & 2 Mẫu PDF): server/src/modules/itam/repairs/*, client/src/features/repairs/* và tests API. Hỗ trợ chọn tối đa 20 linh kiện kèm badge Bảo hành; khi chuyển trạng thái sang Hoàn tất (completed) có checkbox 1-Click "Tháo linh kiện hỏng trong phiếu khỏi máy & đánh dấu Tạm ngưng" (detachAndDeactivateUnits -> chạy trong 1 Transaction); tự điền tên Lãnh đạo ký mặc định từ SystemSettings; xuất 2 mẫu PDF chuẩn Khoa/Phòng tại ngày hỏng + gộp nhiều linh kiện bằng STRING_AGG.
3. Chạy node --test, npm run typecheck, npm run build, self-audit.mjs (0 findings), cập nhật server/docs/openapi.yaml, chụp đủ bộ ảnh giao diện 3 vai trò và ảnh xem trước cả 4 biểu mẫu PDF (Bàn giao, Thu hồi, Đề nghị sửa chữa, Biên bản kiểm tra) lưu vào docs/acceptance/images/phase-6/, xuất docs/acceptance/PHASE-6-REPORT.md, cập nhật CHANGELOG.md và DỪNG BẮT BUỘC TẠI 🔒 GATE 6.
```

---

### 🟢 CHẶNG 10/11: `PHASE 7` — Module Máy in, Phiếu nhập Vật tư Mực & Nhật ký Bơm mực (`T7.1 → T7.3`)
- **Model chọn:** **`Gemini 4 Neon (High)`** *(hoặc `Gemini 4 Hydrogen (High)`)*
- **Lệnh `/`:** `/goal`

```text
/goal Áp dụng skill qltb-task-execution, qltb-mssql-sp-migration, qltb-express5-api và qltb-react-ui-verify, tuân thủ @AGENTS.md + @docs/PROJECT-RULES.md và đối chiếu @docs/acceptance/PHASE-6-REPORT.md, hãy triển khai trọn Giai đoạn: Phase 7 (T7.1, T7.2, T7.3) trong @docs/IMPLEMENTATION-PLAN.md.

Quy tắc bắt buộc cho Phase 7:
1. Kiểm tra đủ 4 lớp: đọc @docs/PRD.md (mục 3.2 FR-DASH-04, 3.7), @docs/DATA-SCHEMA.md (mục 2.4 #18–24, mục 4, 4.1), @docs/API-CONTRACTS.md (mục 3.1, 3.6) và @docs/UI-DESIGN.md (mục 4.2, 4.4).
2. Thực hiện tuần tự T7.1 -> T7.3:
   - T7.1 (Migration Seed & SP Máy in): Tạo db/sql/migrations/V008__seed_printer_supplies.sql, db/sql/procedures/08_printer_ink.sql và db/tests/08_printer_ink.test.sql (ROLLBACK). Nhận diện máy in qua DeviceTypes.isPrinter = 1 (không hardcode ID); phiếu nhập kho có receiptCode duy nhất (when isCanceled = 0); mọi biến động tồn kho ghi sổ cái PrinterStockMovements và cộng/trừ tương đối stockQuantity (cho phép tồn âm); hủy mềm kèm lý do (cancelReason bắt buộc) tự động hoàn kho và tính lại bộ đếm bơm mực từ nhật ký theo ngưỡng trong SystemSettings.
   - T7.2 (Backend API): server/src/modules/itam/printer-ink/*, bổ sung API Báo cáo Tab 4 (/api/v1/itam/dashboard/reports/printer-ink & /export), gắn Idempotency-Key chống bấm đúp cho POST /receipts và POST /logs, chỉ admin được hủy phiếu nhập kho (technician bị 403), viết đầy đủ tests API.
   - T7.3 (Giao diện 4 Tabs /printer-ink & Tab 4 Dashboard): client/src/features/printer-ink/* (4 Tabs: Danh sách Máy in & Bơm mực 1-Click có pageCounter, Nhật ký Dịch vụ & Hủy mềm, Kho Vật tư tô đỏ tồn âm, Phiếu nhập kho theo Mã phiếu nhập) và kích hoạt Báo cáo Máy in & Vật tư Mực trên Dashboard (kèm In A4 & Xuất CSV).
3. Chạy migrate.js, test SQL ROLLBACK, node --test, npm run typecheck, npm run build, self-audit.mjs (0 findings), cập nhật server/docs/openapi.yaml, chụp đủ ảnh 4 Tab /printer-ink + Tab 4 Dashboard ở 3 vai trò lưu vào docs/acceptance/images/phase-7/, xuất docs/acceptance/PHASE-7-REPORT.md, cập nhật CHANGELOG.md và DỪNG BẮT BUỘC TẠI 🔒 GATE 7.
```

---

### 🟢 CHẶNG 11/11: `PHASE 8` — Kiểm thử Tải 200 CCU, Audit Bảo mật OWASP & Diễn tập Cutover Go-Live (`T8.1 → T8.3`)
- **Model chọn:** **`Gemini 4 Argon (High)`**
- **Lệnh `/`:** `/boost`

```text
/boost Áp dụng skill qltb-task-execution, qltb-express5-api và qltb-react-ui-verify, tuân thủ @AGENTS.md + @docs/PROJECT-RULES.md và đối chiếu @docs/acceptance/PHASE-7-REPORT.md, hãy triển khai trọn Giai đoạn: Phase 8 (T8.1, T8.2, T8.3) trong @docs/IMPLEMENTATION-PLAN.md.

Quy tắc bắt buộc cho Phase 8:
1. Tuyệt đối KHÔNG chạm vào DB Production (QuanLyThietBiCNTT) khi chưa có lệnh ký duyệt Go-Live của tôi sau Gate 8. Toàn bộ kiểm thử tải và diễn tập Cutover chỉ chạy trên QuanLyThietBiCNTT_DEV.
2. Thực hiện tuần tự T8.1 -> T8.3:
   - T8.1 (Load Test 100 -> 200 CCU): Hoàn thiện scripts/loadtest/ và chạy đo tải 50 -> 100 -> 200 kết nối đồng thời vào các endpoint đọc/lọc/báo cáo chính của /api/v1/* trên DEV. Xác minh p95 < 500 ms, 0 lỗi 5xx, CPU Node < 60%, kiểm tra sys.dm_exec_query_stats có 0 truy vấn > 1 giây, thời gian tải gói React SPA trong LAN < 300 ms.
   - T8.2 (Audit Bảo mật Toàn diện & OpenAPI): Chạy npm audit sạch high/critical, rà soát 100% checklist OWASP Top 10 (Cookie bv_lk.sid HttpOnly + X-CSRF-Token, RBAC 100% route /api/v1/*, chống XSS/SQLi/CSV Formula Injection, ẩn 100% stack lỗi 500, quyền qltb_app chỉ EXECUTE), chạy node .agents/skills/qltb-task-execution/scripts/self-audit.mjs --all (0 findings), và hoàn thiện 100% server/docs/openapi.yaml.
   - T8.3 (Soạn & Diễn tập Runbook Cutover): Soạn docs/RUNBOOK-GO-LIVE.md chi tiết từng lệnh (Backup Production -> Kiểm tra .env -> Chạy migrate.js --prod --backup-confirmed -> Build client/dist -> Cập nhật PM2 & IIS web.config -> Smoke Test -> Quy trình Rollback khẩn cấp về tag pre-v3.0 trong < 3 phút) và chạy diễn tập thử trọn quy trình trên môi trường DEV.
3. Xuất báo cáo tổng kết docs/acceptance/PHASE-8-REPORT.md, cập nhật docs/AS-IS-BASELINE.md & CHANGELOG.md và DỪNG BẮT BUỘC TẠI 🔒 GATE 8 chờ tôi ký duyệt Go-Live Production.
```

---

## Phần 2 — Prompt Copy-Paste theo TỪNG TASK LẺ (`T0.1 → T8.3`)

> **Khi nào dùng Phần 2:** Khi bạn muốn chia nhỏ một Phase lớn để chạy **mỗi đoạn chat đúng 1 Task nhỏ (`T<P>.<N>`)** — kiểm soát cực kỳ chi tiết và không bao giờ lo tràn ngữ cảnh.

### 2.1 Khung Prompt Đa năng cho Bất kỳ Task Lẻ Nào *(Chỉ cần điền Mã Task)*
```text
Áp dụng skill qltb-task-execution (kết hợp qltb-mssql-sp-migration / qltb-express5-api / qltb-react-ui-verify theo tầng tương ứng) và tuân thủ tuyệt đối @AGENTS.md + @docs/PROJECT-RULES.md, hãy thực hiện ĐÚNG 1 TASK trong @docs/IMPLEMENTATION-PLAN.md: [ĐIỀN MÃ TASK — VÍ DỤ: T0.3].

Kỷ luật bắt buộc:
1. Kiểm tra đủ 4 lớp (Tài liệu @docs/*.md liên quan -> Code dọc server/ & client/ + Blast Radius -> DB/SP thật trên QuanLyThietBiCNTT_DEV hoặc db/sql/ -> Design System hiện hữu) trước khi viết/sửa. Cấm suy đoán; gặp mâu thuẫn (Mục 0.3) -> DỪNG HỎI ngay.
2. Tuyệt đối KHÔNG đụng DB Production (QuanLyThietBiCNTT); chỉ thao tác trên QuanLyThietBiCNTT_DEV.
3. Thi công đúng phạm vi Task, chạy kiểm thử thật (DB test ROLLBACK / node --test / npm run typecheck & build) và chạy:
   node .agents/skills/qltb-task-execution/scripts/self-audit.mjs --files "<danh sách file vừa tạo/sửa>"
4. Tự soát đủ 12/12 mục (Mục 13) và xuất Hồ sơ Nghiệm thu đủ 4 thành phần (Mục 10.1): (1) File diff, (2) Script + output nguyên văn + kết quả self-audit.mjs, (3) Ảnh chụp màn hình (nếu có UI/PDF: >= 1366px đúng màu BVĐKKV Long Khánh, 3 vai trò, Console 0 lỗi, Network 0 CDN), (4) Bảng Checklist PASS/FAIL.
5. Xong đúng Task này thì DỪNG LẠI chờ tôi nghiệm thu, KHÔNG tự ý làm sang Task tiếp theo.
```

### 2.2 Bảng Tra cứu Nhanh Model & Lệnh Copy-Paste cho Từng Task Lẻ (`T0.1 → T8.3`)

*(Nếu Phase 1B, Phase 2A, Phase 2B, Phase 5 hoặc Phase 6 bạn muốn tách nhỏ từng Task hoặc cụm 2 Task vào chat riêng, copy trực tiếp các khối dưới đây):*

#### Nhóm Phase 1B tách làm 2 nửa (nếu không muốn chạy gộp cả 7 Task SP trong 1 chat):
- **Nửa 1 Phase 1B (`T1.8 + T1.9 + T1.10 + T1.11` — Danh mục, View, Thiết bị Quick Config & Linh kiện Diff)** — Chọn **`Gemini 4 Argon (High)`**:
  ```text
  /boost Áp dụng skill qltb-task-execution và qltb-mssql-sp-migration, tuân thủ @AGENTS.md + @docs/PROJECT-RULES.md và @docs/DATA-SCHEMA.md (mục 0, 2.5, 4, 4.1), hãy thực hiện tuần tự 4 Task: T1.8, T1.9, T1.10 và T1.11 trong @docs/IMPLEMENTATION-PLAN.md trên DB QuanLyThietBiCNTT_DEV.
  Yêu cầu: Tạo db/sql/procedures/{02_sp_master_data.sql,03_sp_devices_units.sql} và bộ test ROLLBACK db/tests/{02_master_data,03_devices_read,03_devices_quick_config,03_hardware_units}.test.sql; bảo toàn tương thích ngược 100% với bản EJS pre-v3.0; kiểm tra khóa ngoại trực tiếp trong các SP _Delete (thay sp_CheckRecordReference); chạy migrate.js + toàn bộ test SQL PASS + self-audit.mjs (0 findings), xuất hồ sơ nghiệm thu 4 thành phần và DỪNG chờ tôi duyệt trước khi sang T1.12.
  ```
- **Nửa 2 Phase 1B (`T1.12 + T1.13 + T1.14 + Gate 1B` — Bàn giao/Luân chuyển, Sửa chữa, Auth/Audit/Dashboard & Chốt Gate 1B)** — Chọn **`Gemini 4 Argon (High)`**:
  ```text
  /boost Áp dụng skill qltb-task-execution và qltb-mssql-sp-migration, tuân thủ @AGENTS.md + @docs/PROJECT-RULES.md và @docs/DATA-SCHEMA.md (mục 4, 4.1, 4.2), hãy thực hiện tuần tự 3 Task cuối của Phase 1B: T1.12, T1.13, T1.14 và chốt 🔒 GATE 1B trong @docs/IMPLEMENTATION-PLAN.md trên DB QuanLyThietBiCNTT_DEV.
  Yêu cầu: Tạo db/sql/procedures/{04_sp_assignments.sql,05_sp_repairs_print.sql,06_sp_auth_audit_dash.sql} (nhớ tham số cuối @pDetachAndDeactivateUnits BIT = 0 trong sp_Repairs_Update và bộ cột {{placeholder}} trong sp_DeviceAssignments_GetPrintDataById) kèm test ROLLBACK db/tests/{04_assignments,05_repairs,06_auth_reports}.test.sql; kiểm tra code EJS cũ pre-v3.0 chạy không lỗi trên DEV (NFR-08); chạy self-audit.mjs (0 findings); lập docs/acceptance/PHASE-1B-REPORT.md, cập nhật CHANGELOG.md và DỪNG tại 🔒 GATE 1B.
  ```

#### Danh sách từng Task lẻ và Model khuyên chọn:
| Mã Task | Tên Task tóm tắt | Model chọn khi chạy lẻ | Lệnh `/` | Kỹ năng (`Skill`) đi kèm trong Prompt 2.1 |
|---|---|---|---|---|
| **`T0.1`** | Chuẩn bị Git/PATH, Đổi MK SQL cũ, Tạo DB DEV, 2 Login & Tag `pre-v3.0` | `Gemini 4 Hydrogen (Medium)` | — | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T0.2`** | Xuất nguyên trạng DB DEV vào `db/sql/baseline/` | `Gemini 4 Hydrogen (Medium)` | — | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T0.3`** | Xây dựng `scripts/migrate.js` (bootstrap `SchemaVersions`), `.env.example` & `npm workspaces` | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T1.1`** | Migration `V001`: `SchemaVersions`, 3 Table Types & Dọn 4.277 `Sessions` hết hạn | `Gemini 4 Hydrogen (Medium)` | — | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T1.2`** | Migration `V002`: `Accounts`, `AuditLogs`, `SystemSettings` + `passwordHash.js` + `seed-admin.js` | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-mssql-sp-migration`, `qltb-express5-api` |
| **`T1.3`** | Migration `V003`: `DeviceTypes.isPrinter`, `Devices.warrantyDate/rowVersion` & Làm sạch 2.153 dòng `HardwareUnits` | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T1.4`** | Migration `V004`: Lịch sử `Devices_HardwareUnits` & Bảng `RepairHardwareUnits` | `Gemini 4 Hydrogen (Medium)` | — | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T1.5`** | Migration `V005`: Ràng buộc `DeviceAssignments` & `Repairs` | `Gemini 4 Hydrogen (Medium)` | — | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T1.6 & T1.7`** | Migration `V006` & `V007`: 7 Bảng Máy in/Mực + Toàn bộ Non-Clustered Indexes | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T1.8`** | SP Danh mục nền (`02_sp_master_data.sql` gồm cả CRUD `dbo.Users` & FK Guard) + Test SQL | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T1.9`** | View `vw_DeviceCurrentStatus` + SP Thiết bị Đọc/Xóa/360° (`03_sp_devices_units.sql` P1) | `Gemini 4 Argon (High)` | `/boost` | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T1.10`** | SP `sp_Devices_SaveWithQuickConfig` (`03_sp_devices_units.sql` P2) + 7 kịch bản test | `Gemini 4 Argon (High)` | `/boost` | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T1.11`** | SP Linh kiện & Thuật toán Diff `UpdateAssigned` / Soft-Detach (`03_sp_devices_units.sql` P3) | `Gemini 4 Argon (High)` | `/boost` | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T1.12`** | SP Bàn giao, Luân chuyển 1 Bước & Dữ liệu In Biên bản (`04_sp_assignments.sql`) | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T1.13`** | SP Sửa chữa Nhiều Linh kiện, 1-Click Tháo Linh kiện Hỏng & In PDF (`05_sp_repairs_print.sql`) | `Gemini 4 Argon (High)` | `/boost` | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T1.14`** | SP Core Auth, Accounts, SystemSettings, AuditLogs, Dashboard & Báo cáo (`06_sp_auth_audit_dash.sql`) | `Gemini 4 Argon (High)` | `/boost` | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T2.1`** | Khởi tạo `server/`, `env.js` (Fail-fast + fallback), `db.js` (Pool 50) & Quyền `qltb_app` | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-express5-api` |
| **`T2.2`** | Tối ưu `MSSQLStore` (Touch Throttling 5 phút, Bỏ DDL, Không cache RAM) & Cookie `bv_lk.sid` | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-express5-api` |
| **`T2.3`** | Bộ `shared/` (`apiResponse`, `AppError`, `pagination`, `csv` `,`/`;`) & `validate`, `errorHandler` | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-express5-api` |
| **`T2.4`** | Bảo mật SPA: `authMiddleware`, `csrfMiddleware`, `rateLimiter` & `auditLogService` (`appCode`) | `Gemini 4 Argon (High)` | — | `qltb-task-execution`, `qltb-express5-api` |
| **`T2.5`** | Khung `app.js`, `server.js` (Graceful Shutdown 15s), `/api/v1/healthz`, `openapi.yaml`, `web.config` | `Gemini 4 Argon (High)` | — | `qltb-task-execution`, `qltb-express5-api` |
| **`T2.6`** | Khởi tạo `client/` (React 19 + Vite + TS + Tailwind + Font WOFF2/Icons/QR Offline 100%) | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-react-ui-verify` |
| **`T2.7`** | Xây dựng `<HospitalShell>` & 15 Component Dùng Chung BVĐKKV Long Khánh + Dev Role Switcher | `Gemini 4 Argon (High)` | `/plan` | `qltb-task-execution`, `qltb-react-ui-verify` |
| **`T2.8`** | Tầng Giao tiếp API (`apiClient.ts`, `authContext.tsx`, `formatters.ts`, `qrLabel.ts`, `types.ts`) | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-react-ui-verify` |
| **`T2.9`** | Kịch bản Đo Tải Nền API (`scripts/loadtest/baseline.js`) | `Gemini 4 Hydrogen (Medium)` | — | `qltb-task-execution`, `qltb-express5-api` |
| **`T3.1`** | Backend & Giao diện Đăng nhập (`/login`), Đăng xuất & Modal Ép Đổi Mật khẩu | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-express5-api`, `qltb-react-ui-verify` |
| **`T3.2`** | Quản trị Core: Tài khoản (`/admin/accounts`), Cấu hình (`/admin/settings`), Nhật ký (`/admin/audit-logs`) | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-express5-api`, `qltb-react-ui-verify` |
| **`T3.3`** | Trang chủ Dashboard 5 Thẻ KPI & Trung tâm Báo cáo Đa chiều (Tab 1–3 + In A4 + CSV) | `Gemini 4 Argon (High)` | `/goal` | `qltb-task-execution`, `qltb-express5-api`, `qltb-react-ui-verify` |
| **`T4.1`** | Khoa/Phòng (`/core/departments`), Nhân sự (`/core/users`) & Loại Thiết bị (`/itam/device-types`) | `Gemini 4 Hydrogen (Medium)` | — | `qltb-task-execution`, `qltb-express5-api`, `qltb-react-ui-verify` |
| **`T4.2`** | Cụm 4 Tab Linh kiện (`/hardware`: Cá thể, Mẫu PC, Loại PC, Gán/Gỡ) | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-express5-api`, `qltb-react-ui-verify` |
| **`T5.1`** | Backend Thiết bị (`/api/v1/itam/devices/*`): Quick Config, Bảo hành, `rowVersion`, 360° & Import CSV | `Gemini 4 Argon (High)` | `/boost` | `qltb-task-execution`, `qltb-express5-api` |
| **`T5.2`** | Giao diện Thiết bị (`/devices`): Bảng, Modal Quick Config, Clone 1-Click & Hồ sơ 360° (+ Mobile QR) | `Gemini 4 Argon (High)` | `/goal` | `qltb-task-execution`, `qltb-react-ui-verify` |
| **`T5.3`** | Giao diện Nhập Hàng loạt CSV (Dry-run Preview) & In Tem dán QR Offline (A4 3×8 & 50×30mm) | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-react-ui-verify` |
| **`T6.1`** | Hàng đợi PDF 2 Slot LibreOffice (`-env:UserInstallation`), Sinh 2 Mẫu Word Bàn giao/Thu hồi | `Gemini 4 Argon (High)` | `/boost` | `qltb-task-execution`, `qltb-express5-api` |
| **`T6.2`** | Bàn giao (`/assignments`): `rowVersion`, Luân chuyển 1 Bước & Xuất Biên bản Bàn giao/Thu hồi PDF | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-express5-api`, `qltb-react-ui-verify` |
| **`T6.3`** | Sửa chữa (`/repairs`): Nhiều Linh kiện, 1-Click Tháo Linh kiện Hỏng, Tự điền `SystemSettings` & 2 PDF | `Gemini 4 Neon (XHigh)` | `/boost` | `qltb-task-execution`, `qltb-express5-api`, `qltb-react-ui-verify` |
| **`T7.1`** | Seed Vật tư Mực & Toàn bộ SP Máy in (`V008`, `08_printer_ink.sql`, `08_printer_ink.test.sql`) | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-mssql-sp-migration` |
| **`T7.2`** | Backend `/api/v1/itam/printer-ink/*` & API Báo cáo Tab 4 Dashboard | `Gemini 4 Neon (High)` | — | `qltb-task-execution`, `qltb-express5-api` |
| **`T7.3`** | Giao diện `/printer-ink` (4 Tabs) & Kích hoạt Báo cáo Máy in trên Dashboard | `Gemini 4 Hydrogen (High)` | — | `qltb-task-execution`, `qltb-react-ui-verify` |
| **`T8.1`** | Kiểm thử Tải 100 → 200 Kết nối Đồng thời (`scripts/loadtest/`) | `Gemini 4 Argon (High)` | — | `qltb-task-execution`, `qltb-express5-api` |
| **`T8.2`** | Rà soát Bảo mật Toàn diện OWASP Top 10, `openapi.yaml`, `npm audit` & `self-audit.mjs --all` | `Gemini 4 Argon (High)` | `/boost` | `qltb-task-execution`, `qltb-express5-api`, `qltb-react-ui-verify` |
| **`T8.3`** | Soạn & Diễn tập Runbook Cutover (`docs/RUNBOOK-GO-LIVE.md`) trên DEV | `Gemini 4 Argon (High)` | — | `qltb-task-execution`, `qltb-mssql-sp-migration`, `qltb-express5-api` |

---

## Phần 3 — Prompt Duyệt Gate, Tinh chỉnh (`SOP-D`), Sửa lỗi (`SOP-A`) & Nâng cấp (`SOP-B/C`)

### 3.1 Khi bạn muốn Duyệt Task / Gate để cho AI chạy tiếp trong cùng đoạn chat
```text
Tôi đã kiểm tra và xác nhận DUYỆT [Task T<P>.<N> / 🔒 GATE <N>] (PASS).
Hãy tiếp tục thực hiện đúng [Task T<P>.<M> / Phase <K>] tiếp theo trong @docs/IMPLEMENTATION-PLAN.md theo đúng SOP-0, chỉ thao tác trên QuanLyThietBiCNTT_DEV, chạy đầy đủ test + self-audit.mjs + chụp ảnh minh chứng (nếu có UI/PDF) và DỪNG chờ tôi duyệt khi xong.
```

### 3.2 Khi kết quả vừa làm CHƯA ĐÚNG Ý và cần chỉnh lại gọn mà không làm hỏng phần đã PASS (`SOP-D`)
- **Model chọn:** **`Gemini 4 Hydrogen (Medium)`** *(hoặc giữ nguyên model đang chat)*
```text
Áp dụng skill qltb-bugfix-refinement (chế độ SOP-D, kết hợp qltb-react-ui-verify nếu liên quan UI) và @AGENTS.md + @docs/PROJECT-RULES.md để tinh chỉnh các điểm CHƯA ĐÚNG Ý ở [Tên Task / Màn hình vừa làm]:

Các điểm cần chỉnh:
1. [Điểm 1]: Hiện tại đang là [...] -> Tôi muốn sửa thành [...]
2. [Điểm 2]: Hiện tại đang là [...] -> Tôi muốn sửa thành [...]

Phần đã ổn (GIỮ NGUYÊN 100%, không sửa làm hỏng):
- [Ví dụ: Logic lưu DB, API và phân quyền đã ổn]

Yêu cầu bắt buộc:
1. Mở đọc lại trực tiếp file/SP/component gốc, lập bảng 3 cột: [Hiện tại] | [Yêu cầu mới] | [File/SP cần chỉnh].
2. Chỉ sửa đúng điểm lệch, tuyệt đối không đập đi làm lại phần đã PASS.
3. Chạy lại test + typecheck/build + self-audit.mjs (output nguyên văn) + chụp ảnh Trước/Sau (nếu có UI/PDF) và cập nhật docs/ + CHANGELOG.md nếu có thay đổi đặc tả.
```

### 3.3 Khi phát hiện Lỗi (Bug-Fix `SOP-A`)
- **Model chọn:** **`Gemini 4 Argon (High)`** *(lỗi khó về SP/Auth/Lock/PDF)* hoặc **`Gemini 4 Hydrogen (Medium)`** *(lỗi nhẹ UI/CRUD)*
```text
/boost Áp dụng skill qltb-bugfix-refinement (chế độ SOP-A) và @AGENTS.md + @docs/PROJECT-RULES.md để truy vết và sửa lỗi sau:
- Màn hình / API gặp lỗi: [...]
- Vai trò đang đăng nhập: [admin / technician / viewer]
- Các bước tái hiện & Thông báo lỗi / Log / Ảnh chụp: [...]
- Kết quả đúng mong muốn: [...]

Yêu cầu bắt buộc:
1. CẤM suy đoán. Truy vết đủ 4 lớp dọc (React -> apiClient -> Express route/validator/controller/service -> thân SP thật -> dữ liệu DEV).
2. Báo cáo rõ Root Cause (kèm file:dòng, tên SP/constraint) và Blast Radius. (Nếu chạm schema hoặc nhiều màn hình -> DỪNG chờ tôi duyệt trước khi sửa).
3. Sửa đúng gốc + viết tối thiểu 1 Regression Test chống tái phát + chạy self-audit.mjs + chụp ảnh Trước/Sau và ghi vào CHANGELOG.md mục Fixed.
```
