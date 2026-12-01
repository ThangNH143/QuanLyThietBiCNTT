/**
 * client/src/features/printer-ink/SuppliesTab.tsx
 * Tab 3 of `/printer-ink`: Ink & Printer Supplies Warehouse Catalog
 * with prominent RED highlighting for negative stock (`stockQuantity < 0`) and immutable Ledger Modal.
 */

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Edit3, PauseCircle, PlayCircle, Plus } from 'lucide-react';
import {
  DataTable,
  FilterCard,
  RequireRole,
  SearchableSelect,
  StatusBadge,
  useToast,
  type DataTableColumn,
  type SearchableSelectOption
} from '../../design-system';
import { ApiClientError } from '../../shared/apiClient';
import { useAuth } from '../../shared/authContext';
import {
  fetchSuppliesPaged,
  SUPPLY_TYPE_LABELS,
  toggleSupplyApi,
  type PrinterSupplyRow,
  type SupplyType
} from './api';
import { MovementsModal } from './components/MovementsModal';
import { SupplyModal } from './components/SupplyModal';

const SUPPLY_TYPE_FILTER_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả loại vật tư' },
  ...(Object.keys(SUPPLY_TYPE_LABELS) as SupplyType[]).map((k) => ({
    value: k,
    label: SUPPLY_TYPE_LABELS[k]
  }))
];

const STOCK_STATUS_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả tình trạng tồn kho' },
  { value: 'negative', label: 'Tồn âm (< 0) — Cần nhập bù' },
  { value: 'low', label: 'Sắp hết (≤ ngưỡng tối thiểu)' },
  { value: 'normal', label: 'Đủ tồn kho' }
];

export function SuppliesTab(): React.ReactElement {
  const { activeRole } = useAuth();
  const canEdit = activeRole === 'admin' || activeRole === 'technician';
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string | number | null>('all');
  const [stockFilter, setStockFilter] = useState<string | number | null>('all');

  const [supplyModal, setSupplyModal] = useState<{
    isOpen: boolean;
    target: PrinterSupplyRow | null;
  }>({ isOpen: false, target: null });
  const [ledgerTarget, setLedgerTarget] = useState<PrinterSupplyRow | null>(null);

  const suppliesQuery = useQuery({
    queryKey: ['printer-ink-supplies', page, limit, debouncedSearch, typeFilter, stockFilter],
    queryFn: () =>
      fetchSuppliesPaged({
        page,
        limit,
        search: debouncedSearch.trim() || undefined,
        supplyType: typeFilter && typeFilter !== 'all' ? String(typeFilter) : undefined,
        stockStatus: stockFilter && stockFilter !== 'all' ? String(stockFilter) : undefined
      })
  });

  const toggleMutation = useMutation({
    mutationFn: (id: number) => toggleSupplyApi(id),
    onSuccess: (updated) => {
      showToast({
        title: updated.isInactive ? 'Đã tạm ngưng vật tư' : 'Đã kích hoạt lại vật tư',
        description: `${updated.code} — ${updated.name}`,
        variant: 'success'
      });
      void queryClient.invalidateQueries({ queryKey: ['printer-ink-supplies'] });
    },
    onError: (err) => {
      showToast({
        title: 'Không thể cập nhật trạng thái vật tư',
        description: err instanceof ApiClientError ? err.message : undefined,
        variant: 'error'
      });
    }
  });

  const columns: DataTableColumn<PrinterSupplyRow>[] = [
    {
      key: 'code',
      header: 'Mã vật tư',
      width: '125px',
      minWidth: '125px',
      sticky: 'left',
      render: (row) => (
        <span className="whitespace-nowrap font-mono text-xs font-bold text-[#00548F]">
          {row.code}
        </span>
      )
    },
    {
      key: 'name',
      header: 'Tên vật tư & Dòng máy tương thích',
      minWidth: '240px',
      render: (row) => (
        <div className="min-w-0">
          <p className="font-semibold text-xs text-[#0F172A]">{row.name}</p>
          {row.compatibleModels && (
            <p className="truncate text-[11px] text-[#64748B]">{row.compatibleModels}</p>
          )}
        </div>
      )
    },
    {
      key: 'type',
      header: 'Loại',
      width: '130px',
      minWidth: '130px',
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-[#334155]">
          {SUPPLY_TYPE_LABELS[row.supplyType] || row.supplyType}
        </span>
      )
    },
    {
      key: 'stock',
      header: 'Tồn kho thực tế',
      width: '130px',
      minWidth: '130px',
      align: 'right',
      render: (row) => {
        const isNeg = row.stockQuantity < 0;
        const isLow = row.stockQuantity >= 0 && row.stockQuantity <= row.minStockThreshold;
        return (
          <div
            className={`inline-flex items-baseline gap-1 rounded-md px-2 py-0.5 tabular-nums ${
              isNeg
                ? 'border border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B]'
                : isLow
                  ? 'bg-[#FEF3C7] text-[#92400E]'
                  : 'text-[#0B8A5C]'
            }`}
          >
            <span className="text-sm font-extrabold">{row.stockQuantity}</span>
            <span className="text-[11px] font-semibold">{row.unit}</span>
          </div>
        );
      }
    },
    {
      key: 'threshold',
      header: 'Ngưỡng tối thiểu',
      width: '115px',
      minWidth: '115px',
      align: 'center',
      render: (row) => (
        <span className="tabular-nums text-xs text-[#475569]">
          {row.minStockThreshold} {row.unit}
        </span>
      )
    },
    {
      key: 'stockStatus',
      header: 'Cảnh báo tồn',
      width: '145px',
      minWidth: '145px',
      align: 'center',
      render: (row) => <StatusBadge group="ink" status={row.stockStatus} />
    },
    {
      key: 'actions',
      header: 'Sổ cái & Tác vụ',
      width: canEdit ? '185px' : '115px',
      minWidth: canEdit ? '185px' : '115px',
      align: 'center',
      sticky: 'right',
      render: (row) => (
        <div className="flex items-center justify-center gap-1.5">
          <button
            type="button"
            title="Xem sổ cái biến động tồn kho (PrinterStockMovements)"
            onClick={() => setLedgerTarget(row)}
            className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#BAE6FD] bg-[#F0F9FF] px-2 text-[11px] font-semibold text-[#005A9C] hover:bg-[#E0F2FE]"
          >
            <BookOpen className="h-3 w-3 shrink-0" />
            <span>Sổ cái</span>
          </button>

          {canEdit && (
            <button
              type="button"
              title="Sửa thông tin danh mục vật tư"
              onClick={() => setSupplyModal({ isOpen: true, target: row })}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#475569] hover:border-[#005A9C] hover:text-[#005A9C]"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          )}

          {canEdit && (
            <button
              type="button"
              title={row.isInactive ? 'Kích hoạt lại vật tư' : 'Tạm ngưng vật tư'}
              onClick={() => toggleMutation.mutate(row.id)}
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${
                row.isInactive
                  ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534] hover:bg-[#DCFCE7]'
                  : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] hover:bg-[#FEF3C7]'
              }`}
            >
              {row.isInactive ? (
                <PlayCircle className="h-3.5 w-3.5" />
              ) : (
                <PauseCircle className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>
      )
    }
  ];

  const items = suppliesQuery.data?.items || [];
  const pagination = suppliesQuery.data?.pagination || {
    page,
    limit,
    totalItems: 0,
    totalPages: 0
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#475569]">
          Danh mục kho vật tư mực/linh kiện máy in — tồn âm được{' '}
          <strong className="text-[#DC2626]">tô đỏ nổi bật</strong> để chủ động đối chiếu phiếu nhập
          bù.
        </p>
        <RequireRole allowedRoles={['admin', 'technician']}>
          <button
            type="button"
            onClick={() => setSupplyModal({ isOpen: true, target: null })}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white hover:bg-[#09704A]"
          >
            <Plus className="h-4 w-4" />
            <span>Thêm vật tư mực</span>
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
        searchPlaceholder="Tìm mã vật tư, tên mực, dòng máy tương thích..."
        columns={3}
        onReset={() => {
          setSearchInput('');
          setDebouncedSearch('');
          setTypeFilter('all');
          setStockFilter('all');
          setPage(1);
        }}
        onApply={() => {
          setDebouncedSearch(searchInput);
          setPage(1);
        }}
      >
        <SearchableSelect
          label="Loại vật tư"
          options={SUPPLY_TYPE_FILTER_OPTIONS}
          value={typeFilter}
          clearable={false}
          onChange={(val) => {
            setTypeFilter(val ?? 'all');
            setPage(1);
          }}
        />
        <SearchableSelect
          label="Tình trạng tồn kho"
          options={STOCK_STATUS_OPTIONS}
          value={stockFilter}
          clearable={false}
          onChange={(val) => {
            setStockFilter(val ?? 'all');
            setPage(1);
          }}
        />
      </FilterCard>

      <DataTable
        columns={columns}
        data={items}
        rowKey={(row) => row.id}
        isLoading={suppliesQuery.isLoading}
        emptyTitle="Không tìm thấy vật tư máy in nào"
        emptyDescription="Thay đổi bộ lọc hoặc bấm 'Thêm vật tư mực' để bổ sung vào danh mục."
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

      <SupplyModal
        isOpen={supplyModal.isOpen}
        target={supplyModal.target}
        onClose={() => setSupplyModal({ isOpen: false, target: null })}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: ['printer-ink-supplies'] });
        }}
      />

      <MovementsModal supply={ledgerTarget} onClose={() => setLedgerTarget(null)} />
    </div>
  );
}

export default SuppliesTab;
