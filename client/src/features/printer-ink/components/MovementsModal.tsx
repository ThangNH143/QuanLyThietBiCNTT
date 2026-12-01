/**
 * client/src/features/printer-ink/components/MovementsModal.tsx
 * Read-only Immutable Stock Ledger Modal (`dbo.PrinterStockMovements`) for any printer supply.
 */

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DataTable, Modal, type DataTableColumn } from '../../../design-system';
import { formatDateTimeVi } from '../../../shared/formatters';
import {
  fetchStockMovementsPaged,
  MOVEMENT_TYPE_LABELS,
  type PrinterSupplyRow,
  type StockMovementRow
} from '../api';

export interface MovementsModalProps {
  supply: PrinterSupplyRow | null;
  onClose: () => void;
}

export function MovementsModal({ supply, onClose }: MovementsModalProps): React.ReactElement {
  const [page, setPage] = useState<number>(1);
  const limit = 15;

  const query = useQuery({
    queryKey: ['printer-stock-movements', supply?.id ?? null, page],
    queryFn: () => fetchStockMovementsPaged({ supplyId: supply!.id, page, limit }),
    enabled: Boolean(supply?.id)
  });

  const columns: DataTableColumn<StockMovementRow>[] = [
    {
      key: 'createdAt',
      header: 'Thời điểm',
      width: '145px',
      render: (row) => (
        <span className="whitespace-nowrap tabular-nums text-xs text-[#475569]">
          {formatDateTimeVi(row.createdAt)}
        </span>
      )
    },
    {
      key: 'movementType',
      header: 'Nghiệp vụ',
      width: '150px',
      render: (row) => (
        <span className="whitespace-nowrap rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-semibold text-[#334155]">
          {MOVEMENT_TYPE_LABELS[row.movementType] || row.movementType}
        </span>
      )
    },
    {
      key: 'delta',
      header: 'Biến động',
      width: '100px',
      align: 'right',
      render: (row) => (
        <span
          className={`tabular-nums text-xs font-extrabold ${
            row.quantityDelta > 0 ? 'text-[#0B8A5C]' : 'text-[#DC2626]'
          }`}
        >
          {row.quantityDelta > 0 ? `+${row.quantityDelta}` : row.quantityDelta} {row.unit}
        </span>
      )
    },
    {
      key: 'note',
      header: 'Diễn giải & Chứng từ',
      minWidth: '220px',
      render: (row) => <span className="text-xs text-[#0F172A]">{row.note || '—'}</span>
    },
    {
      key: 'actor',
      header: 'Tài khoản',
      width: '110px',
      render: (row) => (
        <span className="font-mono text-xs text-[#475569]">{row.createdByUsername || '—'}</span>
      )
    }
  ];

  const items = query.data?.items || [];
  const pagination = query.data?.pagination || { page, limit, totalItems: 0, totalPages: 0 };

  return (
    <Modal
      isOpen={Boolean(supply)}
      onClose={onClose}
      title={supply ? `Sổ cái Biến động Tồn kho — ${supply.code}` : 'Sổ cái Tồn kho'}
      subtitle={
        supply
          ? `${supply.name} · Tồn hiện tại: ${supply.stockQuantity} ${supply.unit}`
          : ''
      }
      size="xl"
    >
      <DataTable
        columns={columns}
        data={items}
        rowKey={(row) => row.id}
        isLoading={query.isLoading}
        emptyTitle="Chưa có biến động nhập/xuất nào cho vật tư này"
        emptyDescription="Mọi giao dịch lập phiếu nhập, bơm mực hoặc hủy phiếu sẽ được ghi bất biến tại đây."
        pagination={{
          page: pagination.page,
          limit: pagination.limit,
          totalItems: pagination.totalItems,
          onPageChange: setPage
        }}
      />
    </Modal>
  );
}

export default MovementsModal;
