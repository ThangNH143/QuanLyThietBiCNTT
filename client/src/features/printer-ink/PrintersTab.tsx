/**
 * client/src/features/printer-ink/PrintersTab.tsx
 * Tab 1 of `/printer-ink`: Printers List (`DeviceTypes.isPrinter = 1`),
 * Drum/Cartridge Refill Counters & Warnings, 1-Click Refill/Service Modal & Profile Setup.
 */

import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Droplets, Settings2 } from 'lucide-react';
import {
  DataTable,
  FilterCard,
  SearchableSelect,
  StatusBadge,
  type DataTableColumn,
  type SearchableSelectOption
} from '../../design-system';
import { useAuth } from '../../shared/authContext';
import { formatDateVi, formatNumberVi } from '../../shared/formatters';
import {
  fetchDepartmentsDropdown,
  fetchPrintersPaged,
  type PrinterRow
} from './api';
import { PrinterProfileModal } from './components/PrinterProfileModal';
import { QuickServiceModal } from './components/QuickServiceModal';

const WARNING_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả tình trạng máy in' },
  { value: 'warning', label: 'Cần chú ý (Drum / Hộp mực)' },
  { value: 'replace_cartridge', label: 'Nên thay hộp mực' },
  { value: 'check_drum', label: 'Kiểm tra / Thay Drum' },
  { value: 'normal', label: 'Bình thường' }
];

export function PrintersTab(): React.ReactElement {
  const { activeRole } = useAuth();
  const canEdit = activeRole === 'admin' || activeRole === 'technician';
  const queryClient = useQueryClient();

  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [deptFilter, setDeptFilter] = useState<string | number | null>('all');
  const [warningFilter, setWarningFilter] = useState<string | number | null>('all');

  const [profileTarget, setProfileTarget] = useState<PrinterRow | null>(null);
  const [serviceTarget, setServiceTarget] = useState<PrinterRow | null>(null);

  const deptsQuery = useQuery({
    queryKey: ['core-departments-dropdown-printers'],
    queryFn: fetchDepartmentsDropdown
  });

  const printersQuery = useQuery({
    queryKey: ['printer-ink-printers', page, limit, debouncedSearch, deptFilter, warningFilter],
    queryFn: () =>
      fetchPrintersPaged({
        page,
        limit,
        search: debouncedSearch.trim() || undefined,
        deptId: deptFilter && deptFilter !== 'all' ? Number(deptFilter) : undefined,
        warningType: warningFilter && warningFilter !== 'all' ? String(warningFilter) : undefined
      })
  });

  const deptOptions = useMemo<SearchableSelectOption[]>(
    () => [
      { value: 'all', label: 'Tất cả Khoa / Phòng' },
      ...(deptsQuery.data || []).map((d) => ({ value: d.id, label: `${d.code} — ${d.name}` }))
    ],
    [deptsQuery.data]
  );

  const refreshAll = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['printer-ink-printers'] });
    void queryClient.invalidateQueries({ queryKey: ['printer-ink-logs'] });
    void queryClient.invalidateQueries({ queryKey: ['printer-ink-supplies'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  const columns: DataTableColumn<PrinterRow>[] = [
    {
      key: 'stt',
      header: 'STT',
      width: '54px',
      minWidth: '54px',
      align: 'center',
      sticky: 'left',
      render: (_r, idx) => (
        <span className="tabular-nums text-xs text-[#64748B]">{(page - 1) * limit + idx + 1}</span>
      )
    },
    {
      key: 'device',
      header: 'Mã & Tên Máy in',
      minWidth: '205px',
      sticky: 'left',
      render: (row) => (
        <div className="min-w-0">
          <p className="font-mono text-xs font-bold text-[#00548F]">{row.deviceCode}</p>
          <p className="truncate text-xs font-semibold text-[#0F172A]">{row.deviceName}</p>
        </div>
      )
    },
    {
      key: 'dept',
      header: 'Khoa / Phòng',
      minWidth: '165px',
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold text-[#0F172A]">{row.deptName || 'Trong kho CNTT'}</p>
          {row.deptCode && <p className="font-mono text-[11px] text-[#64748B]">{row.deptCode}</p>}
        </div>
      )
    },
    {
      key: 'conn',
      header: 'Kết nối & IP',
      width: '130px',
      minWidth: '130px',
      render: (row) => (
        <div className="text-xs">
          <span className="inline-flex rounded bg-[#F1F5F9] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#334155]">
            {row.connectionType}
          </span>
          {row.ipAddress && (
            <p className="mt-0.5 font-mono text-[11px] text-[#005A9C]">{row.ipAddress}</p>
          )}
        </div>
      )
    },
    {
      key: 'supply',
      header: 'Mực mặc định',
      minWidth: '165px',
      render: (row) =>
        row.cartridgeSupplyName ? (
          <div className="text-xs">
            <p className="truncate font-medium text-[#0F172A]">{row.cartridgeSupplyName}</p>
            <p className="font-mono text-[11px] text-[#64748B]">
              {row.cartridgeSupplyCode}
              {row.cartridgeStockQuantity !== null && (
                <span
                  className={`ml-1.5 font-bold ${
                    row.cartridgeStockQuantity < 0 ? 'text-[#DC2626]' : 'text-[#0B8A5C]'
                  }`}
                >
                  (Tồn: {row.cartridgeStockQuantity})
                </span>
              )}
            </p>
          </div>
        ) : (
          <span className="text-xs text-[#94A3B8]">Chưa cấu hình</span>
        )
    },
    {
      key: 'counters',
      header: 'Bộ đếm Bơm & Trang in',
      minWidth: '175px',
      render: (row) => (
        <div className="space-y-0.5 text-xs tabular-nums">
          <p>
            Drum:{' '}
            <strong
              className={
                row.refillCountSinceNewDrum >= row.drumThreshold
                  ? 'text-[#B45309]'
                  : 'text-[#0F172A]'
              }
            >
              {row.refillCountSinceNewDrum}/{row.drumThreshold}
            </strong>
            {' · '}Hộp mực:{' '}
            <strong
              className={
                row.refillCountSinceNewCartridge >= row.cartridgeThreshold
                  ? 'text-[#DC2626]'
                  : 'text-[#0F172A]'
              }
            >
              {row.refillCountSinceNewCartridge}/{row.cartridgeThreshold}
            </strong>
          </p>
          <p className="text-[11px] text-[#64748B]">
            {row.latestPageCounter !== null
              ? `Trang: ${formatNumberVi(row.latestPageCounter)}`
              : 'Chưa ghi trang'}
            {row.lastRefillDate ? ` · Bơm: ${formatDateVi(row.lastRefillDate)}` : ''}
          </p>
        </div>
      )
    },
    {
      key: 'warning',
      header: 'Cảnh báo',
      width: '145px',
      minWidth: '145px',
      align: 'center',
      render: (row) => <StatusBadge group="ink" status={row.warningType} />
    },
    ...(canEdit
      ? [
          {
            key: 'actions',
            header: 'Tác vụ nhanh',
            width: '195px',
            minWidth: '195px',
            align: 'center' as const,
            sticky: 'right' as const,
            render: (row: PrinterRow) => (
              <div className="flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  title="Bơm mực / Thay Drum / Thay hộp mực 1-Click"
                  onClick={() => setServiceTarget(row)}
                  className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-[#0B8A5C] px-2.5 text-[11px] font-semibold text-white hover:bg-[#09704A]"
                >
                  <Droplets className="h-3 w-3 shrink-0" />
                  <span>Bơm mực</span>
                </button>
                <button
                  type="button"
                  title="Cấu hình Hồ sơ kỹ thuật máy in (IP, kết nối, mực mặc định)"
                  onClick={() => setProfileTarget(row)}
                  className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#CBD5E1] bg-white px-2 text-[11px] font-semibold text-[#334155] hover:border-[#005A9C] hover:text-[#005A9C]"
                >
                  <Settings2 className="h-3 w-3 shrink-0" />
                  <span>Hồ sơ</span>
                </button>
              </div>
            )
          }
        ]
      : [])
  ];

  const items = printersQuery.data?.items || [];
  const pagination = printersQuery.data?.pagination || {
    page,
    limit,
    totalItems: 0,
    totalPages: 0
  };

  return (
    <div className="space-y-4">
      <FilterCard
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        onDebouncedSearchChange={(val) => {
          setDebouncedSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm mã máy in, tên máy, IP, tên mực..."
        columns={3}
        onReset={() => {
          setSearchInput('');
          setDebouncedSearch('');
          setDeptFilter('all');
          setWarningFilter('all');
          setPage(1);
        }}
        onApply={() => {
          setDebouncedSearch(searchInput);
          setPage(1);
        }}
      >
        <SearchableSelect
          label="Khoa / Phòng"
          options={deptOptions}
          value={deptFilter}
          clearable={false}
          onChange={(val) => {
            setDeptFilter(val ?? 'all');
            setPage(1);
          }}
        />
        <SearchableSelect
          label="Cảnh báo Drum / Hộp mực"
          options={WARNING_OPTIONS}
          value={warningFilter}
          clearable={false}
          onChange={(val) => {
            setWarningFilter(val ?? 'all');
            setPage(1);
          }}
        />
      </FilterCard>

      <DataTable
        columns={columns}
        data={items}
        rowKey={(row) => row.deviceId}
        isLoading={printersQuery.isLoading}
        emptyTitle="Chưa có máy in nào phù hợp bộ lọc"
        emptyDescription="Hệ thống tự động nhận diện toàn bộ thiết bị thuộc Loại thiết bị có cờ Máy in (isPrinter = 1)."
        pagination={{
          page: pagination.page,
          limit: pagination.limit,
          totalItems: pagination.totalItems,
          onPageChange: setPage,
          onLimitChange: (n) => {
            setLimit(n);
            setPage(1);
          }
        }}
      />

      <PrinterProfileModal
        target={profileTarget}
        onClose={() => setProfileTarget(null)}
        onSaved={refreshAll}
      />

      <QuickServiceModal
        isOpen={Boolean(serviceTarget)}
        presetPrinter={serviceTarget}
        onClose={() => setServiceTarget(null)}
        onCreated={refreshAll}
      />
    </div>
  );
}

export default PrintersTab;
