/**
 * client/src/design-system/components/Pagination.tsx
 * Standardized Table Footer Pagination for BVĐKKV Long Khánh UI Kit.
 * Reference: docs/UI-DESIGN.md Section 2 & 3.
 */

import React from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

export interface PaginationProps {
  page: number;
  limit: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
  onLimitChange?: (nextLimit: number) => void;
  pageSizeOptions?: readonly number[];
  className?: string;
}

export function Pagination({
  page,
  limit,
  totalItems,
  onPageChange,
  onLimitChange,
  pageSizeOptions = [20, 50, 100],
  className = ''
}: PaginationProps): React.ReactElement {
  const safeLimit = Math.max(1, limit);
  const totalPages = Math.max(1, Math.ceil(totalItems / safeLimit));
  const currentPage = Math.min(Math.max(1, page), totalPages);

  const startItem = totalItems === 0 ? 0 : (currentPage - 1) * safeLimit + 1;
  const endItem = totalItems === 0 ? 0 : Math.min(currentPage * safeLimit, totalItems);

  const visiblePages: number[] = [];
  const windowStart = Math.max(1, currentPage - 2);
  const windowEnd = Math.min(totalPages, windowStart + 4);
  const adjustedStart = Math.max(1, windowEnd - 4);
  for (let p = adjustedStart; p <= windowEnd; p += 1) {
    visiblePages.push(p);
  }

  return (
    <div
      className={`flex flex-col gap-2.5 border-t border-[#E2E8F0] bg-white px-4 py-3 text-xs text-[#475569] sm:flex-row sm:items-center sm:justify-between ${className}`}
    >
      <div className="flex flex-wrap items-center gap-3 tabular-nums">
        <span>
          Hiển thị{' '}
          <strong className="font-semibold text-[#0F172A]">
            {startItem}–{endItem}
          </strong>{' '}
          / <strong className="font-semibold text-[#0F172A]">{totalItems}</strong> bản ghi
        </span>

        {onLimitChange ? (
          <label className="inline-flex items-center gap-1.5">
            <span>Số dòng:</span>
            <select
              aria-label="Số dòng mỗi trang"
              value={safeLimit}
              onChange={(e) => onLimitChange(Number(e.target.value))}
              className="h-7 rounded-md border border-[#CBD5E1] bg-white px-2 text-xs font-medium text-[#0F172A] focus:border-[#005A9C] focus:outline-none"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt} / trang
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      <div className="flex items-center gap-1 tabular-nums">
        <button
          type="button"
          title="Trang đầu"
          aria-label="Trang đầu"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(1)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#475569] transition hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronsLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Trang trước"
          aria-label="Trang trước"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#475569] transition hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>

        {visiblePages.map((p) => {
          const isActive = p === currentPage;
          return (
            <button
              key={p}
              type="button"
              onClick={() => onPageChange(p)}
              aria-current={isActive ? 'page' : undefined}
              className={`inline-flex h-7 min-w-7 items-center justify-center rounded-md border px-2 text-xs font-semibold transition ${
                isActive
                  ? 'border-[#005A9C] bg-[#005A9C] text-white shadow-xs'
                  : 'border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC]'
              }`}
            >
              {p}
            </button>
          );
        })}

        <button
          type="button"
          title="Trang tiếp"
          aria-label="Trang tiếp"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#475569] transition hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Trang cuối"
          aria-label="Trang cuối"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(totalPages)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#475569] transition hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronsRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export default Pagination;
