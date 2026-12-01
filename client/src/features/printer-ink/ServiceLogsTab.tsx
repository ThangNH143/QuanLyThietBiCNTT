/**
 * client/src/features/printer-ink/ServiceLogsTab.tsx
 * Tab 2 of `/printer-ink`: Printer Service Logs (Refill, Replace Drum/Cartridge) & Soft-Cancel with mandatory reason.
 */

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Plus } from 'lucide-react';
import {
  ConfirmDialog,
  DataTable,
  DateInput,
  FilterCard,
  RequireRole,
  SearchableSelect,
  useToast,
  type DataTableColumn,
  type SearchableSelectOption
} from '../../design-system';
import { ApiClientError } from '../../shared/apiClient';
import { useAuth } from '../../shared/authContext';
import { formatDateVi, formatNumberVi } from '../../shared/formatters';
import {
  ACTION_TYPE_LABELS,
  cancelServiceLogApi,
  fetchDepartmentsDropdown,
  fetchServiceLogsPaged,
  type PrinterActionType,
  type PrinterServiceLogRow
} from './api';
import { QuickServiceModal } from './components/QuickServiceModal';

const ACTION_FILTER_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả loại thao tác' },
  ...(Object.keys(ACTION_TYPE_LABELS) as PrinterActionType[]).map((k) => ({
    value: k,
    label: ACTION_TYPE_LABELS[k]
  }))
];

export function ServiceLogsTab(): React.ReactElement {
  const { activeRole } = useAuth();
  const canEdit = activeRole === 'admin' || activeRole === 'technician';
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [deptFilter, setDeptFilter] = useState<string | number | null>('all');
  const [actionFilter, setActionFilter] = useState<string | number | null>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const [createOpen, setCreateOpen] = useState<boolean>(false);
  const [cancelTarget, setCancelTarget] = useState<PrinterServiceLogRow | null>(null);

  const deptsQuery = useQuery({
    queryKey: ['core-departments-dropdown-logs'],
    queryFn: fetchDepartmentsDropdown
  });

  const logsQuery = useQuery({
    queryKey: [
      'printer-ink-logs',
      page,
      limit,
      debouncedSearch,
      deptFilter,
      actionFilter,
      startDate,
      endDate
    ],
    queryFn: () =>
      fetchServiceLogsPaged({
        page,
        limit,
        search: debouncedSearch.trim() || undefined,
        deptId: deptFilter && deptFilter !== 'all' ? Number(deptFilter) : undefined,
        actionType: actionFilter && actionFilter !== 'all' ? String(actionFilter) : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        includeCanceled: true
      })
  });

  const refreshAll = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['printer-ink-logs'] });
    void queryClient.invalidateQueries({ queryKey: ['printer-ink-printers'] });
    void queryClient.invalidateQueries({ queryKey: ['printer-ink-supplies'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) => cancelServiceLogApi(id, reason),
    onSuccess: (canceled) => {
      showToast({
        title: `Đã hủy nhật ký dịch vụ #${canceled.id}`,
        description: 'Tồn kho vật tư đã được hoàn lại và bộ đếm máy in đã được tính lại.',
        variant: 'success'
      });
      setCancelTarget(null);
      refreshAll();
    },
    onError: (err) => {
      showToast({
        title: 'Không thể hủy nhật ký dịch vụ',
        description: err instanceof ApiClientError ? err.message : undefined,
        variant: 'error'
      });
    }
  });

  const deptOptions = useMemo<SearchableSelectOption[]>(
    () => [
      { value: 'all', label: 'Tất cả Khoa / Phòng' },
      ...(deptsQuery.data || []).map((d) => ({ value: d.id, label: `${d.code} — ${d.name}` }))
    ],
    [deptsQuery.data]
  );

  const columns: DataTableColumn<PrinterServiceLogRow>[] = [
    {
      key: 'id',
      header: 'Lượt',
      width: '72px',
      minWidth: '72px',
      align: 'center',
      sticky: 'left',
      render: (row) => (
        <span className="font-mono text-xs font-bold text-[#00548F]">#{row.id}</span>
      )
    },
    {
      key: 'serviceDate',
      header: 'Ngày thực hiện',
      width: '115px',
      minWidth: '115px',
      align: 'center',
      render: (row) => (
        <span className="whitespace-nowrap tabular-nums text-xs font-semibold text-[#0F172A]">
          {formatDateVi(row.serviceDate)}
        </span>
      )
    },
    {
      key: 'device',
      header: 'Máy in & Khoa/Phòng',
      minWidth: '195px',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-[#0F172A]">
            <span className="font-mono text-[#00548F]">{row.deviceCode}</span> · {row.deviceName}
          </p>
          <p className="text-[11px] text-[#64748B]">{row.deptName || '—'}</p>
        </div>
      )
    },
    {
      key: 'actionType',
      header: 'Loại thao tác',
      width: '150px',
      minWidth: '150px',
      render: (row) => (
        <span className="inline-flex whitespace-nowrap rounded-full bg-[#E0F2FE] px-2.5 py-0.5 text-[11px] font-bold text-[#075985]">
          {ACTION_TYPE_LABELS[row.actionType] || row.actionType}
        </span>
      )
    },
    {
      key: 'pageCounter',
      header: 'Trang in',
      width: '95px',
      minWidth: '95px',
      align: 'right',
      render: (row) => (
        <span className="tabular-nums text-xs text-[#334155]">
          {row.pageCounter !== null ? formatNumberVi(row.pageCounter) : '—'}
        </span>
      )
    },
    {
      key: 'items',
      header: 'Vật tư tiêu hao',
      minWidth: '195px',
      render: (row) => (
        <span className="line-clamp-2 text-xs text-[#334155]">{row.itemsSummary || '—'}</span>
      )
    },
    {
      key: 'status',
      header: 'Trạng thái / Ghi chú',
      minWidth: '170px',
      render: (row) =>
        row.isCanceled ? (
          <div className="text-xs">
            <span className="inline-flex rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-bold text-[#991B1B]">
              Đã hủy mềm
            </span>
            <p className="mt-0.5 line-clamp-2 text-[11px] text-[#991B1B]">
              Lý do: {row.cancelReason}
            </p>
          </div>
        ) : (
          <div className="text-xs">
            <span className="inline-flex rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#166534]">
              Hiệu lực
            </span>
            {row.note && (
              <p className="mt-0.5 line-clamp-1 text-[11px] text-[#475569]">{row.note}</p>
            )}
          </div>
        )
    },
    ...(canEdit
      ? [
          {
            key: 'actions',
            header: 'Tác vụ',
            width: '115px',
            minWidth: '115px',
            align: 'center' as const,
            sticky: 'right' as const,
            render: (row: PrinterServiceLogRow) =>
              !row.isCanceled ? (
                <button
                  type="button"
                  title="Hủy mềm nhật ký & hoàn kho tự động"
                  onClick={() => setCancelTarget(row)}
                  className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2.5 text-[11px] font-semibold text-[#DC2626] hover:bg-[#FEE2E2]"
                >
                  <Ban className="h-3 w-3 shrink-0" />
                  <span>Hủy mềm</span>
                </button>
              ) : (
                <span className="text-[11px] text-[#94A3B8]">Đã hoàn kho</span>
              )
          }
        ]
      : [])
  ];

  const items = logsQuery.data?.items || [];
  const pagination = logsQuery.data?.pagination || { page, limit, totalItems: 0, totalPages: 0 };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#475569]">
          Lịch sử bơm mực, thay Drum, thay hộp mực và bảo trì máy in (hủy mềm tự động hoàn kho &amp;
          tính lại bộ đếm).
        </p>
        <RequireRole allowedRoles={['admin', 'technician']}>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white hover:bg-[#09704A]"
          >
            <Plus className="h-4 w-4" />
            <span>Ghi nhận Bơm mực / Dịch vụ</span>
          </button>
        </RequireRole>
      </div>

      <FilterCard
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        onDebouncedSearchChange={(val) => {
          setDebouncedSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm máy in, khoa, vật tư, người đề nghị..."
        columns={3}
        onReset={() => {
          setSearchInput('');
          setDebouncedSearch('');
          setDeptFilter('all');
          setActionFilter('all');
          setStartDate('');
          setEndDate('');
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
          label="Loại thao tác"
          options={ACTION_FILTER_OPTIONS}
          value={actionFilter}
          clearable={false}
          onChange={(val) => {
            setActionFilter(val ?? 'all');
            setPage(1);
          }}
        />
        <DateInput
          label="Từ ngày"
          value={startDate}
          onChange={(val) => {
            setStartDate(val);
            setPage(1);
          }}
        />
        <DateInput
          label="Đến ngày"
          value={endDate}
          onChange={(val) => {
            setEndDate(val);
            setPage(1);
          }}
        />
      </FilterCard>

      <DataTable
        columns={columns}
        data={items}
        rowKey={(row) => row.id}
        isLoading={logsQuery.isLoading}
        emptyTitle="Chưa có nhật ký dịch vụ máy in nào"
        emptyDescription="Bấm 'Bơm mực' trên Danh sách Máy in hoặc 'Ghi nhận Bơm mực / Dịch vụ' để thêm lượt đầu tiên."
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

      <QuickServiceModal
        isOpen={createOpen}
        presetPrinter={null}
        onClose={() => setCreateOpen(false)}
        onCreated={refreshAll}
      />

      <ConfirmDialog
        isOpen={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={(reason) => {
          if (cancelTarget && reason) {
            cancelMutation.mutate({ id: cancelTarget.id, reason });
          }
        }}
        title={`Hủy mềm nhật ký máy in #${cancelTarget?.id ?? ''}?`}
        description={
          cancelTarget
            ? `Hệ thống sẽ đánh dấu hủy nhật ký "${ACTION_TYPE_LABELS[cancelTarget.actionType]}" cho máy in ${cancelTarget.deviceCode}, hoàn trả lại vật tư vào kho sổ cái và tính lại bộ đếm Drum/Hộp mực.`
            : ''
        }
        confirmLabel="Xác nhận hủy & hoàn kho"
        variant="danger"
        requireReason
        reasonLabel="Lý do hủy nhật ký (*)"
        reasonPlaceholder="Ví dụ: Ghi nhận nhầm máy in hoặc sai vật tư..."
        isPending={cancelMutation.isPending}
      />
    </div>
  );
}

export default ServiceLogsTab;
