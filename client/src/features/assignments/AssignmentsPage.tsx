/**
 * client/src/features/assignments/AssignmentsPage.tsx
 * Device Assignments, 1-Step Atomic Transfer & Handover/Revoke PDF Management Page (`/assignments`).
 * Reference: docs/API-CONTRACTS.md Section 3.4 & docs/UI-DESIGN.md Section 4.4.
 */

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Edit3,
  FileText,
  Plus,
  RotateCcw,
  Trash2
} from 'lucide-react';
import {
  ConfirmDialog,
  DataTable,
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
import { formatDateVi } from '../../shared/formatters';
import {
  deleteAssignmentApi,
  fetchAssignmentsPaged,
  fetchDepartmentsDropdown,
  getAssignmentPdfUrl,
  type AssignmentRow
} from './api';
import { AssignmentModal } from './components/AssignmentModal';
import { TransferModal } from './components/TransferModal';
import { RevokeModal } from './components/RevokeModal';

const STATUS_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'active', label: 'Đang bàn giao (Hiệu lực)' },
  { value: 'revoked', label: 'Đã thu hồi / Luân chuyển' },
  { value: 'all', label: 'Tất cả lịch sử bàn giao' }
];

export function AssignmentsPage(): React.ReactElement {
  const { activeRole } = useAuth();
  const canEdit = activeRole === 'admin' || activeRole === 'technician';
  const isAdmin = activeRole === 'admin';
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  // Filter & pagination state
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [deviceKeywordInput, setDeviceKeywordInput] = useState<string>('');
  const [debouncedDeviceKeyword, setDebouncedDeviceKeyword] = useState<string>('');
  const [deptFilter, setDeptFilter] = useState<string | number | null>('all');
  const [statusFilter, setStatusFilter] = useState<string | number | null>('active');

  // Modals & quick PDF banner state
  const [assignmentModal, setAssignmentModal] = useState<{
    isOpen: boolean;
    target: AssignmentRow | null;
  }>({ isOpen: false, target: null });
  const [transferTarget, setTransferTarget] = useState<AssignmentRow | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<AssignmentRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AssignmentRow | null>(null);
  const [recentPdfBanner, setRecentPdfBanner] = useState<{
    assignmentId: number;
    kind: 'handover' | 'revoke';
    label: string;
  } | null>(null);

  const departmentsQuery = useQuery({
    queryKey: ['core-departments-dropdown-filter'],
    queryFn: () => fetchDepartmentsDropdown()
  });

  const assignmentsQuery = useQuery({
    queryKey: [
      'itam-assignments',
      page,
      limit,
      debouncedDeviceKeyword,
      deptFilter,
      statusFilter
    ],
    queryFn: () =>
      fetchAssignmentsPaged({
        page,
        limit,
        status: statusFilter ? String(statusFilter) : 'active',
        deviceName: debouncedDeviceKeyword.trim() || undefined,
        deptId: deptFilter && deptFilter !== 'all' ? Number(deptFilter) : undefined
      })
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteAssignmentApi(id),
    onSuccess: () => {
      showToast({
        title: 'Đã xóa bản ghi bàn giao',
        variant: 'success'
      });
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['itam-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['itam-devices'] });
    },
    onError: (err) => {
      showToast({
        title: 'Không thể xóa bản ghi bàn giao',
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

  const handleOpenPdf = (assignmentId: number, kind: 'handover' | 'revoke'): void => {
    const url = getAssignmentPdfUrl(assignmentId, kind);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleResetFilters = (): void => {
    setDeviceKeywordInput('');
    setDebouncedDeviceKeyword('');
    setDeptFilter('all');
    setStatusFilter('active');
    setPage(1);
  };

  const refreshAfterMutation = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['itam-assignments'] });
    void queryClient.invalidateQueries({ queryKey: ['itam-devices'] });
    void queryClient.invalidateQueries({ queryKey: ['itam-dashboard-summary'] });
  };

  const columns: DataTableColumn<AssignmentRow>[] = [
    {
      key: 'stt',
      header: 'STT',
      width: '56px',
      align: 'center',
      sticky: 'left',
      render: (_row, idx) => (
        <span className="tabular-nums text-xs text-[#64748B]">
          {(page - 1) * limit + idx + 1}
        </span>
      )
    },
    {
      key: 'deviceCode',
      header: 'Mã Thiết bị',
      width: '125px',
      minWidth: '125px',
      sticky: 'left',
      render: (row) => (
        <span className="whitespace-nowrap font-mono text-xs font-bold text-[#00548F]">
          {row.deviceCode || '—'}
        </span>
      )
    },
    {
      key: 'deviceName',
      header: 'Tên Thiết bị & Loại',
      minWidth: '185px',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-[#0F172A]">{row.deviceName || '—'}</p>
          <p className="text-[11px] text-[#64748B]">{row.deviceType || 'Chưa phân loại'}</p>
        </div>
      )
    },
    {
      key: 'deptName',
      header: 'Khoa / Phòng',
      minWidth: '170px',
      render: (row) => (
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#0F172A]">{row.deptName || '—'}</p>
          {row.deptCode && <p className="font-mono text-[11px] text-[#64748B]">{row.deptCode}</p>}
        </div>
      )
    },
    {
      key: 'startDate',
      header: 'Ngày bàn giao',
      width: '110px',
      minWidth: '110px',
      align: 'center',
      render: (row) => (
        <span className="whitespace-nowrap tabular-nums text-xs font-medium text-[#0F172A]">
          {formatDateVi(row.startDate)}
        </span>
      )
    },
    {
      key: 'endDate',
      header: 'Ngày thu hồi',
      width: '105px',
      minWidth: '105px',
      align: 'center',
      render: (row) => (
        <span className="whitespace-nowrap tabular-nums text-xs text-[#475569]">
          {row.endDate ? formatDateVi(row.endDate) : '—'}
        </span>
      )
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '135px',
      minWidth: '135px',
      align: 'center',
      render: (row) =>
        row.isActive ? (
          row.isUnderRepair ? (
            <StatusBadge group="usage" status="under_repair" label="Đang sửa chữa" />
          ) : (
            <StatusBadge group="usage" status="in_use" label="Đang bàn giao" />
          )
        ) : (
          <StatusBadge group="usage" status="in_stock" label="Đã thu hồi" />
        )
    },
    {
      key: 'note',
      header: 'Ghi chú',
      minWidth: '150px',
      render: (row) => (
        <span className="line-clamp-2 text-xs text-[#475569]">{row.note || '—'}</span>
      )
    },
    {
      key: 'actions',
      header: 'Tác vụ & Biên bản PDF',
      width: canEdit ? '235px' : '185px',
      minWidth: canEdit ? '235px' : '185px',
      align: 'center',
      sticky: 'right',
      render: (row) => (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <button
            type="button"
            title="Xuất PDF Biên bản Bàn giao"
            onClick={() => handleOpenPdf(row.id, 'handover')}
            className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#BAE6FD] bg-[#F0F9FF] px-2 text-[11px] font-semibold text-[#005A9C] hover:bg-[#E0F2FE]"
          >
            <FileText className="h-3 w-3 shrink-0" />
            <span>BB Giao</span>
          </button>

          <button
            type="button"
            title="Xuất PDF Biên bản Thu hồi"
            onClick={() => handleOpenPdf(row.id, 'revoke')}
            className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#CBD5E1] bg-white px-2 text-[11px] font-semibold text-[#475569] hover:bg-[#F1F5F9]"
          >
            <FileText className="h-3 w-3 shrink-0" />
            <span>BB Thu hồi</span>
          </button>

          {canEdit && row.isActive && (
            <button
              type="button"
              title="Luân chuyển 1 bước sang Khoa/Phòng khác"
              onClick={() => setTransferTarget(row)}
              className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-[#005A9C] px-2 text-[11px] font-semibold text-white hover:bg-[#004475]"
            >
              <ArrowLeftRight className="h-3 w-3 shrink-0" />
              <span>Chuyển</span>
            </button>
          )}

          {canEdit && (
            <button
              type="button"
              title="Sửa thông tin bàn giao"
              onClick={() => setAssignmentModal({ isOpen: true, target: row })}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#475569] hover:border-[#005A9C] hover:text-[#005A9C]"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          )}

          {canEdit && row.isActive && (
            <button
              type="button"
              title="Thu hồi thiết bị về kho CNTT"
              onClick={() => setRevokeTarget(row)}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] hover:bg-[#FEF3C7]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              title="Xóa bản ghi nhập sai (Chỉ Admin)"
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

  const items = assignmentsQuery.data?.items || [];
  const pagination = assignmentsQuery.data?.pagination || {
    page,
    limit,
    totalItems: 0,
    totalPages: 0
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Bàn giao, Luân chuyển 1 Bước & Biên bản PDF"
        subtitle="Theo dõi lịch sử giao nhận thiết bị tại các Khoa/Phòng, luân chuyển nguyên tử và xuất Biên bản Bàn giao / Thu hồi PDF"
        actions={
          <RequireRole allowedRoles={['admin', 'technician']}>
            <button
              type="button"
              onClick={() => setAssignmentModal({ isOpen: true, target: null })}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white shadow-xs hover:bg-[#09704A]"
            >
              <Plus className="h-4 w-4" />
              <span>Bàn giao thiết bị</span>
            </button>
          </RequireRole>
        }
      />

      {recentPdfBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-xs text-[#166534]">
          <span>
            <strong>Hoàn tất:</strong> {recentPdfBanner.label}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleOpenPdf(recentPdfBanner.assignmentId, recentPdfBanner.kind)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#005A9C] px-3 text-xs font-semibold text-white hover:bg-[#004475]"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>
                {recentPdfBanner.kind === 'handover'
                  ? 'Mở Biên bản Bàn giao PDF'
                  : 'Mở Biên bản Thu hồi PDF'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setRecentPdfBanner(null)}
              className="rounded px-2 py-1 text-xs font-semibold text-[#166534] hover:bg-[#DCFCE7]"
            >
              Ẩn
            </button>
          </div>
        </div>
      )}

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
          setPage(1);
        }}
      >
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
          label="Trạng thái bàn giao"
          options={STATUS_OPTIONS}
          value={statusFilter}
          clearable={false}
          onChange={(val) => {
            setStatusFilter(val ?? 'active');
            setPage(1);
          }}
        />
      </FilterCard>

      <DataTable
        columns={columns}
        data={items}
        rowKey={(row) => row.id}
        isLoading={assignmentsQuery.isLoading}
        emptyTitle="Không tìm thấy bản ghi bàn giao nào phù hợp"
        emptyDescription="Thử thay đổi bộ lọc Khoa/Phòng, Trạng thái hoặc bấm 'Bàn giao thiết bị' để tạo lượt mới."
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

      {/* Create / Edit Assignment Modal */}
      <AssignmentModal
        isOpen={assignmentModal.isOpen}
        target={assignmentModal.target}
        onClose={() => setAssignmentModal({ isOpen: false, target: null })}
        onSaved={(saved, isEdit) => {
          refreshAfterMutation();
          if (!isEdit) {
            setRecentPdfBanner({
              assignmentId: saved.id,
              kind: 'handover',
              label: `Đã bàn giao thiết bị ${saved.deviceCode || ''} cho ${saved.deptName || ''}.`
            });
          }
        }}
      />

      {/* 1-Step Atomic Transfer Modal */}
      <TransferModal
        target={transferTarget}
        onClose={() => setTransferTarget(null)}
        onTransferred={(res) => {
          refreshAfterMutation();
          setRecentPdfBanner({
            assignmentId: res.newAssignmentId,
            kind: 'handover',
            label: `Đã luân chuyển thiết bị ${res.deviceCode || ''} sang ${res.deptName || ''} (phiếu mới #${res.newAssignmentId}).`
          });
        }}
      />

      {/* Revoke Modal */}
      <RevokeModal
        target={revokeTarget}
        onClose={() => setRevokeTarget(null)}
        onRevoked={(revoked) => {
          refreshAfterMutation();
          setRecentPdfBanner({
            assignmentId: revoked.id,
            kind: 'revoke',
            label: `Đã thu hồi thiết bị ${revoked.deviceCode || ''} từ ${revoked.deptName || ''} về kho CNTT.`
          });
        }}
      />

      {/* Admin Delete Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget.id);
          }
        }}
        title="Xóa bản ghi bàn giao nhập sai?"
        description={
          deleteTarget
            ? `Bạn sắp xóa vĩnh viễn bản ghi bàn giao #${deleteTarget.id} (${deleteTarget.deviceCode || ''} — ${deleteTarget.deptName || ''}). Nếu muốn thu hồi thiết bị về kho mà vẫn giữ lịch sử, hãy dùng nút 'Thu hồi'.`
            : ''
        }
        confirmLabel="Xóa vĩnh viễn"
        variant="danger"
        isPending={deleteMutation.isPending}
      />
    </div>
  );
}

export default AssignmentsPage;
