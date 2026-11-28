/**
 * client/src/design-system/components/PageHeader.tsx
 * Section/Page Header with BVĐKKV Long Khánh 4px vertical blue accent bar (#005A9C),
 * subtitle, metadata badges, and right-aligned action buttons.
 * Reference: docs/UI-DESIGN.md Section 1.1, 2, 3.
 */

import React from 'react';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  subtitle,
  badge,
  actions,
  className = ''
}: PageHeaderProps): React.ReactElement {
  return (
    <div
      className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${className}`}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 h-6 w-1 shrink-0 rounded-full bg-[#005A9C]"
        />
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg font-bold tracking-tight text-[#0F172A]">{title}</h1>
            {badge}
          </div>
          {subtitle ? (
            <p className="mt-0.5 text-xs text-[#475569]">{subtitle}</p>
          ) : null}
        </div>
      </div>

      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

export default PageHeader;
