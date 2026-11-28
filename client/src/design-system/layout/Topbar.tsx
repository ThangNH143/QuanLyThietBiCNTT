/**
 * client/src/design-system/layout/Topbar.tsx
 * BVĐKKV Long Khánh White Topbar with 4px vertical blue accent bar (#005A9C),
 * Sidebar Collapse / Mobile Drawer toggle, optional extra controls (e.g. Dev Role Switcher),
 * Change Password button, and Red Logout button (#DC2626).
 * Reference: docs/UI-DESIGN.md Section 1.1, 2, 3.
 */

import React from 'react';
import { KeyRound, LogOut, Menu, PanelLeft } from 'lucide-react';

export interface TopbarProps {
  pageTitle: string;
  pageSubtitle?: string;
  sidebarCollapsed: boolean;
  onToggleSidebarCollapse: () => void;
  onOpenMobileMenu: () => void;
  onChangePasswordClick?: () => void;
  onLogoutClick?: () => void;
  /** Optional custom controls rendered in the topbar (e.g. Dev Role Switcher in Phase 2B Showcase). */
  extraContent?: React.ReactNode;
}

export function Topbar({
  pageTitle,
  pageSubtitle,
  sidebarCollapsed,
  onToggleSidebarCollapse,
  onOpenMobileMenu,
  onChangePasswordClick,
  onLogoutClick,
  extraContent
}: TopbarProps): React.ReactElement {
  return (
    <header className="no-print sticky top-0 z-20 flex min-h-[58px] w-full flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-4 py-2 shadow-2xs">
      {/* Left: Mobile Hamburger + Desktop Collapse Toggle + 4px Vertical Accent Bar (#005A9C) + Title */}
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Mở menu điều hướng"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC] lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onToggleSidebarCollapse}
          title={sidebarCollapsed ? 'Mở rộng Sidebar (264px)' : 'Thu gọn Sidebar (68px)'}
          aria-label={sidebarCollapsed ? 'Mở rộng Sidebar' : 'Thu gọn Sidebar'}
          className="hidden h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] transition hover:border-[#CBD5E1] hover:text-[#005A9C] lg:inline-flex"
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="h-5 w-1 shrink-0 rounded-full bg-[#005A9C]"
          />
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-[#0F172A] sm:text-base">
              {pageTitle}
            </h2>
            {pageSubtitle ? (
              <p className="hidden truncate text-[11px] text-[#64748B] xl:block">
                {pageSubtitle}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      {/* Right: Optional Extra Slot (Dev Role Switcher) + Change Password + Red Logout (#DC2626) */}
      <div className="flex flex-wrap items-center gap-2">
        {extraContent}

        <button
          type="button"
          onClick={onChangePasswordClick}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold text-[#0F172A] transition hover:bg-[#F8FAFC]"
        >
          <KeyRound className="h-3.5 w-3.5 text-[#005A9C]" />
          <span className="hidden sm:inline">Đổi MK</span>
        </button>

        <button
          type="button"
          onClick={onLogoutClick}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#B91C1C]"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Đăng xuất</span>
        </button>
      </div>
    </header>
  );
}

export default Topbar;
