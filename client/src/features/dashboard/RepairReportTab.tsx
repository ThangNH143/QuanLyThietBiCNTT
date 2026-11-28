/**
 * client/src/features/dashboard/RepairReportTab.tsx
 * Tab 3: Multi-Dimensional Repair Summary Report (`/reports/repairs`).
 * Displays 4 summary KPIs (totalTickets, completedTickets, totalHours, totalEstimatedCost),
 * breakdowns by DeviceType & Department, detailed `<DataTable>`, CSV (`,` & `;`), and A4 `<PrintHeader>`.
 * Reference: docs/UI-DESIGN.md Section 4.2 & docs/PRD.md FR-DASH-03.
 */

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Clock, Coins, FileSpreadsheet, Wrench } from 'lucide-react';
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
  formatCurrencyVnd,
  formatDateTimeVi,
  formatDateVi,
  formatNumberVi
} from '../../shared/formatters';
import {
  buildRepairCsvUrl,
  fetchDepartmentsDropdown,
  fetchDeviceTypesDropdown,
  fetchRepairReport,
  fetchTechniciansDropdown,
  type RepairReportFilters,
  type RepairReportItemRow
} from './api';

const REPAIR_STATUS_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả trạng thái phiếu' },
  { value: 'opened', label: 'Mới tiếp nhận (opened)' },
  { value: 'in-progress', label: 'Đang xử lý (in-progress)' },
  { value: 'completed', label: 'Hoàn tất (completed)' },
  { value: 'canceled', label: 'Đã hủy (canceled)' }
];

export function RepairReportTab(): React.ReactElement {
  const { account } = useAuth();

  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [deptId, setDeptId] = useState<string | number | null>(null);
  const [deviceTypeId, setDeviceTypeId] = useState<string | number | null>(null);
  const [status, setStatus] = useState<string | number | null>('all');
  const [technicianId, setTechnicianId] = useState<string | number | null>(null);
  const [printPreviewVisible, setPrintPreviewVisible] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);

  const [appliedFilters, setAppliedFilters] = useState<RepairReportFilters>({});

  const deptsQuery = useQuery({
    queryKey: ['dropdown-departments'],
    queryFn: fetchDepartmentsDropdown
  });

  const typesQuery = useQuery({
    queryKey: ['dropdown-device-types'],
    queryFn: fetchDeviceTypesDropdown
  });

  const techsQuery = useQuery({
    queryKey: ['dropdown-technicians'],
    queryFn: fetchTechniciansDropdown
  });

  const reportQuery = useQuery({
    queryKey: ['report-repairs', appliedFilters],
    queryFn: () => fetchRepairReport(appliedFilters)
  });

  const deptOptions: readonly SearchableSelectOption[] = useMemo(
    () => (deptsQuery.data || []).map((d) => ({ value: d.id, label: d.name, sublabel: d.code })),
    [deptsQuery.data]
  );

  const typeOptions: readonly SearchableSelectOption[] = useMemo(
    () => (typesQuery.data || []).map((t) => ({ value: t.id, label: t.name, sublabel: t.code })),
    [typesQuery.data]
  );

  const techOptions: readonly SearchableSelectOption[] = useMemo(
    () => (techsQuery.data || []).map((u) => ({ value: u.id, label: u.name, sublabel: u.code })),
    [techsQuery.data]
  );

  const handleApply = (): void => {
    setPage(1);
    setAppliedFilters({
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      deptId: deptId ? Number(deptId) : null,
      deviceTypeId: deviceTypeId ? Number(deviceTypeId) : null,
      status: status && status !== 'all' ? String(status) : null,
      technicianId: technicianId ? Number(technicianId) : null
    });
  };

  const handleReset = (): void => {
    setStartDate('');
    setEndDate('');
    setDeptId(null);
    setDeviceTypeId(null);
    setStatus('all');
    setTechnicianId(null);
    setPage(1);
    setAppliedFilters({});
  };

  const handleExport = (delimiter: 'comma' | 'semicolon'): void => {
    const url = buildRepairCsvUrl(appliedFilters, delimiter);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handlePrint = (): void => {
    setPrintPreviewVisible(true);
    setTimeout(() => window.print(), 150);
  };

  const kpi = reportQuery.data?.data?.kpi || {
    totalTickets: 0,
    completedTickets: 0,
    openTickets: 0,
    canceledTickets: 0,
    totalHours: 0,
    totalEstimatedCost: 0
  };
  const allItems = reportQuery.data?.data?.items || [];
  const paginatedItems = useMemo(() => {
    const start = (page - 1) * limit;
    return allItems.slice(start, start + limit);
  }, [allItems, page, limit]);

  const columns: readonly DataTableColumn<RepairReportItemRow>[] = useMemo(
    () => [
      {
        key: 'repairId',
        header: 'MÃ PHIẾU',
        width: '90px',
        align: 'center',
        sticky: 'left',
        tabularNums: true,
        render: (row) => <span className="font-bold text-[#005A9C]">#{row.repairId}</span>
      },
      {
        key: 'device',
        header: 'THIẾT BỊ',
        minWidth: '210px',
        render: (row) => (
          <div>
            <p className="font-bold text-[#0F172A]">{row.deviceCode}</p>
            <p className="text-[11px] text-[#64748B]">{row.deviceName}</p>
          </div>
        )
      },
      {
        key: 'dept',
        header: 'KHOA / PHÒNG (TẠI NGÀY HỎNG)',
        minWidth: '185px',
        render: (row) => row.deptName
      },
      {
        key: 'hardware',
        header: 'LINH KIỆN SỬA CHỮA',
        minWidth: '210px',
        render: (row) => <span className="text-xs text-[#475569]">{row.hardwareSummary}</span>
      },
      {
        key: 'brokenDate',
        header: 'NGÀY BÁO HỎNG',
        minWidth: '115px',
        align: 'center',
        tabularNums: true,
        render: (row) => formatDateVi(row.brokenDate)
      },
      {
        key: 'technician',
        header: 'KỸ THUẬT VIÊN',
        minWidth: '145px',
        render: (row) => row.technicianName || '—'
      },
      {
        key: 'hours',
        header: 'GIỜ SỬA',
        minWidth: '90px',
        align: 'right',
        tabularNums: true,
        render: (row) => `${formatNumberVi(row.repairHours)}h`
      },
      {
        key: 'cost',
        header: 'CHI PHÍ DỰ KIẾN',
        minWidth: '130px',
        align: 'right',
        tabularNums: true,
        render: (row) => (
          <span className="font-semibold text-[#0F172A]">
            {formatCurrencyVnd(row.estimatedCost)}
          </span>
        )
      },
      {
        key: 'status',
        header: 'TRẠNG THÁI',
        minWidth: '135px',
        align: 'center',
        sticky: 'right',
        render: (row) => <StatusBadge group="repair" status={row.status} />
      }
    ],
    []
  );

  return (
    <div className="space-y-4">
      <div className="no-print">
        <FilterCard
          title="BỘ LỌC BÁO CÁO TỔNG HỢP SỬA CHỮA THIẾT BỊ CNTT"
          columns={3}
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
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#005A9C] bg-white px-3 text-xs font-semibold text-[#005A9C] transition hover:bg-[#F0F7FF]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>CSV Excel VN (;)</span>
            </button>
          }
        >
          <DateInput label="Từ ngày báo hỏng" value={startDate} onChange={setStartDate} />
          <DateInput label="Đến ngày báo hỏng" value={endDate} onChange={setEndDate} />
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
            label="Trạng thái phiếu"
            options={REPAIR_STATUS_OPTIONS}
            value={status}
            onChange={setStatus}
            clearable={false}
          />
          <SearchableSelect
            label="Kỹ thuật viên xử lý"
            options={techOptions}
            value={technicianId}
            onChange={setTechnicianId}
            placeholder="— Tất cả KTV Phòng CNTT —"
          />
        </FilterCard>
      </div>

      <PrintHeader
        previewOnScreen={printPreviewVisible}
        reportTitle="BÁO CÁO TỔNG HỢP CÔNG TÁC SỬA CHỮA THIẾT BỊ CNTT"
        subtitle="Tổng số ca, thời gian xử lý (COALESCE actual/expected) & chi phí dự kiến"
        filters={[
          {
            label: 'Thời gian',
            value:
              appliedFilters.startDate || appliedFilters.endDate
                ? `${formatDateVi(appliedFilters.startDate, '...')} → ${formatDateVi(appliedFilters.endDate, '...')}`
                : 'Tất cả thời gian'
          },
          { label: 'Tổng phiếu', value: `${formatNumberVi(kpi.totalTickets)} phiếu` }
        ]}
        printedBy={account?.fullName || 'Quản trị viên'}
        printedAt={formatDateTimeVi(new Date())}
      />

      {/* 4 Repair Summary KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="bvlk-card border-l-4 border-l-[#005A9C] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
            <span>Tổng số ca sửa chữa</span>
            <Wrench className="h-4 w-4 text-[#005A9C]" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-[#0F172A] tabular-nums">
            {formatNumberVi(kpi.totalTickets)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#64748B]">
            Đang mở: {formatNumberVi(kpi.openTickets)} · Đã hủy: {formatNumberVi(kpi.canceledTickets)}
          </p>
        </div>

        <div className="bvlk-card border-l-4 border-l-[#0B8A5C] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
            <span>Ca đã hoàn tất</span>
            <CheckCircle2 className="h-4 w-4 text-[#0B8A5C]" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-[#0B8A5C] tabular-nums">
            {formatNumberVi(kpi.completedTickets)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#64748B]">Hoàn thành bàn giao lại khoa/phòng</p>
        </div>

        <div className="bvlk-card border-l-4 border-l-[#D97706] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
            <span>Tổng giờ sửa chữa</span>
            <Clock className="h-4 w-4 text-[#D97706]" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-[#0F172A] tabular-nums">
            {formatNumberVi(kpi.totalHours)} giờ
          </p>
          <p className="mt-0.5 text-[11px] text-[#64748B]">COALESCE(thực tế, dự kiến)</p>
        </div>

        <div className="bvlk-card border-l-4 border-l-[#00548F] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
            <span>Tổng chi phí dự kiến</span>
            <Coins className="h-4 w-4 text-[#00548F]" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-[#00548F] tabular-nums">
            {formatCurrencyVnd(kpi.totalEstimatedCost)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#64748B]">Tổng hợp từ phiếu kiểm tra sửa chữa</p>
        </div>
      </div>

      {/* Detailed Repair Table */}
      <DataTable
        caption="Danh sách chi tiết phiếu sửa chữa thiết bị CNTT"
        columns={columns}
        data={paginatedItems}
        rowKey={(row) => row.repairId}
        isLoading={reportQuery.isLoading}
        emptyTitle="Chưa có phiếu sửa chữa nào trong khoảng thời gian đã chọn"
        emptyDescription="Khi Phòng CNTT lập phiếu sửa chữa ở Phase 6 (/repairs), dữ liệu tổng hợp giờ sửa, chi phí dự kiến và lịch sử từng khoa/phòng sẽ tự động hiển thị tại đây."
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

export default RepairReportTab;
