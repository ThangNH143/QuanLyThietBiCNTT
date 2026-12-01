/**
 * client/src/features/printer-ink/ReceiptsTab.tsx
 * Tab 4 of `/printer-ink`: Ink Stock Receipts (by unique `receiptCode`, `Idempotency-Key`)
 * & Admin-ONLY Soft-Cancel (`PATCH /receipts/:id/cancel` hidden for Technician/Viewer).
 */

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Eye, Plus } from 'lucide-react';
import {
  ConfirmDialog,
  DataTable,
  DateInput,
  FilterCard,
  RequireRole,
  useToast,
  type DataTableColumn
} from '../../design-system';
import { ApiClientError } from '../../shared/apiClient';
import { useAuth } from '../../shared/authContext';
import { formatDateVi } from '../../shared/formatters';
import { cancelReceiptApi, fetchReceiptsPaged, type StockReceiptRow } from './api';
import { ReceiptModal } from './components/ReceiptModal';

export function ReceiptsTab(): React.ReactElement {
  const { activeRole } = useAuth();
  const isAdmin = activeRole === 'admin';
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const [receiptModal, setReceiptModal] = useState<{
    isOpen: boolean;
    viewId: number | null;
  }>({ isOpen: false, viewId: null });
  const [cancelTarget, setCancelTarget] = useState<StockReceiptRow | null>(null);

  const receiptsQuery = useQuery({
    queryKey: ['printer-ink-receipts', page, limit, debouncedSearch, startDate, endDate],
    queryFn: () =>
      fetchReceiptsPaged({
        page,
        limit,
        search: debouncedSearch.trim() || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        includeCanceled: true
      })
  });

  const refreshAll = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['printer-ink-receipts'] });
    void queryClient.invalidateQueries({ queryKey: ['printer-ink-supplies'] });
    void queryClient.invalidateQueries({ queryKey: ['printer-ink-printers'] });
  };

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) => cancelReceiptApi(id, reason),
    onSuccess: (canceled) => {
      showToast({
        title: `Đã hủy phiếu nhập kho ${canceled.receiptCode}`,
        description: 'Tồn kho vật tư đã được hoàn trừ tương ứng qua sổ cái.',
        variant: 'success'
      });
      setCancelTarget(null);
      refreshAll();
    },
    onError: (err) => {
      showToast({
        title: 'Không thể hủy phiếu nhập kho',
        description: err instanceof ApiClientError ? err.message : undefined,
        variant: 'error'
      });
    }
  });

  const columns: DataTableColumn<StockReceiptRow>[] = [
    {
      key: 'receiptCode',
      header: 'Mã phiếu nhập',
      width: '145px',
      minWidth: '145px',
      sticky: 'left',
      render: (row) => (
        <span className="whitespace-nowrap font-mono text-xs font-bold text-[#00548F]">
          {row.receiptCode}
        </span>
      )
    },
    {
      key: 'receiptDate',
      header: 'Ngày nhập',
      width: '110px',
      minWidth: '110px',
      align: 'center',
      render: (row) => (
        <span className="whitespace-nowrap tabular-nums text-xs font-semibold text-[#0F172A]">
          {formatDateVi(row.receiptDate)}
        </span>
      )
    },
    {
      key: 'supplier',
      header: 'Nguồn nhập / Nhà cung cấp',
      minWidth: '175px',
      render: (row) => (
        <span className="text-xs text-[#0F172A]">{row.supplierOrSource || '—'}</span>
      )
    },
    {
      key: 'items',
      header: 'Vật tư nhập kho',
      minWidth: '230px',
      render: (row) => (
        <div className="text-xs">
          <span className="inline-flex rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#166534] tabular-nums">
            +{row.totalQuantity ?? 0} ({row.itemsCount ?? 0} loại)
          </span>
          <p className="mt-0.5 line-clamp-2 text-[11px] text-[#334155]">{row.itemsSummary || '—'}</p>
        </div>
      )
    },
    {
      key: 'creator',
      header: 'Người lập',
      width: '120px',
      minWidth: '120px',
      render: (row) => (
        <span className="font-mono text-xs text-[#475569]">{row.createdByUsername || '—'}</span>
      )
    },
    {
      key: 'status',
      header: 'Trạng thái',
      minWidth: '165px',
      render: (row) =>
        row.isCanceled ? (
          <div className="text-xs">
            <span className="inline-flex rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-bold text-[#991B1B]">
              Đã hủy (Admin)
            </span>
            <p className="mt-0.5 line-clamp-2 text-[11px] text-[#991B1B]">
              Lý do: {row.cancelReason}
            </p>
          </div>
        ) : (
          <span className="inline-flex rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#166534]">
            Hiệu lực
          </span>
        )
    },
    {
      key: 'actions',
      header: 'Tác vụ',
      width: isAdmin ? '180px' : '105px',
      minWidth: isAdmin ? '180px' : '105px',
      align: 'center',
      sticky: 'right',
      render: (row) => (
        <div className="flex items-center justify-center gap-1.5">
          <button
            type="button"
            title="Xem chi tiết chứng từ phiếu nhập"
            onClick={() => setReceiptModal({ isOpen: true, viewId: row.id })}
            className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#BAE6FD] bg-[#F0F9FF] px-2 text-[11px] font-semibold text-[#005A9C] hover:bg-[#E0F2FE]"
          >
            <Eye className="h-3 w-3 shrink-0" />
            <span>Chi tiết</span>
          </button>

          {isAdmin && !row.isCanceled && (
            <button
              type="button"
              title="Hủy mềm phiếu nhập kho (Chỉ Admin)"
              onClick={() => setCancelTarget(row)}
              className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2 text-[11px] font-semibold text-[#DC2626] hover:bg-[#FEE2E2]"
            >
              <Ban className="h-3 w-3 shrink-0" />
              <span>Hủy phiếu</span>
            </button>
          )}
        </div>
      )
    }
  ];

  const items = receiptsQuery.data?.items || [];
  const pagination = receiptsQuery.data?.pagination || {
    page,
    limit,
    totalItems: 0,
    totalPages: 0
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#475569]">
          Quản lý chứng từ nhập kho vật tư mực theo <strong>Mã phiếu nhập duy nhất</strong> (chỉ{' '}
          <strong>Admin</strong> có quyền hủy phiếu nhập đã ghi sổ).
        </p>
        <RequireRole allowedRoles={['admin', 'technician']}>
          <button
            type="button"
            onClick={() => setReceiptModal({ isOpen: true, viewId: null })}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white hover:bg-[#09704A]"
          >
            <Plus className="h-4 w-4" />
            <span>Lập phiếu nhập kho</span>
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
        searchPlaceholder="Tìm theo Mã phiếu nhập, nguồn nhập, tên vật tư..."
        columns={3}
        onReset={() => {
          setSearchInput('');
          setDebouncedSearch('');
          setStartDate('');
          setEndDate('');
          setPage(1);
        }}
        onApply={() => {
          setDebouncedSearch(searchInput);
          setPage(1);
        }}
      >
        <DateInput
          label="Từ ngày nhập"
          value={startDate}
          onChange={(val) => {
            setStartDate(val);
            setPage(1);
          }}
        />
        <DateInput
          label="Đến ngày nhập"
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
        isLoading={receiptsQuery.isLoading}
        emptyTitle="Chưa có phiếu nhập kho vật tư mực nào"
        emptyDescription="Bấm 'Lập phiếu nhập kho' để ghi nhận lô mực mới nhập vào kho Phòng CNTT."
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

      <ReceiptModal
        isOpen={receiptModal.isOpen}
        viewReceiptId={receiptModal.viewId}
        onClose={() => setReceiptModal({ isOpen: false, viewId: null })}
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
        title={`Hủy phiếu nhập kho ${cancelTarget?.receiptCode ?? ''}?`}
        description={
          cancelTarget
            ? `Thao tác này chỉ dành cho Quản trị viên (Admin). Hệ thống sẽ đánh dấu hủy phiếu "${cancelTarget.receiptCode}" và tự động trừ ngược ${cancelTarget.totalQuantity ?? 0} đơn vị trong sổ cái tồn kho.`
            : ''
        }
        confirmLabel="Xác nhận hủy phiếu nhập"
        variant="danger"
        requireReason
        reasonLabel="Lý do hủy phiếu nhập (*)"
        reasonPlaceholder="Ví dụ: Nhập nhầm số lượng hoặc chứng từ kế toán điều chỉnh..."
        isPending={cancelMutation.isPending}
      />
    </div>
  );
}

export default ReceiptsTab;
