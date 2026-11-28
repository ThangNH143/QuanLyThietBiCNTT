/**
 * client/src/features/hardware/HardwaresTab.tsx
 * Tab 2 of `/hardware`: Mẫu phần cứng (`dbo.Hardwares`).
 * Strictly requires & sends `hardwareTypeId` on both Create and Update.
 * RBAC: Viewer = Read-only; Technician = Create/Edit/Toggle; Admin = + Delete.
 */

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, PauseCircle, PlayCircle, Plus, Trash2 } from 'lucide-react';
import {
  ConfirmDialog,
  DataTable,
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
import {
  createHardwareApi,
  deleteHardwareApi,
  fetchHardwaresPaged,
  fetchHardwareTypesDropdown,
  toggleHardwareApi,
  updateHardwareApi,
  type HardwareModelRow
} from './api';

const STATUS_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'active', label: 'Đang hoạt động' },
  { value: 'inactive', label: 'Tạm ngưng' }
];

export function HardwaresTab(): React.ReactElement {
  const { activeRole } = useAuth();
  const canEdit = activeRole === 'admin' || activeRole === 'technician';
  const isAdmin = activeRole === 'admin';
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [codeFilter, setCodeFilter] = useState<string>('');
  const [nameInput, setNameInput] = useState<string>('');
  const [debouncedName, setDebouncedName] = useState<string>('');
  const [hwTypeFilter, setHwTypeFilter] = useState<string | number | null>('all');
  const [statusFilter, setStatusFilter] = useState<string | number | null>('all');

  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingRow, setEditingRow] = useState<HardwareModelRow | null>(null);
  const [formCode, setFormCode] = useState<string>('');
  const [formName, setFormName] = useState<string>('');
  const [formHardwareTypeId, setFormHardwareTypeId] = useState<string | number | null>(null);
  const [formNote, setFormNote] = useState<string>('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [confirmAction, setConfirmAction] = useState<{
    type: 'toggle' | 'delete';
    row: HardwareModelRow;
  } | null>(null);

  const hardwaresQuery = useQuery({
    queryKey: ['itam-hardwares', page, limit, codeFilter, debouncedName, hwTypeFilter, statusFilter],
    queryFn: () =>
      fetchHardwaresPaged({
        page,
        limit,
        code: codeFilter.trim() || undefined,
        name: debouncedName.trim() || undefined,
        hardwareTypeId: hwTypeFilter && hwTypeFilter !== 'all' ? Number(hwTypeFilter) : undefined,
        status: statusFilter && statusFilter !== 'all' ? String(statusFilter) : undefined
      })
  });

  const hwTypesDropdownQuery = useQuery({
    queryKey: ['itam-hardware-types-dropdown', editingRow?.hardwareTypeId ?? null],
    queryFn: () => fetchHardwareTypesDropdown(editingRow?.hardwareTypeId ?? null)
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

  const hwTypeFormOptions: readonly SearchableSelectOption[] = useMemo(
    () =>
      (hwTypesDropdownQuery.data || []).map((t) => ({
        value: t.id,
        label: `${t.code} — ${t.name}`
      })),
    [hwTypesDropdownQuery.data]
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        code: formCode.trim(),
        name: formName.trim(),
        hardwareTypeId: Number(formHardwareTypeId),
        note: formNote.trim() || null
      };
      if (editingRow) {
        return updateHardwareApi(editingRow.id, payload);
      }
      return createHardwareApi(payload);
    },
    onSuccess: (saved) => {
      showToast({
        title: editingRow ? 'Đã cập nhật Mẫu phần cứng' : 'Đã thêm Mẫu phần cứng mới',
        description: `${saved.code} — ${saved.name}`,
        variant: 'success'
      });
      setIsModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['itam-hardwares'] });
      void queryClient.invalidateQueries({ queryKey: ['itam-hardwares-dropdown'] });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setFormErrors(err.fieldErrors);
        showToast({ title: 'Không thể lưu Mẫu phần cứng', description: err.message, variant: 'error' });
      }
    }
  });

  const actionMutation = useMutation({
    mutationFn: async (act: { type: 'toggle' | 'delete'; row: HardwareModelRow }) => {
      if (act.type === 'toggle') return toggleHardwareApi(act.row.id);
      return deleteHardwareApi(act.row.id);
    },
    onSuccess: (_res, vars) => {
      showToast({
        title:
          vars.type === 'delete'
            ? 'Đã xóa Mẫu phần cứng'
            : vars.row.isInactive
              ? 'Đã kích hoạt lại Mẫu phần cứng'
              : 'Đã tạm ngưng Mẫu phần cứng',
        description: `${vars.row.code} — ${vars.row.name}`,
        variant: 'success'
      });
      setConfirmAction(null);
      void queryClient.invalidateQueries({ queryKey: ['itam-hardwares'] });
      void queryClient.invalidateQueries({ queryKey: ['itam-hardwares-dropdown'] });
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
    setFormHardwareTypeId(null);
    setFormNote('');
    setFormErrors({});
    setIsModalOpen(true);
  };

  const openEditModal = (row: HardwareModelRow): void => {
    setEditingRow(row);
    setFormCode(row.code);
    setFormName(row.name);
    setFormHardwareTypeId(row.hardwareTypeId);
    setFormNote(row.note || '');
    setFormErrors({});
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!formCode.trim()) errs.code = 'Mã mẫu phần cứng không được để trống.';
    if (formCode.trim().length > 10) errs.code = 'Mã mẫu phần cứng tối đa 10 ký tự.';
    if (!formName.trim()) errs.name = 'Tên mẫu phần cứng không được để trống.';
    if (!formHardwareTypeId) errs.hardwareTypeId = 'Vui lòng chọn loại phần cứng.';
    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }
    setFormErrors({});
    saveMutation.mutate();
  };

  const columns: readonly DataTableColumn<HardwareModelRow>[] = useMemo(() => {
    const baseCols: DataTableColumn<HardwareModelRow>[] = [
      {
        key: 'stt',
        header: 'STT',
        align: 'center',
        width: '60px',
        sticky: 'left',
        render: (_row, idx) => (
          <span className="tabular-nums text-[#64748B]">{(page - 1) * limit + idx + 1}</span>
        )
      },
      {
        key: 'code',
        header: 'Mã Mẫu',
        width: '125px',
        render: (row) => (
          <span className="font-mono text-xs font-bold text-[#00548F]">{row.code}</span>
        )
      },
      {
        key: 'name',
        header: 'Tên Mẫu Phần cứng',
        render: (row) => <span className="font-semibold text-[#0F172A]">{row.name}</span>
      },
      {
        key: 'hardwareType',
        header: 'Loại Phần cứng',
        width: '180px',
        render: (row) => (
          <span className="inline-flex items-center rounded-md bg-[#F1F5F9] px-2 py-0.5 text-xs font-medium text-[#334155]">
            {row.hardwareTypeName || '—'}
          </span>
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
        width: '130px',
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
              title="Sửa mẫu phần cứng"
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
                title="Xóa mẫu phần cứng (chỉ Admin)"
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
        searchValue={nameInput}
        onSearchChange={setNameInput}
        onDebouncedSearchChange={(val) => {
          setDebouncedName(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm theo tên mẫu phần cứng..."
        onReset={() => {
          setCodeFilter('');
          setNameInput('');
          setDebouncedName('');
          setHwTypeFilter('all');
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
              <span>Thêm Mẫu phần cứng</span>
            </button>
          </RequireRole>
        }
      >
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#475569]">Mã mẫu</label>
          <input
            type="text"
            value={codeFilter}
            onChange={(e) => {
              setCodeFilter(e.target.value);
              setPage(1);
            }}
            placeholder="VD: RAM8G, CPU3..."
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
        data={hardwaresQuery.data?.items || []}
        rowKey={(row) => row.id}
        isLoading={hardwaresQuery.isLoading}
        emptyTitle="Không tìm thấy Mẫu phần cứng phù hợp"
        emptyDescription="Thử thay đổi bộ lọc hoặc thêm mẫu phần cứng mới."
        pagination={{
          page,
          limit,
          totalItems: hardwaresQuery.data?.pagination.totalItems ?? 0,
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
          editingRow ? `Cập nhật Mẫu phần cứng: ${editingRow.code}` : 'Thêm Mẫu phần cứng mới'
        }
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
              form="hw-model-form"
              disabled={saveMutation.isPending}
              className="inline-flex h-9 items-center rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white hover:bg-[#09704A] disabled:opacity-60"
            >
              {saveMutation.isPending ? 'Đang lưu...' : 'Lưu Mẫu phần cứng'}
            </button>
          </>
        }
      >
        <form id="hw-model-form" onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <SearchableSelect
              label="Loại phần cứng (*)"
              options={hwTypeFormOptions}
              value={formHardwareTypeId}
              onChange={setFormHardwareTypeId}
              placeholder="Chọn loại phần cứng (CPU, RAM, SSD...)..."
            />
            {formErrors.hardwareTypeId && (
              <p className="mt-1 text-xs text-[#DC2626]">{formErrors.hardwareTypeId}</p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              Mã Mẫu phần cứng <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              maxLength={10}
              value={formCode}
              onChange={(e) => setFormCode(e.target.value)}
              placeholder="VD: RAM8G (tối đa 10 ký tự)"
              className="h-9 w-full rounded-lg border border-[#CBD5E1] px-3 text-xs focus:border-[#005A9C] focus:outline-none"
            />
            {formErrors.code && <p className="mt-1 text-xs text-[#DC2626]">{formErrors.code}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              Tên Mẫu phần cứng <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              maxLength={200}
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="VD: RAM Kingston DDR4 8GB 3200MHz"
              className="h-9 w-full rounded-lg border border-[#CBD5E1] px-3 text-xs focus:border-[#005A9C] focus:outline-none"
            />
            {formErrors.name && <p className="mt-1 text-xs text-[#DC2626]">{formErrors.name}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">Ghi chú</label>
            <textarea
              rows={2}
              maxLength={200}
              value={formNote}
              onChange={(e) => setFormNote(e.target.value)}
              placeholder="Ghi chú thông số kỹ thuật..."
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
            ? 'Xác nhận xóa Mẫu phần cứng'
            : confirmAction?.row.isInactive
              ? 'Kích hoạt lại Mẫu phần cứng'
              : 'Tạm ngưng Mẫu phần cứng'
        }
        description={
          confirmAction?.type === 'delete'
            ? `Xóa mẫu "${confirmAction.row.code} — ${confirmAction.row.name}"? Hệ thống sẽ chặn nếu đã có cá thể linh kiện thuộc mẫu này.`
            : `Xác nhận đổi trạng thái mẫu "${confirmAction?.row.code} — ${confirmAction?.row.name}"?`
        }
        variant={confirmAction?.type === 'delete' ? 'danger' : 'primary'}
        confirmLabel={confirmAction?.type === 'delete' ? 'Xóa vĩnh viễn' : 'Xác nhận'}
        isPending={actionMutation.isPending}
      />
    </div>
  );
}

export default HardwaresTab;
