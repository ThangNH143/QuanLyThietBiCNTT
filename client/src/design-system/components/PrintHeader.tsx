/**
 * client/src/design-system/components/PrintHeader.tsx
 * Standard A4 Landscape Report Print Header for BVĐKKV Long Khánh.
 * Hidden on screen by default (`print-only` unless `previewOnScreen` is true) and shown automatically in `@media print`.
 * Reference: docs/UI-DESIGN.md Section 3.
 */

import React from 'react';

export interface PrintHeaderFilterItem {
  label: string;
  value: string;
}

export interface PrintHeaderProps {
  reportTitle: string;
  subtitle?: string;
  departmentName?: string;
  filters?: readonly PrintHeaderFilterItem[];
  printedBy?: string;
  printedAt?: string;
  /** Set true inside Showcase or Print Preview modals to render visibly on screen. */
  previewOnScreen?: boolean;
  className?: string;
}

export function PrintHeader({
  reportTitle,
  subtitle,
  departmentName = 'PHÒNG CÔNG NGHỆ THÔNG TIN',
  filters = [],
  printedBy = 'Quản trị viên CNTT',
  printedAt = '28/11/2026 08:00',
  previewOnScreen = false,
  className = ''
}: PrintHeaderProps): React.ReactElement {
  return (
    <header
      className={`${
        previewOnScreen ? 'block' : 'hidden print:block'
      } rounded-xl border border-[#CBD5E1] bg-white p-4 text-[#0F172A] ${className}`}
    >
      <div className="flex flex-col justify-between gap-2 border-b border-[#CBD5E1] pb-3 sm:flex-row sm:items-start">
        <div className="text-center sm:text-left">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
            SỞ Y TẾ ĐỒNG NAI
          </p>
          <p className="text-sm font-bold uppercase text-[#00548F]">
            BỆNH VIỆN ĐA KHOA KHU VỰC LONG KHÁNH
          </p>
          <p className="text-xs font-semibold uppercase text-[#0F172A]">{departmentName}</p>
        </div>

        <div className="text-center sm:text-right">
          <p className="text-xs font-semibold uppercase text-[#0F172A]">
            CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
          </p>
          <p className="text-xs font-bold text-[#0F172A]">Độc lập - Tự do - Hạnh phúc</p>
          <p className="mt-1 text-[11px] text-[#475569] tabular-nums">
            Thời điểm in: <strong>{printedAt}</strong> · Người in: <strong>{printedBy}</strong>
          </p>
        </div>
      </div>

      <div className="mt-3 text-center">
        <h2 className="text-base font-bold uppercase tracking-wide text-[#005A9C]">
          {reportTitle}
        </h2>
        {subtitle ? <p className="mt-0.5 text-xs text-[#475569]">{subtitle}</p> : null}
      </div>

      {filters.length > 0 ? (
        <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-[#475569]">
          {filters.map((item) => (
            <span key={item.label} className="tabular-nums">
              {item.label}: <strong className="font-semibold text-[#0F172A]">{item.value}</strong>
            </span>
          ))}
        </div>
      ) : null}
    </header>
  );
}

export default PrintHeader;
