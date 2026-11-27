# Báo cáo Nghiệm thu Phase 1B — `🔒 GATE 1B`

> **Dự án:** Hệ thống Quản lý Thiết bị CNTT (`QuanLyThietBiCNTT`) — Nền tảng WebApp v3.0  
> **Giai đoạn:** Phase 1B (`T1.8` → `T1.14`) — Chuẩn hóa Toàn bộ Stored Procedures (`02..06`), View `vw_DeviceCurrentStatus` & Bộ Kiểm thử SQL `ROLLBACK` (`db/tests/02..06_*.test.sql`)  
> **Ngày hoàn tất:** 2026-11-27  
> **Nhánh Git:** `feature/v3.0`  
> **Cơ sở dữ liệu mục tiêu:** `QuanLyThietBiCNTT_DEV` (**0 thao tác DDL/DML lên Production `QuanLyThietBiCNTT`**)  
> **Trạng thái cổng:** **CHỜ CHỦ DỰ ÁN DUYỆT `🔒 GATE 1B`** trước khi mở Phase 2A (`T2.1–T2.5`: `server/` Express 5 Modular API Core).

---

## 1. Phạm vi Thay đổi (Files Created / Modified)

| Task | File | Hành động | Mô tả |
|---|---|---|---|
| `T1.8` | `db/sql/procedures/02_sp_master_data.sql` | Tạo mới | **36 Stored Procedures** danh mục nền: `Departments` (bổ sung `@pCodeSearch`, dropdown + alias `sp_GetAllDepartments`), `DeviceTypes` (hỗ trợ `isPrinter`), `HardwareTypes`, `Hardwares`, `Users` (`sp_Users_GetPaged/GetDropdown/GetById/Create/Update/ToggleStatus/Delete`, tự sinh `Id` với `WITH (UPDLOCK, HOLDLOCK)` khi `@pId IS NULL`, lọc theo `SystemSettings.it_department_code`); mọi SP `*_Delete` kiểm tra khóa ngoại trực tiếp bằng `IF EXISTS (...) THROW 50009` (bỏ Dynamic SQL `sp_CheckRecordReference`). |
| `T1.8` | `db/tests/02_master_data.test.sql` | Tạo mới | Bộ kiểm thử `ROLLBACK` cho toàn bộ 5 nhóm danh mục nền (`Departments`, `DeviceTypes`, `HardwareTypes`, `Hardwares`, `Users`) — kiểm đủ nhánh thành công và nhánh lỗi `50001`, `50004`, `50009`. |
| `T1.9–T1.11` | `db/sql/procedures/03_sp_devices_units.sql` | Tạo mới | **1 View (`dbo.vw_DeviceCurrentStatus`) + 24 Stored Procedures**:<br>• **Phần 1 (`T1.9`):** View 4 trạng thái (`inactive > under_repair > in_use > in_stock`) + `warrantyStatus` theo `SystemSettings.warranty_expiring_days`; `sp_Devices_GetPaged` (Nhóm A `[0]=total, [1]=data`), `sp_Devices_GetProfile360` (5 recordsets), `sp_Devices_Delete` (kiểm tra đủ 5 bảng: `Devices_HardwareUnits`, `DeviceAssignments`, `Repairs`, `PrinterProfiles`, `PrinterServiceLogs`).<br>• **Phần 2 (`T1.10`):** `sp_Devices_SaveWithQuickConfig` (nhận `@pWarrantyDate`, TVP `tt_HardwareItem`, chỉ bổ sung không tự gỡ, tự sinh mã `<DeviceCode>-<HardwareCode>-<STT>` / fallback `LK-<id>` có `UPDLOCK/HOLDLOCK`, kiểm `rowVersion` → `50010`, bàn giao/luân chuyển trong 1 Transaction).<br>• **Phần 3 (`T1.11`):** `sp_HardwareUnits_*` (`code VARCHAR(60)`, tự sinh `LK-<id>`, `serialNumber NULL`, `warrantyDate`, `_Delete` kiểm tra `Devices_HardwareUnits` + `Repairs` + `RepairHardwareUnits`), 7 SP `sp_DeviceHardwareUnits_*` (thuật toán diff `UpdateAssigned` bảo toàn `attachedDate`, soft-detach `_Detach` chặn `50009` khi linh kiện đang trong phiếu sửa mở). |
| `T1.9` | `db/tests/03_devices_read.test.sql` | Tạo mới | Bộ kiểm thử `ROLLBACK` cho `vw_DeviceCurrentStatus` (4 `usageStatus` + 4 `warrantyStatus`), `sp_Devices_GetPaged`, `sp_Devices_GetProfile360` (5 recordsets + `50004`), và `sp_Devices_Delete` (chặn `50009` trên đủ 5 bảng liên kết). |
| `T1.10` | `db/tests/03_devices_quick_config.test.sql` | Tạo mới | Bộ kiểm thử `ROLLBACK` đủ **7 kịch bản** của `sp_Devices_SaveWithQuickConfig` (tạo mới + bàn giao, nâng số lượng bổ sung bảo toàn `attachedDate`, giảm số lượng không tự gỡ + trả `warnings`, mã dài > 60 ký tự fallback `LK-<id>`, đổi Khoa/Phòng tự đóng cũ mở mới, lệch `rowVersion` → `50010`, lỗi validation/trùng mã `50001/50004/50009`). |
| `T1.11` | `db/tests/03_hardware_units.test.sql` | Tạo mới | Bộ kiểm thử `ROLLBACK` cho `HardwareUnits` (tự sinh mã `LK-<id>`, mã 55–60 ký tự, 2 `NULL` serial thành công, trùng serial → `50009`) và thuật toán diff `sp_DeviceHardwareUnits_UpdateAssigned` / `_Detach` (bảo toàn `attachedDate`, giữ lịch sử khi chuyển máy, chặn `50009` khi đang sửa mở). |
| `T1.12` | `db/sql/procedures/04_sp_assignments.sql` | Tạo mới | **8 Stored Procedures** Bàn giao & Luân chuyển: `sp_DeviceAssignments_Get_Paged` (Nhóm B `[0]=data, [1]=total`), `_GetById`, `_Create` (chặn gán trùng active → `50009`), `_Update` (`rowVersion` → `50010`), `_Revoke`, `_Transfer` (1 Transaction đóng cũ + mở mới, kiểm `rowVersion`), `_Delete`, `_GetPrintDataById` (`STRING_AGG` cấu hình linh kiện + người ký mặc định từ `SystemSettings` khớp 1-1 bộ thẻ `{{placeholder}}` mục 4.2). |
| `T1.12` | `db/tests/04_assignments.test.sql` | Tạo mới | Bộ kiểm thử `ROLLBACK` cho gán mới, chặn gán trùng (`50009`), luân chuyển 1 bước Khoa A → Khoa B trong 1 Transaction, lệch `rowVersion` (`50010`), thu hồi, và `sp_DeviceAssignments_GetPrintDataById`. |
| `T1.13` | `db/sql/procedures/05_sp_repairs_print.sql` | Tạo mới | **14 Stored Procedures** Sửa chữa & Biểu mẫu PDF: `sp_Repairs_GetAll_Paged` (Nhóm B), `_GetById` (2 recordsets), `_Create` (TVP `tt_IdList` → `RepairHardwareUnits`), `_Update` (TVP `tt_IdList`, `rowVersion` → `50010`, tham số cuối `@pDetachAndDeactivateUnits BIT = 0` tự động soft-detach linh kiện hỏng khỏi `Devices_HardwareUnits` và đặt `HardwareUnits.isInactive = 1` trong 1 Transaction khi `@pStatus = 'completed'`), `_Delete` (xóa con tường minh `RepairHardwareUnits` → `RepairReportDetails` → `Repairs`, chỉ cho phép khi `status = 'opened'` → `50009`), `_GetPrintDataById` (`OUTER APPLY` lấy Khoa/Phòng tại thời điểm `brokenDate` + `STRING_AGG` nhiều linh kiện + người ký `SystemSettings`), `sp_RepairReportDetails_GetSurveyUsers` (tra theo `SystemSettings.it_department_code`, 0 hardcode `295`). |
| `T1.13` | `db/tests/05_repairs.test.sql` | Tạo mới | Bộ kiểm thử `ROLLBACK` cho phiếu sửa chữa 3 linh kiện (TVP `tt_IdList`), `OUTER APPLY` Khoa/Phòng theo `brokenDate` + `STRING_AGG` in PDF, hoàn tất phiếu kèm `@pDetachAndDeactivateUnits = 1` (tự tháo & khóa cả 3 linh kiện hỏng trong 1 Transaction), xóa phiếu `opened` và chặn xóa phiếu `in-progress` (`50009`). |
| `T1.14` | `db/sql/procedures/06_sp_auth_audit_dash.sql` | Tạo mới | **19 Stored Procedures** Core Auth, Quản trị & Báo cáo: `sp_Auth_GetByUsername/GetAccountById/RecordLoginAttempt/ChangePassword` (khóa tạm 15 phút sau 5 lần sai), `sp_Accounts_GetPaged/GetById/Create/Update/ToggleLock/Unlock/ResetPassword` (chống tự khóa tài khoản của chính mình & chống khóa admin cuối cùng), `sp_SystemSettings_GetAll/Upsert` (`@pAppCode` + kiểm kiểu `int/bool`), `sp_AuditLogs_Create/GetPaged/Purge` (`@pAppCode` + lưu trữ 24 tháng), `sp_Dashboard_GetSummary` (4 recordsets), `sp_Reports_DeviceUsage` (ma trận Khoa × Loại + chi tiết 5.000 dòng), `sp_Reports_RepairSummary` (`COALESCE(actualRepairHours, expectedRepairHours)` & `estimatedCost`). |
| `T1.14` | `db/tests/06_auth_reports.test.sql` | Tạo mới | Bộ kiểm thử `ROLLBACK` cho `sp_Auth_*` (5 lần sai khóa 15p, đổi MK), `sp_Accounts_*` (chặn tự khóa `50009`), `sp_SystemSettings_*` (`@pAppCode`, chặn sai kiểu `int` `50001`), `sp_AuditLogs_*` (`@pAppCode`, dọn log > 24 tháng), `sp_Dashboard_GetSummary`, `sp_Reports_DeviceUsage`, `sp_Reports_RepairSummary`. |
| Docs | `docs/AS-IS-BASELINE.md` (v1.4), `CHANGELOG.md`, `docs/acceptance/PHASE-1B-REPORT.md` | Cập nhật / Tạo mới | Đồng bộ hiện trạng DB DEV (`v1.3 → v1.4`), ghi nhật ký `[3.0.0-phase1b]` và báo cáo nghiệm thu `🔒 GATE 1B`. |

---

## 2. Script & Output Kiểm thử Thật (Nguyên văn)

### 2.1 Chạy `node scripts/migrate.js` 2 lần liên tiếp & Chạy trọn bộ 7 File Test SQL (`02..06_*.test.sql`) trên `QuanLyThietBiCNTT_DEV`
```text
[INFO] Connecting to database "QuanLyThietBiCNTT_DEV"...
[OK] Connected to "QuanLyThietBiCNTT_DEV".
[OK] Bootstrapped/verified dbo.SchemaVersions.
[SKIP] V001__schema_versions_types_sessions.sql (checksum verified)
[SKIP] V002__accounts_audit_settings.sql (checksum verified)
[SKIP] V003__devicetypes_devices_hardwareunits.sql (checksum verified)
[SKIP] V004__hardware_history_and_repair_units.sql (checksum verified)
[SKIP] V005__assignments_repairs_constraints.sql (checksum verified)
[SKIP] V006__printer_ink_tables.sql (checksum verified)
[SKIP] V007__indexes.sql (checksum verified)
[PROC] 02_sp_master_data.sql (72 batch(es))...
[PROC] 03_sp_devices_units.sql (50 batch(es))...
[PROC] 04_sp_assignments.sql (16 batch(es))...
[PROC] 05_sp_repairs_print.sql (28 batch(es))...
[PROC] 06_sp_auth_audit_dash.sql (38 batch(es))...
[SUCCESS] Migration run completed on "QuanLyThietBiCNTT_DEV". Migrations applied: 0, skipped: 7, procedure files executed: 5.
[INFO] Connecting to database "QuanLyThietBiCNTT_DEV"...
[OK] Connected to "QuanLyThietBiCNTT_DEV".
[OK] Bootstrapped/verified dbo.SchemaVersions.
[SKIP] V001__schema_versions_types_sessions.sql (checksum verified)
[SKIP] V002__accounts_audit_settings.sql (checksum verified)
[SKIP] V003__devicetypes_devices_hardwareunits.sql (checksum verified)
[SKIP] V004__hardware_history_and_repair_units.sql (checksum verified)
[SKIP] V005__assignments_repairs_constraints.sql (checksum verified)
[SKIP] V006__printer_ink_tables.sql (checksum verified)
[SKIP] V007__indexes.sql (checksum verified)
[PROC] 02_sp_master_data.sql (72 batch(es))...
[PROC] 03_sp_devices_units.sql (50 batch(es))...
[PROC] 04_sp_assignments.sql (16 batch(es))...
[PROC] 05_sp_repairs_print.sql (28 batch(es))...
[PROC] 06_sp_auth_audit_dash.sql (38 batch(es))...
[SUCCESS] Migration run completed on "QuanLyThietBiCNTT_DEV". Migrations applied: 0, skipped: 7, procedure files executed: 5.

=== 1. Running all 7 SQL ROLLBACK Test Suites on QuanLyThietBiCNTT_DEV ===
[TEST PASS] 02_master_data.test.sql: PASS: 02_master_data.test.sql — All T1.8 assertions succeeded (0 rows modified).
[TEST PASS] 03_devices_quick_config.test.sql: PASS: 03_devices_quick_config.test.sql — All 7 T1.10 scenarios succeeded (0 rows modified).
[TEST PASS] 03_devices_read.test.sql: PASS: 03_devices_read.test.sql — All T1.9 assertions succeeded (0 rows modified).
[TEST PASS] 03_hardware_units.test.sql: PASS: 03_hardware_units.test.sql — All T1.11 assertions succeeded (0 rows modified).
[TEST PASS] 04_assignments.test.sql: PASS: 04_assignments.test.sql — All T1.12 assertions succeeded (0 rows modified).
[TEST PASS] 05_repairs.test.sql: PASS: 05_repairs.test.sql — All T1.13 assertions succeeded (0 rows modified).
[TEST PASS] 06_auth_reports.test.sql: Warning: Null value is eliminated by an aggregate or other SET operation. | PASS: 06_auth_reports.test.sql — All T1.14 assertions succeeded (0 rows modified).

BAD_SET_OPTS_COUNT: 0
ROW_COUNTS: [{"tableName":"Accounts","rowCountVal":"1"},{"tableName":"AuditLogs","rowCountVal":"0"},{"tableName":"Departments","rowCountVal":"41"},{"tableName":"DeviceAssignments","rowCountVal":"415"},{"tableName":"Devices","rowCountVal":"410"},{"tableName":"Devices_HardwareUnits","rowCountVal":"2123"},{"tableName":"DeviceTypes","rowCountVal":"6"},{"tableName":"Hardwares","rowCountVal":"121"},{"tableName":"HardwareTypes","rowCountVal":"8"},{"tableName":"HardwareUnits","rowCountVal":"2154"},{"tableName":"PrinterProfiles","rowCountVal":"0"},{"tableName":"PrinterServiceLogItems","rowCountVal":"0"},{"tableName":"PrinterServiceLogs","rowCountVal":"0"},{"tableName":"PrinterStockMovements","rowCountVal":"0"},{"tableName":"PrinterStockReceiptItems","rowCountVal":"0"},{"tableName":"PrinterStockReceipts","rowCountVal":"0"},{"tableName":"PrinterSupplies","rowCountVal":"0"},{"tableName":"RepairHardwareUnits","rowCountVal":"0"},{"tableName":"RepairReportDetails","rowCountVal":"0"},{"tableName":"Repairs","rowCountVal":"0"},{"tableName":"SchemaVersions","rowCountVal":"7"},{"tableName":"Sessions","rowCountVal":"0"},{"tableName":"SystemSettings","rowCountVal":"8"},{"tableName":"Users","rowCountVal":"11"}]
```

### 2.2 Kiểm tra Tĩnh Toàn bộ 101 Stored Procedures, 1 View & 7 File Test SQL (`02..06`)
Kiểm tra tự động 100% batch trong `db/sql/procedures/02..06_*.sql` và `db/tests/02..06_*.test.sql`:
- `101/101` Stored Procedures & `1/1` View có `SET ANSI_NULLS ON; SET QUOTED_IDENTIFIER ON;` trước `CREATE OR ALTER`.
- `101/101` Stored Procedures có `SET NOCOUNT ON; SET XACT_ABORT ON;` ở đầu thân SP.
- `101/101` Stored Procedures được gọi thực thi trực tiếp trong 7 bộ kiểm thử `ROLLBACK` (`02..06_*.test.sql`).
- `0` Dynamic SQL (`sp_executesql` / `EXEC(...)`).
- `0` `ON DELETE CASCADE`.
- `0` hardcode `deptId = 295` hay `deviceTypeId = 1`.
- `7/7` file test SQL bọc trong `BEGIN TRANSACTION ... ROLLBACK TRANSACTION` và chạy `100% PASS` trên `QuanLyThietBiCNTT_DEV`.

```text
{
  "procFiles": [
    "02_sp_master_data.sql",
    "03_sp_devices_units.sql",
    "04_sp_assignments.sql",
    "05_sp_repairs_print.sql",
    "06_sp_auth_audit_dash.sql"
  ],
  "testFiles": [
    "02_master_data.test.sql",
    "03_devices_quick_config.test.sql",
    "03_devices_read.test.sql",
    "03_hardware_units.test.sql",
    "04_assignments.test.sql",
    "05_repairs.test.sql",
    "06_auth_reports.test.sql"
  ],
  "totalProcs": 101,
  "totalViews": 1,
  "issuesCount": 0,
  "issues": []
}
```

### 2.3 Chứng minh Tương thích Ngược Ứng dụng EJS cũ `pre-v3.0` trên DB DEV (`NFR-08`)
Khởi chạy trực tiếp `node index.js` (bản EJS cũ `pre-v3.0`) trỏ vào `QuanLyThietBiCNTT_DEV` sau khi nạp trọn bộ `02..06_sp_*.sql`:
```text
PASS HTTP 200 GET / (3751 bytes)
PASS HTTP 200 GET /departments/ajax?page=1&limit=5 (961 bytes)
PASS HTTP 200 GET /device-types/ajax?page=1&limit=5 (1142 bytes)
PASS HTTP 200 GET /devices/ajax?page=1&limit=5 (7942 bytes)
PASS HTTP 200 GET /hardware-types/ajax?page=1&limit=5 (977 bytes)
PASS HTTP 200 GET /hardwares/ajax?page=1&limit=5 (1857 bytes)
PASS HTTP 200 GET /hardware-units/ajax?page=1&limit=5 (5038 bytes)
PASS HTTP 200 GET /device-hardware/ajax?page=1&limit=5 (6541 bytes)
PASS HTTP 200 GET /assignments/ajax?page=1&limit=5 (3902 bytes)
PASS HTTP 200 GET /repairs/ajax?page=1&limit=5 (239 bytes)
BAD_SET_OPTS_PROCS: 0
LEGACY_EJS_SMOKE_ALL_OK: true
```

### 2.4 Tự Kiểm tra Bảo mật & Chuẩn v3.0 (`self-audit.mjs --all`)
```text
QLTB v3.0 Self-Audit checked 111 file(s). Findings: 0
  [PASS] All automated checks passed (0 secrets/IPs, 0 external CDNs/Google Fonts, 0 dangerouslySetInnerHTML, 0 auth tokens in storage, 0 design-system coupling, 0 missing ESM .js extensions).
Exit code: 0
```

---

## 3. Bảng Đối chiếu `rowCounts` 24 Bảng (`NFR-06` — 0 Mất Dữ liệu)

| Nhóm | Bảng | Trước Phase 1B (Sau 1A) | Sau Phase 1B (DEV) | Ghi chú |
|---|---|---:|---:|---|
| Core (gốc) | `dbo.Departments` | 41 | 41 | **0 mất dữ liệu** (mọi test đều `ROLLBACK`) |
| Core (gốc) | `dbo.Users` | 11 | 11 | **0 mất dữ liệu** |
| Core (gốc) | `dbo.Sessions` | 0 | 0 | Giữ nguyên |
| Core (mới) | `dbo.SchemaVersions` | 7 | 7 | `V001–V007` giữ nguyên SHA-256 |
| Core (mới) | `dbo.Accounts` | 1 | 1 | Tài khoản `admin` seed ở Phase 1A |
| Core (mới) | `dbo.AuditLogs` | 0 | 0 | **0 dữ liệu rác từ test** |
| Core (mới) | `dbo.SystemSettings` | 8 | 8 | Đủ 8 khóa cấu hình mặc định |
| ITAM (gốc) | `dbo.DeviceTypes` | 6 | 6 | `IN` có `isPrinter = 1` |
| ITAM (gốc) | `dbo.Devices` | 410 | 410 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.HardwareTypes` | 8 | 8 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.Hardwares` | 121 | 121 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.HardwareUnits` | 2.154 | 2.154 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.Devices_HardwareUnits` | 2.123 | 2.123 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.DeviceAssignments` | 415 | 415 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.Repairs` | 0 | 0 | Giữ nguyên |
| ITAM (gốc) | `dbo.RepairReportDetails` | 0 | 0 | Giữ nguyên |
| ITAM (mới) | `dbo.RepairHardwareUnits` | 0 | 0 | Giữ nguyên |
| Printer (mới) | `7 bảng Printer*` | 0 | 0 | Giữ nguyên |

---

## 4. Bảng Checklist Nghiệm thu Phase 1B (`PASS / FAIL`)

| Mã | Tiêu chí Nghiệm thu (`IMPLEMENTATION-PLAN.md` Phase 1B) | Kết quả |
|---|---|---|
| `T1.8` | `02_sp_master_data.sql` (36 SP): `Departments` (`@pCodeSearch`), `DeviceTypes` (`isPrinter`), `HardwareTypes`, `Hardwares`, `Users` (tự sinh `Id` với `UPDLOCK/HOLDLOCK`, lọc theo `SystemSettings.it_department_code`), mọi `*_Delete` chặn FK bằng `THROW 50009`; `02_master_data.test.sql` chạy trên DEV **PASS** | **PASS** |
| `T1.9` | `03_sp_devices_units.sql` (Phần 1): View `vw_DeviceCurrentStatus` (4 trạng thái + `warrantyStatus`), `sp_Devices_GetPaged` (Nhóm A), `sp_Devices_GetProfile360` (5 recordsets), `sp_Devices_Delete` kiểm đủ 5 bảng; kèm `03_devices_read.test.sql` | **PASS** |
| `T1.10` | `03_sp_devices_units.sql` (Phần 2): `sp_Devices_SaveWithQuickConfig` (`@pWarrantyDate`, TVP `tt_HardwareItem`, chỉ bổ sung không tự gỡ, sinh mã `UPDLOCK/HOLDLOCK`, fallback `LK-<id>`, kiểm `rowVersion` → `50010`); kèm đủ 7 kịch bản trong `03_devices_quick_config.test.sql` | **PASS** |
| `T1.11` | `03_sp_devices_units.sql` (Phần 3): `HardwareUnits` (`VARCHAR(60)`, tự sinh mã, `serialNumber NULL`, `warrantyDate`), thuật toán diff `sp_DeviceHardwareUnits_UpdateAssigned` bảo toàn `attachedDate`, soft-detach `_Detach` chặn `50009` khi đang sửa mở; kèm `03_hardware_units.test.sql` | **PASS** |
| `T1.12` | `04_sp_assignments.sql` (8 SP): `Create`/`Update`/`Revoke`/`Transfer` (1 Transaction đóng cũ + mở mới, kiểm `rowVersion`) + `sp_DeviceAssignments_GetPrintDataById` (`STRING_AGG` + người ký `SystemSettings` khớp 21 thẻ `{{placeholder}}` mục 4.2); kèm `04_assignments.test.sql` | **PASS** |
| `T1.13` | `05_sp_repairs_print.sql` (14 SP): `Create`/`Update` (TVP `tt_IdList` → `RepairHardwareUnits`, `rowVersion`, tham số cuối `@pDetachAndDeactivateUnits BIT = 0` tự tháo & khóa linh kiện hỏng trong 1 Transaction khi `completed`), `Delete` (xóa con tường minh, chỉ `opened`), `GetPrintDataById` (`OUTER APPLY` theo `brokenDate` + `STRING_AGG`), `GetSurveyUsers` (theo `it_department_code`); kèm `05_repairs.test.sql` | **PASS** |
| `T1.14` | `06_sp_auth_audit_dash.sql` (19 SP): `sp_Auth_*` (5 lần sai khóa 15p), `sp_Accounts_*`, `sp_SystemSettings_GetAll/Upsert` (`@pAppCode`), `sp_AuditLogs_Create/GetPaged/Purge` (`@pAppCode`), `sp_Dashboard_GetSummary`, `sp_Reports_DeviceUsage`, `sp_Reports_RepairSummary`; kèm `06_auth_reports.test.sql` | **PASS** |
| Chuẩn SQL | `101/101` SP & `1/1` View có `SET ANSI_NULLS ON; SET QUOTED_IDENTIFIER ON;` và `SET NOCOUNT ON; SET XACT_ABORT ON;`; `0` Dynamic SQL; `0` `ON DELETE CASCADE`; đúng thứ tự `recordsets[]` mục 4.1 | **PASS** |
| `NFR-06` | Đối chiếu `rowCounts` 24 bảng trước/sau khi chạy 7 bộ kiểm thử `ROLLBACK` hoàn toàn khớp 100% (`0` mất dữ liệu, `0` dữ liệu rác) | **PASS** |
| `NFR-08` | App EJS cũ `pre-v3.0` (`index.js`) chạy bình thường `HTTP 200` trên 10/10 route kiểm thử với DB DEV sau khi nạp trọn bộ `02..06_sp_*.sql` | **PASS** |
| Audit | `self-audit.mjs --all` đạt `0` findings trên 111 files; `0` thao tác DDL/DML lên DB Production | **PASS** |
| UI/PDF | Không có thay đổi UI/PDF trong Phase 1B | **N/A** |

---

## 5. Quyết định `🔒 GATE 1B`
- [ ] **Chủ dự án phê duyệt `🔒 GATE 1B`** để mở **Phase 2A (`T2.1 – T2.5`: Xây dựng `server/` Express 5 Modular API Core)**.
