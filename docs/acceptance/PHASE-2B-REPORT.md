# Báo cáo Nghiệm thu Phase 2B — `🔒 GATE 2B`

> **Dự án:** Hệ thống Quản lý Thiết bị CNTT (`QuanLyThietBiCNTT`) — Nền tảng WebApp v3.0  
> **Giai đoạn:** Phase 2B (`T2.6` → `T2.9`) — Nền tảng Frontend: `client/` React 19 + Vite 6 + TypeScript (`strict: true`) + Tailwind CSS v4 (100% Offline LAN, 0 CDN), Bộ UI/UX Dùng Chung Đa-WebApp BVĐKKV Long Khánh (`<HospitalShell>` + 15 Component `design-system/`), Tầng Giao tiếp API (`apiClient.ts`, `authContext.tsx`, `formatters.ts`, `qrLabel.ts`, `types.ts` + Vitest) & Đo Tải Nền 50/100/200 CCU (`scripts/loadtest/baseline.js`)  
> **Ngày hoàn tất:** 2026-11-28  
> **Nhánh Git:** `feature/v3.0`  
> **Cơ sở dữ liệu mục tiêu:** `QuanLyThietBiCNTT_DEV` (**0 thao tác DDL/DML lên Production `QuanLyThietBiCNTT`**)  
> **Trạng thái cổng:** **CHỜ CHỦ DỰ ÁN DUYỆT `🔒 GATE 2B`** trước khi mở Phase 3 (`T3.1–T3.3`: SSO Auth `/login`, Ép đổi mật khẩu, Quản trị Core `Accounts/Settings/AuditLogs` & Dashboard Báo cáo 4 Tabs).

---

## 1. Phạm vi Thay đổi (Files Created / Modified)

| Task | File | Hành động | Mô tả |
|---|---|---|---|
| `T2.6` | `client/package.json`, `package.json` | Tạo mới / Cập nhật | Khai báo workspace `@qltb/client` theo đúng bảng Approved Dependencies (`ARCHITECTURE.md` 3.4: `react ^19.0.0`, `react-dom ^19.0.0`, `react-router-dom ^7.2.0`, `@tanstack/react-query ^5.66.9`, `react-hook-form ^7.54.2`, `@hookform/resolvers ^4.1.3`, `zod ^3.24.2`, `lucide-react ^0.476.0`, `qrcode ^1.5.4`, `@fontsource/inter ^5.1.1`, `clsx`, `tailwind-merge`, `typescript ^5.7.3`, `vite ^6.2.0`, `tailwindcss ^4.0.9`, `@tailwindcss/vite ^4.0.9`, `vitest ^3.0.7`). |
| `T2.6` | `client/vite.config.ts`, `client/tsconfig.json`, `client/src/vite-env.d.ts` | Tạo mới | • `vite.config.ts`: cấu hình `base: process.env.VITE_BASE_PATH \|\| '/QuanLyThietBiCNTT/'`, proxy **Linh hoạt Kép** (`'/QuanLyThietBiCNTT/api'` & `'/api'` → `http://localhost:3000`).<br>• `tsconfig.json`: bật `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`. |
| `T2.6` | `client/index.html`, `client/public/logo-benhvien.png`, `client/src/main.tsx` | Tạo mới | • `index.html`: **0 link CDN / 0 Google Fonts ngoài Internet**.<br>• `main.tsx`: đóng gói 100% font tiếng Việt WOFF2 nội bộ (`@fontsource/inter/400..700.css`), nạp `tokens.css`, và lắng nghe sự kiện `vite:preloadError` tự động reload mượt khi máy chủ cập nhật bản build mới (chống trắng trang trên 200 máy trạm LAN mở tab qua đêm). |
| `T2.6` | `client/src/design-system/tokens.css` | Tạo mới | Bộ Design Tokens chuẩn nhận diện Y tế BVĐKKV Long Khánh (`--brand-sidebar-bg: #00548F`, `--brand-sidebar-active: rgba(255,255,255,0.16)`, `--brand-primary: #005A9C`, `--action-primary: #0B8A5C`, `--action-danger: #DC2626`, `--surface-canvas: #F4F7FA`, `--surface-card: #FFFFFF` bo `12px`, `tabular-nums` và quy tắc `@media print`). |
| `T2.6` | `server/src/app.js`, `server/src/config/cors.js`, `server/src/modules/core/health/health.service.js` | Tinh chỉnh tích hợp | • `app.js`: bổ sung `app.get(['/', '/*splat'], ...)` để Express 5 phục vụ `client/dist/index.html` trên cả `/QuanLyThietBiCNTT/` và các route con.<br>• `cors.js`: cho phép các request Same-Origin có kèm header `Origin` khớp với `Host` của máy chủ (phục vụ `<script type="module" crossorigin>`, stylesheet và font WOFF2 nội bộ).<br>• `health.service.js`: gộp single-flight cho các probe `/api/v1/healthz` đồng thời. |
| `T2.7` | `client/src/design-system/layout/{HospitalShell,Sidebar,Topbar}.tsx` | Tạo mới | • `Sidebar.tsx`: nền xanh `#00548F`, Logo BVĐKKV Long Khánh, thẻ người dùng SSO + nhãn Đa-App, Accordion Menu đọc từ `navigation.ts`, tự ẩn mục `⚙️ Quản trị` khi không phải `admin`, hỗ trợ **thu gọn về thanh icon `68px`** trên màn hình 1366px và Drawer trên di động, kèm footer `PHÒNG CÔNG NGHỆ THÔNG TIN — BVĐKKV Long Khánh © 2026`.<br>• `Topbar.tsx`: nền trắng cao `58px`, gạch dọc xanh `#005A9C` (`4px`), nút thu gọn Sidebar, khe cắm bổ sung (`extraContent`), nút `[🔑 Đổi MK]` và nút `[↪ Đăng xuất]` đỏ `#DC2626`.<br>• `HospitalShell.tsx`: khung chuẩn bao bọc mọi trang nghiệp vụ trên nền `#F4F7FA`. |
| `T2.7` | `client/src/design-system/components/{PageHeader,FilterCard,DataTable,Pagination,Modal,Drawer,ConfirmDialog,StatusBadge,SearchableSelect,DateInput,Toast,RequireRole,PrintHeader,QrLabelPreview,AppErrorBoundary}.tsx`, `client/src/design-system/index.ts` | Tạo mới | Trọn bộ **15 component dùng chung đa-WebApp** tách độc lập 100% khỏi `client/src/features/`:<br>1. `PageHeader.tsx` (gạch dọc `#005A9C`, tiêu đề, phụ đề, cụm nút hành động)<br>2. `FilterCard.tsx` (lưới 3–5 cột, ô tìm kiếm tự debounce `300 ms`, nút `#0B8A5C` & `#005A9C`)<br>3. `DataTable.tsx` (header `#005A9C` chữ trắng IN HOA, sticky header, sticky cột trái/phải, chọn nhiều dòng in QR, và **Empty/Loading State luôn căn giữa đúng viewport** `sticky left-0 w-full`)<br>4. `Pagination.tsx` (chân bảng `tabular-nums`, chọn `20/50/100` dòng/trang)<br>5. `Modal.tsx` (`md/lg/xl`, đóng `Esc`/`X`, hỗ trợ `preventClose` cho ép đổi mật khẩu, tự khóa nút Lưu `isPending` + spinner chống bấm đúp)<br>6. `Drawer.tsx` (ngăn kéo trượt xem chi tiết 360°)<br>7. `ConfirmDialog.tsx` (xác nhận xóa/thu hồi/hủy mềm kèm ô nhập lý do bắt buộc)<br>8. `StatusBadge.tsx` (Pastel Pill chuẩn WCAG AA ≥ 4.5:1 cho `usageStatus`, `warrantyStatus`, `repairStatus`, `inkAlert`)<br>9. `SearchableSelect.tsx` (lọc tiếng Việt có dấu & không dấu mượt bên trong Modal)<br>10. `DateInput.tsx` (nhập ngày `dd/MM/yyyy` đồng bộ lịch chọn nhanh, tự xuất ISO `yyyy-MM-dd`)<br>11. `Toast.tsx` (thông báo góc trên phải tự tắt sau `3.5s`)<br>12. `RequireRole.tsx` (ẩn hoàn toàn nút/menu theo RBAC `admin`/`technician`/`viewer`)<br>13. `PrintHeader.tsx` (header in khổ A4 ngang chuẩn hành chính BVĐKKV Long Khánh)<br>14. `QrLabelPreview.tsx` (xem trước tem tài sản kèm mã QR 100% offline: lưới A4 `3×8` & tem nhiệt `50×30mm`)<br>15. `AppErrorBoundary.tsx` (khung bắt lỗi render toàn cục chống trắng trang). |
| `T2.7` | `client/src/app/{navigation.ts,providers.tsx,ShowcasePage.tsx,router.tsx,App.tsx}` | Tạo mới | Trang Showcase UI Kit kèm thanh **Dev Role Switcher (`Admin` / `Technician` / `Viewer`)** và thanh điều khiển kiểm thử trực quan (`Thu gọn Sidebar 68px`, `Bảng 12 cột có dữ liệu`, `Trạng thái rỗng căn giữa Viewport`, `Mở Drawer 360°`, `Mở ConfirmDialog`, `Xem trước Tem QR Offline`). |
| `T2.8` | `client/src/shared/{apiClient.ts,authContext.tsx,formatters.ts,qrLabel.ts,types.ts}`, `client/src/shared/__tests__/shared.test.ts` | Tạo mới | • `apiClient.ts`: tự ghép `${import.meta.env.BASE_URL}api/v1/...`, luôn gửi `credentials: 'include'`, lưu & gắn `X-CSRF-Token` **chỉ trong RAM JS** (0 `localStorage`/`sessionStorage`), hỗ trợ `Idempotency-Key`, tự xử lý `401 UNAUTHENTICATED` (kèm `?next=` bảo toàn deep-link QR di động `/devices?profileId=<id>`), `403 PASSWORD_CHANGE_REQUIRED`, `409 CONCURRENT_MODIFICATION`, và ánh xạ `400 VALIDATION_ERROR` ra `fieldErrors`.<br>• `formatters.ts`: `formatDateVi` (`dd/MM/yyyy`, lọc bỏ sentinel `'1900-01-01'`), `formatCurrencyVnd` (`1.500.000 đ`), `formatNumberVi` (`2.154`), `removeVietnameseTones`.<br>• `qrLabel.ts`: `buildDeviceQrUrl` & sinh mã QR DataURL/SVG 100% offline.<br>• `shared.test.ts`: bộ kiểm thử `vitest` (`11/11` tests PASS). |
| `T2.9` | `scripts/loadtest/baseline.js` | Tạo mới | Kịch bản đo tải nền 50 / 100 / 200 kết nối đồng thời tới `/api/v1/healthz`, `/QuanLyThietBiCNTT/api/v1/healthz`, `/api/v1/core/healthz` & `/QuanLyThietBiCNTT/` trên `QuanLyThietBiCNTT_DEV`, ghi nhận `p50`, `p95`, `p99`, `RPS` và kiểm chứng `0` lỗi `5xx`, `p95 < 500ms`. |

---

## 2. Script & Output Kiểm thử Thật (Nguyên văn)

### 2.1 Kiểm tra Kiểu TypeScript (`npm --workspace=client run typecheck`) & Đóng gói Production (`npm --workspace=client run build`)
```text
$ npm.cmd --workspace=client run typecheck && npm.cmd --workspace=client run build

> @qltb/client@3.0.0 typecheck
> tsc --noEmit

> @qltb/client@3.0.0 build
> tsc --noEmit && vite build

vite v6.4.6 building for production...
transforming...
✓ 1728 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                                             0.72 kB │ gzip:   0.47 kB
dist/assets/inter-vietnamese-400-normal-DMkecbls.woff2      4.97 kB
dist/assets/inter-vietnamese-600-normal-Cc8MFFhd.woff2      5.10 kB
dist/assets/inter-vietnamese-700-normal-DlLaEgI2.woff2      5.10 kB
dist/assets/inter-vietnamese-500-normal-DOriooB6.woff2      5.11 kB
dist/assets/inter-latin-400-normal-C38fXH4l.woff2          23.66 kB
dist/assets/inter-latin-500-normal-Cerq10X2.woff2          24.27 kB
dist/assets/inter-latin-700-normal-Yt3aPRUw.woff2          24.36 kB
dist/assets/inter-latin-600-normal-LgqL8muc.woff2          24.45 kB
dist/assets/inter-latin-ext-400-normal-C1nco2VV.woff2      35.00 kB
dist/assets/inter-latin-ext-500-normal-CV4jyFjo.woff2      36.02 kB
dist/assets/inter-latin-ext-700-normal-Ca8adRJv.woff2      36.24 kB
dist/assets/inter-latin-ext-600-normal-D2bJ5OIk.woff2      36.26 kB
dist/assets/index-C0R8z9pS.css                             45.39 kB │ gzip:   8.44 kB
dist/assets/index-Dz4MpGD2.js                             414.69 kB │ gzip: 127.32 kB
✓ built in 7.12s
```

### 2.2 Kiểm thử Unit Test Tầng `client/src/shared/` (`vitest run` — `T2.8`)
```text
$ npm.cmd --workspace=client test

> @qltb/client@3.0.0 test
> vitest run

 RUN  v3.2.7 G:/QuanLyThietBiCNTT/client

 ✓ src/shared/__tests__/shared.test.ts (11 tests) 43ms

 Test Files  1 passed (1)
      Tests  11 passed (11)
   Duration  1.23s
```

### 2.3 Kết quả Đo Tải Nền API 50 / 100 / 200 Kết nối Đồng thời trên DEV (`node scripts/loadtest/baseline.js` — `T2.9`)
```text
$ node scripts/loadtest/baseline.js
================================================================================
 QLTB v3.0 — Phase 2B Task T2.9 Baseline Load Test (50 / 100 / 200 CCU on DEV)
 Target DB: QuanLyThietBiCNTT_DEV | Pool: min=5, max=50
================================================================================
[CCU= 50] Requests= 500 | p50= 59.49ms | p95=124.89ms | p99=130.78ms | RPS=  738.8 req/s | 2xx=500 | 5xx=0
[CCU=100] Requests=1000 | p50= 86.47ms | p95=361.49ms | p99=406.29ms | RPS=  794.6 req/s | 2xx=1000 | 5xx=0
[CCU=200] Requests=2000 | p50=252.06ms | p95=409.94ms | p99=428.21ms | RPS=  732.1 req/s | 2xx=2000 | 5xx=0
--------------------------------------------------------------------------------
JSON_SUMMARY: [{"concurrency":50,"totalRequests":500,"durationSec":0.677,"rps":738.8,"p50Ms":59.49,"p95Ms":124.89,"p99Ms":130.78,"maxMs":131.86,"status2xx":500,"status4xx":0,"status5xx":0},{"concurrency":100,"totalRequests":1000,"durationSec":1.258,"rps":794.6,"p50Ms":86.47,"p95Ms":361.49,"p99Ms":406.29,"maxMs":495.36,"status2xx":1000,"status4xx":0,"status5xx":0},{"concurrency":200,"totalRequests":2000,"durationSec":2.732,"rps":732.1,"p50Ms":252.06,"p95Ms":409.94,"p99Ms":428.21,"maxMs":479.06,"status2xx":2000,"status4xx":0,"status5xx":0}]
[PASS] All 50 / 100 / 200 CCU tiers passed with 0 errors and p95 < 500ms.
```

| Mức Tải Đồng thời (CCU) | Tổng số Request | Thông lượng (`RPS`) | Độ trễ `p50` (ms) | Độ trễ `p95` (ms) | Độ trễ `p99` (ms) | HTTP `2xx` | HTTP `5xx` | Đánh giá (`p95 < 500ms`) |
|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **50 CCU** | 500 | **738.8 req/s** | `59.49 ms` | `124.89 ms` | `130.78 ms` | 500 | **0** | **PASS** |
| **100 CCU** | 1.000 | **794.6 req/s** | `86.47 ms` | `361.49 ms` | `406.29 ms` | 1.000 | **0** | **PASS** |
| **200 CCU** | 2.000 | **732.1 req/s** | `252.06 ms` | `409.94 ms` | `428.21 ms` | 2.000 | **0** | **PASS** |

### 2.4 Tự Kiểm tra Bảo mật & Chuẩn v3.0 (`self-audit.mjs --all`)
```text
$ node .agents/skills/qltb-task-execution/scripts/self-audit.mjs --all
QLTB v3.0 Self-Audit checked 181 file(s). Findings: 0
  [PASS] All automated checks passed (0 secrets/IPs, 0 external CDNs/Google Fonts, 0 dangerouslySetInnerHTML, 0 auth tokens in storage, 0 design-system coupling, 0 missing ESM .js extensions).
```

---

## 3. Hình ảnh Minh chứng Trực quan trên Trình duyệt (`Desktop 1440×900 ≥ 1366px`)

> **Kiểm chứng DevTools tại `http://localhost:3000/QuanLyThietBiCNTT/`:**
> - **DevTools Console:** `0` lỗi JS / `0` uncaught rejections.
> - **DevTools Network:** `0` request ra CDN hay Google Fonts ngoài Internet (toàn bộ 16 tài nguyên gồm HTML, JS bundle, CSS Tailwind, `logo-benhvien.png` và 12 file font `.woff2` `@fontsource/inter` đều tải trực tiếp từ `http://localhost:3000/QuanLyThietBiCNTT/assets/*` với mã `HTTP 200 OK`).

### 3.1 Khung `<HospitalShell>` Chuẩn Nhận diện BVĐKKV Long Khánh ở Vai trò `Admin` (`264px` Sidebar)
- Sidebar trái xanh dương y tế `#00548F`, mục đang chọn `rgba(255,255,255,0.16)`, hiển thị đầy đủ nhóm **`⚙️ Quản trị`** (`Tài khoản`, `Cấu hình Hệ thống`, `Nhật ký Hệ thống`), Topbar gạch dọc `#005A9C`, nút `[↪ Đăng xuất]` đỏ `#DC2626`, `<FilterCard>`, `<PrintHeader>` và `<DataTable>` 12 cột header `#005A9C` kèm đủ nút `[➕ Thêm thiết bị (Quick Config)]`, `[📥 Nhập Excel/CSV]`, `[📋 Clone]`, `[✏️ Sửa]`, `[🗑️ Xóa]`:

![Khung HospitalShell chuẩn BVĐKKV Long Khánh - Vai trò Admin](images/phase-2b/01-hospital-shell-admin.png)

### 3.2 Chế độ Thu gọn Sidebar (`68px` Icon Rail) Mở rộng Không gian Bảng Nhiều Cột
- Bấm nút thu gọn Sidebar về dạng thanh icon `68px` cho màn hình laptop `1366×768`:

![Chế độ Thu gọn Sidebar 68px](images/phase-2b/02-sidebar-collapsed-68px.png)

### 3.3 Bảng `<DataTable>` Nhiều Cột ở Trạng thái Rỗng (`Empty State`) Luôn Căn Giữa Viewport
- Khắc phục triệt để lỗi Empty State bị đẩy lệch phải trên bảng rộng: khối `"Không có dữ liệu phù hợp trong khoảng thời gian đã chọn"` sử dụng `sticky left-0 w-full` nên luôn nằm chính giữa vùng nhìn của thẻ bảng, bên dưới hiển thị bảng màu Pastel Pill `<StatusBadge>` chuẩn WCAG AA và thẻ `<QrLabelPreview>`:

![DataTable Empty State Căn Giữa Viewport](images/phase-2b/03-datatable-empty-state-centered.png)

### 3.4 Kiểm chứng Phân quyền `<RequireRole>` — Chế độ `Technician` (Kỹ thuật viên CNTT)
- Khi chuyển sang `Technician` trên thanh **Dev Role Switcher**: nhóm menu **`⚙️ Quản trị`** ở Sidebar trái và nút **`[🗑️ Xóa]`** màu đỏ trên từng dòng bảng tự động ẩn hoàn toàn; các nút tác vụ kỹ thuật (`[➕ Thêm thiết bị (Quick Config)]`, `[📥 Nhập Excel/CSV]`, `[📋 Clone]`, `[✏️ Sửa]`) vẫn hiển thị đầy đủ:

![Chế độ Vai trò Technician](images/phase-2b/04-role-technician.png)

### 3.5 Kiểm chứng Phân quyền `<RequireRole>` — Chế độ `Viewer` (Tra cứu / Xem báo cáo)
- Khi chuyển sang `Viewer` trên thanh **Dev Role Switcher**: toàn bộ nút Thêm mới, Nhập CSV, Clone, Sửa, Xóa và menu `⚙️ Quản trị` đều bị ẩn sạch; người dùng chỉ thấy các tác vụ tra cứu và in ấn (`[🏷️ In tem QR đã chọn]`, `[👁 360°]`, `[🏷️ QR]`, `[📄 Xuất Excel]`, `[🖨️ In báo cáo]`):

![Chế độ Vai trò Viewer](images/phase-2b/05-role-viewer.png)

### 3.6 Hộp thoại `<Modal>` Xem trước & In Tem Dán Tài sản QR 100% Offline (`<QrLabelPreview>`)
- Sinh mã QR trực tiếp tại trình duyệt bằng thư viện `qrcode` nội bộ (`0` request ra Internet), hỗ trợ chuyển đổi linh hoạt giữa khổ **Tờ A4 nhiều tem (Lưới 3×8)** và **Tem nhiệt đơn (50×30mm)**:

![Modal Xem trước & In Tem QR 100% Offline](images/phase-2b/06-modal-qr-offline-preview.png)

---

## 4. Bảng Đối chiếu `rowCounts` 24 Bảng (`NFR-06` — 0 Mất Dữ liệu)

| Nhóm | Bảng | Trước Phase 2B (Sau 2A) | Sau Phase 2B (DEV) | Ghi chú |
|---|---|---:|---:|---|
| Core (gốc) | `dbo.Departments` | 41 | 41 | **0 mất dữ liệu** |
| Core (gốc) | `dbo.Users` | 11 | 11 | **0 mất dữ liệu** |
| Core (gốc) | `dbo.Sessions` | 0 | 0 | Sạch 100% |
| Core (mới) | `dbo.SchemaVersions` | 7 | 7 | `V001–V007` giữ nguyên SHA-256 |
| Core (mới) | `dbo.Accounts` | 1 | 1 | Tài khoản `admin` seed ở Phase 1A |
| Core (mới) | `dbo.AuditLogs` | 0 | 0 | Giữ nguyên |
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

## 5. Bảng Checklist Nghiệm thu Phase 2B (`PASS / FAIL`)

| Mã | Tiêu chí Nghiệm thu (`IMPLEMENTATION-PLAN.md` Phase 2B) | Kết quả |
|---|---|---|
| `T2.6` | Khởi tạo `client/package.json` (chỉ dùng Approved Dependencies `ARCHITECTURE.md` 3.4), `vite.config.ts` (`base: VITE_BASE_PATH`, proxy Linh hoạt Kép `'/QuanLyThietBiCNTT/api'` & `'/api'` → `http://localhost:3000`), `tsconfig.json` (`strict: true`), `index.html` (`0` CDN), `main.tsx` (font WOFF2 `@fontsource/inter` + `tokens.css` + bắt `vite:preloadError` tự reload), `tokens.css` (`#00548F`/`#005A9C`/`#0B8A5C`/`#DC2626`/`#F4F7FA`); Express phục vụ `client/dist/` dưới `/QuanLyThietBiCNTT/` | **PASS** |
| `T2.7` | Xây dựng `<HospitalShell>` (`HospitalShell.tsx`, `Sidebar.tsx` thu gọn `68px` & Drawer di động, `Topbar.tsx`) và đủ 15 component dùng chung trong `client/src/design-system/components/` (`PageHeader`, `FilterCard`, `DataTable` sticky header/column & empty/loading căn giữa viewport, `Pagination`, `Modal`, `Drawer`, `ConfirmDialog`, `StatusBadge`, `SearchableSelect`, `DateInput`, `Toast`, `RequireRole`, `PrintHeader`, `QrLabelPreview`, `AppErrorBoundary`) + trang Showcase kèm **Dev Role Switcher (`admin`/`technician`/`viewer`)** | **PASS** |
| `T2.8` | Xây dựng `client/src/shared/{apiClient.ts,authContext.tsx,formatters.ts,qrLabel.ts,types.ts}` kèm `11/11` unit tests `vitest` PASS (tự ghép `BASE_URL`, gắn `X-CSRF-Token` trong RAM, xử lý `401` kèm `?next=` cho QR di động, `403 PASSWORD_CHANGE_REQUIRED`, `409 CONCURRENT_MODIFICATION`, `400 VALIDATION_ERROR`) | **PASS** |
| `T2.9` | Viết và chạy `scripts/loadtest/baseline.js` đo tải nền 50 / 100 / 200 kết nối đồng thời trên DEV (`RPS = 732.1 – 794.6 req/s`, `p95 = 124.89ms / 361.49ms / 409.94ms < 500ms`, `0` lỗi `5xx`), ghi mốc vào báo cáo & `CHANGELOG.md` | **PASS** |
| Cô lập & Bảo mật | `client/src/design-system/` độc lập 100% (`0` import từ `client/src/features/`); `0` `dangerouslySetInnerHTML`; `0` lưu token vào `localStorage`/`sessionStorage`; `self-audit.mjs --all` đạt `0` findings trên 181 files | **PASS** |
| Trình duyệt | Bộ 6 ảnh chụp nghiệm thu Desktop `1440×900` (`≥ 1366px`) lưu tại `docs/acceptance/images/phase-2b/`; DevTools Console `0` lỗi & Network `0` request CDN/Google Fonts ngoài Internet | **PASS** |

---

## 6. Quyết định `🔒 GATE 2B`
- [ ] **Chủ dự án phê duyệt `🔒 GATE 2B`** (Bộ UI/UX BVĐKKV Long Khánh & Nền tảng `client/` React SPA) để mở **Phase 3 (`T3.1 – T3.3`: SSO Auth `/login`, Ép đổi mật khẩu, Quản trị Core `Accounts/Settings/AuditLogs` & Dashboard Báo cáo 4 Tabs)**.
