/**
 * client/src/app/ShowcasePage.tsx
 * Phase 2B BVĐKKV Long Khánh UI Kit Showcase & Interactive Verification Page (`🔒 GATE 2B`).
 * Reference: docs/IMPLEMENTATION-PLAN.md T2.7 & Gate 2B, docs/UI-DESIGN.md Section 1, 2, 3.
 *
 * Demonstrates and verifies:
 *  1. `<HospitalShell>` with `#00548F` Sidebar (collapsible to `68px` icon rail & mobile Drawer),
 *     `#005A9C` vertical accent Topbar, and `#DC2626` Logout button.
 *  2. Interactive **Dev Role Switcher (`admin` / `technician` / `viewer`)** demonstrating `<RequireRole>`
 *     across action buttons (`[➕ Thêm thiết bị]`, `[📥 Nhập Excel/CSV]`, `[🗑️ Xóa]`, `[🔄 Luân chuyển]`)
 *     and Sidebar group `⚙️ Quản trị`.
 *  3. All 15 shared components in `client/src/design-system/components/`:
 *     `PageHeader`, `FilterCard`, `DataTable` (12+ wide columns, sticky header/columns, and
 *     **viewport-centered empty/loading state**), `Pagination`, `Modal`, `Drawer`, `ConfirmDialog`,
 *     `StatusBadge`, `SearchableSelect`, `DateInput`, `Toast`, `RequireRole`, `PrintHeader`,
 *     `QrLabelPreview` (100% offline QR A4 3x8 & 50x30mm), and `AppErrorBoundary`.
 */

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  Inbox,
  Layers,
  PanelLeft,
  Plus,
  QrCode,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Trash2,
  Upload
} from 'lucide-react';
import {
  AppErrorBoundary,
  ConfirmDialog,
  DataTable,
  DateInput,
  Drawer,
  FilterCard,
  HospitalShell,
  Modal,
  PageHeader,
  PrintHeader,
  QrLabelPreview,
  RequireRole,
  SearchableSelect,
  StatusBadge,
  useToast,
  type DataTableColumn,
  type QrLabelMode,
  type SearchableSelectOption
} from '../design-system';
import { useAuth } from '../shared/authContext';
import {
  formatCurrencyVnd,
  formatDateVi,
  formatMonthYearVi,
  formatNumberVi
} from '../shared/formatters';
import type { DeviceUsageStatus, UserRole, WarrantyStatus } from '../shared/types';
import { HOSPITAL_NAVIGATION } from './navigation';

interface ShowcaseDeviceRow {
  id: number;
  code: string;
  name: string;
  deviceTypeName: string;
  deptCode: string;
  deptName: string;
  hardwareSummary: string;
  serialNumber: string;
  purchaseDate: string;
  warrantyDate: string | null;
  warrantyStatus: WarrantyStatus;
  usageStatus: DeviceUsageStatus;
  estimatedValue: number;
  note: string;
}

const SAMPLE_DEPARTMENTS: readonly SearchableSelectOption[] = [
  { value: 'PCNTT', label: 'Phòng Công Nghệ Thông Tin', sublabel: 'PCNTT' },
  { value: 'KNOI', label: 'Khoa Nội Tổng Hợp', sublabel: 'KNOI' },
  { value: 'KCĐHA', label: 'Khoa Chẩn Đoán Hình Ảnh', sublabel: 'KCĐHA' },
  { value: 'KCC', label: 'Khoa Cấp Cứu Hồi Sức', sublabel: 'KCC' },
  { value: 'PTCKT', label: 'Phòng Tài Chính Kế Toán', sublabel: 'PTCKT' },
  { value: 'KKB', label: 'Khoa Khám Bệnh Đa Khoa', sublabel: 'KKB' }
];

const SAMPLE_STATUS_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'in_use', label: 'Đang sử dụng' },
  { value: 'in_stock', label: 'Trong kho' },
  { value: 'under_repair', label: 'Đang sửa chữa' },
  { value: 'inactive', label: 'Tạm ngưng' }
];

const SAMPLE_DEVICE_TYPE_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'MT', label: 'Máy tính để bàn (PC)', sublabel: 'MT' },
  { value: 'IN', label: 'Máy In Laser / Nhiệt', sublabel: 'IN · isPrinter=1' },
  { value: 'SCAN', label: 'Máy Scan Tài liệu', sublabel: 'SCAN' },
  { value: 'QR', label: 'Máy Quét Mã Vạch QR BHYT', sublabel: 'QR' }
];

const SAMPLE_DEVICES: readonly ShowcaseDeviceRow[] = [
  {
    id: 101,
    code: 'MT-KNOI-01',
    name: 'Máy tính Bác sĩ Khoa Nội 01',
    deviceTypeName: 'Máy tính',
    deptCode: 'KNOI',
    deptName: 'Khoa Nội Tổng Hợp',
    hardwareSummary: 'Core i5-12400 · RAM 8GB×2 · NVMe 512GB',
    serialNumber: 'SN-LK2026-0101',
    purchaseDate: '2025-11-15',
    warrantyDate: '2027-11-15',
    warrantyStatus: 'valid',
    usageStatus: 'in_use',
    estimatedValue: 14500000,
    note: 'Máy trạm HIS khám nội trú'
  },
  {
    id: 102,
    code: 'IN-CDHA-02',
    name: 'Máy in Canon LBP 2900 Trả Kết Quả X-Quang',
    deviceTypeName: 'Máy In',
    deptCode: 'KCĐHA',
    deptName: 'Khoa Chẩn Đoán Hình Ảnh',
    hardwareSummary: 'Hộp mực Canon 303 · USB 2.0',
    serialNumber: 'SN-CN2900-8821',
    purchaseDate: '2024-12-10',
    warrantyDate: '2026-12-10',
    warrantyStatus: 'expiring',
    usageStatus: 'in_use',
    estimatedValue: 4200000,
    note: 'Đã bơm mực 2 lần trong quý'
  },
  {
    id: 103,
    code: 'MT-KCC-03',
    name: 'Máy tính Trực Cấp Cứu Hành Chính',
    deviceTypeName: 'Máy tính',
    deptCode: 'KCC',
    deptName: 'Khoa Cấp Cứu Hồi Sức',
    hardwareSummary: 'Core i3-10105 · RAM 8GB×1 · SSD 256GB',
    serialNumber: 'SN-LK2023-0309',
    purchaseDate: '2023-04-20',
    warrantyDate: '2025-04-20',
    warrantyStatus: 'expired',
    usageStatus: 'under_repair',
    estimatedValue: 10800000,
    note: 'Đang thay nguồn ATX 500W tại PCNTT'
  },
  {
    id: 104,
    code: 'QR-KKB-08',
    name: 'Máy quét QR CCCD / BHYT Quầy Tiếp Nhận 08',
    deviceTypeName: 'Máy quét QR',
    deptCode: 'KKB',
    deptName: 'Khoa Khám Bệnh Đa Khoa',
    hardwareSummary: 'Zebra DS2208 2D Imager · USB',
    serialNumber: 'SN-ZB2208-9940',
    purchaseDate: '2026-01-12',
    warrantyDate: '2028-01-12',
    warrantyStatus: 'valid',
    usageStatus: 'in_use',
    estimatedValue: 2650000,
    note: 'Quét thẻ BHYT & CCCD gắn chip'
  },
  {
    id: 105,
    code: 'MT-PCNTT-DP01',
    name: 'Máy tính Dự Phòng Kho CNTT 01',
    deviceTypeName: 'Máy tính',
    deptCode: 'PCNTT',
    deptName: 'Chưa bàn giao (Kho CNTT)',
    hardwareSummary: 'Core i5-12400 · RAM 16GB · SSD 512GB',
    serialNumber: 'SN-LK2026-0512',
    purchaseDate: '2026-06-01',
    warrantyDate: '2028-06-01',
    warrantyStatus: 'valid',
    usageStatus: 'in_stock',
    estimatedValue: 15200000,
    note: 'Sẵn sàng cấp phát luân chuyển'
  },
  {
    id: 106,
    code: 'IN-TCKT-04',
    name: 'Máy in HP LaserJet Pro M404dn Kế Toán Viện Phí',
    deviceTypeName: 'Máy In',
    deptCode: 'PTCKT',
    deptName: 'Phòng Tài Chính Kế Toán',
    hardwareSummary: 'Hộp mực HP 76A · LAN Gigabit',
    serialNumber: 'SN-HPM404-1120',
    purchaseDate: '2021-08-18',
    warrantyDate: '2023-08-18',
    warrantyStatus: 'expired',
    usageStatus: 'inactive',
    estimatedValue: 6900000,
    note: 'Tạm ngưng chờ thanh lý cụm sấy'
  }
];

export function ShowcasePage(): React.ReactElement {
  const { account } = useAuth();
  const [activeRole, setDevRole] = useState<UserRole>(account?.role ?? 'admin');
  const { showToast } = useToast();

  // Shell & Navigation state
  const [activePath, setActivePath] = useState<string>('/devices');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);

  // FilterCard state
  const [startDate, setStartDate] = useState<string>('2023-01-01');
  const [endDate, setEndDate] = useState<string>('2026-12-31');
  const [selectedDept, setSelectedDept] = useState<string | number | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<string | number | null>('all');
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [debouncedKeyword, setDebouncedKeyword] = useState<string>('');

  // Table state (normal vs empty vs loading)
  const [tableViewMode, setTableViewMode] = useState<'populated' | 'empty' | 'loading'>(
    'populated'
  );
  const [selectedKeys, setSelectedKeys] = useState<Set<string | number>>(
    () => new Set([101, 102, 104])
  );
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);

  // Modal / Drawer / ConfirmDialog / QR state
  const [isDeviceModalOpen, setIsDeviceModalOpen] = useState<boolean>(false);
  const [isModalSaving, setIsModalSaving] = useState<boolean>(false);
  const [modalDeviceType, setModalDeviceType] = useState<string | number | null>('MT');
  const [modalDept, setModalDept] = useState<string | number | null>('KNOI');
  const [modalPurchaseDate, setModalPurchaseDate] = useState<string>('2026-11-28');

  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState<boolean>(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState<boolean>(false);
  const [qrMode, setQrMode] = useState<QrLabelMode>('a4-grid');
  const [showPrintHeaderPreview, setShowPrintHeaderPreview] = useState<boolean>(true);

  const filteredRows = useMemo(() => {
    if (tableViewMode === 'empty') {
      return [];
    }
    return SAMPLE_DEVICES.filter((row) => {
      if (selectedDept && row.deptCode !== String(selectedDept)) {
        return false;
      }
      if (selectedStatus && selectedStatus !== 'all' && row.usageStatus !== selectedStatus) {
        return false;
      }
      if (debouncedKeyword.trim()) {
        const kw = debouncedKeyword.trim().toLowerCase();
        const haystack =
          `${row.code} ${row.name} ${row.deptName} ${row.hardwareSummary} ${row.serialNumber}`.toLowerCase();
        if (!haystack.includes(kw)) {
          return false;
        }
      }
      return true;
    });
  }, [tableViewMode, selectedDept, selectedStatus, debouncedKeyword]);

  // 11 wide columns to prove sticky header, sticky left/right columns, and viewport-centered empty state!
  const columns: readonly DataTableColumn<ShowcaseDeviceRow>[] = useMemo(
    () => [
      {
        key: 'stt',
        header: 'STT',
        width: '56px',
        align: 'center',
        sticky: 'left',
        tabularNums: true,
        render: (_row, idx) => <span className="font-semibold text-[#475569]">{idx + 1}</span>
      },
      {
        key: 'code',
        header: 'MÃ TB',
        minWidth: '135px',
        tabularNums: true,
        render: (row) => (
          <span className="font-bold text-[#005A9C]">{row.code}</span>
        )
      },
      {
        key: 'name',
        header: 'TÊN THIẾT BỊ',
        minWidth: '240px',
        render: (row) => (
          <div>
            <p className="font-semibold text-[#0F172A]">{row.name}</p>
            <p className="text-[11px] text-[#64748B]">{row.note}</p>
          </div>
        )
      },
      {
        key: 'type',
        header: 'LOẠI',
        minWidth: '110px',
        render: (row) => <span className="font-medium text-[#0F172A]">{row.deviceTypeName}</span>
      },
      {
        key: 'dept',
        header: 'KHOA / PHÒNG',
        minWidth: '190px',
        render: (row) => <span className="font-medium text-[#0F172A]">{row.deptName}</span>
      },
      {
        key: 'hardware',
        header: 'CẤU HÌNH TÓM TẮT',
        minWidth: '250px',
        render: (row) => (
          <span className="rounded bg-[#F1F5F9] px-2 py-0.5 font-mono text-xs text-[#334155]">
            {row.hardwareSummary}
          </span>
        )
      },
      {
        key: 'serial',
        header: 'SỐ SERIAL',
        minWidth: '145px',
        tabularNums: true,
        render: (row) => <span className="text-xs text-[#475569]">{row.serialNumber}</span>
      },
      {
        key: 'purchaseDate',
        header: 'NGÀY MUA',
        minWidth: '110px',
        align: 'center',
        tabularNums: true,
        render: (row) => <span>{formatDateVi(row.purchaseDate)}</span>
      },
      {
        key: 'warranty',
        header: 'BẢO HÀNH',
        minWidth: '150px',
        align: 'center',
        render: (row) => (
          <StatusBadge
            group="warranty"
            status={row.warrantyStatus}
            warrantyMonthYear={formatMonthYearVi(row.warrantyDate)}
          />
        )
      },
      {
        key: 'status',
        header: 'TRẠNG THÁI',
        minWidth: '145px',
        align: 'center',
        render: (row) => <StatusBadge group="usage" status={row.usageStatus} />
      },
      {
        key: 'value',
        header: 'NGUYÊN GIÁ',
        minWidth: '130px',
        align: 'right',
        tabularNums: true,
        render: (row) => (
          <span className="font-semibold text-[#0F172A]">
            {formatCurrencyVnd(row.estimatedValue)}
          </span>
        )
      },
      {
        key: 'actions',
        header: 'TÁC VỤ',
        minWidth: '215px',
        align: 'center',
        sticky: 'right',
        render: (row) => (
          <div className="inline-flex items-center justify-center gap-1">
            {/* Mọi vai trò (kể cả viewer) đều xem được Hồ sơ 360° & In QR */}
            <button
              type="button"
              title="Xem Hồ sơ 360°"
              onClick={() => setIsDrawerOpen(true)}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 text-[11px] font-semibold text-[#005A9C] hover:bg-[#F0F7FF]"
            >
              <Eye className="h-3 w-3" />
              <span>360°</span>
            </button>

            <button
              type="button"
              title="In tem QR thiết bị"
              onClick={() => setIsQrModalOpen(true)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC]"
            >
              <QrCode className="h-3.5 w-3.5" />
            </button>

            {/* Chỉ technician & admin mới thấy nút Clone & Sửa */}
            <RequireRole allowedRoles={['admin', 'technician']}>
              <button
                type="button"
                title="Clone 1-Click nhân bản nhanh"
                onClick={() => {
                  showToast({
                    title: `Đã sao chép cấu hình ${row.code}`,
                    description: 'Mở form Thêm mới với cấu hình linh kiện điền sẵn.',
                    variant: 'info'
                  });
                  setIsDeviceModalOpen(true);
                }}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#0B8A5C] hover:bg-[#ECFDF5]"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                title="Chỉnh sửa & Quick Config"
                onClick={() => setIsDeviceModalOpen(true)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#005A9C] hover:bg-[#F0F7FF]"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
            </RequireRole>

            {/* Chỉ admin mới thấy nút Xóa */}
            <RequireRole allowedRoles={['admin']}>
              <button
                type="button"
                title="Xóa thiết bị (chỉ Admin)"
                onClick={() => setIsConfirmOpen(true)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] hover:bg-[#FEE2E2]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </RequireRole>
          </div>
        )
      }
    ],
    [showToast]
  );

  const handleSimulateModalSave = (): void => {
    setIsModalSaving(true);
    setTimeout(() => {
      setIsModalSaving(false);
      setIsDeviceModalOpen(false);
      showToast({
        title: 'Đã lưu cấu hình thiết bị thành công',
        description: 'Quick Config 1 bước đã gắn 2 thanh RAM 8GB & bàn giao Khoa Nội.',
        variant: 'success'
      });
    }, 450);
  };

  // Topbar Dev Role Switcher control (Phase 2B requirement)
  const devRoleSwitcherControl = (
    <div
      data-testid="dev-role-switcher"
      className="flex items-center gap-1 rounded-lg border border-[#005A9C]/30 bg-[#F0F7FF] p-1"
    >
      <span className="hidden items-center gap-1 px-2 text-[11px] font-bold text-[#00548F] md:inline-flex">
        <Shield className="h-3.5 w-3.5 text-[#005A9C]" />
        Dev Role Switcher:
      </span>
      {(['admin', 'technician', 'viewer'] as const).map((r: UserRole) => {
        const isCurrent = activeRole === r;
        const roleLabel =
          r === 'admin' ? 'Admin' : r === 'technician' ? 'Technician' : 'Viewer';
        return (
          <button
            key={r}
            type="button"
            data-testid={`role-btn-${r}`}
            onClick={() => {
              setDevRole(r);
              showToast({
                title: `Đã chuyển sang chế độ vai trò: ${roleLabel.toUpperCase()}`,
                description:
                  r === 'admin'
                    ? 'Hiển thị đầy đủ mục ⚙️ Quản trị, nút Thêm/Sửa/Clone và nút Xóa.'
                    : r === 'technician'
                      ? 'Ẩn mục ⚙️ Quản trị & nút Xóa; giữ nút Thêm mới, Nhập CSV, Sửa, Clone.'
                      : 'Chế độ Chỉ xem (Viewer): ẩn mọi nút Thêm/Sửa/Xóa và mục ⚙️ Quản trị.',
                variant: 'info'
              });
            }}
            className={`rounded-md px-2.5 py-1 text-xs font-bold transition ${
              isCurrent
                ? 'bg-[#00548F] text-white shadow-2xs'
                : 'text-[#00548F] hover:bg-white/80'
            }`}
          >
            {roleLabel}
          </button>
        );
      })}
    </div>
  );

  return (
    <HospitalShell
      pageTitle="Quản lý Thiết bị CNTT — BVĐKKV Long Khánh UI Kit (Phase 2B)"
      pageSubtitle="Hệ thống Thiết kế Giao diện Y tế Thống nhất · 100% Offline LAN (0 CDN)"
      navigation={HOSPITAL_NAVIGATION}
      activePath={activePath}
      onNavigate={(href) => setActivePath(href)}
      user={{
        fullName: account?.fullName || 'Nguyễn Hoàng Thắng',
        deptName: account?.deptName || 'Phòng CNTT',
        role: activeRole
      }}
      sidebarCollapsed={sidebarCollapsed}
      onSidebarCollapsedChange={setSidebarCollapsed}
      topbarExtra={devRoleSwitcherControl}
      onChangePasswordClick={() =>
        showToast({
          title: 'Chức năng Đổi mật khẩu SSO',
          description: 'Sẽ kết nối API POST /api/v1/core/auth/change-password ở Phase 3 (T3.1).',
          variant: 'info'
        })
      }
      onLogoutClick={() =>
        showToast({
          title: 'Đăng xuất phiên SSO',
          description: 'Sẽ kết nối API POST /api/v1/core/auth/logout ở Phase 3 (T3.1).',
          variant: 'warning'
        })
      }
    >
      <div className="space-y-4">
        {/* 1. PageHeader + Role-Gated Top Action Buttons */}
        <PageHeader
          title="Danh sách Thiết bị CNTT & Kiểm chứng Bộ 15 Component Dùng Chung"
          subtitle="Chuẩn nhận diện BVĐKKV Long Khánh (#00548F Sidebar · #005A9C Header Bảng · #0B8A5C Nút Chính · #F4F7FA Nền Canvas)"
          badge={<StatusBadge group="role" status={activeRole} />}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="open-qr-preview-modal"
                onClick={() => setIsQrModalOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#005A9C] bg-white px-3 text-xs font-semibold text-[#005A9C] transition hover:bg-[#F0F7FF]"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>In tem QR đã chọn ({selectedKeys.size})</span>
              </button>

              <RequireRole allowedRoles={['admin', 'technician']}>
                <button
                  type="button"
                  data-testid="btn-import-csv"
                  onClick={() =>
                    showToast({
                      title: 'Nhập hàng loạt từ Excel / CSV',
                      description: 'Dry-run Preview & Commit triển khai tại Phase 5 (T5.3).',
                      variant: 'info'
                    })
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#005A9C] px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#004475]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Nhập Excel/CSV</span>
                </button>

                <button
                  type="button"
                  data-testid="open-quick-config-modal"
                  onClick={() => setIsDeviceModalOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#09704A]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm thiết bị (Quick Config)</span>
                </button>
              </RequireRole>
            </div>
          }
        />

        {/* 2. Interactive Phase 2B Verification Control Bar */}
        <section
          aria-label="Thanh điều khiển kiểm thử trực quan Phase 2B"
          className="bvlk-card border-l-4 border-l-[#005A9C] p-3.5"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-[#00548F]">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#005A9C]" />
                Kiểm chứng UI Kit (`🔒 GATE 2B`):
              </span>

              <button
                type="button"
                data-testid="toggle-sidebar-collapse"
                onClick={() => setSidebarCollapsed((prev) => !prev)}
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 font-semibold text-[#0F172A] transition hover:bg-[#F8FAFC]"
              >
                <PanelLeft className="h-3.5 w-3.5 text-[#005A9C]" />
                <span>
                  {sidebarCollapsed ? 'Đang thu gọn Sidebar (68px)' : 'Thu gọn Sidebar (68px)'}
                </span>
              </button>

              <button
                type="button"
                data-testid="toggle-table-populated"
                onClick={() => setTableViewMode('populated')}
                className={`inline-flex h-7 items-center gap-1 rounded-md px-2.5 font-semibold transition ${
                  tableViewMode === 'populated'
                    ? 'bg-[#005A9C] text-white'
                    : 'border border-[#CBD5E1] bg-white text-[#475569]'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Bảng có dữ liệu (12 cột)</span>
              </button>

              <button
                type="button"
                data-testid="toggle-table-empty"
                onClick={() => setTableViewMode('empty')}
                className={`inline-flex h-7 items-center gap-1 rounded-md px-2.5 font-semibold transition ${
                  tableViewMode === 'empty'
                    ? 'bg-[#005A9C] text-white'
                    : 'border border-[#CBD5E1] bg-white text-[#475569]'
                }`}
              >
                <Inbox className="h-3.5 w-3.5" />
                <span>Trạng thái rỗng (Căn giữa Viewport)</span>
              </button>

              <button
                type="button"
                data-testid="open-drawer"
                onClick={() => setIsDrawerOpen(true)}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                <Layers className="h-3.5 w-3.5 text-[#005A9C]" />
                <span>Mở Drawer 360°</span>
              </button>

              <button
                type="button"
                data-testid="open-confirm-dialog"
                onClick={() => setIsConfirmOpen(true)}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2.5 font-semibold text-[#DC2626] hover:bg-[#FEE2E2]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Mở ConfirmDialog</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569]">
              <span>
                Vai trò đang chọn:{' '}
                <strong className="font-bold text-[#00548F] uppercase">{activeRole}</strong>
              </span>
              <span>·</span>
              <span>
                Tổng thiết bị DEV: <strong className="font-bold tabular-nums">{formatNumberVi(410)}</strong>
              </span>
              <span>·</span>
              <span>
                Linh kiện: <strong className="font-bold tabular-nums">{formatNumberVi(2154)}</strong>
              </span>
            </div>
          </div>
        </section>

        {/* 3. FilterCard (4-column hospital filter grid + 300ms debounced search +DateInput + SearchableSelect) */}
        <FilterCard
          title="CARD 1: BỘ LỌC & THAO TÁC NHANH (CHUẨN MẪU WEBAPP BÁO CÁO BVĐKKV LONG KHÁNH)"
          columns={4}
          searchValue={searchKeyword}
          onSearchChange={setSearchKeyword}
          onDebouncedSearchChange={setDebouncedKeyword}
          searchPlaceholder="Mã TB, tên máy, cấu hình, serial (debounce 300ms)..."
          onApply={() =>
            showToast({
              title: 'Đã áp dụng bộ lọc dữ liệu',
              description: `Khoảng ngày: ${formatDateVi(startDate)} → ${formatDateVi(endDate)}`,
              variant: 'success'
            })
          }
          onReset={() => {
            setSelectedDept(null);
            setSelectedStatus('all');
            setSearchKeyword('');
            setDebouncedKeyword('');
            setTableViewMode('populated');
          }}
          onExportCsv={() =>
            showToast({
              title: 'Xuất file CSV (UTF-8 BOM)',
              description: 'Hỗ trợ cả dấu phẩy (,) và dấu chấm phẩy (; ?delimiter=semicolon).',
              variant: 'info'
            })
          }
          onPrint={() => setShowPrintHeaderPreview((prev) => !prev)}
        >
          <DateInput
            label="Từ ngày"
            required
            value={startDate}
            onChange={setStartDate}
          />
          <DateInput
            label="Đến ngày"
            required
            value={endDate}
            onChange={setEndDate}
          />
          <SearchableSelect
            label="Khoa / Phòng sử dụng"
            options={SAMPLE_DEPARTMENTS}
            value={selectedDept}
            onChange={setSelectedDept}
            placeholder="— Tất cả 41 Khoa/Phòng —"
          />
          <SearchableSelect
            label="Trạng thái thiết bị"
            options={SAMPLE_STATUS_OPTIONS}
            value={selectedStatus}
            onChange={setSelectedStatus}
            clearable={false}
          />
        </FilterCard>

        {/* 4. PrintHeader Preview (Standard A4 Landscape Header) */}
        {showPrintHeaderPreview ? (
          <PrintHeader
            previewOnScreen
            reportTitle="BÁO CÁO TỔNG HỢP SỬ DỤNG & TÌNH TRẠNG THIẾT BỊ CNTT TOÀN VIỆN"
            subtitle="Mẫu Header In Khổ A4 Ngang Chuẩn Hành Chính Y Tế — Tự động hiển thị khi bấm In (@media print)"
            filters={[
              { label: 'Từ ngày', value: formatDateVi(startDate) },
              { label: 'Đến ngày', value: formatDateVi(endDate) },
              {
                label: 'Khoa/Phòng',
                value:
                  SAMPLE_DEPARTMENTS.find((d) => d.value === selectedDept)?.label ||
                  'Toàn bệnh viện (41 Khoa/Phòng)'
              },
              { label: 'Tổng số thiết bị', value: '410 thiết bị' }
            ]}
            printedBy={`${account?.fullName || 'Nguyễn Hoàng Thắng'} (${activeRole.toUpperCase()})`}
          />
        ) : null}

        {/* 5. DataTable (12 columns, #005A9C header, sticky left & right columns, viewport-centered Empty State, Pagination) */}
        <DataTable
          caption="Bảng danh sách thiết bị CNTT BVĐKKV Long Khánh"
          columns={columns}
          data={filteredRows}
          rowKey={(row) => row.id}
          isLoading={tableViewMode === 'loading'}
          selectable
          selectedKeys={selectedKeys}
          onSelectionChange={setSelectedKeys}
          emptyTitle="Không có dữ liệu phù hợp trong khoảng thời gian đã chọn"
          emptyDescription="Khối Empty State luôn được căn giữa chính xác theo khung nhìn (sticky left-0 w-full) ngay cả khi bảng có 12–20 cột rộng cuộn ngang."
          emptyAction={
            <button
              type="button"
              onClick={() => setTableViewMode('populated')}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#09704A]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Khôi phục dữ liệu mẫu (6 bản ghi)</span>
            </button>
          }
          pagination={{
            page,
            limit,
            totalItems: tableViewMode === 'empty' ? 0 : 410,
            onPageChange: setPage,
            onLimitChange: setLimit
          }}
        />

        {/* 6. Showcase Matrix: Pastel StatusBadges, RBAC Visibility Summary & Offline QR Label Preview */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {/* StatusBadge Palette Card (UI-DESIGN.md Section 1.2) */}
          <section className="bvlk-card p-4">
            <h3 className="text-xs font-bold tracking-wider text-[#005A9C] uppercase">
              Bảng Nhãn Trạng thái Pastel Pill Chuẩn WCAG AA (&ge; 4.5:1) &amp; Phân quyền RBAC
            </h3>
            <div className="mt-3 space-y-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-36 font-semibold text-[#475569]">Trạng thái thiết bị:</span>
                <StatusBadge group="usage" status="in_use" />
                <StatusBadge group="usage" status="in_stock" />
                <StatusBadge group="usage" status="under_repair" />
                <StatusBadge group="usage" status="inactive" />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="w-36 font-semibold text-[#475569]">Tình trạng bảo hành:</span>
                <StatusBadge group="warranty" status="valid" warrantyMonthYear="11/2027" />
                <StatusBadge group="warranty" status="expiring" />
                <StatusBadge group="warranty" status="expired" />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="w-36 font-semibold text-[#475569]">Kho mực &amp; Máy in:</span>
                <StatusBadge group="ink" status="negative_stock" />
                <StatusBadge group="ink" status="replace_cartridge" />
                <StatusBadge group="ink" status="low_stock" />
                <StatusBadge group="ink" status="check_drum" />
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <p className="font-bold text-[#0F172A]">
                  Trạng thái hiển thị <code>&lt;RequireRole&gt;</code> theo vai trò hiện tại ({activeRole.toUpperCase()}):
                </p>
                <ul className="mt-1.5 space-y-1 text-[#475569]">
                  <li>
                    • Mọi vai trò (`viewer`, `technician`, `admin`): Xem bảng, lọc, xuất Excel, xem{' '}
                    <strong>Hồ sơ 360°</strong> &amp; <strong>In tem QR</strong>.
                  </li>
                  <li>
                    • Quyền Kỹ thuật viên (`technician`, `admin`):{' '}
                    <RequireRole
                      allowedRoles={['admin', 'technician']}
                      fallback={<span className="font-semibold text-[#DC2626]">ĐANG ẨN (Viewer)</span>}
                    >
                      <span className="font-semibold text-[#0B8A5C]">
                        ĐANG HIỂN THỊ (Thêm mới, Nhập CSV, Sửa, Clone 1-Click)
                      </span>
                    </RequireRole>
                  </li>
                  <li>
                    • Quyền Quản trị (`admin` — Menu `⚙️ Quản trị` &amp; Nút `Xóa`):{' '}
                    <RequireRole
                      allowedRoles={['admin']}
                      fallback={
                        <span className="font-semibold text-[#DC2626]">
                          ĐANG ẨN ({activeRole})
                        </span>
                      }
                    >
                      <span className="font-semibold text-[#005A9C]">
                        ĐANG HIỂN THỊ (Toàn quyền Admin)
                      </span>
                    </RequireRole>
                  </li>
                </ul>
              </div>
            </div>
          </section>

          {/* Offline QR Asset Tag Preview Card */}
          <section className="bvlk-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-bold tracking-wider text-[#005A9C] uppercase">
                Tem Dán Tài sản Kèm Mã QR 100% Offline (`QrLabelPreview.tsx`)
              </h3>
              <span className="rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-bold text-[#166534]">
                0 CDN · Sinh tại Browser
              </span>
            </div>

            <AppErrorBoundary>
              <QrLabelPreview
                items={SAMPLE_DEVICES.slice(0, 3)}
                mode={qrMode}
                onModeChange={setQrMode}
              />
            </AppErrorBoundary>
          </section>
        </div>
      </div>

      {/* 7. Quick Config Modal Demo (`Modal.tsx` + `SearchableSelect` + `DateInput` + `isPending` lock) */}
      <Modal
        isOpen={isDeviceModalOpen}
        onClose={() => setIsDeviceModalOpen(false)}
        title="Thêm / Cập nhật Thiết bị CNTT (Tích hợp Quick Config 1 Bước)"
        subtitle="Kiểm chứng SearchableSelect không kẹt focus trong Modal & khóa nút Lưu chống bấm đúp"
        size="lg"
        isPending={isModalSaving}
        onConfirm={handleSimulateModalSave}
        confirmLabel="Lưu thiết bị & Cấu hình"
      >
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-[#475569]">
              Mã thiết bị <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              defaultValue="MT-KNOI-09"
              className="bvlk-input tabular-nums"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-[#475569]">
              Tên thiết bị <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              defaultValue="Máy tính Bác sĩ Khoa Nội 09"
              className="bvlk-input"
            />
          </div>

          <SearchableSelect
            label="Loại thiết bị *"
            options={SAMPLE_DEVICE_TYPE_OPTIONS}
            value={modalDeviceType}
            onChange={setModalDeviceType}
            clearable={false}
          />

          <SearchableSelect
            label="Bàn giao ngay cho Khoa / Phòng"
            options={SAMPLE_DEPARTMENTS}
            value={modalDept}
            onChange={setModalDept}
          />

          <DateInput
            label="Ngày mua / Nhập kho"
            required
            value={modalPurchaseDate}
            onChange={setModalPurchaseDate}
          />

          <DateInput
            label="Hạn bảo hành (warrantyDate)"
            value="2028-11-28"
            onChange={() => {}}
          />
        </div>
      </Modal>

      {/* 8. Slide-over Drawer Demo (`Drawer.tsx` — 360° Device Profile summary) */}
      <Drawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        title="Hồ sơ Thiết bị 360° — MT-KNOI-01"
        subtitle="Xem nhanh cấu hình linh kiện, lịch sử bàn giao, sửa chữa & nhật ký bơm mực"
        size="lg"
      >
        <div className="space-y-3 text-xs">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#005A9C]">MT-KNOI-01 · Máy tính Bác sĩ Khoa Nội 01</span>
              <StatusBadge group="usage" status="in_use" />
            </div>
            <p className="mt-1 text-[#475569]">
              Khoa đang giữ: <strong>Khoa Nội Tổng Hợp</strong> · Hạn bảo hành:{' '}
              <strong>15/11/2027</strong>
            </p>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] p-3.5">
            <p className="font-bold text-[#0F172A]">Linh kiện đang gắn (4 cá thể):</p>
            <ul className="mt-2 space-y-1.5 text-[#475569] tabular-nums">
              <li>• CPU Intel Core i5-12400 (Mã: LK-1021) — Còn BH (11/2027)</li>
              <li>• RAM DDR4 8GB Bus 3200 #1 (Mã: LK-1022) — Còn BH (11/2027)</li>
              <li>• RAM DDR4 8GB Bus 3200 #2 (Mã: LK-1023) — Còn BH (11/2027)</li>
              <li>• SSD NVMe 512GB Samsung (Mã: LK-1024) — Còn BH (11/2027)</li>
            </ul>
          </div>
        </div>
      </Drawer>

      {/* 9. ConfirmDialog Demo (`ConfirmDialog.tsx` with mandatory reason) */}
      <ConfirmDialog
        isOpen={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        onConfirm={(reason) => {
          setIsConfirmOpen(false);
          showToast({
            title: 'Đã ghi nhận thao tác xác nhận',
            description: reason ? `Lý do: ${reason}` : 'Đã thực hiện thành công.',
            variant: 'warning'
          });
        }}
        title="Xác nhận Hủy mềm / Xóa bản ghi"
        description="Thao tác này sẽ kiểm tra ràng buộc khóa ngoại (IF EXISTS THROW 50009) và ghi lại vào bảng dbo.AuditLogs kèm mã ứng dụng appCode='itam'."
        confirmLabel="Xác nhận thực hiện"
        requireReason
      />

      {/* 10. QR Print Preview Modal (`QrLabelPreview.tsx` inside `Modal.tsx`) */}
      <Modal
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        title="Xem trước & In Tem Dán Tài sản QR (100% Offline LAN)"
        subtitle="Mã QR trỏ trực tiếp tới /QuanLyThietBiCNTT/devices?profileId=<id> để quét bằng điện thoại trong LAN"
        size="xl"
        onConfirm={() => {
          setIsQrModalOpen(false);
          showToast({
            title: 'Đã gửi lệnh in tem QR',
            description: `Khổ in: ${qrMode === 'a4-grid' ? 'Tờ A4 lưới 3×8' : 'Tem nhiệt 50×30mm'}`,
            variant: 'success'
          });
        }}
        confirmLabel="In Tem Ngay"
      >
        <QrLabelPreview
          items={SAMPLE_DEVICES.slice(0, 6)}
          mode={qrMode}
          onModeChange={setQrMode}
        />
      </Modal>
    </HospitalShell>
  );
}

export default ShowcasePage;
