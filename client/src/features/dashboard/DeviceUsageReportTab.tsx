/**
 * client/src/features/dashboard/DeviceUsageReportTab.tsx
 * Tab 2: Multi-Dimensional Device Usage Report (`/reports/device-usage`).
 * Follows the exact BVĐKKV Long Khánh Report WebApp layout:
 *  - `<FilterCard>` (Từ ngày, Đến ngày, Khoa/Phòng, Loại thiết bị, Trạng thái + Xem báo cáo, Xuất CSV `,` / `;`, In A4 ngang)
 *  - Department × DeviceType Pivot Matrix (with "Chưa bàn giao (Kho)" row & "Đang sửa" non-additive column)
 *  - `<DataTable>` detailed list (warning banner if > 5.000 rows truncated) + `<PrintHeader>`
 * Reference: docs/UI-DESIGN.md Section 4.2 & docs/PRD.md FR-DASH-02.
 */

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, FileSpreadsheet } from 'lucide-react';
import {
  DataTable,
  DateInput,
  FilterCard,
  PrintHeader,
  SearchableSelect,
  StatusBadge,
  type DataTableColumn,
  type SearchableSelectOption
} from '../../design-system';
import { useAuth } from '../../shared/authContext';
import {
  formatDateTimeVi,
  formatDateVi,
  formatMonthYearVi,
  formatNumberVi
} from '../../shared/formatters';
import {
  buildDeviceUsageCsvUrl,
  fetchDepartmentsDropdown,
  fetchDeviceTypesDropdown,
  fetchDeviceUsageReport,
  type DeviceUsageFilters,
  type DeviceUsageItemRow
} from './api';

const USAGE_STATUS_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'in_use', label: 'Đang sử dụng' },
  { value: 'in_stock', label: 'Trong kho chưa bàn giao' },
  { value: 'under_repair', label: 'Đang sửa chữa' },
  { value: 'inactive', label: 'Tạm ngưng' }
];

export function DeviceUsageReportTab(): React.ReactElement {
  const { account } = useAuth();

  // Draft filter inputs
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [deptId, setDeptId] = useState<string | number | null>(null);
  const [deviceTypeId, setDeviceTypeId] = useState<string | number | null>(null);
  const [usageStatus, setUsageStatus] = useState<string | number | null>('all');
  const [printPreviewVisible, setPrintPreviewVisible] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);

  // Applied filters sent to API
  const [appliedFilters, setAppliedFilters] = useState<DeviceUsageFilters>({});

  const deptsQuery = useQuery({
    queryKey: ['dropdown-departments'],
    queryFn: fetchDepartmentsDropdown
  });

  const typesQuery = useQuery({
    queryKey: ['dropdown-device-types'],
    queryFn: fetchDeviceTypesDropdown
  });

  const reportQuery = useQuery({
    queryKey: ['report-device-usage', appliedFilters],
    queryFn: () => fetchDeviceUsageReport(appliedFilters)
  });

  const deptOptions: readonly SearchableSelectOption[] = useMemo(
    () =>
      (deptsQuery.data || []).map((d) => ({
        value: d.id,
        label: d.name,
        sublabel: d.code
      })),
    [deptsQuery.data]
  );

  const typeOptions: readonly SearchableSelectOption[] = useMemo(
    () =>
      (typesQuery.data || []).map((t) => ({
        value: t.id,
        label: t.name,
        sublabel: t.code
      })),
    [typesQuery.data]
  );

  const handleApply = (): void => {
    setPage(1);
    setAppliedFilters({
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      deptId: deptId ? Number(deptId) : null,
      deviceTypeId: deviceTypeId ? Number(deviceTypeId) : null,
      usageStatus: usageStatus && usageStatus !== 'all' ? String(usageStatus) : null
    });
  };

  const handleReset = (): void => {
    setStartDate('');
    setEndDate('');
    setDeptId(null);
    setDeviceTypeId(null);
    setUsageStatus('all');
    setPage(1);
    setAppliedFilters({});
  };

  const handleExport = (delimiter: 'comma' | 'semicolon'): void => {
    const url = buildDeviceUsageCsvUrl(appliedFilters, delimiter);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handlePrint = (): void => {
    setPrintPreviewVisible(true);
    setTimeout(() => window.print(), 150);
  };

  // Build Department × DeviceType Pivot Matrix
  const pivotData = useMemo(() => {
    const raw = reportQuery.data?.data?.summaryByDeptAndType || [];
    const typeMap = new Map<number, { id: number; code: string; name: string }>();
    const deptMap = new Map<
      number,
      {
        deptId: number;
        deptName: string;
        byType: Record<number, number>;
        totalCount: number;
        underRepairCount: number;
        inactiveCount: number;
      }
    >();

    for (const row of raw) {
      if (!typeMap.has(row.deviceTypeId)) {
        typeMap.set(row.deviceTypeId, {
          id: row.deviceTypeId,
          code: row.deviceTypeCode,
          name: row.deviceTypeName
        });
      }
      let entry = deptMap.get(row.deptId);
      if (!entry) {
        entry = {
          deptId: row.deptId,
          deptName: row.deptName,
          byType: {},
          totalCount: 0,
          underRepairCount: 0,
          inactiveCount: 0
        };
        deptMap.set(row.deptId, entry);
      }
      entry.byType[row.deviceTypeId] = (entry.byType[row.deviceTypeId] || 0) + row.totalCount;
      entry.totalCount += row.totalCount;
      entry.underRepairCount += row.underRepairCount;
      entry.inactiveCount += row.inactiveCount;
    }

    const typeCols = Array.from(typeMap.values()).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    const deptRows = Array.from(deptMap.values()).sort((a, b) => {
      if (a.deptId === 0) return 1;
      if (b.deptId === 0) return -1;
      return a.deptName.localeCompare(b.deptName, 'vi');
    });

    const grandTotals: Record<number, number> = {};
    let grandTotalCount = 0;
    let grandUnderRepair = 0;
    let grandInactive = 0;
    for (const dr of deptRows) {
      grandTotalCount += dr.totalCount;
      grandUnderRepair += dr.underRepairCount;
      grandInactive += dr.inactiveCount;
      for (const tc of typeCols) {
        grandTotals[tc.id] = (grandTotals[tc.id] || 0) + (dr.byType[tc.id] || 0);
      }
    }

    return { typeCols, deptRows, grandTotals, grandTotalCount, grandUnderRepair, grandInactive };
  }, [reportQuery.data?.data?.summaryByDeptAndType]);

  const allItems = reportQuery.data?.data?.items || [];
  const paginatedItems = useMemo(() => {
    const start = (page - 1) * limit;
    return allItems.slice(start, start + limit);
  }, [allItems, page, limit]);

  const isTruncated = Boolean(reportQuery.data?.meta?.truncated);

  const detailColumns: readonly DataTableColumn<DeviceUsageItemRow>[] = useMemo(
    () => [
      {
        key: 'stt',
        header: 'STT',
        width: '54px',
        align: 'center',
        sticky: 'left',
        tabularNums: true,
        render: (_row, idx) => (page - 1) * limit + idx + 1
      },
      {
        key: 'code',
        header: 'MÃ TB',
        minWidth: '130px',
        tabularNums: true,
        render: (row) => <span className="font-bold text-[#005A9C]">{row.code}</span>
      },
      {
        key: 'name',
        header: 'TÊN THIẾT BỊ',
        minWidth: '210px',
        render: (row) => <span className="font-semibold text-[#0F172A]">{row.name}</span>
      },
      {
        key: 'type',
        header: 'LOẠI',
        minWidth: '115px',
        render: (row) => row.deviceTypeName
      },
      {
        key: 'dept',
        header: 'KHOA / PHÒNG',
        minWidth: '185px',
        render: (row) => row.deptName
      },
      {
        key: 'hardware',
        header: 'CẤU HÌNH LINH KIỆN',
        minWidth: '240px',
        render: (row) => (
          <span className="text-xs text-[#475569]">{row.hardwareSummary || '—'}</span>
        )
      },
      {
        key: 'purchaseDate',
        header: 'NGÀY MUA',
        minWidth: '105px',
        align: 'center',
        tabularNums: true,
        render: (row) => formatDateVi(row.purchaseDate)
      },
      {
        key: 'warranty',
        header: 'BẢO HÀNH',
        minWidth: '140px',
        align: 'center',
        render: (row) => (
          <StatusBadge
            group="warranty"
            status={row.warrantyStatus}
            warrantyMonthYear={formatMonthYearVi(row.warrantyDate)}
          />
        )
      },
      {
        key: 'status',
        header: 'TRẠNG THÁI',
        minWidth: '135px',
        align: 'center',
        sticky: 'right',
        render: (row) => <StatusBadge group="usage" status={row.usageStatus} />
      }
    ],
    [page, limit]
  );

  return (
    <div className="space-y-4">
      <div className="no-print">
        <FilterCard
          title="BỘ LỌC BÁO CÁO TÌNH TRẠNG SỬ DỤNG THIẾT BỊ CNTT"
          columns={5}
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
              onClick={() => handleExport('semicolon')}
              title="Xuất CSV phân cách dấu chấm phẩy (;) cho máy Windows vùng vi-VN"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#005A9C] bg-white px-3 text-xs font-semibold text-[#005A9C] transition hover:bg-[#F0F7FF]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>CSV Excel VN (;)</span>
            </button>
          }
        >
          <DateInput label="Từ ngày mua" value={startDate} onChange={setStartDate} />
          <DateInput label="Đến ngày mua" value={endDate} onChange={setEndDate} />
          <SearchableSelect
            label="Khoa / Phòng"
            options={deptOptions}
            value={deptId}
            onChange={setDeptId}
            placeholder="— Toàn bệnh viện —"
          />
          <SearchableSelect
            label="Loại thiết bị"
            options={typeOptions}
            value={deviceTypeId}
            onChange={setDeviceTypeId}
            placeholder="— Tất cả loại —"
          />
          <SearchableSelect
            label="Trạng thái"
            options={USAGE_STATUS_OPTIONS}
            value={usageStatus}
            onChange={setUsageStatus}
            clearable={false}
          />
        </FilterCard>
      </div>

      {/* Standard A4 Landscape Hospital Print Header */}
      <PrintHeader
        previewOnScreen={printPreviewVisible}
        reportTitle="BÁO CÁO TÌNH TRẠNG SỬ DỤNG THIẾT BỊ CNTT THEO KHOA / PHÒNG"
        subtitle="Tổng hợp Ma trận phân bố thiết bị & Danh sách chi tiết"
        filters={[
          {
            label: 'Khoảng ngày mua',
            value:
              appliedFilters.startDate || appliedFilters.endDate
                ? `${formatDateVi(appliedFilters.startDate, '...')} → ${formatDateVi(appliedFilters.endDate, '...')}`
                : 'Tất cả thời gian'
          },
          {
            label: 'Khoa/Phòng',
            value:
              deptOptions.find((d) => Number(d.value) === appliedFilters.deptId)?.label ||
              'Toàn bệnh viện'
          },
          {
            label: 'Tổng thiết bị khớp lọc',
            value: `${formatNumberVi(allItems.length)} thiết bị`
          }
        ]}
        printedBy={account?.fullName || 'Quản trị viên'}
        printedAt={formatDateTimeVi(new Date())}
      />

      {isTruncated ? (
        <div className="flex items-center gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs font-medium text-[#92400E]">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#D97706]" />
          <span>
            Dữ liệu chi tiết vượt quá 5.000 dòng. Bảng chi tiết đang hiển thị 5.000 dòng đầu tiên;
            hãy thu hẹp bộ lọc hoặc xuất CSV để lấy trọn vẹn.
          </span>
        </div>
      ) : null}

      {/* Matrix Table: Department x DeviceType */}
      <section className="bvlk-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5">
          <h3 className="text-xs font-bold tracking-wider text-[#005A9C] uppercase">
            1. Ma trận Tổng hợp Phân bố Thiết bị (Khoa/Phòng × Loại thiết bị)
          </h3>
          <span className="text-xs font-semibold text-[#475569] tabular-nums">
            Tổng cộng ma trận:{' '}
            <strong className="text-[#00548F]">{formatNumberVi(pivotData.grandTotalCount)}</strong>{' '}
            thiết bị (Khớp 100% danh sách chi tiết:{' '}
            <strong className="text-[#0B8A5C]">{formatNumberVi(allItems.length)}</strong>)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-[#005A9C] text-white">
              <tr>
                <th className="border-r border-white/20 px-3 py-2.5 text-center font-bold uppercase">
                  STT
                </th>
                <th className="min-w-[200px] border-r border-white/20 px-3 py-2.5 font-bold uppercase">
                  Khoa / Phòng
                </th>
                {pivotData.typeCols.map((tc) => (
                  <th
                    key={tc.id}
                    className="border-r border-white/20 px-3 py-2.5 text-center font-bold uppercase"
                  >
                    {tc.name}
                  </th>
                ))}
                <th className="border-r border-white/20 bg-[#004475] px-3 py-2.5 text-center font-bold uppercase">
                  Tổng cộng
                </th>
                <th className="border-r border-white/20 px-3 py-2.5 text-center font-bold uppercase">
                  Đang sửa*
                </th>
                <th className="px-3 py-2.5 text-center font-bold uppercase">Tạm ngưng*</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] bg-white tabular-nums">
              {pivotData.deptRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={pivotData.typeCols.length + 5}
                    className="py-8 text-center text-xs text-[#64748B]"
                  >
                    {reportQuery.isLoading
                      ? 'Đang tổng hợp ma trận...'
                      : 'Không có thiết bị khớp điều kiện lọc.'}
                  </td>
                </tr>
              ) : (
                <>
                  {pivotData.deptRows.map((dr, idx) => (
                    <tr
                      key={dr.deptId}
                      className={
                        dr.deptId === 0
                          ? 'bg-[#FFFBEB]/60 font-semibold'
                          : idx % 2 === 1
                            ? 'bg-[#FCFDFE] hover:bg-[#F8FAFC]'
                            : 'bg-white hover:bg-[#F8FAFC]'
                      }
                    >
                      <td className="border-r border-[#F1F5F9] px-3 py-2 text-center text-[#64748B]">
                        {idx + 1}
                      </td>
                      <td className="border-r border-[#F1F5F9] px-3 py-2 font-semibold text-[#0F172A]">
                        {dr.deptName}
                      </td>
                      {pivotData.typeCols.map((tc) => (
                        <td
                          key={tc.id}
                          className="border-r border-[#F1F5F9] px-3 py-2 text-center text-[#334155]"
                        >
                          {dr.byType[tc.id] ? formatNumberVi(dr.byType[tc.id]) : '—'}
                        </td>
                      ))}
                      <td className="border-r border-[#F1F5F9] bg-[#F0F7FF] px-3 py-2 text-center font-bold text-[#00548F]">
                        {formatNumberVi(dr.totalCount)}
                      </td>
                      <td className="border-r border-[#F1F5F9] px-3 py-2 text-center font-semibold text-[#92400E]">
                        {dr.underRepairCount || '—'}
                      </td>
                      <td className="px-3 py-2 text-center font-semibold text-[#991B1B]">
                        {dr.inactiveCount || '—'}
                      </td>
                    </tr>
                  ))}

                  {/* Grand Total Footer Row */}
                  <tr className="border-t-2 border-[#005A9C] bg-[#F0F7FF] font-extrabold text-[#00548F]">
                    <td colSpan={2} className="border-r border-[#CBD5E1] px-3 py-2.5 uppercase">
                      Tổng toàn bệnh viện
                    </td>
                    {pivotData.typeCols.map((tc) => (
                      <td key={tc.id} className="border-r border-[#CBD5E1] px-3 py-2.5 text-center">
                        {formatNumberVi(pivotData.grandTotals[tc.id] || 0)}
                      </td>
                    ))}
                    <td className="border-r border-[#CBD5E1] bg-[#005A9C] px-3 py-2.5 text-center text-white">
                      {formatNumberVi(pivotData.grandTotalCount)}
                    </td>
                    <td className="border-r border-[#CBD5E1] px-3 py-2.5 text-center text-[#92400E]">
                      {formatNumberVi(pivotData.grandUnderRepair)}
                    </td>
                    <td className="px-3 py-2.5 text-center text-[#991B1B]">
                      {formatNumberVi(pivotData.grandInactive)}
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
        <p className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-1.5 text-[11px] text-[#64748B]">
          (*) Cột <strong>Đang sửa</strong> và <strong>Tạm ngưng</strong> là chỉ số theo dõi riêng,
          không cộng trùng vào cột Tổng cộng.
        </p>
      </section>

      {/* Detailed Device Table */}
      <DataTable
        caption="Danh sách chi tiết tình trạng sử dụng thiết bị CNTT"
        columns={detailColumns}
        data={paginatedItems}
        rowKey={(row) => row.id}
        isLoading={reportQuery.isLoading}
        emptyTitle="Không có thiết bị phù hợp với bộ lọc báo cáo"
        emptyDescription="Thử thay đổi khoảng thời gian, Khoa/Phòng hoặc Loại thiết bị."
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

export default DeviceUsageReportTab;
