/**
 * client/src/design-system/layout/HospitalShell.tsx
 * Unified Application Shell for all BVĐKKV Long Khánh Internal WebApps.
 * Combines `<Sidebar>` (#00548F), `<Topbar>` (vertical accent #005A9C + red logout #DC2626),
 * and the `#F4F7FA` medical workspace canvas.
 * Reference: docs/UI-DESIGN.md Section 2 & 3, docs/ARCHITECTURE.md Section 3.2.
 *
 * 100% independent of `client/src/features/`.
 */

import React, { useState } from 'react';
import {
  Sidebar,
  type NavGroupConfig,
  type NavItemConfig,
  type SidebarUserProfile
} from './Sidebar';
import { Topbar } from './Topbar';

export interface HospitalShellProps {
  hospitalName?: string;
  appName?: string;
  logoUrl?: string;
  pageTitle: string;
  pageSubtitle?: string;
  navigation: readonly NavGroupConfig[];
  activePath: string;
  onNavigate: (href: string, item?: NavItemConfig) => void;
  user?: SidebarUserProfile;
  /** Controlled sidebar collapse state (`true` = 68px icon rail). */
  sidebarCollapsed?: boolean;
  onSidebarCollapsedChange?: (collapsed: boolean) => void;
  onChangePasswordClick?: () => void;
  onLogoutClick?: () => void;
  topbarExtra?: React.ReactNode;
  children: React.ReactNode;
}

export function HospitalShell({
  hospitalName,
  appName,
  logoUrl,
  pageTitle,
  pageSubtitle,
  navigation,
  activePath,
  onNavigate,
  user,
  sidebarCollapsed: controlledCollapsed,
  onSidebarCollapsedChange,
  onChangePasswordClick,
  onLogoutClick,
  topbarExtra,
  children
}: HospitalShellProps): React.ReactElement {
  const [internalCollapsed, setInternalCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const isCollapsed =
    controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;

  const handleToggleCollapse = (): void => {
    const next = !isCollapsed;
    setInternalCollapsed(next);
    onSidebarCollapsedChange?.(next);
  };

  return (
    <div className="flex min-h-screen w-full bg-[#F4F7FA] text-[#0F172A]">
      <Sidebar
        hospitalName={hospitalName}
        appName={appName}
        logoUrl={logoUrl}
        navigation={navigation}
        activePath={activePath}
        onNavigate={(href, item) => onNavigate(href, item)}
        user={user}
        collapsed={isCollapsed}
        onToggleCollapse={handleToggleCollapse}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          pageTitle={pageTitle}
          pageSubtitle={pageSubtitle}
          sidebarCollapsed={isCollapsed}
          onToggleSidebarCollapse={handleToggleCollapse}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onChangePasswordClick={onChangePasswordClick}
          onLogoutClick={onLogoutClick}
          extraContent={topbarExtra}
        />

        <main className="flex-1 p-4 sm:p-5">{children}</main>
      </div>
    </div>
  );
}

export default HospitalShell;
