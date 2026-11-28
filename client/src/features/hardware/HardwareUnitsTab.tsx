/**
 * client/src/features/hardware/HardwareUnitsTab.tsx
 * Tab 1 of `/hardware`: Cá thể linh kiện (`dbo.HardwareUnits`).
 * - Optional `serialNumber`, optional `code` (auto-generated <= 60 chars when omitted).
 * - Clean warranty display (0 legacy '1900-01-01' rows) + assigned device info.
 * - RBAC: Viewer = Read-only; Technician = Create/Edit/Toggle; Admin = + Delete.
 */

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, PauseCircle, PlayCircle, Plus, Trash2, Wrench } from 'lucide-react';
import {
  ConfirmDialog,
  DataTable,
  DateInput,
  FilterCard,
  Modal,
  RequireRole,
  SearchableSelect,
  StatusBadge,
  useToast,
  type DataTableColumn,
  type SearchableSelectOption
} from '../../design-system';
import { ApiClientError } from '../../shared/apiClient';
import { useAuth } from '../../shared/authContext';
import { formatDateVi, formatMonthYearVi } from '../../shared/formatters';
import {
  createHardwareUnitApi,
  deleteHardwareUnitApi,
  fetchHardwaresDropdown,
  fetchHardwareTypesDropdown,
  fetchHardwareUnitsPaged,
  toggleHardwareUnitApi,
  updateHardwareUnitApi,
  type HardwareUnitRow
} from './api';

const STATUS_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'active', label: 'Đang hoạt động' },
  { value: 'inactive', label: 'Tạm ngưng' }
];

const WARRANTY_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả bảo hành' },
  { value: 'valid', label: 'Còn bảo hành' },
  { value: 'expiring', label: 'Sắp hết bảo hành' },
  { value: 'expired', label: 'Hết bảo hành' },
  { value: 'none', label: 'Chưa có hạn BH' }
];

function toIsoDateOnly(val: string | null | undefined): string {
  if (!val) return '';
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(val.trim());
  if (!m) return '';
  if (Number(m[1].slice(0, 4)) <= 1900) return '';
  return m[1];
}

export function HardwareUnitsTab(): React.ReactElement {
  const { activeRole } = useAuth();
  const canEdit = activeRole === 'admin' || activeRole === 'technician';
  const isAdmin = activeRole === 'admin';
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [codeFilter, setCodeFilter] = useState<string>('');
  const [serialFilter, setSerialFilter] = useState<string>('');
  const [hwNameInput, setHwNameInput] = useState<string>('');
  const [debouncedHwName, setDebouncedHwName] = useState<string>('');
  const [hwTypeFilter, setHwTypeFilter] = useState<string | number | null>('all');
  const [warrantyFilter, setWarrantyFilter] = useState<string | number | null>('all');
  const [statusFilter, setStatusFilter] = useState<string | number | null>('all');

  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingRow, setEditingRow] = useState<HardwareUnitRow | null>(null);
  const [formCode, setFormCode] = useState<string>('');
  const [formSerial, setFormSerial] = useState<string>('');
  const [formHardwareId, setFormHardwareId] = useState<string | number | null>(null);
  const [formPurchaseDate, setFormPurchaseDate] = useState<string>('');
  const [formWarrantyDate, setFormWarrantyDate] = useState<string>('');
  const [formNote, setFormNote] = useState<string>('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [confirmAction, setConfirmAction] = useState<{
    type: 'toggle' | 'delete';
    row: HardwareUnitRow;
  } | null>(null);

  const unitsQuery = useQuery({
    queryKey: [
      'itam-hardware-units',
      page,
      limit,
      codeFilter,
      serialFilter,
      debouncedHwName,
      hwTypeFilter,
      warrantyFilter,
      statusFilter
    ],
    queryFn: () =>
      fetchHardwareUnitsPaged({
        page,
        limit,
        code: codeFilter.trim() || undefined,
        serialNumber: serialFilter.trim() || undefined,
        hardwareName: debouncedHwName.trim() || undefined,
        hardwareTypeId: hwTypeFilter && hwTypeFilter !== 'all' ? Number(hwTypeFilter) : undefined,
        warrantyStatus:
          warrantyFilter && warrantyFilter !== 'all' ? String(warrantyFilter) : undefined,
        status: statusFilter && statusFilter !== 'all' ? String(statusFilter) : undefined
      })
  });

  const hwTypesDropdownQuery = useQuery({
    queryKey: ['itam-hardware-types-dropdown'],
    queryFn: () => fetchHardwareTypesDropdown()
  });

  const hardwaresDropdownQuery = useQuery({
    queryKey: ['itam-hardwares-dropdown', editingRow?.hardwareId ?? null],
    queryFn: () => fetchHardwaresDropdown({ includeId: editingRow?.hardwareId ?? null })
  });

  const hwTypeFilterOptions: readonly SearchableSelectOption[] = useMemo(
    () => [
      { value: 'all', label: 'Tất cả loại phần cứng' },
      ...(hwTypesDropdownQuery.data || []).map((t) => ({
        value: t.id,
        label: `${t.code} — ${t.name}`
      }))
    ],
    [hwTypesDropdownQuery.data]
  );

  const hardwareSelectOptions: readonly SearchableSelectOption[] = useMemo(
    () =>
      (hardwaresDropdownQuery.data || []).map((h) => ({
        value: h.id,
        label: `${h.code} — ${h.name}${h.hardwareTypeName ? ` (${h.hardwareTypeName})` : ''}`
      })),
    [hardwaresDropdownQuery.data]
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        code: formCode.trim() || null,
        serialNumber: formSerial.trim() || null,
        hardwareId: Number(formHardwareId),
        purchaseDate: formPurchaseDate || null,
        warrantyDate: formWarrantyDate || null,
        note: formNote.trim() || null
      };
      if (editingRow) {
        return updateHardwareUnitApi(editingRow.id, payload);
      }
      return createHardwareUnitApi(payload);
    },
    onSuccess: (saved) => {
      showToast({
        title: editingRow ? 'Đã cập nhật Cá thể linh kiện' : 'Đã thêm Cá thể linh kiện',
        description: `Mã: ${saved.code}`,
        variant: 'success'
      });
      setIsModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['itam-hardware-units'] });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setFormErrors(err.fieldErrors);
        showToast({ title: 'Không thể lưu linh kiện', description: err.message, variant: 'error' });
      }
    }
  });

  const actionMutation = useMutation({
    mutationFn: async (act: { type: 'toggle' | 'delete'; row: HardwareUnitRow }) => {
      if (act.type === 'toggle') return toggleHardwareUnitApi(act.row.id);
      return deleteHardwareUnitApi(act.row.id);
    },
    onSuccess: (_res, vars) => {
      showToast({
        title:
          vars.type === 'delete'
            ? 'Đã xóa Cá thể linh kiện'
            : vars.row.isInactive
              ? 'Đã kích hoạt lại linh kiện'
              : 'Đã tạm ngưng linh kiện',
        description: `Mã: ${vars.row.code}`,
        variant: 'success'
      });
      setConfirmAction(null);
      void queryClient.invalidateQueries({ queryKey: ['itam-hardware-units'] });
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
    setFormSerial('');
    setFormHardwareId(null);
    setFormPurchaseDate(new Date().toISOString().slice(0, 10));
    setFormWarrantyDate('');
    setFormNote('');
    setFormErrors({});
    setIsModalOpen(true);
  };

  const openEditModal = (row: HardwareUnitRow): void => {
    setEditingRow(row);
    setFormCode(row.code);
    setFormSerial(row.serialNumber || '');
    setFormHardwareId(row.hardwareId);
    setFormPurchaseDate(toIsoDateOnly(row.purchaseDate));
    setFormWarrantyDate(toIsoDateOnly(row.warrantyDate));
    setFormNote(row.note || '');
    setFormErrors({});
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!formHardwareId) errs.hardwareId = 'Vui lòng chọn mẫu phần cứng.';
    if (formCode.trim().length > 60) errs.code = 'Mã cá thể linh kiện tối đa 60 ký tự.';
    if (formPurchaseDate && formWarrantyDate && formWarrantyDate < formPurchaseDate) {
      errs.warrantyDate = 'Hạn bảo hành không được nhỏ hơn ngày mua.';
    }
    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }
    setFormErrors({});
    saveMutation.mutate();
  };

  const columns: readonly DataTableColumn<HardwareUnitRow>[] = useMemo(() => {
    const baseCols: DataTableColumn<HardwareUnitRow>[] = [
      {
        key: 'stt',
        header: 'STT',
        align: 'center',
        width: '56px',
        sticky: 'left',
        render: (_row, idx) => (
          <span className="tabular-nums text-[#64748B]">{(page - 1) * limit + idx + 1}</span>
        )
      },
      {
        key: 'code',
        header: 'Mã Cá thể',
        width: '185px',
        render: (row) => (
          <div className="flex flex-col">
            <span className="font-mono text-xs font-bold text-[#00548F]">{row.code}</span>
            {row.isUnderRepair && (
              <span className="mt-0.5 inline-flex w-fit items-center gap-1 rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E]">
                <Wrench className="h-2.5 w-2.5" />
                Đang sửa chữa
              </span>
            )}
          </div>
        )
      },
      {
        key: 'hardware',
        header: 'Mẫu phần cứng / Loại',
        render: (row) => (
          <div>
            <div className="text-xs font-semibold text-[#0F172A]">
              {row.hardwareName || '—'}
            </div>
            <div className="text-[11px] text-[#64748B]">
              {row.hardwareTypeName ? `${row.hardwareTypeName} · ` : ''}
              <span className="font-mono">{row.hardwareCode}</span>
            </div>
          </div>
        )
      },
      {
        key: 'serialNumber',
        header: 'Số Serial',
        width: '140px',
        render: (row) =>
          row.serialNumber ? (
            <span className="font-mono text-xs text-[#334155]">{row.serialNumber}</span>
          ) : (
            <span className="text-xs text-[#94A3B8]">—</span>
          )
      },
      {
        key: 'assignedDevice',
        header: 'Thiết bị đang gắn',
        width: '210px',
        render: (row) =>
          row.assignedDeviceCode ? (
            <div>
              <div className="font-mono text-xs font-semibold text-[#005A9C]">
                {row.assignedDeviceCode}
              </div>
              <div className="truncate text-[11px] text-[#475569]">{row.assignedDeviceName}</div>
            </div>
          ) : (
            <span className="inline-flex rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-[#64748B]">
              Trong kho linh kiện
            </span>
          )
      },
      {
        key: 'purchaseDate',
        header: 'Ngày mua',
        align: 'center',
        width: '110px',
        render: (row) => (
          <span className="tabular-nums text-xs text-[#334155]">
            {formatDateVi(row.purchaseDate)}
          </span>
        )
      },
      {
        key: 'warranty',
        header: 'Bảo hành',
        align: 'center',
        width: '145px',
        render: (row) =>
          row.warrantyDate ? (
            <StatusBadge
              group="warranty"
              status={row.warrantyStatus}
              warrantyMonthYear={formatMonthYearVi(row.warrantyDate)}
            />
          ) : (
            <span className="text-xs text-[#94A3B8]">—</span>
          )
      },
      {
        key: 'status',
        header: 'Trạng thái',
        align: 'center',
        width: '125px',
        render: (row) =>
          row.isInactive ? (
            <StatusBadge group="usage" status="inactive" label="Tạm ngưng" />
          ) : (
            <StatusBadge group="usage" status="in_use" label="Hoạt động" />
          )
      }
    ];

    if (canEdit) {
      baseCols.push({
        key: 'actions',
        header: 'Thao tác',
        align: 'center',
        width: isAdmin ? '145px' : '105px',
        sticky: 'right',
        render: (row) => (
          <div className="flex items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => openEditModal(row)}
              title="Sửa cá thể linh kiện"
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
            <RequireRole allowedRoles={['admin']}>
              <button
                type="button"
                onClick={() => setConfirmAction({ type: 'delete', row })}
                title="Xóa cá thể linh kiện (chỉ Admin)"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#FECACA] bg-white text-[#DC2626] hover:bg-[#FEE2E2]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </RequireRole>
          </div>
        )
      });
    }

    return baseCols;
  }, [page, limit, canEdit, isAdmin]);

  return (
    <div className="space-y-4">
      <FilterCard
        columns={4}
        searchValue={hwNameInput}
        onSearchChange={setHwNameInput}
        onDebouncedSearchChange={(val) => {
          setDebouncedHwName(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm theo tên mẫu linh kiện (VD: RAM 8GB, SSD)..."
        onReset={() => {
          setCodeFilter('');
          setSerialFilter('');
          setHwNameInput('');
          setDebouncedHwName('');
          setHwTypeFilter('all');
          setWarrantyFilter('all');
          setStatusFilter('all');
          setPage(1);
        }}
        extraActions={
          <RequireRole allowedRoles={['admin', 'technician']}>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-[#09704A]"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm Cá thể linh kiện</span>
            </button>
          </RequireRole>
        }
      >
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#475569]">Mã cá thể</label>
          <input
            type="text"
            value={codeFilter}
            onChange={(e) => {
              setCodeFilter(e.target.value);
              setPage(1);
            }}
            placeholder="VD: LK-2050..."
            className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs focus:border-[#005A9C] focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#475569]">Số Serial</label>
          <input
            type="text"
            value={serialFilter}
            onChange={(e) => {
              setSerialFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm theo Serial..."
            className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs focus:border-[#005A9C] focus:outline-none"
          />
        </div>

        <SearchableSelect
          label="Loại phần cứng"
          options={hwTypeFilterOptions}
          value={hwTypeFilter}
          onChange={(v) => {
            setHwTypeFilter(v);
            setPage(1);
          }}
        />

        <SearchableSelect
          label="Tình trạng Bảo hành"
          options={WARRANTY_OPTIONS}
          value={warrantyFilter}
          onChange={(v) => {
            setWarrantyFilter(v);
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
        data={unitsQuery.data?.items || []}
        rowKey={(row) => row.id}
        isLoading={unitsQuery.isLoading}
        emptyTitle="Không tìm thấy Cá thể linh kiện phù hợp"
        emptyDescription="Thử điều chỉnh bộ lọc hoặc thêm cá thể linh kiện mới."
        pagination={{
          page,
          limit,
          totalItems: unitsQuery.data?.pagination.totalItems ?? 0,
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
        title={
          editingRow
            ? `Cập nhật Cá thể linh kiện: ${editingRow.code}`
            : 'Thêm Cá thể linh kiện mới'
        }
        size="lg"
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
              form="hw-unit-form"
              disabled={saveMutation.isPending}
              className="inline-flex h-9 items-center rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white hover:bg-[#09704A] disabled:opacity-60"
            >
              {saveMutation.isPending ? 'Đang lưu...' : 'Lưu Cá thể linh kiện'}
            </button>
          </>
        }
      >
        <form id="hw-unit-form" onSubmit={handleSubmit} className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <SearchableSelect
              label="Mẫu phần cứng (*)"
              options={hardwareSelectOptions}
              value={formHardwareId}
              onChange={setFormHardwareId}
              placeholder="Chọn mẫu phần cứng (VD: RAM DDR4 8GB, SSD 256GB)..."
            />
            {formErrors.hardwareId && (
              <p className="mt-1 text-xs text-[#DC2626]">{formErrors.hardwareId}</p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              Mã cá thể (Tùy chọn — bỏ trống tự sinh, tối đa 60 ký tự)
            </label>
            <input
              type="text"
              maxLength={60}
              value={formCode}
              onChange={(e) => setFormCode(e.target.value)}
              placeholder="Để trống để hệ thống tự sinh mã LK-<id>"
              className="h-9 w-full rounded-lg border border-[#CBD5E1] px-3 text-xs focus:border-[#005A9C] focus:outline-none"
            />
            {formErrors.code && <p className="mt-1 text-xs text-[#DC2626]">{formErrors.code}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              Số Serial (Không bắt buộc)
            </label>
            <input
              type="text"
              maxLength={100}
              value={formSerial}
              onChange={(e) => setFormSerial(e.target.value)}
              placeholder="Nhập Serial nếu có (trùng sẽ bị chặn)"
              className="h-9 w-full rounded-lg border border-[#CBD5E1] px-3 text-xs focus:border-[#005A9C] focus:outline-none"
            />
            {formErrors.serialNumber && (
              <p className="mt-1 text-xs text-[#DC2626]">{formErrors.serialNumber}</p>
            )}
          </div>

          <DateInput
            label="Ngày mua"
            value={formPurchaseDate}
            onChange={setFormPurchaseDate}
            error={formErrors.purchaseDate}
          />

          <DateInput
            label="Hạn bảo hành (Không bắt buộc)"
            value={formWarrantyDate}
            onChange={setFormWarrantyDate}
            error={formErrors.warrantyDate}
          />

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#334155]">Ghi chú</label>
            <textarea
              rows={2}
              maxLength={200}
              value={formNote}
              onChange={(e) => setFormNote(e.target.value)}
              placeholder="Ghi chú thêm về nguồn gốc, nhà cung cấp..."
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
            ? 'Xác nhận xóa Cá thể linh kiện'
            : confirmAction?.row.isInactive
              ? 'Kích hoạt lại linh kiện'
              : 'Tạm ngưng linh kiện'
        }
        description={
          confirmAction?.type === 'delete'
            ? `Xóa vĩnh viễn linh kiện "${confirmAction.row.code}"? Hệ thống sẽ chặn nếu linh kiện đã từng được gắn lên thiết bị hoặc có phiếu sửa chữa.`
            : `Xác nhận đổi trạng thái của linh kiện "${confirmAction?.row.code}"?`
        }
        variant={confirmAction?.type === 'delete' ? 'danger' : 'primary'}
        confirmLabel={confirmAction?.type === 'delete' ? 'Xóa vĩnh viễn' : 'Xác nhận'}
        isPending={actionMutation.isPending}
      />
    </div>
  );
}

export default HardwareUnitsTab;
