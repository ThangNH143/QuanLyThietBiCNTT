/**
 * client/src/design-system/components/FilterCard.tsx
 * Reusable White 12px Filter & Quick-Action Card for BVĐKKV Long Khánh UI Kit.
 * Reference: docs/UI-DESIGN.md Section 1.1, 2, 3 & docs/PROJECT-RULES.md Section 5.4.
 *
 * Key features:
 *  - Responsive 3–5 column filter grid.
 *  - Built-in 300ms debounced search input (`onDebouncedSearchChange`).
 *  - Standard hospital action buttons:
 *    - Primary Emerald `#0B8A5C` (`🔍 Xem báo cáo / Lọc`, `➕ Thêm mới`)
 *    - Secondary Clinical Blue `#005A9C` (`📄 Xuất Excel`, `🖨️ In báo cáo`)
 *    - Neutral border button (`Xóa lọc`)
 */

import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, Filter, Plus, Printer, RotateCcw, Search } from 'lucide-react';

export interface FilterCardProps {
  title?: string;
  /** Current search text value. */
  searchValue?: string;
  /** Immediate callback when search input changes. */
  onSearchChange?: (value: string) => void;
  /** Debounced callback (default 300ms) for search input changes. */
  onDebouncedSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  debounceMs?: number;
  /** Grid columns count on desktop (`3 | 4 | 5`). Default `4`. */
  columns?: 3 | 4 | 5;
  /** Filter field controls rendered inside the responsive grid. */
  children?: React.ReactNode;
  /** Primary filter/apply action (`#0B8A5C`). */
  onApply?: () => void;
  applyLabel?: string;
  /** Reset filter action. */
  onReset?: () => void;
  resetLabel?: string;
  /** Export Excel/CSV action (`#005A9C`). */
  onExportCsv?: () => void;
  exportLabel?: string;
  /** Print A4 action (`#005A9C`). */
  onPrint?: () => void;
  printLabel?: string;
  /** Create new record action (`#0B8A5C`). */
  onCreate?: () => void;
  createLabel?: string;
  /** Extra custom action buttons (e.g. wrapped in `<RequireRole>`). */
  extraActions?: React.ReactNode;
  className?: string;
}

export function FilterCard({
  title,
  searchValue,
  onSearchChange,
  onDebouncedSearchChange,
  searchPlaceholder = 'Tìm theo mã, tên thiết bị, khoa/phòng...',
  debounceMs = 300,
  columns = 4,
  children,
  onApply,
  applyLabel = 'Xem báo cáo / Lọc',
  onReset,
  resetLabel = 'Xóa lọc',
  onExportCsv,
  exportLabel = 'Xuất Excel',
  onPrint,
  printLabel = 'In báo cáo',
  onCreate,
  createLabel = 'Thêm mới',
  extraActions,
  className = ''
}: FilterCardProps): React.ReactElement {
  const [internalSearch, setInternalSearch] = useState<string>(searchValue ?? '');

  useEffect(() => {
    if (searchValue !== undefined) {
      setInternalSearch(searchValue);
    }
  }, [searchValue]);

  useEffect(() => {
    if (!onDebouncedSearchChange) {
      return undefined;
    }
    const timer = setTimeout(() => {
      onDebouncedSearchChange(internalSearch);
    }, debounceMs);

    return () => clearTimeout(timer);
  }, [internalSearch, debounceMs, onDebouncedSearchChange]);

  const gridColsClass =
    columns === 3
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
      : columns === 5
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  const hasSearch = Boolean(onSearchChange || onDebouncedSearchChange || searchValue !== undefined);

  return (
    <section
      aria-label={title || 'Bộ lọc và thao tác nhanh'}
      className={`bvlk-card p-4 ${className}`}
    >
      {title ? (
        <div className="mb-3 flex items-center gap-2 border-b border-[#E2E8F0] pb-2.5">
          <Filter className="h-4 w-4 text-[#005A9C]" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#005A9C]">{title}</h2>
        </div>
      ) : null}

      <div className={`grid gap-3 ${gridColsClass}`}>
        {hasSearch ? (
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-[#475569]">Từ khóa tìm kiếm</label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="search"
                value={internalSearch}
                onChange={(e) => {
                  const next = e.target.value;
                  setInternalSearch(next);
                  onSearchChange?.(next);
                }}
                placeholder={searchPlaceholder}
                className="bvlk-input w-full pl-9"
              />
            </div>
          </div>
        ) : null}

        {children}
      </div>

      {(onApply || onReset || onExportCsv || onPrint || onCreate || extraActions) ? (
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {onApply ? (
              <button
                type="button"
                onClick={onApply}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#09704A]"
              >
                <Search className="h-3.5 w-3.5" />
                <span>{applyLabel}</span>
              </button>
            ) : null}

            {onReset ? (
              <button
                type="button"
                onClick={() => {
                  setInternalSearch('');
                  onSearchChange?.('');
                  onReset();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#475569] transition hover:bg-[#F8FAFC]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{resetLabel}</span>
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onExportCsv ? (
              <button
                type="button"
                onClick={onExportCsv}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#005A9C] px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#004475]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>{exportLabel}</span>
              </button>
            ) : null}

            {onPrint ? (
              <button
                type="button"
                onClick={onPrint}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#005A9C] bg-white px-3.5 text-xs font-semibold text-[#005A9C] transition hover:bg-[#F0F7FF]"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{printLabel}</span>
              </button>
            ) : null}

            {onCreate ? (
              <button
                type="button"
                onClick={onCreate}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#09704A]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{createLabel}</span>
              </button>
            ) : null}

            {extraActions}
          </div>
        </div>
      ) : null}
    </section>
  );
}

export default FilterCard;
