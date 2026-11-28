/**
 * client/src/design-system/layout/Sidebar.tsx
 * BVĐKKV Long Khánh Medical Blue Sidebar (#00548F) with collapsible 68px icon rail,
 * mobile Drawer overlay, User Card, App Switcher pill, Accordion Navigation, and PCNTT Footer.
 * Reference: docs/UI-DESIGN.md Section 1.1, 2, 3 & docs/ARCHITECTURE.md Section 3.2.
 *
 * Strictly decoupled from `client/src/features/` for 100% multi-WebApp reuse.
 */

import React, { useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Grid,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  User,
  X
} from 'lucide-react';
import {
  hasRequiredRole,
  useCurrentRole,
  type DesignSystemRole
} from '../components/RequireRole';

export interface NavItemConfig {
  id: string;
  label: string;
  href: string;
  icon?: React.ComponentType<{ className?: string }>;
  badge?: string | number;
  allowedRoles?: readonly DesignSystemRole[];
}

export interface NavGroupConfig {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  allowedRoles?: readonly DesignSystemRole[];
  defaultOpen?: boolean;
  items: readonly NavItemConfig[];
}

export interface SidebarUserProfile {
  fullName: string;
  username?: string;
  deptName?: string | null;
  role: DesignSystemRole;
}

export interface SidebarProps {
  hospitalName?: string;
  appName?: string;
  logoUrl?: string;
  navigation: readonly NavGroupConfig[];
  activePath: string;
  onNavigate: (href: string, item: NavItemConfig) => void;
  user?: SidebarUserProfile;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const ROLE_DISPLAY: Record<DesignSystemRole, string> = {
  admin: 'Admin',
  technician: 'Kỹ thuật viên',
  viewer: 'Tra cứu'
};

export function Sidebar({
  hospitalName = 'BỆNH VIỆN ĐKKV LONG KHÁNH',
  appName = 'Quản lý Thiết bị CNTT',
  logoUrl = `${import.meta.env.BASE_URL || '/QuanLyThietBiCNTT/'}logo-benhvien.png`,
  navigation,
  activePath,
  onNavigate,
  user = {
    fullName: 'Nguyễn Hoàng Thắng',
    deptName: 'Phòng CNTT',
    role: 'admin'
  },
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile
}: SidebarProps): React.ReactElement {
  const { role: contextRole } = useCurrentRole();
  const effectiveRole: DesignSystemRole = user?.role ?? contextRole;

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const grp of navigation) {
      initial[grp.id] = grp.defaultOpen !== false;
    }
    return initial;
  });

  const [logoFailed, setLogoFailed] = useState<boolean>(false);

  const visibleGroups = navigation
    .filter((grp) => hasRequiredRole(effectiveRole, grp.allowedRoles))
    .map((grp) => ({
      ...grp,
      items: grp.items.filter((item) => hasRequiredRole(effectiveRole, item.allowedRoles))
    }))
    .filter((grp) => grp.items.length > 0);

  const toggleGroup = (groupId: string): void => {
    setOpenGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId]
    }));
  };

  const renderSidebarContent = (isCollapsedMode: boolean): React.ReactElement => (
    <div className="flex h-full flex-col bg-[#00548F] text-white select-none">
      {/* 1. Hospital Brand Header */}
      <div
        className={`flex items-center border-b border-white/15 px-3.5 py-3.5 ${
          isCollapsedMode ? 'justify-center' : 'justify-between gap-2.5'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1 shadow-sm">
            {!logoFailed && logoUrl ? (
              <img
                src={logoUrl}
                alt="Logo BVĐKKV Long Khánh"
                onError={() => setLogoFailed(true)}
                className="h-full w-full object-contain"
              />
            ) : (
              <Activity className="h-6 w-6 text-[#00548F]" />
            )}
          </div>

          {!isCollapsedMode ? (
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-extrabold tracking-wide text-white uppercase">
                {hospitalName}
              </p>
              <p className="truncate text-xs font-semibold text-sky-200">{appName}</p>
            </div>
          ) : null}
        </div>

        {/* Desktop Collapse Button */}
        {!isCollapsedMode ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Thu gọn thanh điều hướng (68px)"
            aria-label="Thu gọn thanh điều hướng"
            className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white/80 transition hover:bg-white/15 hover:text-white lg:inline-flex"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        ) : null}

        {/* Mobile Drawer Close Button */}
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Đóng menu di động"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white/80 hover:bg-white/15 hover:text-white lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Expand rail button when collapsed on Desktop */}
      {isCollapsedMode ? (
        <div className="hidden justify-center border-b border-white/10 py-2 lg:flex">
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Mở rộng thanh điều hướng"
            aria-label="Mở rộng thanh điều hướng"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white transition hover:bg-white/20"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* 2. User Profile Card & SSO App Switcher Badge */}
      <div
        className={`border-b border-white/15 ${
          isCollapsedMode ? 'px-2 py-3 text-center' : 'px-3.5 py-3'
        }`}
      >
        {isCollapsedMode ? (
          <div
            title={`${user.fullName} — ${user.deptName || 'Phòng CNTT'} (${ROLE_DISPLAY[effectiveRole]})`}
            className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white ring-1 ring-white/30"
          >
            <User className="h-4 w-4" />
          </div>
        ) : (
          <div className="rounded-xl bg-white/10 p-2.5 ring-1 ring-white/15">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0B8A5C] text-xs font-bold text-white shadow-xs">
                <User className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-white">{user.fullName}</p>
                <p className="truncate text-[11px] text-sky-100">
                  {user.deptName || 'Phòng CNTT'} ({ROLE_DISPLAY[effectiveRole]})
                </p>
              </div>
            </div>

            <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-1.5 text-[10px] text-sky-100">
              <span className="inline-flex items-center gap-1 font-medium">
                <ShieldCheck className="h-3 w-3 text-[#34D399]" />
                SSO Nội bộ: <strong className="text-white">{ROLE_DISPLAY[effectiveRole]}</strong>
              </span>
              <span
                title="Sẵn sàng chuyển đổi nhanh giữa các WebApp bệnh viện (QLTB CNTT, Báo cáo CĐHA/Lâm sàng/TCKT)"
                className="inline-flex items-center gap-1 rounded bg-white/15 px-1.5 py-0.5 font-semibold text-white"
              >
                <Grid className="h-2.5 w-2.5" />
                Đa-App
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 3. Accordion Navigation Menu */}
      <nav
        aria-label="Menu điều hướng chính"
        className="flex-1 space-y-2 overflow-y-auto px-2.5 py-3"
      >
        {visibleGroups.map((group) => {
          const GroupIcon = group.icon;
          const isGroupOpen = openGroups[group.id] !== false;

          if (isCollapsedMode) {
            return (
              <div key={group.id} className="space-y-1 border-b border-white/10 pb-2 last:border-b-0">
                {group.items.map((item) => {
                  const ItemIcon = item.icon || GroupIcon;
                  const isActive = activePath === item.href;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={`${group.label}: ${item.label}`}
                      aria-label={item.label}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => {
                        onNavigate(item.href, item);
                        onCloseMobile();
                      }}
                      className={`flex h-10 w-full items-center justify-center rounded-lg transition ${
                        isActive
                          ? 'bg-white/16 font-bold text-white ring-1 ring-white/25'
                          : 'text-sky-100 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <ItemIcon className="h-4 w-4 shrink-0" />
                    </button>
                  );
                })}
              </div>
            );
          }

          return (
            <div key={group.id} className="space-y-1">
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={isGroupOpen}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] font-bold tracking-wider text-sky-200 uppercase transition hover:bg-white/10 hover:text-white"
              >
                <span className="flex items-center gap-2 truncate">
                  <GroupIcon className="h-3.5 w-3.5 shrink-0 text-sky-200" />
                  <span className="truncate">{group.label}</span>
                </span>
                {isGroupOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-80" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-80" />
                )}
              </button>

              {isGroupOpen ? (
                <div className="space-y-0.5 pl-2">
                  {group.items.map((item) => {
                    const ItemIcon = item.icon;
                    const isActive = activePath === item.href;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => {
                          onNavigate(item.href, item);
                          onCloseMobile();
                        }}
                        style={
                          isActive
                            ? { backgroundColor: 'rgba(255, 255, 255, 0.16)' }
                            : undefined
                        }
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition ${
                          isActive
                            ? 'font-bold text-white shadow-2xs ring-1 ring-white/20'
                            : 'font-medium text-sky-100 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          {ItemIcon ? (
                            <ItemIcon className="h-3.5 w-3.5 shrink-0 opacity-90" />
                          ) : (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-300" />
                          )}
                          <span className="truncate">{item.label}</span>
                        </span>

                        {item.badge !== undefined ? (
                          <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                            {item.badge}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        })}
      </nav>

      {/* 4. Hospital IT Department Footer */}
      <div className="border-t border-white/15 px-3 py-2.5 text-center">
        {isCollapsedMode ? (
          <p className="text-[10px] font-bold text-sky-200" title="Phòng Công Nghệ Thông Tin — BVĐKKV Long Khánh">
            PCNTT
          </p>
        ) : (
          <>
            <p className="text-[10px] font-bold tracking-wider text-sky-200 uppercase">
              PHÒNG CÔNG NGHỆ THÔNG TIN
            </p>
            <p className="mt-0.5 text-[10px] text-sky-100/80">
              BVĐKKV Long Khánh © 2026 · v3.0 LAN
            </p>
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar (264px expanded / 68px collapsed) */}
      <aside
        aria-label="Thanh điều hướng trái"
        style={{
          width: collapsed ? '68px' : '264px'
        }}
        className="no-print hidden shrink-0 transition-[width] duration-200 ease-in-out lg:block"
      >
        <div
          style={{
            width: collapsed ? '68px' : '264px'
          }}
          className="fixed inset-y-0 left-0 z-30 transition-[width] duration-200 ease-in-out"
        >
          {renderSidebarContent(collapsed)}
        </div>
      </aside>

      {/* Mobile Drawer Sidebar (< 1024px & QR Mobile View 390x844) */}
      {mobileOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng di động"
          className="no-print fixed inset-0 z-50 flex bg-[#0F172A]/50 backdrop-blur-[1px] lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onCloseMobile();
            }
          }}
        >
          <div className="h-full w-[264px] shadow-2xl">{renderSidebarContent(false)}</div>
        </div>
      ) : null}
    </>
  );
}

export default Sidebar;
