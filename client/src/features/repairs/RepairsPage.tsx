/**
 * client/src/features/repairs/RepairsPage.tsx
 * Multi-Hardware Repairs, 1-Click Detach Damaged Units & 2-Template PDF Page (`/repairs`).
 * Reference: docs/API-CONTRACTS.md Section 3.5 & docs/UI-DESIGN.md Section 4.4.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Edit3, FileText, Plus, Trash2 } from 'lucide-react';
import {
  ConfirmDialog,
  DataTable,
  DateInput,
  FilterCard,
  PageHeader,
  RequireRole,
  SearchableSelect,
  StatusBadge,
  useToast,
  type DataTableColumn,
  type SearchableSelectOption
} from '../../design-system';
import { ApiClientError } from '../../shared/apiClient';
import { useAuth } from '../../shared/authContext';
import { formatCurrencyVnd, formatDateVi } from '../../shared/formatters';
import {
  deleteRepairApi,
  fetchDepartmentsDropdown,
  fetchRepairsPaged,
  getRepairPdfUrl,
  type RepairRow
} from './api';
import { RepairModal } from './components/RepairModal';
import { ReportDetailModal } from './components/ReportDetailModal';

const REPAIR_STATUS_FILTER_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'opened', label: 'Mới tiếp nhận' },
  { value: 'in-progress', label: 'Đang sửa chữa' },
  { value: 'completed', label: 'Hoàn tất' },
  { value: 'canceled', label: 'Đã hủy' }
];

export function RepairsPage(): React.ReactElement {
  const { activeRole } = useAuth();
  const canEdit = activeRole === 'admin' || activeRole === 'technician';
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  // Filter & pagination state
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [deviceKeywordInput, setDeviceKeywordInput] = useState<string>('');
  const [debouncedDeviceKeyword, setDebouncedDeviceKeyword] = useState<string>('');
  const [hardwareKeywordInput, setHardwareKeywordInput] = useState<string>('');
  const [debouncedHardwareKeyword, setDebouncedHardwareKeyword] = useState<string>('');
  const [deptFilter, setDeptFilter] = useState<string | number | null>('all');
  const [statusFilter, setStatusFilter] = useState<string | number | null>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  // 300ms debounce for hardware/serial keyword filter (PROJECT-RULES.md 5.4)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedHardwareKeyword(hardwareKeywordInput);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [hardwareKeywordInput]);

  // Modal state
  const [repairModal, setRepairModal] = useState<{
    isOpen: boolean;
    editId: number | null;
  }>({ isOpen: false, editId: null });
  const [reportDetailTarget, setReportDetailTarget] = useState<RepairRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RepairRow | null>(null);

  const departmentsQuery = useQuery({
    queryKey: ['core-departments-dropdown-repairs'],
    queryFn: fetchDepartmentsDropdown
  });

  const repairsQuery = useQuery({
    queryKey: [
      'itam-repairs',
      page,
      limit,
      debouncedDeviceKeyword,
      debouncedHardwareKeyword,
      deptFilter,
      statusFilter,
      startDate,
      endDate
    ],
    queryFn: () =>
      fetchRepairsPaged({
        page,
        limit,
        deviceKeyword: debouncedDeviceKeyword.trim() || undefined,
        hardwareKeyword: debouncedHardwareKeyword.trim() || undefined,
        deptId: deptFilter && deptFilter !== 'all' ? Number(deptFilter) : undefined,
        status: statusFilter ? String(statusFilter) : 'all',
        startDate: startDate || undefined,
        endDate: endDate || undefined
      })
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteRepairApi(id),
    onSuccess: () => {
      showToast({ title: 'Đã xóa phiếu sửa chữa', variant: 'success' });
      setDeleteTarget(null);
      refreshAll();
    },
    onError: (err) => {
      showToast({
        title: 'Không thể xóa phiếu sửa chữa',
        description: err instanceof ApiClientError ? err.message : undefined,
        variant: 'error'
      });
    }
  });

  const deptFilterOptions = useMemo<SearchableSelectOption[]>(
    () => [
      { value: 'all', label: 'Tất cả Khoa / Phòng' },
      ...(departmentsQuery.data || []).map((d) => ({
        value: d.id,
        label: `${d.code} — ${d.name}`
      }))
    ],
    [departmentsQuery.data]
  );

  const refreshAll = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['itam-repairs'] });
    void queryClient.invalidateQueries({ queryKey: ['itam-devices'] });
    void queryClient.invalidateQueries({ queryKey: ['itam-dashboard-summary'] });
  };

  const handleResetFilters = (): void => {
    setDeviceKeywordInput('');
    setDebouncedDeviceKeyword('');
    setHardwareKeywordInput('');
    setDebouncedHardwareKeyword('');
    setDeptFilter('all');
    setStatusFilter('all');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  const handleOpenPdf = (repairId: number, kind: 'request' | 'inspection'): void => {
    window.open(getRepairPdfUrl(repairId, kind), '_blank', 'noopener,noreferrer');
  };

  const columns: DataTableColumn<RepairRow>[] = [
    {
      key: 'id',
      header: 'Phiếu',
      width: '74px',
      align: 'center',
      sticky: 'left',
      render: (row) => (
        <span className="font-mono text-xs font-bold text-[#00548F]">#{row.id}</span>
      )
    },
    {
      key: 'device',
      header: 'Thiết bị & Khoa/Phòng',
      minWidth: '220px',
      sticky: 'left',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-[#0F172A]">
            <span className="font-mono text-[#00548F]">{row.deviceCode}</span> · {row.deviceName}
          </p>
          <p className="text-[11px] text-[#64748B]">
            {row.deviceType || '—'} · {row.deptName || 'Trong kho CNTT'}
          </p>
        </div>
      )
    },
    {
      key: 'hardware',
      header: 'Linh kiện hư hỏng',
      minWidth: '220px',
      render: (row) => (
        <div className="space-y-0.5">
          {row.hardwareUnitsCount > 0 && (
            <span className="inline-flex rounded-full bg-[#E0F2FE] px-2 py-0.5 text-[10px] font-bold text-[#075985]">
              {row.hardwareUnitsCount} linh kiện
            </span>
          )}
          <p className="line-clamp-2 text-xs text-[#334155]">{row.hardwareSummary}</p>
        </div>
      )
    },
    {
      key: 'brokenDate',
      header: 'Người gửi / Ngày hỏng',
      width: '150px',
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold tabular-nums text-[#0F172A]">{formatDateVi(row.brokenDate)}</p>
          <p className="truncate text-[11px] text-[#64748B]">{row.userCreateName || '—'}</p>
        </div>
      )
    },
    {
      key: 'repairDate',
      header: 'KTV xử lý / Ngày xong',
      width: '140px',
      minWidth: '140px',
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-[#0F172A]">{row.userResolveName || 'Chưa phân công'}</p>
          <p className="tabular-nums text-[11px] text-[#64748B]">
            {row.repairDate ? formatDateVi(row.repairDate) : '—'}
          </p>
        </div>
      )
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '130px',
      minWidth: '130px',
      align: 'center',
      render: (row) => <StatusBadge group="repair" status={row.status} />
    },
    {
      key: 'cost',
      header: 'Chi phí / Ghi chú',
      minWidth: '150px',
      render: (row) => (
        <div className="text-xs">
          {row.estimatedCost !== null && (
            <p className="font-bold tabular-nums text-[#0B8A5C]">
              {formatCurrencyVnd(row.estimatedCost)}
            </p>
          )}
          <p className="line-clamp-2 text-[11px] text-[#475569]">{row.note || '—'}</p>
        </div>
      )
    },
    {
      key: 'actions',
      header: 'Biểu mẫu & Tác vụ',
      width: canEdit ? '255px' : '240px',
      minWidth: canEdit ? '255px' : '240px',
      align: 'center',
      sticky: 'right',
      render: (row) => (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <button
            type="button"
            title="Nhập / Xem thông tin biểu mẫu sửa chữa"
            onClick={() => setReportDetailTarget(row)}
            className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#BAE6FD] bg-[#F0F9FF] px-2 text-[11px] font-semibold text-[#005A9C] hover:bg-[#E0F2FE]"
          >
            <ClipboardList className="h-3 w-3 shrink-0" />
            <span>Biểu mẫu</span>
          </button>

          <button
            type="button"
            title="Xuất PDF Phiếu Đề nghị Sửa chữa"
            onClick={() => handleOpenPdf(row.id, 'request')}
            className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-[#005A9C] px-2 text-[11px] font-semibold text-white hover:bg-[#004475]"
          >
            <FileText className="h-3 w-3 shrink-0" />
            <span>Đề nghị</span>
          </button>

          <button
            type="button"
            title="Xuất PDF Biên bản Kiểm tra Thiết bị"
            onClick={() => handleOpenPdf(row.id, 'inspection')}
            className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#CBD5E1] bg-white px-2 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
          >
            <FileText className="h-3 w-3 shrink-0" />
            <span>Kiểm tra</span>
          </button>

          {canEdit && (
            <button
              type="button"
              title="Cập nhật phiếu sửa chữa"
              onClick={() => setRepairModal({ isOpen: true, editId: row.id })}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#475569] hover:border-[#005A9C] hover:text-[#005A9C]"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          )}

          {canEdit && row.status === 'opened' && (
            <button
              type="button"
              title="Xóa phiếu sửa chữa (chỉ khi Mới tiếp nhận)"
              onClick={() => setDeleteTarget(row)}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] hover:bg-[#FEE2E2]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )
    }
  ];

  const items = repairsQuery.data?.items || [];
  const pagination = repairsQuery.data?.pagination || {
    page,
    limit,
    totalItems: 0,
    totalPages: 0
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Quản lý Sửa chữa Nhiều Linh kiện & 2 Mẫu PDF"
        subtitle="Chọn tối đa 20 linh kiện kèm Bảo hành, 1-Click tháo & khóa linh kiện hỏng khi hoàn tất, tự điền người ký từ SystemSettings và xuất 2 biểu mẫu PDF"
        actions={
          <RequireRole allowedRoles={['admin', 'technician']}>
            <button
              type="button"
              onClick={() => setRepairModal({ isOpen: true, editId: null })}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white shadow-xs hover:bg-[#09704A]"
            >
              <Plus className="h-4 w-4" />
              <span>Tạo phiếu sửa chữa</span>
            </button>
          </RequireRole>
        }
      />

      <FilterCard
        searchValue={deviceKeywordInput}
        onSearchChange={setDeviceKeywordInput}
        onDebouncedSearchChange={(val) => {
          setDebouncedDeviceKeyword(val);
          setPage(1);
        }}
        searchPlaceholder="Nhập mã thiết bị, tên máy..."
        columns={3}
        onReset={handleResetFilters}
        onApply={() => {
          setDebouncedDeviceKeyword(deviceKeywordInput);
          setDebouncedHardwareKeyword(hardwareKeywordInput);
          setPage(1);
        }}
      >
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#475569]">
            Tìm linh kiện / Serial
          </label>
          <input
            type="text"
            value={hardwareKeywordInput}
            onChange={(e) => {
              setHardwareKeywordInput(e.target.value);
            }}
            placeholder="Mã linh kiện, Serial, tên..."
            className="bvlk-input w-full text-xs"
          />
        </div>

        <SearchableSelect
          label="Khoa / Phòng"
          options={deptFilterOptions}
          value={deptFilter}
          clearable={false}
          onChange={(val) => {
            setDeptFilter(val ?? 'all');
            setPage(1);
          }}
        />

        <SearchableSelect
          label="Trạng thái phiếu"
          options={REPAIR_STATUS_FILTER_OPTIONS}
          value={statusFilter}
          clearable={false}
          onChange={(val) => {
            setStatusFilter(val ?? 'all');
            setPage(1);
          }}
        />

        <DateInput
          label="Từ ngày hỏng"
          value={startDate}
          onChange={(val) => {
            setStartDate(val);
            setPage(1);
          }}
        />

        <DateInput
          label="Đến ngày hỏng"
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
        isLoading={repairsQuery.isLoading}
        emptyTitle="Chưa có phiếu sửa chữa nào phù hợp bộ lọc"
        emptyDescription="Bấm 'Tạo phiếu sửa chữa' để ghi nhận thiết bị/linh kiện hư hỏng hoặc điều chỉnh bộ lọc phía trên."
        pagination={{
          page: pagination.page,
          limit: pagination.limit,
          totalItems: pagination.totalItems,
          onPageChange: setPage,
          onLimitChange: (nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          }
        }}
      />

      {/* Create / Edit Repair Modal */}
      <RepairModal
        isOpen={repairModal.isOpen}
        editRepairId={repairModal.editId}
        onClose={() => setRepairModal({ isOpen: false, editId: null })}
        onSaved={() => {
          refreshAll();
        }}
      />

      {/* Repair Report Detail Modal (30 fields + SystemSettings defaults + 2 PDF links) */}
      <ReportDetailModal
        target={reportDetailTarget}
        onClose={() => setReportDetailTarget(null)}
      />

      {/* Delete Confirm Dialog (opened tickets only) */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget.id);
          }
        }}
        title="Xóa phiếu sửa chữa mới tiếp nhận?"
        description={
          deleteTarget
            ? `Bạn sắp xóa phiếu sửa chữa #${deleteTarget.id} của thiết bị ${deleteTarget.deviceCode || ''} (${deleteTarget.hardwareSummary}). Chỉ xóa được phiếu ở trạng thái 'Mới tiếp nhận'.`
            : ''
        }
        confirmLabel="Xóa phiếu"
        variant="danger"
        isPending={deleteMutation.isPending}
      />
    </div>
  );
}

export default RepairsPage;
