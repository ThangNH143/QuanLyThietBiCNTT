/**
 * client/src/features/devices/DevicesPage.tsx
 * IT Devices Management Page (`/devices`) — Phase 5 (`T5.2` + `T5.3`):
 *  - Multi-dimensional filters (Code, Name, DeviceType, Department, UsageStatus, WarrantyStatus, Purchase Date Range)
 *  - Multi-row checkbox selection for Bulk Offline QR Tag Printing
 *  - Row actions: `[360°]`, `[Clone 1-Click]`, `[QR]`, `[Edit Quick Config]`, `[Toggle Status]`, `[Delete (Admin)]`
 *  - Deep-link QR auto-open: `/devices?profileId=<id>` opens `<Profile360Modal>` automatically (Desktop & Mobile 390×844)
 *  - RBAC via `<RequireRole>` matching docs/PRD.md Section 2.2
 * Reference: docs/PRD.md Section 3.3, docs/API-CONTRACTS.md Section 3.3, docs/UI-DESIGN.md Section 4.3.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Copy,
  Edit3,
  Eye,
  FileSpreadsheet,
  PauseCircle,
  PlayCircle,
  Plus,
  QrCode,
  Trash2
} from 'lucide-react';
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
import { formatDateVi, formatMonthYearVi } from '../../shared/formatters';
import {
  deleteDeviceApi,
  fetchDepartmentsDropdown,
  fetchDevicesPaged,
  fetchDeviceTypesDropdown,
  toggleDeviceApi,
  type DeviceRow
} from './api';
import { DeviceModal, type DeviceModalMode } from './components/DeviceModal';
import { Profile360Modal } from './components/Profile360Modal';
import { BulkImportModal } from './components/BulkImportModal';
import { QrPrintModal } from './components/QrPrintModal';

const USAGE_STATUS_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả trạng thái vận hành' },
  { value: 'in_use', label: 'Đang sử dụng' },
  { value: 'in_stock', label: 'Trong kho' },
  { value: 'under_repair', label: 'Đang sửa chữa' },
  { value: 'inactive', label: 'Tạm ngưng' }
];

const WARRANTY_STATUS_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả tình trạng bảo hành' },
  { value: 'valid', label: 'Còn bảo hành' },
  { value: 'expiring', label: 'Sắp hết bảo hành' },
  { value: 'expired', label: 'Hết bảo hành' },
  { value: 'none', label: 'Chưa có hạn BH' }
];

export function DevicesPage(): React.ReactElement {
  const { activeRole } = useAuth();
  const canEdit = activeRole === 'admin' || activeRole === 'technician';
  const isAdmin = activeRole === 'admin';
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  // Filter & Pagination state
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [codeFilter, setCodeFilter] = useState<string>('');
  const [nameInput, setNameInput] = useState<string>('');
  const [debouncedName, setDebouncedName] = useState<string>('');
  const [deviceTypeFilter, setDeviceTypeFilter] = useState<string | number | null>('all');
  const [deptFilter, setDeptFilter] = useState<string | number | null>('all');
  const [usageFilter, setUsageFilter] = useState<string | number | null>('all');
  const [warrantyFilter, setWarrantyFilter] = useState<string | number | null>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  // Multi-row QR selection
  const [selectedIds, setSelectedIds] = useState<Set<string | number>>(new Set());

  // Modals state
  const [deviceModalState, setDeviceModalState] = useState<{
    isOpen: boolean;
    mode: DeviceModalMode;
    target: DeviceRow | null;
  }>({ isOpen: false, mode: 'create', target: null });
  const [profile360DeviceId, setProfile360DeviceId] = useState<number | null>(null);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState<boolean>(false);
  const [qrPrintDevices, setQrPrintDevices] = useState<DeviceRow[] | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    type: 'toggle' | 'delete';
    row: DeviceRow;
  } | null>(null);

  // Sync deep-link `/devices?profileId=<id>` (e.g. from LAN QR code scan)
  useEffect(() => {
    const rawProfileId = searchParams.get('profileId');
    if (rawProfileId) {
      const parsed = Number.parseInt(rawProfileId, 10);
      if (Number.isInteger(parsed) && parsed > 0) {
        setProfile360DeviceId(parsed);
      }
    }
  }, [searchParams]);

  const handleCloseProfile360 = (): void => {
    setProfile360DeviceId(null);
    if (searchParams.has('profileId')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('profileId');
      setSearchParams(nextParams, { replace: true });
    }
  };

  const handleOpenProfile360 = (id: number): void => {
    setProfile360DeviceId(id);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('profileId', String(id));
    setSearchParams(nextParams, { replace: true });
  };

  // Queries
  const devicesQuery = useQuery({
    queryKey: [
      'itam-devices',
      page,
      limit,
      codeFilter,
      debouncedName,
      deviceTypeFilter,
      deptFilter,
      usageFilter,
      warrantyFilter,
      startDate,
      endDate
    ],
    queryFn: () =>
      fetchDevicesPaged({
        page,
        limit,
        code: codeFilter.trim() || undefined,
        name: debouncedName.trim() || undefined,
        deviceTypeId:
          deviceTypeFilter && deviceTypeFilter !== 'all' ? Number(deviceTypeFilter) : undefined,
        deptId: deptFilter && deptFilter !== 'all' ? Number(deptFilter) : undefined,
        usageStatus: usageFilter && usageFilter !== 'all' ? String(usageFilter) : undefined,
        warrantyStatus:
          warrantyFilter && warrantyFilter !== 'all' ? String(warrantyFilter) : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined
      })
  });

  const deviceTypesQuery = useQuery({
    queryKey: ['itam-device-types-dropdown'],
    queryFn: () => fetchDeviceTypesDropdown()
  });

  const departmentsQuery = useQuery({
    queryKey: ['core-departments-dropdown'],
    queryFn: () => fetchDepartmentsDropdown()
  });

  const deviceTypeFilterOptions: readonly SearchableSelectOption[] = useMemo(
    () => [
      { value: 'all', label: 'Tất cả loại thiết bị' },
      ...(deviceTypesQuery.data || []).map((dt) => ({
        value: dt.id,
        label: `${dt.code} — ${dt.name}`
      }))
    ],
    [deviceTypesQuery.data]
  );

  const deptFilterOptions: readonly SearchableSelectOption[] = useMemo(
    () => [
      { value: 'all', label: 'Tất cả Khoa / Phòng' },
      ...(departmentsQuery.data || []).map((d) => ({
        value: d.id,
        label: `${d.code} — ${d.name}`
      }))
    ],
    [departmentsQuery.data]
  );

  const actionMutation = useMutation({
    mutationFn: async (act: { type: 'toggle' | 'delete'; row: DeviceRow }) => {
      if (act.type === 'toggle') {
        return toggleDeviceApi(act.row.id, act.row.rowVersion);
      }
      return deleteDeviceApi(act.row.id);
    },
    onSuccess: (_res, vars) => {
      showToast({
        title:
          vars.type === 'delete'
            ? 'Đã xóa Thiết bị'
            : vars.row.isInactive
              ? 'Đã kích hoạt lại Thiết bị'
              : 'Đã tạm ngưng Thiết bị',
        description: `${vars.row.code} — ${vars.row.name}`,
        variant: 'success'
      });
      setConfirmAction(null);
      void queryClient.invalidateQueries({ queryKey: ['itam-devices'] });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        showToast({ title: 'Thao tác thất bại', description: err.message, variant: 'error' });
      }
    }
  });

  const selectedDeviceRows = useMemo(() => {
    const items = devicesQuery.data?.items || [];
    return items.filter((d) => selectedIds.has(d.id));
  }, [devicesQuery.data?.items, selectedIds]);

  const invalidateDevices = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['itam-devices'] });
    void queryClient.invalidateQueries({ queryKey: ['itam-hardware-units'] });
    void queryClient.invalidateQueries({ queryKey: ['itam-dashboard-summary'] });
  };

  const columns: readonly DataTableColumn<DeviceRow>[] = useMemo(
    () => [
      {
        key: 'code',
        header: 'Mã TB',
        width: '135px',
        sticky: 'left',
        render: (row) => (
          <button
            type="button"
            onClick={() => handleOpenProfile360(row.id)}
            className="text-left font-mono text-xs font-bold text-[#00548F] hover:underline"
          >
            {row.code}
          </button>
        )
      },
      {
        key: 'name',
        header: 'Tên Thiết bị',
        minWidth: '210px',
        render: (row) => (
          <div>
            <div className="text-xs font-semibold text-[#0F172A]">{row.name}</div>
            {row.note && (
              <div className="max-w-[240px] truncate text-[11px] text-[#64748B]" title={row.note}>
                {row.note}
              </div>
            )}
          </div>
        )
      },
      {
        key: 'deviceType',
        header: 'Loại',
        width: '135px',
        render: (row) => (
          <span className="inline-flex rounded-md bg-[#F1F5F9] px-2 py-0.5 text-xs font-medium text-[#334155]">
            {row.deviceTypeName || '—'}
          </span>
        )
      },
      {
        key: 'department',
        header: 'Khoa / Phòng đang dùng',
        width: '190px',
        render: (row) =>
          row.currentDeptName ? (
            <div>
              <div className="text-xs font-semibold text-[#005A9C]">{row.currentDeptName}</div>
              {row.currentDeptCode && (
                <div className="font-mono text-[10px] text-[#64748B]">{row.currentDeptCode}</div>
              )}
            </div>
          ) : (
            <span className="text-xs italic text-[#94A3B8]">Trong kho CNTT</span>
          )
      },
      {
        key: 'hardwareSummary',
        header: 'Cấu hình tóm tắt',
        minWidth: '220px',
        render: (row) =>
          row.hardwareSummary ? (
            <p
              className="line-clamp-2 max-w-[280px] text-[11px] text-[#334155]"
              title={row.hardwareSummary}
            >
              {row.hardwareSummary}
            </p>
          ) : (
            <span className="text-xs text-[#94A3B8]">—</span>
          )
      },
      {
        key: 'purchaseDate',
        header: 'Ngày mua',
        align: 'center',
        width: '105px',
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
        key: 'usageStatus',
        header: 'Trạng thái',
        align: 'center',
        width: '135px',
        render: (row) => <StatusBadge group="usage" status={row.usageStatus} />
      },
      {
        key: 'actions',
        header: 'Thao tác',
        align: 'center',
        width: isAdmin ? '215px' : canEdit ? '185px' : '95px',
        sticky: 'right',
        render: (row) => (
          <div className="flex items-center justify-center gap-1">
            <button
              type="button"
              onClick={() => handleOpenProfile360(row.id)}
              title="Xem Hồ sơ Thiết bị 360°"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#BAE6FD] bg-[#F0F9FF] text-[#005A9C] hover:bg-[#E0F2FE]"
            >
              <Eye className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setQrPrintDevices([row])}
              title="In Tem QR Tài sản"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              <QrCode className="h-3.5 w-3.5" />
            </button>

            <RequireRole allowedRoles={['admin', 'technician']}>
              <button
                type="button"
                onClick={() => setDeviceModalState({ isOpen: true, mode: 'clone', target: row })}
                title="Nhân bản 1-Click (Clone cấu hình)"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#BBF7D0] bg-[#F0FDF4] text-[#0B8A5C] hover:bg-[#DCFCE7]"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDeviceModalState({ isOpen: true, mode: 'edit', target: row })}
                title="Sửa thiết bị & bổ sung linh kiện"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#005A9C] hover:bg-[#EFF6FF]"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setConfirmAction({ type: 'toggle', row })}
                title={row.isInactive ? 'Kích hoạt lại' : 'Tạm ngưng thiết bị'}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#B45309] hover:bg-[#FEF3C7]"
              >
                {row.isInactive ? (
                  <PlayCircle className="h-3.5 w-3.5 text-[#0B8A5C]" />
                ) : (
                  <PauseCircle className="h-3.5 w-3.5" />
                )}
              </button>
            </RequireRole>

            <RequireRole allowedRoles={['admin']}>
              <button
                type="button"
                onClick={() => setConfirmAction({ type: 'delete', row })}
                title="Xóa thiết bị (chỉ Admin)"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#FECACA] bg-white text-[#DC2626] hover:bg-[#FEE2E2]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </RequireRole>
          </div>
        )
      }
    ],
    [canEdit, isAdmin]
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Danh sách Thiết bị CNTT"
        subtitle="Cấu hình nhanh 1 bước, Nhân bản 1-Click, Nhập hàng loạt CSV Dry-run, Hồ sơ 360° & In Tem QR Offline"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={selectedDeviceRows.length === 0}
              onClick={() => setQrPrintDevices(selectedDeviceRows)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#005A9C] px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-[#004475] disabled:opacity-50"
            >
              <QrCode className="h-4 w-4" />
              <span>In Tem QR đã chọn ({selectedDeviceRows.length})</span>
            </button>

            <RequireRole allowedRoles={['admin', 'technician']}>
              <button
                type="button"
                onClick={() => setIsBulkImportOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#005A9C] bg-white px-3.5 text-xs font-semibold text-[#005A9C] hover:bg-[#EFF6FF]"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span>Nhập Excel / CSV</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setDeviceModalState({ isOpen: true, mode: 'create', target: null })
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-[#09704A]"
              >
                <Plus className="h-4 w-4" />
                <span>Thêm Thiết bị</span>
              </button>
            </RequireRole>
          </div>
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
        searchPlaceholder="Tìm theo tên thiết bị..."
        onReset={() => {
          setCodeFilter('');
          setNameInput('');
          setDebouncedName('');
          setDeviceTypeFilter('all');
          setDeptFilter('all');
          setUsageFilter('all');
          setWarrantyFilter('all');
          setStartDate('');
          setEndDate('');
          setPage(1);
        }}
      >
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#475569]">Mã thiết bị</label>
          <input
            type="text"
            value={codeFilter}
            onChange={(e) => {
              setCodeFilter(e.target.value);
              setPage(1);
            }}
            placeholder="VD: CAP-01, MT-..."
            className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs focus:border-[#005A9C] focus:outline-none"
          />
        </div>

        <SearchableSelect
          label="Loại thiết bị"
          options={deviceTypeFilterOptions}
          value={deviceTypeFilter}
          onChange={(v) => {
            setDeviceTypeFilter(v);
            setPage(1);
          }}
        />

        <SearchableSelect
          label="Khoa / Phòng đang dùng"
          options={deptFilterOptions}
          value={deptFilter}
          onChange={(v) => {
            setDeptFilter(v);
            setPage(1);
          }}
        />

        <SearchableSelect
          label="Trạng thái vận hành"
          options={USAGE_STATUS_OPTIONS}
          value={usageFilter}
          onChange={(v) => {
            setUsageFilter(v);
            setPage(1);
          }}
        />

        <SearchableSelect
          label="Tình trạng Bảo hành"
          options={WARRANTY_STATUS_OPTIONS}
          value={warrantyFilter}
          onChange={(v) => {
            setWarrantyFilter(v);
            setPage(1);
          }}
        />

        <DateInput
          label="Mua từ ngày"
          value={startDate}
          onChange={(iso) => {
            setStartDate(iso);
            setPage(1);
          }}
        />

        <DateInput
          label="Mua đến ngày"
          value={endDate}
          onChange={(iso) => {
            setEndDate(iso);
            setPage(1);
          }}
        />
      </FilterCard>

      <DataTable
        columns={columns}
        data={devicesQuery.data?.items || []}
        rowKey={(row) => row.id}
        isLoading={devicesQuery.isLoading}
        selectable
        selectedKeys={selectedIds}
        onSelectionChange={setSelectedIds}
        emptyTitle="Không tìm thấy thiết bị CNTT phù hợp"
        emptyDescription="Thử thay đổi bộ lọc Khoa/Phòng, Trạng thái hoặc xóa từ khóa tìm kiếm."
        pagination={{
          page,
          limit,
          totalItems: devicesQuery.data?.pagination.totalItems ?? 0,
          onPageChange: (nextPage) => {
            setPage(nextPage);
            setSelectedIds(new Set());
          },
          onLimitChange: (newLimit) => {
            setLimit(newLimit);
            setPage(1);
            setSelectedIds(new Set());
          }
        }}
      />

      {/* Quick Config Create / Edit / 1-Click Clone Modal */}
      <DeviceModal
        isOpen={deviceModalState.isOpen}
        mode={deviceModalState.mode}
        targetDevice={deviceModalState.target}
        onClose={() => setDeviceModalState((prev) => ({ ...prev, isOpen: false }))}
        onSaved={invalidateDevices}
      />

      {/* 360° Device Lifecycle Profile Modal (Desktop & Mobile QR) */}
      <Profile360Modal
        deviceId={profile360DeviceId}
        onClose={handleCloseProfile360}
        onPrintQr={(dev) => setQrPrintDevices([dev])}
        onClone={(dev) => setDeviceModalState({ isOpen: true, mode: 'clone', target: dev })}
      />

      {/* Bulk CSV Dry-run Import Modal */}
      <BulkImportModal
        isOpen={isBulkImportOpen}
        onClose={() => setIsBulkImportOpen(false)}
        onCommitted={invalidateDevices}
      />

      {/* Offline QR Tag Print Preview Modal */}
      <QrPrintModal
        isOpen={Boolean(qrPrintDevices && qrPrintDevices.length > 0)}
        devices={qrPrintDevices || []}
        onClose={() => setQrPrintDevices(null)}
      />

      {/* Toggle / Delete Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          if (confirmAction) actionMutation.mutate(confirmAction);
        }}
        title={
          confirmAction?.type === 'delete'
            ? 'Xác nhận xóa Thiết bị CNTT'
            : confirmAction?.row.isInactive
              ? 'Kích hoạt lại Thiết bị'
              : 'Tạm ngưng Thiết bị'
        }
        description={
          confirmAction?.type === 'delete'
            ? `Xóa vĩnh viễn thiết bị "${confirmAction.row.code} — ${confirmAction.row.name}"? Hệ thống sẽ tự động chặn (409) nếu thiết bị đã có cấu hình linh kiện, lịch sử bàn giao hoặc phiếu sửa chữa.`
            : `Xác nhận đổi trạng thái hoạt động của thiết bị "${confirmAction?.row.code} — ${confirmAction?.row.name}"?`
        }
        variant={confirmAction?.type === 'delete' ? 'danger' : 'primary'}
        confirmLabel={confirmAction?.type === 'delete' ? 'Xóa vĩnh viễn' : 'Xác nhận'}
        isPending={actionMutation.isPending}
      />
    </div>
  );
}

export default DevicesPage;
