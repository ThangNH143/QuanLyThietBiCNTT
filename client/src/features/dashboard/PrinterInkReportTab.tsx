/**
 * client/src/features/dashboard/PrinterInkReportTab.tsx
 * Tab 4: Multi-Dimensional Printer & Ink Consumption Report (`/reports/printer-ink`).
 * Displays 4 summary KPI cards, breakdowns by Department & Supply (highlighting negative stock in red),
 * detailed `<DataTable>` of service logs, CSV export (`,` & `;`), and A4 `<PrintHeader>`.
 * Reference: docs/PRD.md Section 3.2 (FR-DASH-04) & docs/UI-DESIGN.md Section 4.2.
 */

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Building2,
  Droplets,
  FileSpreadsheet,
  Package,
  Printer
} from 'lucide-react';
import {
  DataTable,
  DateInput,
  FilterCard,
  PrintHeader,
  SearchableSelect,
  type DataTableColumn,
  type SearchableSelectOption
} from '../../design-system';
import { useAuth } from '../../shared/authContext';
import { formatDateTimeVi, formatDateVi, formatNumberVi } from '../../shared/formatters';
import {
  buildPrinterInkCsvUrl,
  fetchDepartmentsDropdown,
  fetchPrinterInkReport,
  type PrinterInkReportFilters,
  type PrinterInkReportItemRow
} from './api';

const SUPPLY_TYPE_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả loại vật tư' },
  { value: 'toner', label: 'Mực nạp / Toner (toner)' },
  { value: 'cartridge', label: 'Hộp mực nguyên cụm (cartridge)' },
  { value: 'drum', label: 'Trống hình / Drum (drum)' },
  { value: 'fuser', label: 'Cụm sấy / Bao lụa (fuser)' },
  { value: 'roller', label: 'Quả đào / Rulo (roller)' },
  { value: 'other', label: 'Vật tư khác (other)' }
];

const ACTION_TYPE_BADGE: Record<
  PrinterInkReportItemRow['actionType'],
  { label: string; className: string }
> = {
  refill: {
    label: 'Bơm mực',
    className: 'bg-[#E0F2FE] text-[#0369A1]'
  },
  replace_drum: {
    label: 'Thay Drum',
    className: 'bg-[#FEF3C7] text-[#B45309]'
  },
  replace_cartridge: {
    label: 'Thay Hộp mực',
    className: 'bg-[#DCFCE7] text-[#15803D]'
  },
  replace_part: {
    label: 'Thay linh kiện',
    className: 'bg-[#F3E8FF] text-[#7E22CE]'
  },
  maintenance: {
    label: 'Bảo trì / Vệ sinh',
    className: 'bg-[#F1F5F9] text-[#475569]'
  }
};

const SUPPLY_TYPE_LABELS: Record<string, string> = {
  toner: 'Mực nạp (Toner)',
  cartridge: 'Hộp mực',
  drum: 'Trống (Drum)',
  fuser: 'Cụm sấy / Bao lụa',
  roller: 'Quả đào / Rulo',
  other: 'Vật tư khác'
};

export function PrinterInkReportTab(): React.ReactElement {
  const { account } = useAuth();

  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [deptId, setDeptId] = useState<string | number | null>(null);
  const [supplyType, setSupplyType] = useState<string | number | null>('all');
  const [printPreviewVisible, setPrintPreviewVisible] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);

  const [appliedFilters, setAppliedFilters] = useState<PrinterInkReportFilters>({});

  const deptsQuery = useQuery({
    queryKey: ['dropdown-departments'],
    queryFn: fetchDepartmentsDropdown
  });

  const reportQuery = useQuery({
    queryKey: ['report-printer-ink', appliedFilters],
    queryFn: () => fetchPrinterInkReport(appliedFilters)
  });

  const deptOptions: readonly SearchableSelectOption[] = useMemo(
    () => (deptsQuery.data || []).map((d) => ({ value: d.id, label: d.name, sublabel: d.code })),
    [deptsQuery.data]
  );

  const handleApply = (): void => {
    setPage(1);
    setAppliedFilters({
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      deptId: deptId ? Number(deptId) : null,
      supplyType: supplyType && supplyType !== 'all' ? String(supplyType) : null
    });
  };

  const handleReset = (): void => {
    setStartDate('');
    setEndDate('');
    setDeptId(null);
    setSupplyType('all');
    setPage(1);
    setAppliedFilters({});
  };

  const handleExport = (delimiter: 'comma' | 'semicolon'): void => {
    const url = buildPrinterInkCsvUrl(appliedFilters, delimiter);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handlePrint = (): void => {
    setPrintPreviewVisible(true);
    setTimeout(() => window.print(), 150);
  };

  const kpi = reportQuery.data?.data?.kpi || {
    totalServices: 0,
    refillCount: 0,
    replaceDrumCount: 0,
    replaceCartridgeCount: 0,
    totalSuppliesConsumed: 0,
    negativeStockSuppliesCount: 0
  };
  const summaryByDept = reportQuery.data?.data?.summaryByDept || [];
  const summaryBySupply = reportQuery.data?.data?.summaryBySupply || [];
  const allItems = reportQuery.data?.data?.items || [];

  const paginatedItems = useMemo(() => {
    const start = (page - 1) * limit;
    return allItems.slice(start, start + limit);
  }, [allItems, page, limit]);

  const columns: readonly DataTableColumn<PrinterInkReportItemRow>[] = useMemo(
    () => [
      {
        key: 'logId',
        header: 'MÃ NHẬT KÝ',
        width: '92px',
        align: 'center',
        sticky: 'left',
        tabularNums: true,
        render: (row) => <span className="font-bold text-[#005A9C]">#{row.logId}</span>
      },
      {
        key: 'serviceDate',
        header: 'NGÀY DỊCH VỤ',
        minWidth: '132px',
        align: 'center',
        tabularNums: true,
        render: (row) => <span className="text-xs">{formatDateTimeVi(row.serviceDate)}</span>
      },
      {
        key: 'device',
        header: 'MÁY IN',
        minWidth: '205px',
        render: (row) => (
          <div>
            <p className="font-bold text-[#0F172A]">{row.deviceCode}</p>
            <p className="text-[11px] text-[#64748B]">{row.deviceName}</p>
          </div>
        )
      },
      {
        key: 'dept',
        header: 'KHOA / PHÒNG',
        minWidth: '175px',
        render: (row) => (
          <span className="text-xs font-medium text-[#0F172A]">{row.deptName}</span>
        )
      },
      {
        key: 'actionType',
        header: 'LOẠI DỊCH VỤ',
        minWidth: '125px',
        align: 'center',
        render: (row) => {
          const meta = ACTION_TYPE_BADGE[row.actionType] || ACTION_TYPE_BADGE.maintenance;
          return (
            <span
              className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${meta.className}`}
            >
              {meta.label}
            </span>
          );
        }
      },
      {
        key: 'pageCounter',
        header: 'SỐ TRANG IN',
        minWidth: '105px',
        align: 'right',
        tabularNums: true,
        render: (row) =>
          row.pageCounter !== null ? (
            <span className="font-semibold text-[#0F172A]">{formatNumberVi(row.pageCounter)}</span>
          ) : (
            <span className="text-[#94A3B8]">—</span>
          )
      },
      {
        key: 'itemsSummary',
        header: 'VẬT TƯ TIÊU HAO',
        minWidth: '220px',
        render: (row) => <span className="text-xs text-[#334155]">{row.itemsSummary}</span>
      },
      {
        key: 'technician',
        header: 'KTV THỰC HIỆN',
        minWidth: '145px',
        render: (row) => (
          <div>
            <p className="text-xs font-medium text-[#0F172A]">{row.technicianName || '—'}</p>
            {row.senderName ? (
              <p className="text-[11px] text-[#64748B]">Gửi: {row.senderName}</p>
            ) : null}
          </div>
        )
      }
    ],
    []
  );

  return (
    <div className="space-y-4">
      <div className="no-print">
        <FilterCard
          title="BỘ LỌC BÁO CÁO MÁY IN & TIÊU HAO VẬT TƯ MỰC"
          columns={4}
          onApply={handleApply}
          applyLabel="Xem báo cáo"
          onReset={handleReset}
          onExportCsv={() => handleExport('comma')}
          exportLabel="Xuất CSV (,)"
          onPrint={handlePrint}
          printLabel="In báo cáo A4"
          extraActions={
            <button
              type="button"
              data-testid="printer-ink-report-csv-semicolon"
              onClick={() => handleExport('semicolon')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#005A9C] bg-white px-3 text-xs font-semibold text-[#005A9C] transition hover:bg-[#F0F7FF]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>CSV Excel VN (;)</span>
            </button>
          }
        >
          <DateInput label="Từ ngày dịch vụ" value={startDate} onChange={setStartDate} />
          <DateInput label="Đến ngày dịch vụ" value={endDate} onChange={setEndDate} />
          <SearchableSelect
            label="Khoa / Phòng"
            options={deptOptions}
            value={deptId}
            onChange={setDeptId}
            placeholder="— Toàn bệnh viện —"
          />
          <SearchableSelect
            label="Loại vật tư"
            options={SUPPLY_TYPE_OPTIONS}
            value={supplyType}
            onChange={setSupplyType}
            clearable={false}
          />
        </FilterCard>
      </div>

      <PrintHeader
        previewOnScreen={printPreviewVisible}
        reportTitle="BÁO CÁO TỔNG HỢP DỊCH VỤ MÁY IN & TIÊU HAO VẬT TƯ MỰC"
        subtitle="Thống kê lượt bơm mực, thay Drum / Hộp mực, vật tư tiêu hao theo Khoa/Phòng & đối chiếu tồn kho"
        filters={[
          {
            label: 'Thời gian',
            value:
              appliedFilters.startDate || appliedFilters.endDate
                ? `${formatDateVi(appliedFilters.startDate, '...')} → ${formatDateVi(appliedFilters.endDate, '...')}`
                : 'Tất cả thời gian'
          },
          {
            label: 'Tổng lượt dịch vụ',
            value: `${formatNumberVi(kpi.totalServices)} lượt (${formatNumberVi(kpi.totalSuppliesConsumed)} vật tư)`
          }
        ]}
        printedBy={account?.fullName || 'Quản trị viên'}
        printedAt={formatDateTimeVi(new Date())}
      />

      {/* 4 Summary KPI Cards */}
      <div
        data-testid="printer-ink-report-kpi"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="bvlk-card border-l-4 border-l-[#005A9C] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
            <span>Tổng lượt dịch vụ máy in</span>
            <Printer className="h-4 w-4 text-[#005A9C]" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-[#00548F] tabular-nums">
            {formatNumberVi(kpi.totalServices)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
            Drum: {formatNumberVi(kpi.replaceDrumCount)} · Hộp mực:{' '}
            {formatNumberVi(kpi.replaceCartridgeCount)}
          </p>
        </div>

        <div className="bvlk-card border-l-4 border-l-[#0284C7] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
            <span>Lượt bơm mực (Refill)</span>
            <Droplets className="h-4 w-4 text-[#0284C7]" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-[#0369A1] tabular-nums">
            {formatNumberVi(kpi.refillCount)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#64748B]">Chỉ tính nhật ký hiệu lực (chưa hủy)</p>
        </div>

        <div className="bvlk-card border-l-4 border-l-[#0B8A5C] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
            <span>Tổng vật tư tiêu hao</span>
            <Package className="h-4 w-4 text-[#0B8A5C]" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-[#0B8A5C] tabular-nums">
            {formatNumberVi(kpi.totalSuppliesConsumed)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#64748B]">
            Đồng bộ từ sổ cái dbo.PrinterStockMovements
          </p>
        </div>

        <div
          className={`bvlk-card border-l-4 p-4 ${
            kpi.negativeStockSuppliesCount > 0
              ? 'border-l-[#DC2626] bg-[#FEF2F2]/60'
              : 'border-l-[#64748B]'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
            <span>Vật tư đang tồn kho âm</span>
            <AlertTriangle
              className={`h-4 w-4 ${
                kpi.negativeStockSuppliesCount > 0 ? 'text-[#DC2626]' : 'text-[#64748B]'
              }`}
            />
          </div>
          <p
            className={`mt-2 text-2xl font-extrabold tabular-nums ${
              kpi.negativeStockSuppliesCount > 0 ? 'text-[#DC2626]' : 'text-[#334155]'
            }`}
          >
            {formatNumberVi(kpi.negativeStockSuppliesCount)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#64748B]">
            {kpi.negativeStockSuppliesCount > 0
              ? 'Cần lập Phiếu nhập kho để bù âm ngay'
              : 'Tồn kho tất cả vật tư đang ổn định'}
          </p>
        </div>
      </div>

      {/* 2-Column Breakdown Tables: By Department & By Supply */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Breakdown 1: By Department */}
        <section className="bvlk-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#005A9C]" />
              <h3 className="text-xs font-bold tracking-wider text-[#005A9C] uppercase">
                Tổng hợp tiêu hao theo Khoa / Phòng ({formatNumberVi(summaryByDept.length)})
              </h3>
            </div>
          </div>

          {summaryByDept.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[#64748B]">
              Chưa có số liệu tiêu hao máy in theo Khoa/Phòng trong khoảng lọc.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-bold text-[#475569]">
                    <th className="px-3 py-2 text-left">KHOA / PHÒNG</th>
                    <th className="px-2 py-2 text-right tabular-nums">TỔNG LƯỢT</th>
                    <th className="px-2 py-2 text-right tabular-nums">BƠM MỰC</th>
                    <th className="px-2 py-2 text-right tabular-nums">DRUM</th>
                    <th className="px-2 py-2 text-right tabular-nums">HỘP MỰC</th>
                    <th className="px-3 py-2 text-right tabular-nums">SL VẬT TƯ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {summaryByDept.map((d) => (
                    <tr key={`${d.deptId ?? 0}-${d.deptCode}`} className="hover:bg-[#F8FAFC]">
                      <td className="px-3 py-2">
                        <p className="font-semibold text-[#0F172A]">{d.deptName}</p>
                        <p className="font-mono text-[10px] text-[#64748B]">{d.deptCode}</p>
                      </td>
                      <td className="px-2 py-2 text-right font-bold text-[#00548F] tabular-nums">
                        {formatNumberVi(d.totalServices)}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {formatNumberVi(d.refillCount)}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {formatNumberVi(d.replaceDrumCount)}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {formatNumberVi(d.replaceCartridgeCount)}
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-[#0B8A5C] tabular-nums">
                        {formatNumberVi(d.totalSuppliesConsumed)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Breakdown 2: By Supply (highlighting negative stock in red) */}
        <section className="bvlk-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-[#0B8A5C]" />
              <h3 className="text-xs font-bold tracking-wider text-[#005A9C] uppercase">
                Tiêu hao &amp; Đối chiếu tồn kho Vật tư ({formatNumberVi(summaryBySupply.length)})
              </h3>
            </div>
          </div>

          {summaryBySupply.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[#64748B]">
              Chưa có vật tư mực/drum nào được tiêu hao trong khoảng lọc.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-bold text-[#475569]">
                    <th className="px-3 py-2 text-left">VẬT TƯ</th>
                    <th className="px-2 py-2 text-center">LOẠI</th>
                    <th className="px-2 py-2 text-right tabular-nums">ĐÃ TIÊU HAO</th>
                    <th className="px-3 py-2 text-right tabular-nums">TỒN HIỆN TẠI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {summaryBySupply.map((s) => {
                    const isNegative = s.currentStock < 0;
                    const isLow = !isNegative && s.currentStock <= s.minStockThreshold;
                    return (
                      <tr
                        key={s.supplyId}
                        className={isNegative ? 'bg-[#FEF2F2] hover:bg-[#FEE2E2]/70' : 'hover:bg-[#F8FAFC]'}
                      >
                        <td className="px-3 py-2">
                          <p className="font-semibold text-[#0F172A]">{s.supplyName}</p>
                          <p className="font-mono text-[10px] text-[#64748B]">
                            {s.supplyCode} · ĐVT: {s.unit}
                          </p>
                        </td>
                        <td className="px-2 py-2 text-center text-[11px] text-[#475569]">
                          {SUPPLY_TYPE_LABELS[s.supplyType] || s.supplyType}
                        </td>
                        <td className="px-2 py-2 text-right font-bold text-[#00548F] tabular-nums">
                          {formatNumberVi(s.totalConsumed)} {s.unit}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {isNegative ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#DC2626] px-2 py-0.5 text-[11px] font-extrabold text-white">
                              {formatNumberVi(s.currentStock)} (Tồn âm)
                            </span>
                          ) : isLow ? (
                            <span className="inline-flex items-center rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-bold text-[#B45309]">
                              {formatNumberVi(s.currentStock)} (Sắp hết)
                            </span>
                          ) : (
                            <span className="font-bold text-[#0B8A5C]">
                              {formatNumberVi(s.currentStock)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Detailed Service Logs Table */}
      <DataTable
        caption="Danh sách chi tiết nhật ký bơm mực & thay vật tư máy in"
        columns={columns}
        data={paginatedItems}
        rowKey={(row) => row.logId}
        isLoading={reportQuery.isLoading}
        emptyTitle="Chưa có nhật ký dịch vụ máy in nào trong khoảng thời gian đã chọn"
        emptyDescription="Khi Phòng CNTT ghi nhận bơm mực, thay Drum hoặc thay Hộp mực tại phân hệ Máy in & Kho mực (/printer-ink), số liệu báo cáo đa chiều sẽ tự động hiển thị tại đây."
        pagination={{
          page,
          limit,
          totalItems: allItems.length,
          onPageChange: setPage,
          onLimitChange: (next) => {
            setLimit(next);
            setPage(1);
          }
        }}
      />
    </div>
  );
}

export default PrinterInkReportTab;
