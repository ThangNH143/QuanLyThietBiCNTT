# Báo cáo Nghiệm thu Phase 0 — `🔒 GATE 0`

> **Dự án:** Hệ thống Quản lý Thiết bị CNTT (`QuanLyThietBiCNTT`) — Nền tảng WebApp v3.0  
> **Giai đoạn:** Phase 0 (`T0.1`, `T0.2`, `T0.3`) — Môi trường DEV, Chốt Baseline & Migration Runner  
> **Ngày hoàn tất:** 2026-11-27  
> **Nhánh Git:** `feature/v3.0` (Tag rollback: `pre-v3.0`, commit gốc tài liệu: `4c91849`)  
> **Cơ sở dữ liệu mục tiêu:** `QuanLyThietBiCNTT_DEV` (**0 thao tác DDL/DML lên Production `QuanLyThietBiCNTT`**)  
> **Trạng thái cổng:** **CHỜ CHỦ DỰ ÁN DUYỆT `🔒 GATE 0`** trước khi mở Phase 1A.

---

## 1. Phạm vi Thay đổi (Files Created / Modified)

| Task | File / Thư mục | Hành động | Mô tả |
|---|---|---|---|
| `T0.1` | SQL Server (`QuanLyThietBiCNTT_DEV`, `qltb_migrator`, `qltb_app`), Git (`pre-v3.0`, `feature/v3.0`), PATH Git | Hoàn tất bởi chủ dự án + AI xác minh | Restore DEV từ backup Prod, tạo 2 login phân quyền, commit docs `4c91849`, gắn tag `pre-v3.0`, chuyển nhánh `feature/v3.0`. |
| `T0.2` | `db/sql/baseline/01_server_version.json` … `09_views_triggers_types.json`, `10_preflight_checks.json`, `db/sql/baseline/procedures/*.sql` (81 SP) | Tạo mới (chỉ đọc) | Xuất toàn bộ schema, constraints, indexes, rowCounts, preflight và 81 Stored Procedures từ `QuanLyThietBiCNTT_DEV`. |
| `T0.3` | `package.json` | Chỉnh sửa | Thêm `"workspaces": ["server", "client"]` và scripts `migrate`, `seed:admin`, `dev`, `dev:server`, `dev:client`, `build`, `test`, `audit:self`. |
| `T0.3` | `.env.example` | Tạo mới | Đủ 22 biến môi trường chuẩn theo `docs/ARCHITECTURE.md` 5.1, 0 bí mật/IP thật. |
| `T0.3` | `scripts/migrate.js` | Tạo mới | Runner migration ESM: guard `_DEV` / `--prod --backup-confirmed`, tự bootstrap `dbo.SchemaVersions`, chạy `V*.sql` theo SHA-256 trong transaction, chạy `procedures/*.sql` tách `GO`. |
| Docs | `docs/AS-IS-BASELINE.md` (v1.3), `CHANGELOG.md`, `docs/acceptance/PHASE-0-REPORT.md` | Cập nhật / Tạo mới | Đồng bộ hiện trạng sau Phase 0 và lập báo cáo nghiệm thu `🔒 GATE 0`. |

---

## 2. Script & Output Kiểm thử Thật (Nguyên văn)

### 2.1 Xác minh T0.1 (Git, DB DEV & Phân quyền 2 Login)
```text
git version 2.52.0.windows.1
feature/v3.0
pre-v3.0
4c91849 docs: finalize v3.0 architecture and scrub plaintext credentials
cfc5bc2 Lần 20: Cập nhật lại toàn bộ file docs dự án sau khi rà soát 2 lần từ Argon và Opus 5.5

CONN_CTX: [{"dbName":"QuanLyThietBiCNTT_DEV","loginName":"qltb_migrator","isDbOwner":1}]
DEV_USERS_PERMS: [{"dbUser":"qltb_app","type_desc":"SQL_USER","explicitPerms":"CONNECT ON DATABASE:DB, DELETE ON OBJECT_OR_COLUMN:Sessions, INSERT ON OBJECT_OR_COLUMN:Sessions, SELECT ON OBJECT_OR_COLUMN:Sessions, UPDATE ON OBJECT_OR_COLUMN:Sessions, EXECUTE ON SCHEMA:dbo"},{"dbUser":"qltb_migrator","type_desc":"SQL_USER","explicitPerms":"CONNECT ON DATABASE:DB"}]
DEV_ROLES: [{"memberName":"qltb_migrator","roleName":"db_owner"}]
```

### 2.2 Xác minh T0.2 (Xuất Baseline `db/sql/baseline/` & Đối chiếu `docs/AS-IS-BASELINE.md`)
```text
=== T0.2 BASELINE EXPORT SUMMARY ===
DB: QuanLyThietBiCNTT_DEV | Compat: 140 | Version: 15.0.2000.5
Tables: 12
Columns: 98
Key Constraints: 21
Foreign Keys: 11
Indexes: 21
Stored Procedures: 81
Views/Triggers/Types: 0
Row Counts: [{"tableName":"Departments","rowCountVal":"41"},{"tableName":"DeviceAssignments","rowCountVal":"415"},{"tableName":"Devices","rowCountVal":"410"},{"tableName":"Devices_HardwareUnits","rowCountVal":"2123"},{"tableName":"DeviceTypes","rowCountVal":"6"},{"tableName":"Hardwares","rowCountVal":"121"},{"tableName":"HardwareTypes","rowCountVal":"8"},{"tableName":"HardwareUnits","rowCountVal":"2154"},{"tableName":"RepairReportDetails","rowCountVal":"0"},{"tableName":"Repairs","rowCountVal":"0"},{"tableName":"Sessions","rowCountVal":"4277"},{"tableName":"Users","rowCountVal":"11"}]
Preflight 05 (HardwareUnits): [{"totalUnits":2154,"emptySerial":0,"codeEqualsSerial":2154,"warranty1900Junk":2153,"warrantyReal":1,"maxUnitCodeLen":23,"maxSerialLen":23}]
Preflight 10 (Sessions): [{"totalSessions":4277,"activeSessions":0,"expiredSessions":4277}]
Preflight 11 (Broken procs): 6
Preflight 12 (Legacy procs): 10
Preflight 13 (Bad SET opts): 0
```
*(Ghi chú: 6 SP trong mục Preflight 11 gồm đúng 5 SP chết `sp_DeviceHardwareUnits_{Create,Update,Delete,GetAll,GetByDevice}` và 1 SP backup `sp_DeviceHardwareUnits_Delete_20251226` đã nằm trong danh sách 10 SP backup ở mục 12 — khớp 100% `docs/AS-IS-BASELINE.md`.)*

### 2.3 Xác minh T0.3 (3 Kịch bản Test `scripts/migrate.js`)
```text
=== TEST 1A: Default run on _DEV (bootstrap SchemaVersions) ===
[INFO] Connecting to database "QuanLyThietBiCNTT_DEV"...
[OK] Connected to "QuanLyThietBiCNTT_DEV".
[OK] Bootstrapped/verified dbo.SchemaVersions.
[INFO] No migration files found in db\sql\migrations.
[INFO] No procedure files found in db\sql\procedures.
[SUCCESS] Migration run completed on "QuanLyThietBiCNTT_DEV". Migrations applied: 0, skipped: 0, procedure files executed: 0.
EXIT_CODE_1A=0

=== TEST 2A: Guard blocks non-_DEV without flags ===
[GUARD BLOCKED] Refusing to run migrations against non-_DEV database "QuanLyThietBiCNTT".
  Target database MUST end with "_DEV".
  For authorized Production cutover, pass BOTH flags: --prod --backup-confirmed
EXIT_CODE_2A=1

=== TEST 2B: Guard blocks non-_DEV with only --prod (missing --backup-confirmed) ===
[GUARD BLOCKED] Refusing to run migrations against non-_DEV database "QuanLyThietBiCNTT".
  Target database MUST end with "_DEV".
  For authorized Production cutover, pass BOTH flags: --prod --backup-confirmed
EXIT_CODE_2B=1

=== TEST 1B & 3: Temp migration apply, idempotent skip, GO-split proc, and checksum mismatch ===
--- Run 1 (Apply V000 + GO-split proc) ---
[INFO] Connecting to database "QuanLyThietBiCNTT_DEV"...
[OK] Connected to "QuanLyThietBiCNTT_DEV".
[OK] Bootstrapped/verified dbo.SchemaVersions.
[APPLY] V000__phase0_smoke.sql (2 batch(es))...
[DONE] V000__phase0_smoke.sql
[PROC] 00_phase0_smoke.sql (2 batch(es))...
[SUCCESS] Migration run completed on "QuanLyThietBiCNTT_DEV". Migrations applied: 1, skipped: 0, procedure files executed: 1.
EXIT_CODE_1B_RUN1=0
--- Run 2 (Idempotent Skip V000) ---
[INFO] Connecting to database "QuanLyThietBiCNTT_DEV"...
[OK] Connected to "QuanLyThietBiCNTT_DEV".
[OK] Bootstrapped/verified dbo.SchemaVersions.
[SKIP] V000__phase0_smoke.sql (checksum verified)
[PROC] 00_phase0_smoke.sql (2 batch(es))...
[SUCCESS] Migration run completed on "QuanLyThietBiCNTT_DEV". Migrations applied: 0, skipped: 1, procedure files executed: 1.
EXIT_CODE_1B_RUN2=0
--- Run 3 (Tampered V000 -> Checksum Mismatch) ---
[INFO] Connecting to database "QuanLyThietBiCNTT_DEV"...
[OK] Connected to "QuanLyThietBiCNTT_DEV".
[OK] Bootstrapped/verified dbo.SchemaVersions.
[FAIL] CHECKSUM MISMATCH for migration "V000__phase0_smoke.sql": recorded=9c09d247ebf58a602635e37ddbff2d57217716eaeb21271f69de3dc84c3d0973, current=12740b97d7f4ea135865d7605bab1dacd60d50657b0c706f6e80bd60897669c5. Applied migration files are immutable; create a new V(n+1)__*.sql file instead.
EXIT_CODE_3=1

=== CLEANUP temp V000 row on _DEV & verify 12 core table rowCounts ===
SCHEMA_VERSIONS_ROWS_AFTER_CLEANUP: 0
```

### 2.4 Tự Kiểm tra Bảo mật & Chuẩn v3.0 (`self-audit.mjs --all`)
```text
QLTB v3.0 Self-Audit checked 87 file(s). Findings: 0
  [PASS] All automated checks passed (0 secrets/IPs, 0 external CDNs/Google Fonts, 0 dangerouslySetInnerHTML, 0 auth tokens in storage, 0 design-system coupling, 0 missing ESM .js extensions).
Exit code: 0
```

---

## 3. Bảng Đối chiếu `rowCounts` 12 Bảng Lõi (`NFR-06`)

| STT | Bảng | Production (`QuanLyThietBiCNTT`) | DEV trước T0.3 | DEV sau T0.3 | Trạng thái |
|---|---|---:|---:|---:|---|
| 1 | `dbo.Departments` | 41 | 41 | 41 | **MATCH** |
| 2 | `dbo.DeviceAssignments` | 415 | 415 | 415 | **MATCH** |
| 3 | `dbo.Devices` | 410 | 410 | 410 | **MATCH** |
| 4 | `dbo.Devices_HardwareUnits` | 2.123 | 2.123 | 2.123 | **MATCH** |
| 5 | `dbo.DeviceTypes` | 6 | 6 | 6 | **MATCH** |
| 6 | `dbo.Hardwares` | 121 | 121 | 121 | **MATCH** |
| 7 | `dbo.HardwareTypes` | 8 | 8 | 8 | **MATCH** |
| 8 | `dbo.HardwareUnits` | 2.154 | 2.154 | 2.154 | **MATCH** |
| 9 | `dbo.RepairReportDetails` | 0 | 0 | 0 | **MATCH** |
| 10 | `dbo.Repairs` | 0 | 0 | 0 | **MATCH** |
| 11 | `dbo.Sessions` | 4.277 | 4.277 | 4.277 | **MATCH** |
| 12 | `dbo.Users` | 11 | 11 | 11 | **MATCH** |
| + | `dbo.SchemaVersions` *(bootstrap DEV)* | *(không tồn tại trên Prod)* | — | 0 | **READY FOR V001** |

---

## 4. Bảng Checklist Nghiệm thu Phase 0 (`PASS / FAIL`)

| Mã | Tiêu chí Nghiệm thu (`IMPLEMENTATION-PLAN.md` Phase 0) | Kết quả |
|---|---|---|
| `T0.1` | PATH Git đã cấu hình, commit tài liệu v3.0 (`4c91849`), tag `pre-v3.0`, nhánh `feature/v3.0` | **PASS** |
| `T0.1` | Backup Prod → Restore `QuanLyThietBiCNTT_DEV` khớp 100% 12/12 bảng (`NFR-06`) | **PASS** |
| `T0.1` | 2 SQL login `qltb_migrator` (`db_owner`) & `qltb_app` (`EXECUTE` trên `dbo` + CRUD `dbo.Sessions`) hoạt động trên DEV | **PASS** |
| `T0.2` | Xuất chỉ đọc nguyên trạng DEV vào `db/sql/baseline/` (12 bảng, 81 SP, preflight) khớp 100% `docs/AS-IS-BASELINE.md` | **PASS** |
| `T0.3` | Root `package.json` có `"workspaces": ["server", "client"]` và đủ scripts tiện ích | **PASS** |
| `T0.3` | `.env.example` đủ 22 biến chuẩn (`ARCHITECTURE.md` 5.1), 0 bí mật/IP thật | **PASS** |
| `T0.3` | `scripts/migrate.js` bootstrap `dbo.SchemaVersions`, test PASS đủ 3 kịch bản (`_DEV` + skip idempotent, chặn non-`_DEV`, báo lỗi sai SHA-256) | **PASS** |
| Audit | `node .agents/skills/qltb-task-execution/scripts/self-audit.mjs --all` đạt `0` findings | **PASS** |
| Safety | Production `QuanLyThietBiCNTT` chưa bị đụng chạm bất kỳ lệnh DDL/DML nào | **PASS** |
| UI/PDF | Không có thay đổi UI/PDF trong Phase 0 (không áp dụng ảnh chụp UI) | **N/A** |

---

## 5. Quyết định `🔒 GATE 0`
- [ ] **Chủ dự án phê duyệt `🔒 GATE 0`** để mở **Phase 1A (`T1.1 – T1.7`: DB Migrations `V001–V007` trên `QuanLyThietBiCNTT_DEV`)**.
