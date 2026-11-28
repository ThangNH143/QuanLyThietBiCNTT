/**
 * client/src/features/master-data/DeviceTypesPage.tsx
 * Master Data Page for `/device-types` (`dbo.DeviceTypes`, including `isPrinter` flag).
 * RBAC: Viewer & Technician = Read-only; Admin = Full CRUD via `<RequireRole allowedRoles={['admin']}>`.
 * Reference: docs/PRD.md Section 2.2, docs/API-CONTRACTS.md Section 3.2.
 */

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, PauseCircle, PlayCircle, Plus, Printer, Trash2 } from 'lucide-react';
import {
  ConfirmDialog,
  DataTable,
  FilterCard,
  Modal,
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
import {
  createDeviceTypeApi,
  deleteDeviceTypeApi,
  fetchDeviceTypesPaged,
  toggleDeviceTypeApi,
  updateDeviceTypeApi,
  type DeviceTypeRow
} from './api';

const STATUS_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'active', label: 'Đang hoạt động' },
  { value: 'inactive', label: 'Tạm ngưng' }
];

const PRINTER_FILTER_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả phân loại' },
  { value: 'true', label: 'Nhóm Máy in (isPrinter = 1)' },
  { value: 'false', label: 'Thiết bị CNTT khác' }
];

export function DeviceTypesPage(): React.ReactElement {
  const { activeRole } = useAuth();
  const isAdmin = activeRole === 'admin';
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [codeSearch, setCodeSearch] = useState<string>('');
  const [nameInput, setNameInput] = useState<string>('');
  const [debouncedName, setDebouncedName] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string | number | null>('all');
  const [printerFilter, setPrinterFilter] = useState<string | number | null>('all');

  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingRow, setEditingRow] = useState<DeviceTypeRow | null>(null);
  const [formCode, setFormCode] = useState<string>('');
  const [formName, setFormName] = useState<string>('');
  const [formNote, setFormNote] = useState<string>('');
  const [formIsPrinter, setFormIsPrinter] = useState<boolean>(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [confirmAction, setConfirmAction] = useState<{
    type: 'toggle' | 'delete';
    row: DeviceTypeRow;
  } | null>(null);

  const query = useQuery({
    queryKey: ['itam-device-types', page, limit, codeSearch, debouncedName, statusFilter, printerFilter],
    queryFn: () =>
      fetchDeviceTypesPaged({
        page,
        limit,
        code: codeSearch.trim() || undefined,
        name: debouncedName.trim() || undefined,
        status: statusFilter && statusFilter !== 'all' ? String(statusFilter) : undefined,
        isPrinter: printerFilter && printerFilter !== 'all' ? String(printerFilter) : undefined
      })
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        code: formCode.trim(),
        name: formName.trim(),
        note: formNote.trim() || null,
        isPrinter: formIsPrinter
      };
      if (editingRow) {
        return updateDeviceTypeApi(editingRow.id, payload);
      }
      return createDeviceTypeApi(payload);
    },
    onSuccess: (saved) => {
      showToast({
        title: editingRow ? 'Đã cập nhật Loại thiết bị' : 'Đã thêm Loại thiết bị mới',
        description: `${saved.code} — ${saved.name}`,
        variant: 'success'
      });
      setIsModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['itam-device-types'] });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setFormErrors(err.fieldErrors);
        showToast({ title: 'Không thể lưu Loại thiết bị', description: err.message, variant: 'error' });
      }
    }
  });

  const actionMutation = useMutation({
    mutationFn: async (act: { type: 'toggle' | 'delete'; row: DeviceTypeRow }) => {
      if (act.type === 'toggle') return toggleDeviceTypeApi(act.row.id);
      return deleteDeviceTypeApi(act.row.id);
    },
    onSuccess: (_res, vars) => {
      showToast({
        title:
          vars.type === 'delete'
            ? 'Đã xóa Loại thiết bị'
            : vars.row.isInactive
              ? 'Đã kích hoạt lại Loại thiết bị'
              : 'Đã tạm ngưng Loại thiết bị',
        description: `${vars.row.code} — ${vars.row.name}`,
        variant: 'success'
      });
      setConfirmAction(null);
      void queryClient.invalidateQueries({ queryKey: ['itam-device-types'] });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        showToast({ title: 'Thao tác thất bại', description: err.message, variant: 'error' });
      }
    }
  });

  const openCreateModal = (): void => {
    setEditingRow(null);
    setFormCode('');
    setFormName('');
    setFormNote('');
    setFormIsPrinter(false);
    setFormErrors({});
    setIsModalOpen(true);
  };

  const openEditModal = (row: DeviceTypeRow): void => {
    setEditingRow(row);
    setFormCode(row.code);
    setFormName(row.name);
    setFormNote(row.note || '');
    setFormIsPrinter(row.isPrinter);
    setFormErrors({});
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!formCode.trim()) errs.code = 'Mã loại thiết bị không được để trống.';
    if (formCode.trim().length > 10) errs.code = 'Mã loại thiết bị tối đa 10 ký tự.';
    if (!formName.trim()) errs.name = 'Tên loại thiết bị không được để trống.';
    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }
    setFormErrors({});
    saveMutation.mutate();
  };

  const columns: readonly DataTableColumn<DeviceTypeRow>[] = useMemo(() => {
    const baseCols: DataTableColumn<DeviceTypeRow>[] = [
      {
        key: 'stt',
        header: 'STT',
        align: 'center',
        width: '64px',
        sticky: 'left',
        render: (_row, idx) => (
          <span className="tabular-nums text-[#64748B]">{(page - 1) * limit + idx + 1}</span>
        )
      },
      {
        key: 'code',
        header: 'Mã Loại',
        width: '120px',
        render: (row) => (
          <span className="font-mono text-xs font-bold text-[#00548F]">{row.code}</span>
        )
      },
      {
        key: 'name',
        header: 'Tên Loại Thiết bị',
        render: (row) => <span className="font-semibold text-[#0F172A]">{row.name}</span>
      },
      {
        key: 'isPrinter',
        header: 'Phân loại Máy in',
        align: 'center',
        width: '170px',
        render: (row) =>
          row.isPrinter ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#BAE6FD] bg-[#E0F2FE] px-2.5 py-0.5 text-xs font-semibold text-[#0369A1]">
              <Printer className="h-3.5 w-3.5" />
              <span>Máy in (isPrinter)</span>
            </span>
          ) : (
            <span className="text-xs text-[#64748B]">Thiết bị thường</span>
          )
      },
      {
        key: 'note',
        header: 'Ghi chú',
        render: (row) => <span className="text-xs text-[#475569]">{row.note || '—'}</span>
      },
      {
        key: 'status',
        header: 'Trạng thái',
        align: 'center',
        width: '140px',
        render: (row) =>
          row.isInactive ? (
            <StatusBadge group="usage" status="inactive" label="Tạm ngưng" />
          ) : (
            <StatusBadge group="usage" status="in_use" label="Hoạt động" />
          )
      }
    ];

    if (isAdmin) {
      baseCols.push({
        key: 'actions',
        header: 'Thao tác',
        align: 'center',
        width: '150px',
        sticky: 'right',
        render: (row) => (
          <div className="flex items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => openEditModal(row)}
              title="Sửa loại thiết bị"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#005A9C] hover:bg-[#EFF6FF]"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setConfirmAction({ type: 'toggle', row })}
              title={row.isInactive ? 'Kích hoạt lại' : 'Tạm ngưng'}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#B45309] hover:bg-[#FEF3C7]"
            >
              {row.isInactive ? (
                <PlayCircle className="h-3.5 w-3.5 text-[#0B8A5C]" />
              ) : (
                <PauseCircle className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setConfirmAction({ type: 'delete', row })}
              title="Xóa loại thiết bị"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#FECACA] bg-white text-[#DC2626] hover:bg-[#FEE2E2]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )
      });
    }

    return baseCols;
  }, [page, limit, isAdmin]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Danh mục Loại Thiết bị CNTT"
        subtitle="Phân loại tài sản và cấu hình cờ nhận diện Máy in (isPrinter) phục vụ Module Quản lý Mực in"
        actions={
          <RequireRole allowedRoles={['admin']}>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-[#09704A]"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm Loại thiết bị</span>
            </button>
          </RequireRole>
        }
      />

      <FilterCard
        columns={4}
        searchValue={nameInput}
        onSearchChange={setNameInput}
        onDebouncedSearchChange={(val) => {
          setDebouncedName(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm theo tên loại thiết bị..."
        onReset={() => {
          setCodeSearch('');
          setNameInput('');
          setDebouncedName('');
          setStatusFilter('all');
          setPrinterFilter('all');
          setPage(1);
        }}
      >
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#475569]">Mã loại</label>
          <input
            type="text"
            value={codeSearch}
            onChange={(e) => {
              setCodeSearch(e.target.value);
              setPage(1);
            }}
            placeholder="VD: IN, MT, MB..."
            className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs text-[#0F172A] focus:border-[#005A9C] focus:outline-none"
          />
        </div>

        <SearchableSelect
          label="Phân loại Máy in"
          options={PRINTER_FILTER_OPTIONS}
          value={printerFilter}
          onChange={(v) => {
            setPrinterFilter(v);
            setPage(1);
          }}
        />

        <SearchableSelect
          label="Trạng thái"
          options={STATUS_OPTIONS}
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
        />
      </FilterCard>

      <DataTable
        columns={columns}
        data={query.data?.items || []}
        rowKey={(row) => row.id}
        isLoading={query.isLoading}
        emptyTitle="Không tìm thấy Loại thiết bị phù hợp"
        emptyDescription="Thử thay đổi bộ lọc hoặc xóa từ khóa tìm kiếm."
        pagination={{
          page,
          limit,
          totalItems: query.data?.pagination.totalItems ?? 0,
          onPageChange: setPage,
          onLimitChange: (newLimit) => {
            setLimit(newLimit);
            setPage(1);
          }
        }}
      />

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingRow ? `Cập nhật Loại thiết bị: ${editingRow.code}` : 'Thêm Loại thiết bị mới'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="inline-flex h-9 items-center rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              form="device-type-form"
              disabled={saveMutation.isPending}
              className="inline-flex h-9 items-center rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white hover:bg-[#09704A] disabled:opacity-60"
            >
              {saveMutation.isPending ? 'Đang lưu...' : 'Lưu Loại thiết bị'}
            </button>
          </>
        }
      >
        <form id="device-type-form" onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              Mã loại thiết bị <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              maxLength={10}
              value={formCode}
              onChange={(e) => setFormCode(e.target.value)}
              placeholder="VD: IN, MT, SCAN (tối đa 10 ký tự)"
              className="h-9 w-full rounded-lg border border-[#CBD5E1] px-3 text-xs focus:border-[#005A9C] focus:outline-none"
            />
            {formErrors.code && <p className="mt-1 text-xs text-[#DC2626]">{formErrors.code}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              Tên loại thiết bị <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              maxLength={200}
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="VD: Máy in laser đơn sắc"
              className="h-9 w-full rounded-lg border border-[#CBD5E1] px-3 text-xs focus:border-[#005A9C] focus:outline-none"
            />
            {formErrors.name && <p className="mt-1 text-xs text-[#DC2626]">{formErrors.name}</p>}
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <input
              type="checkbox"
              checked={formIsPrinter}
              onChange={(e) => setFormIsPrinter(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] text-[#005A9C] focus:ring-[#005A9C]"
            />
            <div>
              <span className="block text-xs font-semibold text-[#0F172A]">
                Đánh dấu là nhóm Máy in (`isPrinter = 1`)
              </span>
              <span className="block text-[11px] text-[#64748B]">
                Các thiết bị thuộc loại này sẽ tự động xuất hiện trong phân hệ Máy in &amp; Bơm mực (`/printer-ink`).
              </span>
            </div>
          </label>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">Ghi chú</label>
            <textarea
              rows={2}
              maxLength={200}
              value={formNote}
              onChange={(e) => setFormNote(e.target.value)}
              placeholder="Ghi chú thêm (không bắt buộc)..."
              className="w-full rounded-lg border border-[#CBD5E1] p-2.5 text-xs focus:border-[#005A9C] focus:outline-none"
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          if (confirmAction) actionMutation.mutate(confirmAction);
        }}
        title={
          confirmAction?.type === 'delete'
            ? 'Xác nhận xóa Loại thiết bị'
            : confirmAction?.row.isInactive
              ? 'Kích hoạt lại Loại thiết bị'
              : 'Tạm ngưng Loại thiết bị'
        }
        description={
          confirmAction?.type === 'delete'
            ? `Bạn chắc chắn muốn xóa loại thiết bị "${confirmAction.row.code} — ${confirmAction.row.name}"? Hệ thống sẽ chặn nếu đang có thiết bị thuộc loại này.`
            : `Xác nhận đổi trạng thái của "${confirmAction?.row.code} — ${confirmAction?.row.name}"?`
        }
        variant={confirmAction?.type === 'delete' ? 'danger' : 'primary'}
        confirmLabel={confirmAction?.type === 'delete' ? 'Xóa vĩnh viễn' : 'Xác nhận'}
        isPending={actionMutation.isPending}
      />
    </div>
  );
}

export default DeviceTypesPage;
