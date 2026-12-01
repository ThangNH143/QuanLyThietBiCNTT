# RUNBOOK-GO-LIVE.md — Quy trình Cutover Production & Rollback Khẩn cấp (`pre-v3.0` → `v3.0`, vận hành bằng NSSM)

> **Dự án:** Hệ thống Quản lý Thiết bị CNTT (`QuanLyThietBiCNTT` v3.0 — Nền tảng WebApp Nội bộ BVĐKKV Long Khánh)  
> **Phiên bản:** 1.1 (Chuyển quy trình chạy dịch vụ Production sang **NSSM — Windows Service** thay cho PM2, giữ nguyên toàn bộ chuẩn bảo mật `.env`, Graceful Shutdown 15 giây, xoay vòng log tự động và Rollback `< 3 phút`)  
> **Cập nhật lần cuối:** 2026-12-01  
> **Tham chiếu:** `docs/ARCHITECTURE.md` (Mục 2.3, 3.3, 5.1), `docs/IMPLEMENTATION-PLAN.md` (Phase 8), `docs/PROJECT-RULES.md` (Mục 3, 4, 12.3)

> [!CAUTION]
> **QUY TẮC AN TOÀN PRODUCTION TUYỆT ĐỐI:**
> 1. **CHỈ THỰC HIỆN** quy trình này sau khi Chủ dự án ký duyệt **`🔒 GATE 8`** tại `docs/acceptance/PHASE-8-REPORT.md`.
> 2. **BẮT BUỘC** tạo bản sao lưu toàn phần (`BACKUP DATABASE`) và xác minh toàn vẹn (`RESTORE VERIFYONLY`) **TRƯỚC** khi chạy `migrate.js --prod --backup-confirmed`.
> 3. **TUYỆT ĐỐI KHÔNG** ghi IP máy chủ thật, mật khẩu, tên SQL login thật hay `SESSION_SECRET` vào Git (`web.config`, `.env.example`, tài liệu, script) hay vào `AppEnvironmentExtra` của NSSM — toàn bộ bí mật chỉ nằm trong file `.env` cục bộ trên máy chủ.
> 4. Mọi lệnh `nssm` phải chạy trong **PowerShell với quyền Administrator (`Run as Administrator`)**.

---

## 0. Thông số Cửa sổ Triển khai & Điều kiện Tiên quyết

| Hạng mục | Tiêu chuẩn Bắt buộc |
|---|---|
| **Cửa sổ bảo trì khuyến nghị** | Ngoài giờ hành chính (vd: `17:30 – 18:30` hoặc cuối tuần), tổng thời gian ngừng phục vụ dự kiến **`< 5 phút`**. |
| **Mốc bảo toàn mã nguồn cũ** | Git tag **`pre-v3.0`** đã tạo và kiểm chứng (chứa trọn bộ ứng dụng EJS v2 cũ để rollback tức thì). |
| **Tương thích ngược DB (NFR-08)** | Toàn bộ migration `V001–V008` và Stored Procedures `02..08` bảo toàn 100% dữ liệu 12 bảng gốc và giữ tương thích ngược với `pre-v3.0` (cho phép **Soft-Rollback mã nguồn trong `< 3 phút`** mà không mất dữ liệu mới). |
| **Phân quyền SQL Server (Least Privilege)** | 2 login tách biệt trên `QuanLyThietBiCNTT`:<br>• **`qltb_migrator`** (`db_owner`) — **CHỈ dùng tạm** lúc chạy `scripts/migrate.js`.<br>• **`qltb_app`** (`EXECUTE ON SCHEMA::dbo` + `EXECUTE` trên 3 TVP `tt_*` + `SELECT/INSERT/UPDATE/DELETE` riêng trên `dbo.Sessions`) — dùng cho runtime Node.js API Server. |
| **Thành phần Hạ tầng trên Windows Server** | Node.js `v24.x` (`C:\Program Files\nodejs\node.exe`), **NSSM** (`nssm version`, chạy 1 tiến trình Windows Service duy nhất tên `QuanLyThietBiCNTT`), IIS + URL Rewrite + Application Request Routing (ARR Proxy), LibreOffice (`C:\Program Files\LibreOffice\program\soffice.exe`). |

---

## 1. Bước 1 — Sao lưu Toàn phần Production & Chốt Mốc `rowCounts` Trước Cutover

> Thực hiện trên SQL Server (SSMS hoặc `sqlcmd`) bằng tài khoản DBA có quyền `BACKUP DATABASE`.

### 1.1 Chụp mốc số dòng 12 bảng gốc trước Cutover (NFR-06)
```sql
USE [QuanLyThietBiCNTT];
GO
SELECT t.name AS tableName, SUM(p.rows) AS rowCountBefore
FROM sys.tables t
JOIN sys.partitions p ON t.object_id = p.object_id AND p.index_id IN (0, 1)
WHERE t.schema_id = SCHEMA_ID('dbo')
GROUP BY t.name
ORDER BY t.name;
GO
```
*(Lưu kết quả ra biên bản Cutover. Kỳ vọng khớp baseline `Devices`, `HardwareUnits`, `Devices_HardwareUnits`, `DeviceAssignments`, `Departments`, `Users`...)*

### 1.2 Backup toàn phần & Kiểm tra toàn vẹn (`RESTORE VERIFYONLY`)
```sql
-- Thay <BACKUP_DIR> bằng thư mục sao lưu chuẩn trên máy chủ SQL (vd: D:\SQLBackups\QuanLyThietBiCNTT)
DECLARE @bakPath NVARCHAR(400) = N'<BACKUP_DIR>\QuanLyThietBiCNTT_PreV3_' +
    CONVERT(VARCHAR(8), GETDATE(), 112) + '_' +
    REPLACE(CONVERT(VARCHAR(8), GETDATE(), 108), ':', '') + N'.bak';

BACKUP DATABASE [QuanLyThietBiCNTT]
TO DISK = @bakPath
WITH FORMAT, INIT, COMPRESSION, CHECKSUM,
     NAME = N'QuanLyThietBiCNTT Full Backup Before v3.0 Cutover';

RESTORE VERIFYONLY FROM DISK = @bakPath WITH CHECKSUM;
GO
```
> **Điều kiện qua Bước 1:** `RESTORE VERIFYONLY` báo `The backup set on file 1 is valid.` — **KHÔNG ĐƯỢC TIẾP TỤC** nếu bước này lỗi.

### 1.3 Kiểm tra/Tạo 2 SQL Login Phân quyền trên Production (`qltb_migrator` & `qltb_app`)
*(Bỏ qua nếu đã tạo sẵn trên Production từ giai đoạn chuẩn bị hạ tầng)*:
```sql
USE [QuanLyThietBiCNTT];
GO
-- 1. qltb_migrator (chỉ dùng chạy migrate.js)
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'qltb_migrator')
BEGIN
    CREATE USER [qltb_migrator] FOR LOGIN [qltb_migrator];
    ALTER ROLE [db_owner] ADD MEMBER [qltb_migrator];
END
GO
-- 2. qltb_app (tài khoản runtime tối thiểu quyền — cấp tiếp EXECUTE 3 TVP sau khi chạy V001)
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'qltb_app')
BEGIN
    CREATE USER [qltb_app] FOR LOGIN [qltb_app];
END
GRANT EXECUTE ON SCHEMA::[dbo] TO [qltb_app];
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::[dbo].[Sessions] TO [qltb_app];
GO
```

---

## 2. Bước 2 — Tạm dừng Dịch vụ NSSM cũ, Đồng bộ Mã nguồn v3.0 & Kiểm tra `.env`

> Mở **PowerShell (Run as Administrator)** tại thư mục ứng dụng `<APP_DIR>` (vd: `C:\inetpub\wwwroot\QuanLyThietBiCNTT` hoặc thư mục thực tế trên máy chủ).

### 2.1 Sao lưu cấu hình hiện hữu & Tạm dừng dịch vụ cũ
```powershell
cd <APP_DIR>
$serviceName = "QuanLyThietBiCNTT"

# 1. Lưu dự phòng web.config hiện hữu
Copy-Item .\web.config .\web.config.pre-v3.bak -Force

# 2. Nếu dịch vụ NSSM cũ đang tồn tại -> xuất cấu hình dự phòng & tạm dừng dịch vụ
if (Get-Service -Name $serviceName -ErrorAction SilentlyContinue) {
    nssm dump $serviceName | Out-File -FilePath .\nssm-pre-v3.backup.txt -Encoding utf8
    nssm stop $serviceName
    nssm status $serviceName
}
# (Lưu ý: nếu bản cũ đang chạy bằng tiến trình khác như PM2 hoặc node chạy tay, dừng hẳn tiến trình đó để giải phóng cổng 3000)
```

### 2.2 Chuyển mã nguồn sang bản phát hành v3.0 & Cài đặt phụ thuộc
```powershell
git fetch --all --tags
git checkout main
git pull origin main
# (Hoặc checkout đúng tag phát hành v3.0.0 sau khi merge feature/v3.0 vào main)

# Cài đặt chuẩn theo package-lock.json đã kiểm toán 0 lỗ hổng
npm.cmd ci --legacy-peer-deps
```

### 2.3 Kiểm tra đủ 22 biến môi trường trong `.env` (`ARCHITECTURE.md` 5.1)
Đảm bảo file `.env` tại thư mục gốc `<APP_DIR>\.env` có đầy đủ các khóa chuẩn (`server/src/config/env.js` tự động nạp `<APP_DIR>\.env` khi NSSM chạy `node.exe server\src\server.js`, nên **KHÔNG** khai báo mật khẩu vào NSSM):
```ini
NODE_ENV=production
PORT=3000
APP_BASE_PATH=/QuanLyThietBiCNTT
VITE_BASE_PATH=/QuanLyThietBiCNTT/

DB_HOST=<sql_server_host>
DB_PORT=1433
DB_DATABASE=QuanLyThietBiCNTT
DB_USER=qltb_app
DB_PASSWORD=<qltb_app_strong_password>
DB_ENCRYPT=false
DB_POOL_MIN=5
DB_POOL_MAX=50

SESSION_SECRET=<random_64_hex_chars_from_crypto_randomBytes_32>
SESSION_COOKIE_NAME=bv_lk.sid
SESSION_COOKIE_PATH=/
SESSION_TTL_HOURS=8
COOKIE_SECURE=false
CORS_ORIGINS=

LIBREOFFICE_PATH=C:\Program Files\LibreOffice\program\soffice.exe
PDF_MAX_CONCURRENT=2
PDF_QUEUE_LIMIT=20
PDF_TIMEOUT_MS=60000
```
Sinh khóa `SESSION_SECRET` ngẫu nhiên 64 ký tự (nếu chưa có):
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Kiểm tra Fail-Fast config trước khi chạy:
```powershell
node -e "import('./server/src/config/env.js').then(({default:e})=>console.log('ENV OK:', {NODE_ENV:e.NODE_ENV, PORT:e.PORT, APP_BASE_PATH:e.APP_BASE_PATH, DB_DATABASE:e.DB_DATABASE, DB_POOL_MAX:e.DB_POOL_MAX, COOKIE_SECURE:e.COOKIE_SECURE}))"
```

---

## 3. Bước 3 — Chạy Database Migration Production (`V001–V008` & `02..08` SPs) + Seed Admin

> Dùng biến môi trường tạm thời ghi đè `DB_USER=qltb_migrator` **chỉ trong phiên PowerShell này** (file `.env` vẫn giữ nguyên `DB_USER=qltb_app` cho dịch vụ NSSM).

```powershell
# 1. Thiết lập tạm tài khoản migrator trong phiên chạy hiện tại
$env:DB_USER = "qltb_migrator"
$env:DB_PASSWORD = Read-Host -Prompt "Nhap mat khau qltb_migrator" -MaskInput

# 2. Chạy Migration Production (bắt buộc đủ 2 cờ an toàn --prod --backup-confirmed)
node scripts/migrate.js --prod --backup-confirmed

# 3. Chạy lại lần 2 để xác minh idempotent (applied: 0, skipped: 8)
node scripts/migrate.js --prod --backup-confirmed

# 4. Cấp quyền EXECUTE trên 3 Table Types (tt_IdList, tt_HardwareItem, tt_SupplyQty) cho qltb_app (chạy trong SSMS hoặc sqlcmd)
#    GRANT EXECUTE ON TYPE::dbo.tt_IdList TO [qltb_app];
#    GRANT EXECUTE ON TYPE::dbo.tt_HardwareItem TO [qltb_app];
#    GRANT EXECUTE ON TYPE::dbo.tt_SupplyQty TO [qltb_app];

# 5. Tạo tài khoản Quản trị viên đầu tiên (in mật khẩu tạm 1 lần duy nhất — lưu lại để đăng nhập & đổi ngay!)
node scripts/seed-admin.js

# 6. Xóa sạch biến tạm khỏi phiên PowerShell hiện tại
Remove-Item Env:\DB_USER, Env:\DB_PASSWORD
```

### Xác minh hậu Migration trên SQL Server (Chỉ đọc)
```sql
USE [QuanLyThietBiCNTT];
GO
-- 1. Kiểm tra đủ 8 migration V001..V008
SELECT scriptName, appliedAt, appliedBy FROM dbo.SchemaVersions ORDER BY id;
-- 2. Kiểm tra 0 dòng warrantyDate rác '1900-01-01'
SELECT COUNT(1) AS legacy1900Count FROM dbo.HardwareUnits WHERE warrantyDate = '1900-01-01';
-- 3. Kiểm tra 0 SP có QUOTED_IDENTIFIER OFF
SELECT OBJECT_NAME(object_id) AS procName
FROM sys.sql_modules
WHERE OBJECTPROPERTY(object_id, 'IsProcedure') = 1 AND uses_quoted_identifier = 0;
-- 4. Đối chiếu lại rowCounts 24 bảng (12 bảng gốc phải khớp 100% trước Cutover, PrinterSupplies = 10, SystemSettings = 8, Accounts >= 1)
SELECT t.name AS tableName, SUM(p.rows) AS rowCountAfter
FROM sys.tables t
JOIN sys.partitions p ON t.object_id = p.object_id AND p.index_id IN (0, 1)
WHERE t.schema_id = SCHEMA_ID('dbo')
GROUP BY t.name
ORDER BY t.name;
GO
```

---

## 4. Bước 4 — Build Gói React SPA 100% Offline (`client/dist/`)

```powershell
# Đảm bảo VITE_BASE_PATH khớp IIS sub-path (/QuanLyThietBiCNTT/)
$env:VITE_BASE_PATH = "/QuanLyThietBiCNTT/"

# Kiểm tra TypeScript (0 lỗi) & đóng gói 100% Offline LAN bundle (Font WOFF2, Lucide SVG, QRCode)
npm.cmd run build

# Xác nhận đầu ra client/dist/index.html & 0 URL CDN ngoài Internet
node .agents/skills/qltb-task-execution/scripts/self-audit.mjs --files "client/index.html,web.config"
```

---

## 5. Bước 5 — Cấu hình Windows Service bằng NSSM & IIS Reverse Proxy (`web.config`)

### 5.1 Kiểm tra `web.config` (IIS ARR Reverse Proxy — đã bỏ `iisnode` & `maxConcurrentRequests="1"`)
- Xác nhận file `<APP_DIR>\web.config` chứa duy nhất rule `QLTB_v3_ARR_ReverseProxy` chuyển tiếp `^(.*)$` → `http://localhost:3000/{R:1}` với `appendQueryString="true"` và `<httpErrors existingResponse="PassThrough" />`.
- Nếu IIS Manager cache cấu hình cũ: thực hiện **Recycle Application Pool** của Virtual Application `/QuanLyThietBiCNTT` (không cần `iisreset` toàn server nếu có web bệnh viện khác đang chạy).

### 5.2 Cài đặt / Cập nhật & Khởi động Windows Service bằng **NSSM** (1 tiến trình duy nhất, tự khởi động cùng Windows, Graceful Shutdown 15 giây & Xoay vòng Log 10 MB)

> Chạy trong **PowerShell (Run as Administrator)**. Thay `<APP_DIR>` bằng đường dẫn tuyệt đối của dự án (vd: `C:\Apps\QuanLyThietBiCNTT`).

```powershell
$serviceName = "QuanLyThietBiCNTT"
$appDir      = "<APP_DIR>"
$nodeExe     = (Get-Command node.exe).Source   # Mặc định: C:\Program Files\nodejs\node.exe
$logDir      = Join-Path $appDir "logs"

# 1. Tạo thư mục logs nếu chưa có
New-Item -ItemType Directory -Path $logDir -Force | Out-Null

# 2. Cài mới dịch vụ nếu chưa tồn tại (nếu đã có sẵn dịch vụ NSSM cũ, bỏ qua bước install và cập nhật thẳng thông số bên dưới)
if (-not (Get-Service -Name $serviceName -ErrorAction SilentlyContinue)) {
    nssm install $serviceName $nodeExe "server\src\server.js"
} else {
    nssm set $serviceName Application $nodeExe
    nssm set $serviceName AppParameters "server\src\server.js"
}

# 3. Cấu hình thư mục chạy, tên hiển thị và tự khởi động cùng Windows Server
nssm set $serviceName AppDirectory $appDir
nssm set $serviceName DisplayName "QuanLyThietBiCNTT v3.0 API Server (BVĐKKV Long Khánh)"
nssm set $serviceName Description "Express 5 Modular API Server & Offline React SPA — QuanLyThietBiCNTT v3.0"
nssm set $serviceName Start SERVICE_AUTO_START

# 4. Cấu hình Graceful Shutdown 15 giây (gửi Ctrl+C -> SIGINT cho server.js đóng sạch HTTP, PDF Queue & SQL Pool)
nssm set $serviceName AppStopMethodSkip 0
nssm set $serviceName AppStopMethodConsole 15000
nssm set $serviceName AppStopMethodWindow 3000
nssm set $serviceName AppStopMethodThreads 3000
nssm set $serviceName AppThrottle 1500
nssm set $serviceName AppExit Default Restart
nssm set $serviceName AppRestartDelay 5000

# 5. Cấu hình ghi log stdout/stderr & xoay vòng tự động mỗi 10 MB (tránh đầy ổ đĩa)
nssm set $serviceName AppStdout (Join-Path $logDir "service-stdout.log")
nssm set $serviceName AppStderr (Join-Path $logDir "service-stderr.log")
nssm set $serviceName AppStdoutCreationDisposition 4
nssm set $serviceName AppStderrCreationDisposition 4
nssm set $serviceName AppRotateFiles 1
nssm set $serviceName AppRotateOnline 1
nssm set $serviceName AppRotateBytes 10485760

# 6. Khởi động dịch vụ & kiểm tra trạng thái + log khởi động
nssm start $serviceName
Start-Sleep -Seconds 2
nssm status $serviceName
Get-Content (Join-Path $logDir "service-stdout.log") -Tail 30
```

> **Kỳ vọng:**
> - `nssm status QuanLyThietBiCNTT` trả về **`SERVICE_RUNNING`**.
> - Log `logs\service-stdout.log` hiện: `[Server] QuanLyThietBiCNTT v3.0 API Server listening on http://localhost:3000 (basePath: "/QuanLyThietBiCNTT")`.
> - **Lưu ý LibreOffice dưới Windows Service (`LocalSystem`):** đảm bảo tài khoản chạy dịch vụ NSSM có quyền đọc/ghi vào `<APP_DIR>\temp\reports\` (để tạo 2 thư mục profile cô lập `lo_profile_1`, `lo_profile_2`) và `<APP_DIR>\logs\`. Mặc định `LocalSystem` đã có toàn quyền cục bộ.

### 5.3 Các lệnh quản trị NSSM thường dùng hằng ngày
```powershell
nssm status QuanLyThietBiCNTT                             # Kiểm tra trạng thái dịch vụ
nssm restart QuanLyThietBiCNTT                            # Khởi động lại dịch vụ (Graceful Shutdown <= 15s)
nssm stop QuanLyThietBiCNTT                               # Dừng dịch vụ
nssm edit QuanLyThietBiCNTT                               # Mở giao diện GUI kiểm tra/chỉnh sửa cấu hình NSSM
Get-Content <APP_DIR>\logs\service-stdout.log -Tail 50    # Xem log hoạt động mới nhất
Get-Content <APP_DIR>\logs\service-stderr.log -Tail 50    # Xem log lỗi mới nhất
```

---

## 6. Bước 6 — Smoke Test Hậu Cutover (Bắt buộc ký xác nhận trước khi mở cho toàn Viện)

Thực hiện đầy đủ 7 kiểm tra sau qua **URL Production thật sau IIS** (`http://<ten-may-chu-hoac-host>/QuanLyThietBiCNTT/`):

| # | Hạng mục Smoke Test | Lệnh / Thao tác | Tiêu chí ĐẠT |
|---|---|---|---|
| 1 | **NSSM Service & Healthz API** | `nssm status QuanLyThietBiCNTT` và `curl.exe -s http://localhost:3000/QuanLyThietBiCNTT/api/v1/healthz` | `SERVICE_RUNNING` và HTTP `200`, `{"success":true,"data":{"status":"ok","db":"connected"}}` |
| 2 | **Đăng nhập Admin & Ép đổi MK** | Mở `/QuanLyThietBiCNTT/login` → đăng nhập `admin` bằng mật khẩu tạm từ `seed-admin.js` | Hiện Modal bắt buộc đổi mật khẩu (không có nút đóng); đổi xong vào thẳng Dashboard |
| 3 | **Kiểm tra Bảo mật Cookie & Header** | Mở DevTools → Application/Cookies & Network | Cookie `bv_lk.sid` có `HttpOnly`, `SameSite=Lax`; `localStorage` **0** token; Console **0** lỗi; Network **0** request ra CDN/Google Fonts |
| 4 | **Dashboard KPI & 4 Tabs Báo cáo** | Xem `/QuanLyThietBiCNTT/` | `totalDevices + inactiveDevices` khớp 100% số dòng `dbo.Devices`; tải thử CSV (`,` & `;`) mở đúng tiếng Việt trong Excel |
| 5 | **Thiết bị, Hồ sơ 360° & Tem QR** | Mở `/devices` → chọn 1 thiết bị → mở `360°` & `In Tem QR` | Đủ 4 Tabs 360°; mã QR hiển thị sắc nét offline; F5 tại `/QuanLyThietBiCNTT/devices` không bị 404 |
| 6 | **Biên bản PDF (LibreOffice 2-Slot)** | Thử mở 1 PDF Biên bản Bàn giao hoặc Phiếu Sửa chữa | Mở PDF thành công, font Times New Roman/tiếng Việt sắc nét, không kẹt tiến trình `soffice.exe` |
| 7 | **Tài khoản Phân quyền & Cấu hình** | Mở `/admin/settings` kiểm tra 8 khóa `SystemSettings` (tên Lãnh đạo ký, `PCNTT`, ngưỡng bơm mực/bảo hành); tạo tài khoản `technician` / `viewer` | Lưu cài đặt thành công; đăng nhập `viewer` thấy ẩn hoàn toàn menu `Quản trị` và mọi nút Thêm/Sửa/Xóa |

---

## 7. Bước 7 — Quy trình Rollback Khẩn cấp về `pre-v3.0` (`< 3 phút` bằng NSSM)

Nếu phát hiện lỗi nghiêm trọng trong Smoke Test hoặc giờ đầu vận hành, thực hiện ngay **Phương án A (Soft-Rollback — `< 3 phút`, giữ nguyên 100% dữ liệu)** hoặc **Phương án B (Hard-Rollback — khôi phục cả DB về file `.bak` trước Cutover)**.

### 7.1 Phương án A — Soft-Rollback Mã nguồn về tag `pre-v3.0` (`Mục tiêu < 3 phút`)
> Áp dụng nhờ tính tương thích ngược **NFR-08** (DB sau `V001–V008` vẫn giữ nguyên bảng/cột/SP mà bản EJS `pre-v3.0` sử dụng).

```powershell
$rollbackStart = Get-Date
$serviceName   = "QuanLyThietBiCNTT"
cd <APP_DIR>

# 1. Dừng dịch vụ NSSM v3.0 (Graceful Shutdown <= 15s)
nssm stop $serviceName

# 2. Chuyển mã nguồn ngay về tag bảo toàn pre-v3.0
git checkout pre-v3.0

# 3. Khôi phục web.config cũ (nếu có bản dự phòng)
if (Test-Path .\web.config.pre-v3.bak) {
    Copy-Item .\web.config.pre-v3.bak .\web.config -Force
}

# 4. Trỏ lại NSSM sang entrypoint cũ `index.js` và khởi động lại dịch vụ
nssm set $serviceName AppParameters "index.js"
nssm start $serviceName
Start-Sleep -Seconds 2
nssm status $serviceName

# 5. Xác minh bản EJS cũ phục vụ HTTP 200
curl.exe -I http://localhost:3000/QuanLyThietBiCNTT/
Write-Host ("Rollback completed in {0:N1} seconds" -f ((Get-Date) - $rollbackStart).TotalSeconds)
```

### 7.2 Phương án B — Hard-Rollback (Khôi phục cả CSDL về file `.bak` trước Cutover)
> Chỉ dùng nếu cần xóa toàn bộ thay đổi schema về nguyên trạng trước giờ Cutover (**bắt buộc chạy `nssm stop QuanLyThietBiCNTT` trước**):
```sql
USE [master];
GO
ALTER DATABASE [QuanLyThietBiCNTT] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
GO
RESTORE DATABASE [QuanLyThietBiCNTT]
FROM DISK = N'<BACKUP_DIR>\QuanLyThietBiCNTT_PreV3_<TIMESTAMP>.bak'
WITH REPLACE, RECOVERY, STATS = 10;
GO
ALTER DATABASE [QuanLyThietBiCNTT] SET MULTI_USER;
GO
```
Sau khi `RESTORE` xong, chạy lại Bước 2–5 của Phương án A để khởi động `pre-v3.0` qua NSSM.

---

## 8. Lộ trình Hậu Go-Live (Sau `>= 2 tuần` vận hành ổn định)

Theo `docs/IMPLEMENTATION-PLAN.md` (`🔒 GATE 8`) và `docs/AS-IS-BASELINE.md` mục 2.3:
1. **Dọn 21 SP rác / backup cũ** (5 SP chết `sp_DeviceHardwareUnits_{Create,Update,Delete,GetAll,GetByDevice}` + 10 SP backup `*_20251226`/`*_BK*` + 6 SP không phân trang không còn caller + `sp_CheckRecordReference`) bằng 1 migration `V009` sau khi grep xác nhận `0` caller.
2. **Chuyển sang HTTPS CA nội bộ trên IIS:** gắn chứng chỉ CA nội bộ trên IIS, đổi duy nhất `COOKIE_SECURE=true` trong `.env` và chạy `nssm restart QuanLyThietBiCNTT` (Express tự động bật cờ `Secure` trên `bv_lk.sid`, bật `HSTS` & `upgrade-insecure-requests` trong Helmet mà không cần sửa code).
3. **Mở rộng WebApp thứ 2 trên cùng nền tảng BVĐKKV Long Khánh:** thêm `server/src/modules/<appCode>/`, tách schema SQL riêng (`<appCode>.*`), tái sử dụng `client/src/design-system/` (`@bvlk/ui-kit`) và Cookie SSO `bv_lk.sid` (`SESSION_COOKIE_PATH=/`).
