/**
 * client/src/design-system/components/DataTable.tsx
 * Hospital-grade High-Clarity Data Table for BVĐKKV Long Khánh UI Kit.
 * Reference: docs/UI-DESIGN.md Section 1.1, 1.2, 2, 3 & docs/PROJECT-RULES.md Section 5.2.
 *
 * Key UX guarantees:
 *  1. Deep-blue header (`#005A9C`), white uppercase bold 12px text, subtle vertical dividers `rgba(255,255,255,0.2)`.
 *  2. Sticky header (`sticky top-0`) + sticky left key columns (`sticky: 'left'`) + sticky right action column (`sticky: 'right'`).
 *  3. Viewport-centered Empty State & Skeleton Loading State (`sticky left-0 w-full`):
 *     Even when a table has 15–20 wide columns with horizontal scroll, the empty/loading state
 *     is ALWAYS centered horizontally in the visible table viewport — never pushed off-screen right!
 *  4. Multi-row checkbox selection for bulk QR printing + built-in `<Pagination>` footer support.
 */

import React from 'react';
import { Inbox, Loader2 } from 'lucide-react';
import { Pagination, type PaginationProps } from './Pagination';

export interface DataTableColumn<T> {
  key: string;
  header: React.ReactNode;
  width?: string;
  minWidth?: string;
  align?: 'left' | 'center' | 'right';
  sticky?: 'left' | 'right';
  tabularNums?: boolean;
  render: (row: T, rowIndex: number) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: readonly DataTableColumn<T>[];
  data: readonly T[];
  rowKey: (row: T, index: number) => string | number;
  isLoading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  /** Optional multi-row checkbox selection (used in `/devices` for bulk QR printing). */
  selectable?: boolean;
  selectedKeys?: ReadonlySet<string | number>;
  onSelectionChange?: (nextSelected: Set<string | number>) => void;
  /** Optional pagination props rendered in the card footer. */
  pagination?: PaginationProps;
  maxHeightClassName?: string;
  caption?: string;
  className?: string;
}

export function DataTable<T>({
  columns,
  data,
  rowKey,
  isLoading = false,
  emptyTitle = 'Không có dữ liệu phù hợp',
  emptyDescription = 'Vui lòng điều chỉnh bộ lọc khoảng thời gian, khoa/phòng hoặc từ khóa tìm kiếm.',
  emptyAction,
  selectable = false,
  selectedKeys,
  onSelectionChange,
  pagination,
  maxHeightClassName = 'max-h-[540px]',
  caption,
  className = ''
}: DataTableProps<T>): React.ReactElement {
  const allRowKeys = data.map((row, idx) => rowKey(row, idx));
  const isAllSelected =
    selectable &&
    allRowKeys.length > 0 &&
    selectedKeys !== undefined &&
    allRowKeys.every((k) => selectedKeys.has(k));

  const handleToggleAll = (): void => {
    if (!onSelectionChange) return;
    const next = new Set<string | number>(selectedKeys ? Array.from(selectedKeys) : []);
    if (isAllSelected) {
      for (const k of allRowKeys) {
        next.delete(k);
      }
    } else {
      for (const k of allRowKeys) {
        next.add(k);
      }
    }
    onSelectionChange(next);
  };

  const handleToggleRow = (key: string | number): void => {
    if (!onSelectionChange) return;
    const next = new Set<string | number>(selectedKeys ? Array.from(selectedKeys) : []);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    onSelectionChange(next);
  };

  return (
    <div className={`bvlk-card overflow-hidden ${className}`}>
      <div className={`relative overflow-x-auto overflow-y-auto ${maxHeightClassName}`}>
        <table className="w-full border-collapse text-left text-sm">
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead className="sticky top-0 z-20 bg-[#005A9C] text-white">
            <tr>
              {selectable ? (
                <th
                  scope="col"
                  className="sticky left-0 z-30 w-10 border-r border-white/20 bg-[#005A9C] px-3 py-2.5 text-center"
                >
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả dòng trên trang này"
                    checked={Boolean(isAllSelected)}
                    onChange={handleToggleAll}
                    className="h-4 w-4 cursor-pointer rounded border-white/40 accent-[#0B8A5C]"
                  />
                </th>
              ) : null}

              {columns.map((col, idx) => {
                const alignClass =
                  col.align === 'center'
                    ? 'text-center'
                    : col.align === 'right'
                      ? 'text-right'
                      : 'text-left';

                const stickyClass =
                  col.sticky === 'left'
                    ? `sticky ${selectable ? 'left-10' : 'left-0'} z-20 bg-[#005A9C] shadow-[1px_0_0_0_rgba(255,255,255,0.2)]`
                    : col.sticky === 'right'
                      ? 'sticky right-0 z-20 bg-[#005A9C] shadow-[-1px_0_0_0_rgba(255,255,255,0.2)]'
                      : '';

                const isLast = idx === columns.length - 1;

                return (
                  <th
                    key={col.key}
                    scope="col"
                    style={{
                      width: col.width,
                      minWidth: col.minWidth
                    }}
                    className={`px-3.5 py-2.5 text-xs font-bold tracking-[0.02em] uppercase select-none ${alignClass} ${stickyClass} ${
                      !isLast ? 'border-r border-white/20' : ''
                    }`}
                  >
                    {col.header}
                  </th>
                );
              })}
            </tr>
          </thead>

          {!isLoading && data.length > 0 ? (
            <tbody className="divide-y divide-[#E2E8F0] bg-white">
              {data.map((row, rowIndex) => {
                const key = rowKey(row, rowIndex);
                const isSelected = Boolean(selectable && selectedKeys?.has(key));
                const rowBg = isSelected
                  ? 'bg-[#F0F7FF]'
                  : rowIndex % 2 === 1
                    ? 'bg-[#FCFDFE]'
                    : 'bg-white';

                return (
                  <tr
                    key={key}
                    className={`group h-[42px] transition-colors hover:bg-[#F8FAFC] ${rowBg}`}
                  >
                    {selectable ? (
                      <td
                        className={`sticky left-0 z-10 border-r border-[#E2E8F0] px-3 py-2 text-center group-hover:bg-[#F8FAFC] ${rowBg}`}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Chọn dòng ${key}`}
                          checked={isSelected}
                          onChange={() => handleToggleRow(key)}
                          className="h-4 w-4 cursor-pointer rounded border-[#CBD5E1] accent-[#0B8A5C]"
                        />
                      </td>
                    ) : null}

                    {columns.map((col, colIdx) => {
                      const alignClass =
                        col.align === 'center'
                          ? 'text-center'
                          : col.align === 'right'
                            ? 'text-right'
                            : 'text-left';

                      const stickyClass =
                        col.sticky === 'left'
                          ? `sticky ${selectable ? 'left-10' : 'left-0'} z-10 group-hover:bg-[#F8FAFC] ${rowBg} shadow-[1px_0_0_0_#E2E8F0]`
                          : col.sticky === 'right'
                            ? `sticky right-0 z-10 group-hover:bg-[#F8FAFC] ${rowBg} shadow-[-1px_0_0_0_#E2E8F0]`
                            : '';

                      const isLast = colIdx === columns.length - 1;

                      return (
                        <td
                          key={col.key}
                          style={{
                            width: col.width,
                            minWidth: col.minWidth
                          }}
                          className={`px-3.5 py-2 text-[13.5px] text-[#0F172A] ${alignClass} ${stickyClass} ${
                            col.tabularNums ? 'tabular-nums' : ''
                          } ${!isLast ? 'border-r border-[#F1F5F9]' : ''}`}
                        >
                          {col.render(row, rowIndex)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          ) : null}
        </table>

        {/* Viewport-Centered Loading & Empty States (`sticky left-0 w-full` stays pinned to visible scrollport!) */}
        {isLoading ? (
          <div
            role="status"
            aria-live="polite"
            className="sticky left-0 flex min-h-[240px] w-full flex-col items-center justify-center bg-white/95 px-6 py-10 text-center"
          >
            <Loader2 className="h-8 w-8 animate-spin text-[#005A9C]" />
            <p className="mt-3 text-sm font-semibold text-[#0F172A]">
              Đang tải dữ liệu từ máy chủ...
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              Hệ thống Quản lý Thiết bị CNTT — BVĐKKV Long Khánh
            </p>
          </div>
        ) : data.length === 0 ? (
          <div
            data-testid="datatable-empty-state"
            className="sticky left-0 flex min-h-[240px] w-full flex-col items-center justify-center bg-white px-6 py-10 text-center"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F1F5F9] text-[#005A9C]">
              <Inbox className="h-6 w-6" />
            </div>
            <h3 className="mt-3 text-sm font-bold text-[#0F172A]">{emptyTitle}</h3>
            <p className="mt-1 max-w-md text-xs text-[#64748B]">{emptyDescription}</p>
            {emptyAction ? <div className="mt-4">{emptyAction}</div> : null}
          </div>
        ) : null}
      </div>

      {pagination ? <Pagination {...pagination} /> : null}
    </div>
  );
}

export default DataTable;
