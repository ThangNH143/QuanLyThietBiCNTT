/**
 * client/src/features/hardware/DeviceHardwareTab.tsx
 * Tab 4 of `/hardware`: Gán / Gỡ linh kiện (`dbo.Devices_HardwareUnits`).
 * - Displays grouped active hardware units per device with `attachedDate` and `isUnderRepair` badge.
 * - Supports Diff-based multi-unit assignment preserving `attachedDate` and blocking detach of units under open repair (409).
 * - Supports quick soft-detach per unit (`DELETE /api/v1/itam/device-hardware/:deviceId/units/:unitId`).
 * - RBAC: Viewer = Read-only; Technician & Admin = Attach / Edit / Detach.
 */

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, Plus, Search, Unlink, Wrench } from 'lucide-react';
import {
  ConfirmDialog,
  DataTable,
  FilterCard,
  Modal,
  RequireRole,
  SearchableSelect,
  useToast,
  type DataTableColumn,
  type SearchableSelectOption
} from '../../design-system';
import { ApiClientError } from '../../shared/apiClient';
import { useAuth } from '../../shared/authContext';
import { formatDateVi, removeVietnameseTones } from '../../shared/formatters';
import {
  detachHardwareUnitApi,
  fetchAssignedHardwareByDevice,
  fetchAvailableHardwareUnits,
  fetchDeviceHardwarePaged,
  fetchUngroupedDevices,
  updateAssignedHardwareApi,
  type DeviceHardwareGroupRow,
  type DeviceHardwareUnitItem
} from './api';

export function DeviceHardwareTab(): React.ReactElement {
  const { activeRole } = useAuth();
  const canEdit = activeRole === 'admin' || activeRole === 'technician';
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [deviceInput, setDeviceInput] = useState<string>('');
  const [debouncedDevice, setDebouncedDevice] = useState<string>('');
  const [hwKeyword, setHwKeyword] = useState<string>('');

  // Modal state for Assign/Edit
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('edit');
  const [selectedDeviceId, setSelectedDeviceId] = useState<number | null>(null);
  const [selectedDeviceLabel, setSelectedDeviceLabel] = useState<string>('');
  const [selectedUnitIds, setSelectedUnitIds] = useState<number[]>([]);
  const [lockedRepairUnitIds, setLockedRepairUnitIds] = useState<Set<number>>(new Set());
  const [unitSearchText, setUnitSearchText] = useState<string>('');

  // Quick detach confirmation
  const [detachConfirm, setDetachConfirm] = useState<{
    deviceId: number;
    deviceCode: string;
    unit: DeviceHardwareUnitItem;
  } | null>(null);

  const listQuery = useQuery({
    queryKey: ['itam-device-hardware', page, limit, debouncedDevice, hwKeyword],
    queryFn: () =>
      fetchDeviceHardwarePaged({
        page,
        limit,
        deviceName: debouncedDevice.trim() || undefined,
        hardwareKeyword: hwKeyword.trim() || undefined
      })
  });

  const ungroupedDevicesQuery = useQuery({
    queryKey: ['itam-device-hardware-ungrouped'],
    queryFn: () => fetchUngroupedDevices(),
    enabled: isModalOpen && modalMode === 'create'
  });

  const availableUnitsQuery = useQuery({
    queryKey: ['itam-device-hardware-available', modalMode === 'edit' ? selectedDeviceId : null],
    queryFn: () =>
      fetchAvailableHardwareUnits({
        deviceId: modalMode === 'edit' ? selectedDeviceId : null
      }),
    enabled: isModalOpen
  });

  const ungroupedOptions: readonly SearchableSelectOption[] = useMemo(
    () =>
      (ungroupedDevicesQuery.data || []).map((d) => ({
        value: d.id,
        label: `${d.code} — ${d.name}${d.deviceType ? ` (${d.deviceType})` : ''}`
      })),
    [ungroupedDevicesQuery.data]
  );

  const filteredAvailableUnits = useMemo(() => {
    const items = availableUnitsQuery.data || [];
    const q = removeVietnameseTones(unitSearchText);
    if (!q) return items;
    return items.filter((u) => {
      const hay = removeVietnameseTones(
        `${u.code || ''} ${u.hardwareName || ''} ${u.serialNumber || ''}`
      );
      return hay.includes(q);
    });
  }, [availableUnitsQuery.data, unitSearchText]);

  const saveAssignedMutation = useMutation({
    mutationFn: async () => {
      if (!selectedDeviceId) {
        throw new ApiClientError({
          status: 400,
          code: 'VALIDATION_ERROR',
          message: 'Vui lòng chọn thiết bị cần gắn linh kiện.'
        });
      }
      return updateAssignedHardwareApi(selectedDeviceId, selectedUnitIds);
    },
    onSuccess: () => {
      showToast({
        title: 'Đã cập nhật gắn / gỡ linh kiện',
        description: 'Thuật toán diff đã bảo toàn nguyên vẹn ngày gắn (attachedDate) của các linh kiện giữ lại.',
        variant: 'success'
      });
      setIsModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['itam-device-hardware'] });
      void queryClient.invalidateQueries({ queryKey: ['itam-hardware-units'] });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        showToast({
          title: 'Không thể cập nhật gắn / gỡ linh kiện',
          description: err.message,
          variant: 'error'
        });
      }
    }
  });

  const detachMutation = useMutation({
    mutationFn: async (target: { deviceId: number; unit: DeviceHardwareUnitItem }) =>
      detachHardwareUnitApi(target.deviceId, target.unit.id),
    onSuccess: (_res, vars) => {
      showToast({
        title: 'Đã gỡ mềm linh kiện khỏi thiết bị',
        description: `Linh kiện ${vars.unit.code || `#${vars.unit.id}`} đã trở về kho linh kiện (lưu lịch sử detachedDate).`,
        variant: 'success'
      });
      setDetachConfirm(null);
      void queryClient.invalidateQueries({ queryKey: ['itam-device-hardware'] });
      void queryClient.invalidateQueries({ queryKey: ['itam-hardware-units'] });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        showToast({ title: 'Không thể gỡ linh kiện', description: err.message, variant: 'error' });
      }
    }
  });

  const openCreateModal = (): void => {
    setModalMode('create');
    setSelectedDeviceId(null);
    setSelectedDeviceLabel('');
    setSelectedUnitIds([]);
    setLockedRepairUnitIds(new Set());
    setUnitSearchText('');
    setIsModalOpen(true);
  };

  const openEditModal = async (row: DeviceHardwareGroupRow): Promise<void> => {
    setModalMode('edit');
    setSelectedDeviceId(row.deviceId);
    setSelectedDeviceLabel(`${row.deviceCode} — ${row.deviceName}`);
    setUnitSearchText('');
    setIsModalOpen(true);

    try {
      const assigned = await fetchAssignedHardwareByDevice(row.deviceId);
      setSelectedUnitIds(assigned.map((u) => u.id));
      setLockedRepairUnitIds(new Set(assigned.filter((u) => u.isUnderRepair).map((u) => u.id)));
    } catch {
      setSelectedUnitIds(row.hardwareUnits.map((u) => u.id));
      setLockedRepairUnitIds(
        new Set(row.hardwareUnits.filter((u) => u.isUnderRepair).map((u) => u.id))
      );
    }
  };

  const toggleUnitSelection = (unitId: number): void => {
    if (lockedRepairUnitIds.has(unitId) && selectedUnitIds.includes(unitId)) {
      showToast({
        title: 'Không thể bỏ chọn linh kiện đang sửa chữa',
        description: 'Linh kiện này đang nằm trong phiếu sửa chữa mở (HTTP 409).',
        variant: 'warning'
      });
      return;
    }
    setSelectedUnitIds((prev) =>
      prev.includes(unitId) ? prev.filter((id) => id !== unitId) : [...prev, unitId]
    );
  };

  const columns: readonly DataTableColumn<DeviceHardwareGroupRow>[] = useMemo(() => {
    const baseCols: DataTableColumn<DeviceHardwareGroupRow>[] = [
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
        key: 'device',
        header: 'Thiết bị CNTT',
        width: '250px',
        render: (row) => (
          <div>
            <div className="font-mono text-xs font-bold text-[#00548F]">{row.deviceCode}</div>
            <div className="text-xs font-semibold text-[#0F172A]">{row.deviceName}</div>
            {row.deviceType && <div className="text-[11px] text-[#64748B]">{row.deviceType}</div>}
          </div>
        )
      },
      {
        key: 'hardwareUnits',
        header: 'Linh kiện đang gắn (Kèm ngày gắn & trạng thái sửa chữa)',
        render: (row) =>
          row.hardwareUnits.length === 0 ? (
            <span className="text-xs italic text-[#94A3B8]">Chưa gắn linh kiện nào</span>
          ) : (
            <div className="flex flex-wrap gap-1.5 py-0.5">
              {row.hardwareUnits.map((unit) => (
                <div
                  key={unit.id}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
                    unit.isUnderRepair
                      ? 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]'
                      : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A]'
                  }`}
                >
                  <span className="font-semibold">{unit.hardwareName || 'Linh kiện'}</span>
                  {unit.code && (
                    <span className="font-mono text-[11px] text-[#005A9C]">({unit.code})</span>
                  )}
                  {unit.attachedDate && (
                    <span className="tabular-nums text-[10px] text-[#64748B]">
                      · Gắn {formatDateVi(unit.attachedDate)}
                    </span>
                  )}
                  {unit.isUnderRepair && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#B45309]">
                      <Wrench className="h-3 w-3" /> Đang sửa
                    </span>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      disabled={unit.isUnderRepair}
                      onClick={() =>
                        setDetachConfirm({
                          deviceId: row.deviceId,
                          deviceCode: row.deviceCode,
                          unit
                        })
                      }
                      title={
                        unit.isUnderRepair
                          ? 'Bị khóa gỡ vì đang có phiếu sửa chữa mở'
                          : 'Gỡ mềm linh kiện này khỏi thiết bị'
                      }
                      className="ml-0.5 inline-flex h-4 w-4 items-center justify-center rounded text-[#64748B] hover:bg-[#FEE2E2] hover:text-[#DC2626] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Unlink className="h-3 w-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )
      }
    ];

    if (canEdit) {
      baseCols.push({
        key: 'actions',
        header: 'Thao tác',
        align: 'center',
        width: '150px',
        sticky: 'right',
        render: (row) => (
          <button
            type="button"
            onClick={() => void openEditModal(row)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#005A9C] bg-white px-2.5 text-xs font-semibold text-[#005A9C] hover:bg-[#EFF6FF]"
          >
            <Link2 className="h-3.5 w-3.5" />
            <span>Gán / Gỡ</span>
          </button>
        )
      });
    }

    return baseCols;
  }, [page, limit, canEdit]);

  return (
    <div className="space-y-4">
      <FilterCard
        columns={3}
        searchValue={deviceInput}
        onSearchChange={setDeviceInput}
        onDebouncedSearchChange={(val) => {
          setDebouncedDevice(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm theo mã hoặc tên thiết bị..."
        onReset={() => {
          setDeviceInput('');
          setDebouncedDevice('');
          setHwKeyword('');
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
              <span>Gán linh kiện cho thiết bị mới</span>
            </button>
          </RequireRole>
        }
      >
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#475569]">
            Từ khóa linh kiện (Mã / Tên / Serial)
          </label>
          <input
            type="text"
            value={hwKeyword}
            onChange={(e) => {
              setHwKeyword(e.target.value);
              setPage(1);
            }}
            placeholder="VD: RAM, SSD, LK-..."
            className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs focus:border-[#005A9C] focus:outline-none"
          />
        </div>
      </FilterCard>

      <DataTable
        columns={columns}
        data={listQuery.data?.items || []}
        rowKey={(row) => row.deviceId}
        isLoading={listQuery.isLoading}
        emptyTitle="Không tìm thấy thiết bị phù hợp"
        emptyDescription="Thử thay đổi bộ lọc thiết bị hoặc từ khóa linh kiện."
        pagination={{
          page,
          limit,
          totalItems: listQuery.data?.pagination.totalItems ?? 0,
          onPageChange: setPage,
          onLimitChange: (newLimit) => {
            setLimit(newLimit);
            setPage(1);
          }
        }}
      />

      {/* Diff Attach/Detach Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={
          modalMode === 'edit'
            ? `Cấu hình Gán / Gỡ linh kiện: ${selectedDeviceLabel}`
            : 'Gán linh kiện cho Thiết bị chưa có cấu hình'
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
              type="button"
              disabled={saveAssignedMutation.isPending || !selectedDeviceId}
              onClick={() => saveAssignedMutation.mutate()}
              className="inline-flex h-9 items-center rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white hover:bg-[#09704A] disabled:opacity-60"
            >
              {saveAssignedMutation.isPending
                ? 'Đang cập nhật...'
                : `Lưu cấu hình (${selectedUnitIds.length} linh kiện)`}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {modalMode === 'create' && (
            <SearchableSelect
              label="Chọn Thiết bị chưa gắn linh kiện (*)"
              options={ungroupedOptions}
              value={selectedDeviceId}
              onChange={(v) => setSelectedDeviceId(v ? Number(v) : null)}
              placeholder="Tìm mã hoặc tên thiết bị..."
            />
          )}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-semibold text-[#334155]">
                Danh sách Cá thể linh kiện khả dụng ({selectedUnitIds.length} đang chọn)
              </label>
              <span className="text-[11px] text-[#64748B]">
                Linh kiện giữ nguyên sẽ bảo toàn `attachedDate`
              </span>
            </div>

            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#94A3B8]" />
              <input
                type="text"
                value={unitSearchText}
                onChange={(e) => setUnitSearchText(e.target.value)}
                placeholder="Lọc nhanh theo mã cá thể, tên mẫu hoặc serial..."
                className="h-8 w-full rounded-lg border border-[#CBD5E1] pl-8 pr-3 text-xs focus:border-[#005A9C] focus:outline-none"
              />
            </div>

            <div className="max-h-72 overflow-y-auto rounded-lg border border-[#E2E8F0] divide-y divide-[#F1F5F9]">
              {availableUnitsQuery.isLoading ? (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  Đang tải danh sách linh kiện...
                </div>
              ) : filteredAvailableUnits.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  Không có cá thể linh kiện khả dụng phù hợp.
                </div>
              ) : (
                filteredAvailableUnits.slice(0, 150).map((unit) => {
                  const checked = selectedUnitIds.includes(unit.id);
                  const locked = lockedRepairUnitIds.has(unit.id);
                  return (
                    <label
                      key={unit.id}
                      className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[#F8FAFC] ${
                        checked ? 'bg-[#EFF6FF]/60' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={locked}
                          onChange={() => toggleUnitSelection(unit.id)}
                          className="h-4 w-4 rounded border-[#CBD5E1] text-[#005A9C] focus:ring-[#005A9C]"
                        />
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#0F172A]">
                            {unit.hardwareName || 'Linh kiện'}{' '}
                            <span className="font-mono text-[#005A9C]">
                              ({unit.code || `#${unit.id}`})
                            </span>
                          </div>
                          <div className="text-[11px] text-[#64748B]">
                            Serial: {unit.serialNumber || '—'} · BH:{' '}
                            {formatDateVi(unit.warrantyDate)}
                          </div>
                        </div>
                      </div>
                      {locked && (
                        <span className="shrink-0 rounded bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-semibold text-[#92400E]">
                          Đang sửa (Khóa gỡ)
                        </span>
                      )}
                    </label>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(detachConfirm)}
        onClose={() => setDetachConfirm(null)}
        onConfirm={() => {
          if (detachConfirm) {
            detachMutation.mutate({
              deviceId: detachConfirm.deviceId,
              unit: detachConfirm.unit
            });
          }
        }}
        title="Xác nhận gỡ linh kiện khỏi thiết bị"
        description={
          detachConfirm
            ? `Gỡ mềm linh kiện "${detachConfirm.unit.hardwareName} (${detachConfirm.unit.code})" khỏi thiết bị ${detachConfirm.deviceCode}? Lịch sử gắn/gỡ sẽ được giữ lại và linh kiện sẽ quay về kho.`
            : ''
        }
        variant="danger"
        confirmLabel="Gỡ linh kiện"
        isPending={detachMutation.isPending}
      />
    </div>
  );
}

export default DeviceHardwareTab;
