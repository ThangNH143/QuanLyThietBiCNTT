/**
 * client/src/app/router.tsx
 * React Router v7 SPA Router with SSO Authentication Guard, Admin RBAC Guard,
 * Mandatory First-Login ChangePasswordModal, and BVĐKKV Long Khánh `<HospitalShell>`.
 * Reference: docs/ARCHITECTURE.md Section 3.1, 3.3, docs/PRD.md Section 2.2.
 */

import React, { useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate
} from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { HospitalShell, useToast } from '../design-system';
import { useAuth } from '../shared/authContext';
import { LoginPage } from '../features/auth/LoginPage';
import { ChangePasswordModal } from '../features/auth/ChangePasswordModal';
import { AccountsPage } from '../features/admin/AccountsPage';
import { SettingsPage } from '../features/admin/SettingsPage';
import { AuditLogsPage } from '../features/admin/AuditLogsPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { DepartmentsPage } from '../features/master-data/DepartmentsPage';
import { DeviceTypesPage } from '../features/master-data/DeviceTypesPage';
import { HardwarePage } from '../features/hardware/HardwarePage';
import { DevicesPage } from '../features/devices/DevicesPage';
import { AssignmentsPage } from '../features/assignments/AssignmentsPage';
import { RepairsPage } from '../features/repairs/RepairsPage';
import { HOSPITAL_NAVIGATION } from './navigation';

const ROUTE_TITLES: Record<string, { title: string; subtitle: string }> = {
  '/': {
    title: 'Trang chủ Dashboard KPI & Cảnh báo',
    subtitle: 'Tổng quan thiết bị CNTT toàn Bệnh viện ĐKKV Long Khánh'
  },
  '/reports/device-usage': {
    title: 'Báo cáo Tình trạng Sử dụng Thiết bị CNTT',
    subtitle: 'Ma trận Khoa/Phòng × Loại máy, Xuất CSV UTF-8 & In A4 ngang'
  },
  '/reports/repairs': {
    title: 'Báo cáo Tổng hợp Sửa chữa Thiết bị',
    subtitle: 'Thống kê số ca, giờ sửa chữa & chi phí dự kiến theo Khoa/Phòng'
  },
  '/reports/printer-ink': {
    title: 'Báo cáo Máy in & Vật tư Mực (Phase 7)',
    subtitle: 'Thống kê bơm mực, thay Drum & Hộp mực'
  },
  '/departments': {
    title: 'Danh mục Khoa / Phòng & Nhân sự Bệnh viện',
    subtitle: 'Danh mục lõi dùng chung (Core Platform): Khoa/Phòng & Nhân sự dbo.Users'
  },
  '/device-types': {
    title: 'Danh mục Loại Thiết bị CNTT',
    subtitle: 'Quản lý loại thiết bị & cờ nhận diện Máy in (isPrinter)'
  },
  '/hardware': {
    title: 'Cụm Linh kiện & Phần cứng (4 Tabs)',
    subtitle: 'Cá thể linh kiện, Mẫu phần cứng, Loại phần cứng & Gán/Gỡ theo lịch sử diff'
  },
  '/devices': {
    title: 'Quản lý Thiết bị CNTT (Quick Config, 360°, CSV & QR)',
    subtitle: 'Danh sách tài sản, Cấu hình nhanh 1 bước, Nhân bản 1-Click, Hồ sơ 360° & Tem QR Offline'
  },
  '/assignments': {
    title: 'Bàn giao, Luân chuyển 1 Bước & Biên bản PDF',
    subtitle: 'Quản lý giao nhận Khoa/Phòng, luân chuyển nguyên tử & xuất Biên bản Bàn giao / Thu hồi PDF'
  },
  '/repairs': {
    title: 'Quản lý Sửa chữa Nhiều Linh kiện & 2 Mẫu PDF',
    subtitle: 'Chọn tối đa 20 linh kiện kèm Bảo hành, 1-Click tháo linh kiện hỏng & xuất 2 biểu mẫu PDF'
  },
  '/admin/accounts': {
    title: 'Quản trị — Tài khoản Đăng nhập SSO',
    subtitle: 'Phân quyền 3 vai trò Admin / Technician / Viewer & cấp mật khẩu tạm'
  },
  '/admin/settings': {
    title: 'Quản trị — Cấu hình Hệ thống (SystemSettings)',
    subtitle: 'Người ký mặc định biểu mẫu PDF & ngưỡng cảnh báo bảo hành/máy in'
  },
  '/admin/audit-logs': {
    title: 'Quản trị — Nhật ký Kiểm toán Hệ thống',
    subtitle: 'Truy vết thao tác đa-WebApp (`core` / `itam`) lưu trữ 24 tháng'
  }
};

function UpcomingPhasePlaceholder({
  title,
  phaseLabel
}: {
  title: string;
  phaseLabel: string;
}): React.ReactElement {
  return (
    <div className="bvlk-card p-8 text-center">
      <h2 className="text-base font-bold text-[#00548F]">{title}</h2>
      <p className="mt-1.5 text-xs text-[#64748B]">
        Phân hệ này sẽ được triển khai ở <strong>{phaseLabel}</strong> theo kế hoạch{' '}
        <code>docs/IMPLEMENTATION-PLAN.md</code>.
      </p>
    </div>
  );
}

function AuthenticatedShellLayout(): React.ReactElement {
  const {
    account,
    activeRole,
    isAuthenticated,
    isLoadingSession,
    mustChangePasswordRequired,
    logout
  } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [isVoluntaryPasswordModalOpen, setIsVoluntaryPasswordModalOpen] = useState<boolean>(false);

  if (isLoadingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F7FA] text-xs font-semibold text-[#00548F]">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#005A9C]" />
        <span>Đang xác thực phiên SSO BVĐKKV Long Khánh...</span>
      </div>
    );
  }

  if (!isAuthenticated || !account) {
    const nextTarget = `${location.pathname}${location.search}`;
    return (
      <Navigate
        to={`/login?next=${encodeURIComponent(nextTarget || '/')}`}
        replace
      />
    );
  }

  const routeMeta = ROUTE_TITLES[location.pathname] || {
    title: 'Hệ thống Quản lý Thiết bị CNTT',
    subtitle: 'Bệnh viện Đa khoa Khu vực Long Khánh · 100% Offline LAN'
  };

  const handleLogout = async (): Promise<void> => {
    await logout();
    showToast({
      title: 'Đã đăng xuất khỏi hệ thống',
      variant: 'info'
    });
    navigate('/login', { replace: true });
  };

  return (
    <>
      <HospitalShell
        pageTitle={routeMeta.title}
        pageSubtitle={routeMeta.subtitle}
        navigation={HOSPITAL_NAVIGATION}
        activePath={location.pathname}
        onNavigate={(href) => navigate(href)}
        user={{
          fullName: account.fullName,
          username: account.username,
          deptName: account.deptName || 'Phòng CNTT',
          role: activeRole
        }}
        onChangePasswordClick={() => setIsVoluntaryPasswordModalOpen(true)}
        onLogoutClick={() => void handleLogout()}
      >
        <Outlet />
      </HospitalShell>

      {/* Voluntary Change Password Modal (closable) */}
      <ChangePasswordModal
        isOpen={isVoluntaryPasswordModalOpen && !mustChangePasswordRequired}
        forced={false}
        onClose={() => setIsVoluntaryPasswordModalOpen(false)}
      />

      {/* Mandatory First-Login Change Password Modal (NON-CLOSABLE, no X button) */}
      <ChangePasswordModal
        isOpen={mustChangePasswordRequired}
        forced={true}
        onClose={() => {}}
      />
    </>
  );
}

function AdminOnlyGuard({ children }: { children: React.ReactNode }): React.ReactElement {
  const { activeRole } = useAuth();
  const navigate = useNavigate();

  if (activeRole !== 'admin') {
    return (
      <div className="bvlk-card mx-auto max-w-lg border-t-4 border-t-[#DC2626] p-6 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FEE2E2] text-[#DC2626]">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h2 className="mt-3 text-base font-bold text-[#0F172A]">
          Truy cập bị từ chối (403 Forbidden)
        </h2>
        <p className="mt-1 text-xs text-[#475569]">
          Khu vực Quản trị Hệ thống chỉ dành cho vai trò <strong>Quản trị viên (Admin)</strong>.
        </p>
        <button
          type="button"
          onClick={() => navigate('/', { replace: true })}
          className="mt-4 inline-flex h-9 items-center rounded-lg bg-[#005A9C] px-4 text-xs font-semibold text-white hover:bg-[#004475]"
        >
          Quay về Trang chủ Dashboard
        </button>
      </div>
    );
  }

  return <>{children}</>;
}

export function AppRouter(): React.ReactElement {
  const rawBase = import.meta.env.BASE_URL || '/QuanLyThietBiCNTT/';
  const basename = rawBase === '/' ? '/' : rawBase.replace(/\/+$/, '');

  return (
    <BrowserRouter basename={basename}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        <Route element={<AuthenticatedShellLayout />}>
          {/* Phase 3 — Dashboard & Multi-Dimensional Reports */}
          <Route path="/" element={<DashboardPage activeTab="overview" />} />
          <Route
            path="/reports/device-usage"
            element={<DashboardPage activeTab="device-usage" />}
          />
          <Route path="/reports/repairs" element={<DashboardPage activeTab="repairs" />} />
          <Route
            path="/reports/printer-ink"
            element={<DashboardPage activeTab="printer-ink" />}
          />

          {/* Phase 3 — Core Administration (Admin only) */}
          <Route
            path="/admin/accounts"
            element={
              <AdminOnlyGuard>
                <AccountsPage />
              </AdminOnlyGuard>
            }
          />
          <Route
            path="/admin/settings"
            element={
              <AdminOnlyGuard>
                <SettingsPage />
              </AdminOnlyGuard>
            }
          />
          <Route
            path="/admin/audit-logs"
            element={
              <AdminOnlyGuard>
                <AuditLogsPage />
              </AdminOnlyGuard>
            }
          />

          {/* Phase 4 — Master Data & 4-Tab Hardware Hub */}
          <Route path="/departments" element={<DepartmentsPage />} />
          <Route path="/device-types" element={<DeviceTypesPage />} />
          <Route path="/hardware" element={<HardwarePage />} />

          {/* Phase 5 — IT Devices (Quick Config, Clone, Bulk Import CSV, 360° & Offline QR) */}
          <Route path="/devices" element={<DevicesPage />} />

          {/* Phase 6 — Assignments / 1-Step Transfer + PDF & Multi-Hardware Repairs + 2 PDFs */}
          <Route path="/assignments" element={<AssignmentsPage />} />
          <Route path="/repairs" element={<RepairsPage />} />

          {/* Upcoming Phase 7 placeholder */}
          <Route
            path="/printer-ink"
            element={<UpcomingPhasePlaceholder title="Quản lý Máy in, Phiếu nhập Mực & Bơm mực" phaseLabel="Phase 7 (T7.1–T7.3)" />}
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default AppRouter;
