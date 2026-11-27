# Báo cáo Nghiệm thu Phase 1A — `🔒 GATE 1A`

> **Dự án:** Hệ thống Quản lý Thiết bị CNTT (`QuanLyThietBiCNTT`) — Nền tảng WebApp v3.0  
> **Giai đoạn:** Phase 1A (`T1.1` → `T1.6 & T1.7`) — DB Migrations `V001–V007`, Làm sạch Dữ liệu, `passwordHash.js`, `seed-admin.js` & Indexes  
> **Ngày hoàn tất:** 2026-11-27  
> **Nhánh Git:** `feature/v3.0`  
> **Cơ sở dữ liệu mục tiêu:** `QuanLyThietBiCNTT_DEV` (**0 thao tác DDL/DML lên Production `QuanLyThietBiCNTT`**)  
> **Trạng thái cổng:** **CHỜ CHỦ DỰ ÁN DUYỆT `🔒 GATE 1A`** trước khi mở Phase 1B (`T1.8–T1.14`: Stored Procedures & Test SQL).

---

## 1. Phạm vi Thay đổi (Files Created / Modified)

| Task | File | Hành động | Mô tả |
|---|---|---|---|
| `T1.1` | `db/sql/migrations/V001__schema_versions_types_sessions.sql` | Tạo mới | Idempotent `SchemaVersions` & `Sessions`, dọn 4.277 phiên hết hạn, tạo 3 TVP (`tt_IdList`, `tt_HardwareItem`, `tt_SupplyQty`) + quyền `EXECUTE` cho `qltb_app`. |
| `T1.2` | `db/sql/migrations/V002__accounts_audit_settings.sql` | Tạo mới | Tạo `Accounts` (+ `UX_Accounts_UserId`), `AuditLogs` (`appCode DEFAULT 'itam'`), `SystemSettings` (`appCode DEFAULT 'global'` + seed 8 khóa mặc định). |
| `T1.2` | `server/src/shared/passwordHash.js` | Tạo mới | Băm/xác thực mật khẩu bằng `crypto.scrypt` + `timingSafeEqual` + `generateTemporaryPassword`. |
| `T1.2` | `scripts/seed-admin.js` | Tạo mới | Seed tài khoản `admin` ban đầu (`mustChangePassword = 1`, in mật khẩu tạm 1 lần, idempotent, guard `_DEV`). |
| `T1.2` | `server/tests/shared/passwordHash.test.js` | Tạo mới | Unit tests (`node:test`) cho `hashPassword`, `verifyPassword`, `generateTemporaryPassword`. |
| `T1.3` | `db/sql/migrations/V003__devicetypes_devices_hardwareunits.sql` | Tạo mới | `DeviceTypes.isPrinter` (`1` cho `'IN'`); `Devices.warrantyDate` & `rowVersion`; `HardwareUnits` làm sạch 2.153 dòng `1900-01-01 → NULL`, nới `code` → `VARCHAR(60)`, tra động DROP UQ `serialNumber` → `VARCHAR(100) NULL` + `UX_HardwareUnits_SerialNumber_NotNull`. |
| `T1.4` | `db/sql/migrations/V004__hardware_history_and_repair_units.sql` | Tạo mới | `Devices_HardwareUnits` thêm `attachedDate`/`detachedDate`, tra động DROP UQ → `UX_Devices_HardwareUnits_ActiveUnit`; tạo `RepairHardwareUnits`. |
| `T1.5` | `db/sql/migrations/V005__assignments_repairs_constraints.sql` | Tạo mới | `DeviceAssignments` thêm `rowVersion` + `UX_DeviceAssignments_ActiveDevice`; `Repairs` thêm `rowVersion`, `CK_Repairs_Status`, `FK_Repairs_Users`. |
| `T1.6` | `db/sql/migrations/V006__printer_ink_tables.sql` | Tạo mới | Tạo đủ 7 bảng Máy in/Mực (`PrinterSupplies`, `PrinterStockReceipts` + `UX_PrinterStockReceipts_Code_Active`, `PrinterStockReceiptItems`, `PrinterStockMovements`, `PrinterProfiles`, `PrinterServiceLogs`, `PrinterServiceLogItems`), `0` `ON DELETE CASCADE`. |
| `T1.7` | `db/sql/migrations/V007__indexes.sql` | Tạo mới | Tạo 23 Non-Clustered Indexes trên các cột FK, trạng thái, ngày và `IX_AuditLogs_AppCode_CreatedAt`. |
| Docs | `CHANGELOG.md`, `docs/acceptance/PHASE-1A-REPORT.md` | Cập nhật / Tạo mới | Ghi nhật ký `[3.0.0-phase1a]` và báo cáo nghiệm thu `🔒 GATE 1A`. |

---

## 2. Script & Output Kiểm thử Thật (Nguyên văn)

### 2.1 T1.1 (`V001`) — Chạy 2 lần liên tiếp + Kiểm tra TVP & `Sessions`
```text
=== T1.1: Run migrate.js #1 ===
[APPLY] V001__schema_versions_types_sessions.sql (8 batch(es))...
[DONE] V001__schema_versions_types_sessions.sql
[SUCCESS] Migration run completed on "QuanLyThietBiCNTT_DEV". Migrations applied: 1, skipped: 0, procedure files executed: 0.
RUN1_EXIT=0

=== T1.1: Run migrate.js #2 (must skip 100%) ===
[SKIP] V001__schema_versions_types_sessions.sql (checksum verified)
[SUCCESS] Migration run completed on "QuanLyThietBiCNTT_DEV". Migrations applied: 0, skipped: 1, procedure files executed: 0.
RUN2_EXIT=0

TVPS: [{"name":"tt_HardwareItem"},{"name":"tt_IdList"},{"name":"tt_SupplyQty"}]
SESSIONS: [{"total":0,"expired":null}]
TVP_TEST: [{"idListCnt":2,"hwQtyBlocked":true,"supplyQtyBlocked":true}]
```

### 2.2 T1.2 (`V002`, `passwordHash.js`, `seed-admin.js`)
```text
$ node --test server/tests/shared/passwordHash.test.js
✔ hashPassword creates valid scrypt format <= 255 chars and unique salts (159.6728ms)
✔ verifyPassword rejects wrong input, tampered hash, and malformed values (151.761ms)
✔ hashPassword rejects empty or non-string inputs (0.8716ms)
✔ generateTemporaryPassword produces strong random passwords with all char classes (0.5436ms)
ℹ tests 4 | pass 4 | fail 0

=== T1.2: Run migrate.js #1 & #2 ===
MIG1_EXIT=0 (Migrations applied: 1, skipped: 1)
MIG2_EXIT=0 (Migrations applied: 0, skipped: 2)

=== T1.2: Run seed-admin.js #1 & #2 ===
[CREATED] Initial admin account created on "QuanLyThietBiCNTT_DEV":
  id                 : 1
  username           : admin
  role               : admin
  mustChangePassword : 1
  temporaryPassword  : <masked_one_time_temp_password>
SEED1_EXIT=0

[SKIP] Account "admin" already exists on "QuanLyThietBiCNTT_DEV" (id=1, role=admin). No changes made.
SEED2_EXIT=0

SYSTEM_SETTINGS_COUNT: 8
SYSTEM_SETTINGS: [default_admin_head_name(global), default_director_name(global), default_finance_head_name(global), default_it_rep_name(itam), it_department_code(global='PCNTT'), printer_cartridge_warn_refills(itam='5'), printer_drum_warn_refills(itam='3'), warranty_expiring_days(itam='30')]
V002_CONSTRAINTS_TEST: [{"badRoleBlocked":true,"twoNullUserIdsOk":true,"dupUserIdBlocked":true,"defaultAppCode":"itam","badTypeBlocked":true}]
```

### 2.3 T1.3 (`V003`), T1.4 (`V004`), T1.5 (`V005`) — Chạy 2 lần mỗi bước + ROLLBACK Tests
```text
=== T1.3 (V003) ===
MIG1_EXIT=0 (Migrations applied: 1, skipped: 2) | MIG2_EXIT=0 (Migrations applied: 0, skipped: 3)
DEVICE_TYPES: [{"id":1,"code":"IN","name":"Máy In","isPrinter":true}, ... 5 loại còn lại isPrinter:false]
V003_STATS: [{"devicesCnt":410,"unitsCnt":2154,"junk1900Cnt":0,"realWarrantyCnt":1,"huCodeLen":60,"serialNullable":true}]
V003_ROLLBACK_TEST: [{"twoNullSerialsOk":true,"longCodeOk":true,"dupSerialBlocked":true}]

=== T1.4 (V004) ===
MIG1_EXIT=0 (Migrations applied: 1, skipped: 3) | MIG2_EXIT=0 (Migrations applied: 0, skipped: 4)
DH_COUNT: [{"dhCount":2123}]
V004_ROLLBACK_TEST: [{"dualActiveBlocked":true,"moveWithHistoryOk":true,"historyRows":2,"dupPairBlocked":true}]

=== T1.5 (V005) ===
MIG1_EXIT=0 (Migrations applied: 1, skipped: 4) | MIG2_EXIT=0 (Migrations applied: 0, skipped: 5)
DA_COUNT: [{"daCount":415}]
V005_ROLLBACK_TEST: [{"dupActiveAssignBlocked":true,"revokedAssignOk":true,"badStatusBlocked":true,"badUserFkBlocked":true,"validRepairOk":true}]
```

### 2.4 T1.6 & T1.7 (`V006` & `V007`) — 24 Bảng, 0 CASCADE, 5 Filtered Unique Indexes, 23 NCI & ROLLBACK Tests
```text
=== T1.6 & T1.7 (V006 & V007) ===
MIG1_EXIT=0 (Migrations applied: 2, skipped: 5)
MIG2_EXIT=0 (Migrations applied: 0, skipped: 7)

TOTAL_TABLES: 24
CASCADE_FKS: []
FILTERED_UNIQUE_INDEXES: 5 (UX_Accounts_UserId, UX_DeviceAssignments_ActiveDevice, UX_Devices_HardwareUnits_ActiveUnit, UX_HardwareUnits_SerialNumber_NotNull, UX_PrinterStockReceipts_Code_Active)
NONCLUSTERED_INDEXES_COUNT: 23 (gồm IX_AuditLogs_AppCode_CreatedAt trên AuditLogs(appCode, createdAt DESC))
SCHEMA_VERSIONS: 7 rows (V001..V007)
V006_ROLLBACK_TEST: [{"badSupTypeBlocked":true,"dupRecBlocked":true,"reuseCanceledRecOk":true,"badRecQtyBlocked":true,"badMoveBlocked":true,"badConnBlocked":true,"badActionBlocked":true,"badLogQtyBlocked":true}]
```

### 2.5 Chứng minh Tương thích Ngược Ứng dụng EJS cũ `pre-v3.0` trên DB DEV (`NFR-08`)
Khởi chạy trực tiếp `node index.js` (bản EJS cũ) trỏ vào `QuanLyThietBiCNTT_DEV` sau khi chạy xong `V001–V007`:
```text
PASS HTTP 200 GET / (3670 bytes)
PASS HTTP 200 GET /departments/ajax?page=1&limit=5 (939 bytes)
PASS HTTP 200 GET /device-types/ajax?page=1&limit=5 (1099 bytes)
PASS HTTP 200 GET /devices/ajax?page=1&limit=5 (2707 bytes)
PASS HTTP 200 GET /hardware-types/ajax?page=1&limit=5 (930 bytes)
PASS HTTP 200 GET /hardwares/ajax?page=1&limit=5 (1588 bytes)
PASS HTTP 200 GET /hardware-units/ajax?page=1&limit=5 (2435 bytes)
PASS HTTP 200 GET /device-hardware/ajax?page=1&limit=5 (6423 bytes)
PASS HTTP 200 GET /assignments/ajax?page=1&limit=5 (3260 bytes)
PASS HTTP 200 GET /repairs/ajax?page=1&limit=5 (228 bytes)
BAD_SET_OPTS_PROCS: 0
LEGACY_EJS_SMOKE_ALL_OK: true
```

### 2.6 Tự Kiểm tra Bảo mật & Chuẩn v3.0 (`self-audit.mjs --all`)
```text
QLTB v3.0 Self-Audit checked 98 file(s). Findings: 0
  [PASS] All automated checks passed (0 secrets/IPs, 0 external CDNs/Google Fonts, 0 dangerouslySetInnerHTML, 0 auth tokens in storage, 0 design-system coupling, 0 missing ESM .js extensions).
Exit code: 0
```

---

## 3. Bảng Đối chiếu `rowCounts` 24 Bảng (`NFR-06` — 0 Mất Dữ liệu)

| Nhóm | Bảng | Trước Phase 1A (Baseline) | Sau Phase 1A (DEV) | Ghi chú |
|---|---|---:|---:|---|
| Core (gốc) | `dbo.Departments` | 41 | 41 | **0 mất dữ liệu** |
| Core (gốc) | `dbo.Users` | 11 | 11 | **0 mất dữ liệu** |
| Core (gốc) | `dbo.Sessions` | 4.277 *(100% hết hạn)* | 0 | **Dọn sạch phiên hết hạn (`V001`)** |
| Core (mới) | `dbo.SchemaVersions` | 0 | 7 | `V001–V007` đã ghi SHA-256 |
| Core (mới) | `dbo.Accounts` | — | 1 | Seed `admin` (`mustChangePassword=1`) |
| Core (mới) | `dbo.AuditLogs` | — | 0 | Mới (`V002`, `appCode DEFAULT 'itam'`) |
| Core (mới) | `dbo.SystemSettings` | — | 8 | Seed đủ 8 khóa mặc định (`V002`) |
| ITAM (gốc) | `dbo.DeviceTypes` | 6 | 6 | `IN` có `isPrinter = 1` (`V003`) |
| ITAM (gốc) | `dbo.Devices` | 410 | 410 | Thêm `warrantyDate`, `rowVersion` (`V003`) |
| ITAM (gốc) | `dbo.HardwareTypes` | 8 | 8 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.Hardwares` | 121 | 121 | **0 mất dữ liệu** |
| ITAM (gốc) | `dbo.HardwareUnits` | 2.154 | 2.154 | `warrantyDate = '1900-01-01'`: **2.153 → 0** |
| ITAM (gốc) | `dbo.Devices_HardwareUnits` | 2.123 | 2.123 | Thêm `attachedDate`, `detachedDate`, `UX_*` |
| ITAM (gốc) | `dbo.DeviceAssignments` | 415 | 415 | Thêm `rowVersion`, `UX_*` |
| ITAM (gốc) | `dbo.Repairs` | 0 | 0 | Thêm `rowVersion`, `CK_Repairs_Status`, `FK_Repairs_Users` |
| ITAM (gốc) | `dbo.RepairReportDetails` | 0 | 0 | **0 mất dữ liệu** |
| ITAM (mới) | `dbo.RepairHardwareUnits` | — | 0 | Mới (`V004`) |
| Printer (mới) | `dbo.PrinterSupplies` | — | 0 | Mới (`V006`) |
| Printer (mới) | `dbo.PrinterStockReceipts` | — | 0 | Mới (`V006`) |
| Printer (mới) | `dbo.PrinterStockReceiptItems` | — | 0 | Mới (`V006`) |
| Printer (mới) | `dbo.PrinterStockMovements` | — | 0 | Mới (`V006`) |
| Printer (mới) | `dbo.PrinterProfiles` | — | 0 | Mới (`V006`) |
| Printer (mới) | `dbo.PrinterServiceLogs` | — | 0 | Mới (`V006`) |
| Printer (mới) | `dbo.PrinterServiceLogItems` | — | 0 | Mới (`V006`) |

---

## 4. Bảng Checklist Nghiệm thu Phase 1A (`PASS / FAIL`)

| Mã | Tiêu chí Nghiệm thu (`IMPLEMENTATION-PLAN.md` Phase 1A) | Kết quả |
|---|---|---|
| `T1.1` | `V001`: `migrate.js` chạy 2 lần (lần 2 skip 100%), đủ 3 TVP, `Sessions` hết hạn = `0` | **PASS** |
| `T1.2` | `V002`: 3 bảng Core (`Accounts`, `AuditLogs`, `SystemSettings` 8 dòng); `passwordHash.test.js` 4/4 PASS; `seed-admin.js` chạy 2 lần (lần 2 skip) | **PASS** |
| `T1.3` | `V003`: `DeviceTypes.isPrinter=1` cho `IN`, `Devices=410`, `HardwareUnits=2.154`, `warrantyDate='1900-01-01'` giảm `2.153 → 0`, `code VARCHAR(60)`, ROLLBACK test 2 `NULL` serial PASS & trùng serial bị chặn | **PASS** |
| `T1.4` | `V004`: `Devices_HardwareUnits=2.123`, `RepairHardwareUnits` tạo đúng, ROLLBACK test gỡ/gắn giữ lịch sử & chặn gắn 2 máy đồng thời PASS | **PASS** |
| `T1.5` | `V005`: `DeviceAssignments=415`, ROLLBACK test chặn gán active trùng, chặn `Repairs.status` sai & `userResolveId` sai PASS | **PASS** |
| `T1.6 & T1.7` | `V006` & `V007`: đủ **24 bảng**, `0` `ON DELETE CASCADE`, 5 Filtered Unique Indexes, 23 NCI (gồm `IX_AuditLogs_AppCode_CreatedAt`), `migrate.js` skip 7/7 | **PASS** |
| `NFR-06` | Đối chiếu 12 bảng gốc không mất dữ liệu (trừ dọn 4.277 phiên `Sessions` hết hạn có chủ đích) | **PASS** |
| `NFR-08` | App EJS cũ `pre-v3.0` (`index.js`) chạy bình thường `HTTP 200` trên 10/10 route kiểm thử với DB DEV sau `V001–V007` | **PASS** |
| Audit | `self-audit.mjs --all` đạt `0` findings; `0` thao tác DDL/DML lên DB Production | **PASS** |
| UI/PDF | Không có thay đổi UI/PDF trong Phase 1A | **N/A** |

---

## 5. Quyết định `🔒 GATE 1A`
- [ ] **Chủ dự án phê duyệt `🔒 GATE 1A`** để mở **Phase 1B (`T1.8 – T1.14`: Chuẩn hóa Toàn bộ Stored Procedures & Kiểm thử SQL trên `QuanLyThietBiCNTT_DEV`)**.
