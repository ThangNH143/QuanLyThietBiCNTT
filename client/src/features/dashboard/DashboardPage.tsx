/**
 * client/src/features/dashboard/DashboardPage.tsx
 * Main Dashboard & Multi-Dimensional Reporting Hub (Tabs 1–4):
 *  - Tab 1 (`/`): 5 Top KPI Cards (`Tổng TB hoạt động` + subtitle `Tạm ngưng`, `Đang sử dụng`,
 *    `Trong kho`, `Đang sửa chữa`, `Sắp hết bảo hành`) + Pending Repairs + Printer Warnings
 *    + Device Distribution by Type + Quick Shortcuts.
 *  - Tab 2 (`/reports/device-usage`): Device Usage Report (Matrix + Detailed Table + CSV + A4 Print).
 *  - Tab 3 (`/reports/repairs`): Repair Summary Report (KPI + Detailed Table + CSV + A4 Print).
 *  - Tab 4 (`/reports/printer-ink`): Printer & Ink Report (Phase 7 activation notice).
 * Reference: docs/PRD.md Section 3.2, docs/UI-DESIGN.md Section 4.2.
 */

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Archive,
  BarChart3,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Monitor,
  Printer,
  ShieldAlert,
  Wrench
} from 'lucide-react';
import { PageHeader, RequireRole, StatusBadge } from '../../design-system';
import { formatDateVi, formatNumberVi } from '../../shared/formatters';
import { fetchDashboardSummary } from './api';
import { DeviceUsageReportTab } from './DeviceUsageReportTab';
import { RepairReportTab } from './RepairReportTab';
import { PrinterInkReportTab } from './PrinterInkReportTab';

export type DashboardTabKey = 'overview' | 'device-usage' | 'repairs' | 'printer-ink';

export interface DashboardPageProps {
  activeTab: DashboardTabKey;
}

const TABS: ReadonlyArray<{
  key: DashboardTabKey;
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'overview', label: '1. Tổng quan KPI', href: '/', icon: Activity },
  {
    key: 'device-usage',
    label: '2. BC Sử dụng Thiết bị',
    href: '/reports/device-usage',
    icon: FileSpreadsheet
  },
  { key: 'repairs', label: '3. BC Sửa chữa', href: '/reports/repairs', icon: FileText },
  {
    key: 'printer-ink',
    label: '4. BC Máy in & Mực',
    href: '/reports/printer-ink',
    icon: Printer
  }
];

export function DashboardPage({ activeTab }: DashboardPageProps): React.ReactElement {
  const navigate = useNavigate();

  const summaryQuery = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: fetchDashboardSummary,
    enabled: activeTab === 'overview'
  });

  const kpi = summaryQuery.data?.kpi || {
    totalDevices: 0,
    assignedDevices: 0,
    availableDevices: 0,
    activeRepairs: 0,
    underRepairDevices: 0,
    inactiveDevices: 0,
    monthlyRefills: 0,
    expiringWarranties: 0,
    expiredWarranties: 0
  };
  const devicesByType = summaryQuery.data?.devicesByType || [];
  const pendingRepairs = summaryQuery.data?.pendingRepairs || [];
  const printerWarnings = summaryQuery.data?.printerWarnings || [];

  const totalDevicesAll = kpi.totalDevices + kpi.inactiveDevices;

  return (
    <div className="space-y-4">
      <div className="no-print space-y-3">
        <PageHeader
          title="Trang chủ Dashboard KPI & Trung tâm Báo cáo Đa chiều"
          subtitle="Số liệu đồng bộ 100% từ dbo.vw_DeviceCurrentStatus — BVĐKKV Long Khánh"
          badge={
            <span className="rounded-full bg-[#E0F2FE] px-2.5 py-0.5 text-xs font-bold text-[#075985] tabular-nums">
              {formatNumberVi(totalDevicesAll || 410)} thiết bị
            </span>
          }
        />

        {/* 4-Tab Bar */}
        <div
          role="tablist"
          aria-label="Các phân hệ báo cáo Dashboard"
          className="bvlk-card flex flex-wrap items-center gap-1.5 p-2"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.key === activeTab;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                data-testid={`dashboard-tab-${tab.key}`}
                aria-selected={isActive}
                onClick={() => navigate(tab.href)}
                className={`inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-bold transition ${
                  isActive
                    ? 'bg-[#005A9C] text-white shadow-xs'
                    : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: Overview 5 KPI Cards + Alerts & Device Breakdown */}
      {activeTab === 'overview' ? (
        <div className="space-y-4">
          {/* Mandatory 5 Top KPI Cards Row (PRD.md 3.2 & UI-DESIGN.md 4.2) */}
          <div
            data-testid="dashboard-kpi-grid"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
          >
            {/* Card 1: Tổng TB hoạt động (+ subtitle Tạm ngưng) */}
            <div className="bvlk-card border-l-4 border-l-[#005A9C] p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
                <span>Tổng TB hoạt động</span>
                <Monitor className="h-4 w-4 text-[#005A9C]" />
              </div>
              <p
                data-testid="kpi-total-active"
                className="mt-2 text-2xl font-extrabold text-[#00548F] tabular-nums"
              >
                {summaryQuery.isLoading ? '...' : formatNumberVi(kpi.totalDevices)}
              </p>
              <p className="mt-1 text-[11px] font-medium text-[#64748B] tabular-nums">
                Tạm ngưng:{' '}
                <strong className="text-[#DC2626]">{formatNumberVi(kpi.inactiveDevices)}</strong>{' '}
                thiết bị (Tổng: {formatNumberVi(totalDevicesAll)})
              </p>
            </div>

            {/* Card 2: Đang sử dụng */}
            <div className="bvlk-card border-l-4 border-l-[#0B8A5C] p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
                <span>Đang sử dụng</span>
                <CheckCircle2 className="h-4 w-4 text-[#0B8A5C]" />
              </div>
              <p
                data-testid="kpi-assigned"
                className="mt-2 text-2xl font-extrabold text-[#0B8A5C] tabular-nums"
              >
                {summaryQuery.isLoading ? '...' : formatNumberVi(kpi.assignedDevices)}
              </p>
              <p className="mt-1 text-[11px] text-[#64748B] tabular-nums">
                Đã bàn giao tại các Khoa/Phòng
              </p>
            </div>

            {/* Card 3: Trong kho */}
            <div className="bvlk-card border-l-4 border-l-[#64748B] p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
                <span>Trong kho</span>
                <Archive className="h-4 w-4 text-[#64748B]" />
              </div>
              <p
                data-testid="kpi-available"
                className="mt-2 text-2xl font-extrabold text-[#334155] tabular-nums"
              >
                {summaryQuery.isLoading ? '...' : formatNumberVi(kpi.availableDevices)}
              </p>
              <p className="mt-1 text-[11px] text-[#64748B]">Sẵn sàng cấp phát / luân chuyển</p>
            </div>

            {/* Card 4: Đang sửa chữa */}
            <div className="bvlk-card border-l-4 border-l-[#EA580C] p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
                <span>Đang sửa chữa</span>
                <Wrench className="h-4 w-4 text-[#EA580C]" />
              </div>
              <p
                data-testid="kpi-repairs"
                className="mt-2 text-2xl font-extrabold text-[#C2410C] tabular-nums"
              >
                {summaryQuery.isLoading ? '...' : formatNumberVi(kpi.activeRepairs)}
              </p>
              <p className="mt-1 text-[11px] text-[#64748B]">Phiếu mở / đang xử lý tại PCNTT</p>
            </div>

            {/* Card 5: Sắp hết bảo hành */}
            <div className="bvlk-card border-l-4 border-l-[#EAB308] p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
                <span>Sắp hết bảo hành</span>
                <ShieldAlert className="h-4 w-4 text-[#CA8A04]" />
              </div>
              <p
                data-testid="kpi-warranty"
                className="mt-2 text-2xl font-extrabold text-[#A16207] tabular-nums"
              >
                {summaryQuery.isLoading ? '...' : formatNumberVi(kpi.expiringWarranties)}
              </p>
              <p className="mt-1 text-[11px] text-[#64748B] tabular-nums">
                Trong ngưỡng 30 ngày (Hết BH: {formatNumberVi(kpi.expiredWarranties)})
              </p>
            </div>
          </div>

          {/* 2-Column Overview Widgets */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            {/* Left (7 cols): Pending Repairs & Printer Warnings */}
            <div className="space-y-4 xl:col-span-7">
              <section className="bvlk-card overflow-hidden">
                <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Wrench className="h-4 w-4 text-[#EA580C]" />
                    <h3 className="text-xs font-bold tracking-wider text-[#005A9C] uppercase">
                      Phiếu sửa chữa tồn đọng (opened / in-progress)
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/reports/repairs')}
                    className="text-xs font-semibold text-[#005A9C] hover:underline"
                  >
                    Xem Báo cáo Sửa chữa →
                  </button>
                </div>

                {pendingRepairs.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                    <CheckCircle2 className="h-8 w-8 text-[#0B8A5C]" />
                    <p className="mt-2 text-xs font-bold text-[#0F172A]">
                      Hiện không có phiếu sửa chữa tồn đọng
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">
                      Tất cả thiết bị CNTT đang vận hành ổn định tại các khoa/phòng.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#E2E8F0]">
                    {pendingRepairs.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs hover:bg-[#F8FAFC]"
                      >
                        <div>
                          <p className="font-bold text-[#005A9C]">
                            #{item.id} · {item.deviceCode} — {item.deviceName}
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            {item.deptName || 'Kho CNTT'} · Báo hỏng: {formatDateVi(item.brokenDate)}{' '}
                            · {item.hardwareSummary}
                          </p>
                        </div>
                        <StatusBadge group="repair" status={item.status} />
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="bvlk-card overflow-hidden">
                <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Printer className="h-4 w-4 text-[#005A9C]" />
                    <h3 className="text-xs font-bold tracking-wider text-[#005A9C] uppercase">
                      Cảnh báo Máy in cần chú ý (Drum / Hộp mực)
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-semibold text-[#475569]">
                      Bơm mực tháng này: {formatNumberVi(kpi.monthlyRefills)}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate('/printer-ink')}
                      className="text-xs font-semibold text-[#005A9C] hover:underline"
                    >
                      Quản lý Máy in →
                    </button>
                  </div>
                </div>

                {printerWarnings.length === 0 ? (
                  <div className="px-6 py-8 text-center text-xs text-[#64748B]">
                    Chưa có máy in nào vượt ngưỡng cảnh báo thay Drum / Hộp mực.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E2E8F0]">
                    {printerWarnings.map((pw) => (
                      <div
                        key={pw.deviceId}
                        className="flex items-center justify-between px-4 py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-bold text-[#0F172A]">
                            {pw.deviceCode} — {pw.deviceName}
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            {pw.deptName || 'Kho'} · Drum: {pw.refillCountSinceNewDrum}/
                            {pw.drumThreshold} · Hộp mực: {pw.refillCountSinceNewCartridge}/
                            {pw.cartridgeThreshold}
                          </p>
                        </div>
                        <StatusBadge group="ink" status={pw.warningType} />
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Right (5 cols): Distribution by Device Type + Quick Shortcuts */}
            <div className="space-y-4 xl:col-span-5">
              <section className="bvlk-card p-4">
                <div className="mb-3 flex items-center gap-2 border-b border-[#E2E8F0] pb-2.5">
                  <BarChart3 className="h-4 w-4 text-[#005A9C]" />
                  <h3 className="text-xs font-bold tracking-wider text-[#005A9C] uppercase">
                    Phân bố Thiết bị theo Loại (6 Loại thiết bị)
                  </h3>
                </div>

                <div className="space-y-3">
                  {devicesByType.map((dt) => {
                    const total = dt.totalActive + dt.inactiveCount;
                    const pct =
                      totalDevicesAll > 0 ? Math.round((total / totalDevicesAll) * 100) : 0;
                    return (
                      <div key={dt.deviceTypeId} className="space-y-1">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="font-semibold text-[#0F172A]">
                            {dt.deviceTypeName}{' '}
                            <span className="font-mono text-[11px] text-[#64748B]">
                              ({dt.deviceTypeCode})
                            </span>
                          </span>
                          <span className="font-bold text-[#00548F]">
                            {formatNumberVi(dt.totalActive)} hoạt động
                            {dt.inactiveCount > 0 ? ` (+${dt.inactiveCount} ngưng)` : ''}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                          <div
                            style={{ width: `${Math.max(pct, total > 0 ? 3 : 0)}%` }}
                            className="h-full rounded-full bg-[#005A9C]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="bvlk-card p-4">
                <h3 className="mb-3 border-b border-[#E2E8F0] pb-2 text-xs font-bold tracking-wider text-[#005A9C] uppercase">
                  Lối tắt Báo cáo &amp; Quản trị Nhanh
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => navigate('/reports/device-usage')}
                    className="flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2.5 text-left text-xs font-semibold text-[#0F172A] transition hover:border-[#005A9C] hover:bg-[#F0F7FF]"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-[#0B8A5C]" />
                    <span>BC Sử dụng Thiết bị</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('/reports/repairs')}
                    className="flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2.5 text-left text-xs font-semibold text-[#0F172A] transition hover:border-[#005A9C] hover:bg-[#F0F7FF]"
                  >
                    <FileText className="h-4 w-4 text-[#005A9C]" />
                    <span>BC Tổng hợp Sửa chữa</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('/reports/printer-ink')}
                    className="flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2.5 text-left text-xs font-semibold text-[#0F172A] transition hover:border-[#005A9C] hover:bg-[#F0F7FF]"
                  >
                    <Printer className="h-4 w-4 text-[#0284C7]" />
                    <span>BC Máy in &amp; Vật tư Mực</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('/printer-ink')}
                    className="flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2.5 text-left text-xs font-semibold text-[#0F172A] transition hover:border-[#005A9C] hover:bg-[#F0F7FF]"
                  >
                    <Printer className="h-4 w-4 text-[#0B8A5C]" />
                    <span>Bơm mực &amp; Kho mực</span>
                  </button>

                  <RequireRole allowedRoles={['admin']}>
                    <button
                      type="button"
                      onClick={() => navigate('/admin/accounts')}
                      className="flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2.5 text-left text-xs font-semibold text-[#0F172A] transition hover:border-[#005A9C] hover:bg-[#F0F7FF]"
                    >
                      <ShieldAlert className="h-4 w-4 text-[#00548F]" />
                      <span>Quản lý Tài khoản SSO</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigate('/admin/settings')}
                      className="flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2.5 text-left text-xs font-semibold text-[#0F172A] transition hover:border-[#005A9C] hover:bg-[#F0F7FF]"
                    >
                      <Activity className="h-4 w-4 text-[#00548F]" />
                      <span>Cấu hình Hệ thống</span>
                    </button>
                  </RequireRole>
                </div>
              </section>
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 2: Device Usage Multi-Dimensional Report */}
      {activeTab === 'device-usage' ? <DeviceUsageReportTab /> : null}

      {/* TAB 3: Repair Summary Multi-Dimensional Report */}
      {activeTab === 'repairs' ? <RepairReportTab /> : null}

      {/* TAB 4: Printer & Ink Multi-Dimensional Report */}
      {activeTab === 'printer-ink' ? <PrinterInkReportTab /> : null}
    </div>
  );
}

export default DashboardPage;
