/**
 * client/src/features/repairs/components/RepairModal.tsx
 * Create / Edit Repair Ticket Modal:
 *  - Multi-select up to 20 hardware units with live Warranty `<StatusBadge>` next to every unit
 *  - Shows locked badge for units already in another open repair
 *  - 1-Click Checkbox when status = `completed`: "Tháo linh kiện hỏng trong phiếu khỏi máy & đánh dấu Tạm ngưng"
 *    (`detachAndDeactivateUnits: true` -> 1 atomic SQL Transaction)
 *  - Handles `409 CONCURRENT_MODIFICATION` with `[Tải lại dữ liệu mới nhất]` button
 * Reference: docs/API-CONTRACTS.md Section 3.5 & docs/UI-DESIGN.md Section 4.4.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, Cpu, Lock, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import {
  DateInput,
  Modal,
  SearchableSelect,
  StatusBadge,
  useToast,
  type SearchableSelectOption
} from '../../../design-system';
import { ApiClientError } from '../../../shared/apiClient';
import { formatMonthYearVi, removeVietnameseTones } from '../../../shared/formatters';
import {
  createRepairApi,
  fetchAvailableDevicesForRepair,
  fetchHardwareUnitsForRepair,
  fetchRepairById,
  fetchRepairTechnicians,
  updateRepairApi,
  type RepairDetail,
  type RepairHardwareUnitItem,
  type RepairStatus
} from '../api';

export interface RepairModalProps {
  isOpen: boolean;
  editRepairId: number | null;
  onClose: () => void;
  onSaved: (saved: RepairDetail, isEdit: boolean) => void;
}

const MAX_REPAIR_UNITS = 20;

const REPAIR_STATUS_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'opened', label: 'Mới tiếp nhận (opened)' },
  { value: 'in-progress', label: 'Đang sửa chữa (in-progress)' },
  { value: 'completed', label: 'Hoàn tất (completed)' },
  { value: 'canceled', label: 'Hủy bỏ (canceled)' }
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toIsoDatePart(iso: string | null | undefined): string {
  if (!iso) return '';
  return iso.slice(0, 10);
}

export function RepairModal({
  isOpen,
  editRepairId,
  onClose,
  onSaved
}: RepairModalProps): React.ReactElement {
  const isEdit = Boolean(editRepairId);
  const { showToast } = useToast();

  const [deviceId, setDeviceId] = useState<string | number | null>(null);
  const [selectedUnitIds, setSelectedUnitIds] = useState<number[]>([]);
  const [unitSearch, setUnitSearch] = useState<string>('');
  const [userCreateName, setUserCreateName] = useState<string>('');
  const [brokenDate, setBrokenDate] = useState<string>(getTodayIso());
  const [userResolveId, setUserResolveId] = useState<string | number | null>(null);
  const [repairDate, setRepairDate] = useState<string>('');
  const [status, setStatus] = useState<RepairStatus>('opened');
  const [note, setNote] = useState<string>('');
  const [rowVersion, setRowVersion] = useState<string | null>(null);
  const [detachAndDeactivateUnits, setDetachAndDeactivateUnits] = useState<boolean>(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>('');
  const [isConcurrentConflict, setIsConcurrentConflict] = useState<boolean>(false);
  const [isReloadingLatest, setIsReloadingLatest] = useState<boolean>(false);

  const detailQuery = useQuery({
    queryKey: ['itam-repair-detail', editRepairId],
    queryFn: () => fetchRepairById(editRepairId!),
    enabled: isOpen && Boolean(editRepairId)
  });

  const availableDevicesQuery = useQuery({
    queryKey: ['itam-repair-available-devices', isOpen],
    queryFn: fetchAvailableDevicesForRepair,
    enabled: isOpen && !isEdit
  });

  const techniciansQuery = useQuery({
    queryKey: ['itam-repair-technicians'],
    queryFn: fetchRepairTechnicians,
    enabled: isOpen
  });

  const activeDeviceId = isEdit
    ? detailQuery.data?.deviceId ?? null
    : deviceId
      ? Number(deviceId)
      : null;

  const deviceUnitsQuery = useQuery({
    queryKey: ['itam-repair-device-units', activeDeviceId, editRepairId ?? null],
    queryFn: () => fetchHardwareUnitsForRepair(activeDeviceId!, editRepairId ?? null),
    enabled: isOpen && Boolean(activeDeviceId)
  });

  // Reset form cleanly whenever modal opens/closes or editRepairId changes
  useEffect(() => {
    if (!isOpen) return;
    setFieldErrors({});
    setFormError('');
    setIsConcurrentConflict(false);
    setUnitSearch('');
    setDetachAndDeactivateUnits(false);
    setDeviceId(null);
    setSelectedUnitIds([]);
    setUserCreateName('');
    setBrokenDate(getTodayIso());
    setUserResolveId(null);
    setRepairDate('');
    setStatus('opened');
    setNote('');
    setRowVersion(null);
  }, [isOpen, isEdit, editRepairId]);

  useEffect(() => {
    if (!isOpen || !isEdit || !detailQuery.data) return;
    const d = detailQuery.data;
    setDeviceId(d.deviceId);
    setSelectedUnitIds(d.hardwareUnitIds || []);
    setUserCreateName(d.userCreateName || '');
    setBrokenDate(toIsoDatePart(d.brokenDate) || getTodayIso());
    setUserResolveId(d.userResolveId ?? null);
    setRepairDate(toIsoDatePart(d.repairDate));
    setStatus(d.status);
    setNote(d.note || '');
    setRowVersion(d.rowVersion);
    setDetachAndDeactivateUnits(false);
  }, [isOpen, isEdit, detailQuery.data]);

  // Auto-fill repairDate with today when switching to completed/canceled if empty
  const handleStatusChange = (nextStatus: RepairStatus): void => {
    setStatus(nextStatus);
    if ((nextStatus === 'completed' || nextStatus === 'canceled') && !repairDate) {
      setRepairDate(getTodayIso());
    }
    if (nextStatus !== 'completed') {
      setDetachAndDeactivateUnits(false);
    }
  };

  // Merge active attached units with already-linked units (handles previously detached units on completed tickets)
  const mergedUnits = useMemo<RepairHardwareUnitItem[]>(() => {
    const byId = new Map<number, RepairHardwareUnitItem>();
    for (const u of deviceUnitsQuery.data || []) {
      byId.set(u.id, u);
    }
    if (isEdit && detailQuery.data?.hardwareUnits) {
      for (const linked of detailQuery.data.hardwareUnits) {
        if (!byId.has(linked.id)) {
          byId.set(linked.id, linked);
        }
      }
    }
    return Array.from(byId.values());
  }, [deviceUnitsQuery.data, isEdit, detailQuery.data]);

  const filteredUnits = useMemo(() => {
    const q = removeVietnameseTones(unitSearch);
    if (!q) return mergedUnits;
    return mergedUnits.filter((u) => {
      const text = `${u.hardwareName || ''} ${u.code || ''} ${u.serialNumber || ''}`;
      return removeVietnameseTones(text).includes(q);
    });
  }, [mergedUnits, unitSearch]);

  const deviceOptions = useMemo<SearchableSelectOption[]>(
    () =>
      (availableDevicesQuery.data || []).map((d) => ({
        value: d.id,
        label: `${d.code} — ${d.name}`,
        sublabel: d.deviceType || undefined
      })),
    [availableDevicesQuery.data]
  );

  const technicianOptions = useMemo<SearchableSelectOption[]>(
    () =>
      (techniciansQuery.data || []).map((t) => ({
        value: t.id,
        label: t.name,
        sublabel: t.code || t.deptCode || undefined
      })),
    [techniciansQuery.data]
  );

  const toggleUnitSelection = (unit: RepairHardwareUnitItem): void => {
    if (unit.isLocked && !selectedUnitIds.includes(unit.id)) {
      return;
    }
    setSelectedUnitIds((prev) => {
      if (prev.includes(unit.id)) {
        return prev.filter((id) => id !== unit.id);
      }
      if (prev.length >= MAX_REPAIR_UNITS) {
        showToast({
          title: `Chỉ được chọn tối đa ${MAX_REPAIR_UNITS} linh kiện mỗi phiếu sửa chữa`,
          variant: 'warning'
        });
        return prev;
      }
      return [...prev, unit.id];
    });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (isEdit && editRepairId) {
        return updateRepairApi(editRepairId, {
          deviceId: Number(activeDeviceId),
          hardwareUnitIds: selectedUnitIds,
          brokenDate,
          repairDate: repairDate.trim() ? repairDate.trim() : null,
          status,
          note: note.trim(),
          userCreateName: userCreateName.trim() || null,
          userResolveId: userResolveId ? Number(userResolveId) : null,
          rowVersion,
          detachAndDeactivateUnits: status === 'completed' ? detachAndDeactivateUnits : false
        });
      }
      return createRepairApi({
        deviceId: Number(deviceId),
        hardwareUnitIds: selectedUnitIds,
        brokenDate,
        repairDate: repairDate.trim() ? repairDate.trim() : null,
        status,
        note: note.trim(),
        userCreateName: userCreateName.trim() || null,
        userResolveId: userResolveId ? Number(userResolveId) : null
      });
    },
    onSuccess: (saved) => {
      showToast({
        title: saved.detachedAndDeactivatedUnits
          ? 'Đã hoàn tất sửa chữa & tháo khóa linh kiện hỏng'
          : isEdit
            ? 'Đã cập nhật phiếu sửa chữa'
            : 'Đã tạo phiếu sửa chữa mới',
        description: `Phiếu #${saved.id} — ${saved.deviceCode || ''} (${saved.hardwareUnitIds.length} linh kiện)`,
        variant: 'success'
      });
      onSaved(saved, isEdit);
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setFieldErrors(err.fieldErrors || {});
        setFormError(err.message);
        if (err.status === 409 && err.code === 'CONCURRENT_MODIFICATION') {
          setIsConcurrentConflict(true);
        }
      } else {
        setFormError('Không thể lưu phiếu sửa chữa. Vui lòng thử lại.');
      }
    }
  });

  const handleReloadLatest = async (): Promise<void> => {
    if (!editRepairId) return;
    setIsReloadingLatest(true);
    try {
      const latest = await fetchRepairById(editRepairId);
      setSelectedUnitIds(latest.hardwareUnitIds || []);
      setUserCreateName(latest.userCreateName || '');
      setBrokenDate(toIsoDatePart(latest.brokenDate));
      setUserResolveId(latest.userResolveId ?? null);
      setRepairDate(toIsoDatePart(latest.repairDate));
      setStatus(latest.status);
      setNote(latest.note || '');
      setRowVersion(latest.rowVersion);
      setIsConcurrentConflict(false);
      setFormError('');
      showToast({ title: 'Đã tải lại phiên bản phiếu sửa chữa mới nhất', variant: 'info' });
    } catch {
      showToast({ title: 'Không thể tải lại phiếu sửa chữa', variant: 'error' });
    } finally {
      setIsReloadingLatest(false);
    }
  };

  const handleSubmit = (): void => {
    const errors: Record<string, string> = {};
    if (!activeDeviceId) {
      errors.deviceId = 'Vui lòng chọn thiết bị cần sửa chữa.';
    }
    if (!brokenDate) {
      errors.brokenDate = 'Vui lòng nhập ngày hư hỏng.';
    }
    if ((status === 'completed' || status === 'canceled') && !repairDate) {
      errors.repairDate = 'Trạng thái Hoàn tất / Hủy bỏ bắt buộc nhập ngày sửa chữa.';
    }
    if (repairDate && brokenDate && repairDate < brokenDate) {
      errors.repairDate = 'Ngày sửa chữa không được nhỏ hơn ngày hư hỏng.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setFormError('');
    setIsConcurrentConflict(false);
    saveMutation.mutate();
  };

  const hasActiveSelectedUnits = useMemo(() => {
    if (selectedUnitIds.length === 0) return false;
    const byId = new Map(mergedUnits.map((u) => [u.id, u]));
    return selectedUnitIds.some((id) => !byId.get(id)?.isInactive);
  }, [selectedUnitIds, mergedUnits]);

  const showDetachCheckbox =
    status === 'completed' && selectedUnitIds.length > 0 && isEdit && hasActiveSelectedUnits;
  const showAlreadyDetachedNotice =
    status === 'completed' && selectedUnitIds.length > 0 && isEdit && !hasActiveSelectedUnits;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? `Cập nhật Phiếu sửa chữa #${editRepairId}` : 'Tạo Phiếu sửa chữa Thiết bị'}
      subtitle="Hỗ trợ chọn tối đa 20 linh kiện hư hỏng kèm trạng thái Bảo hành & 1-Click tháo linh kiện hỏng khi hoàn tất"
      size="xl"
      confirmLabel={isEdit ? 'Lưu phiếu sửa chữa' : 'Tạo phiếu sửa chữa'}
      isPending={saveMutation.isPending}
      onConfirm={isEdit && (detailQuery.isLoading || detailQuery.isError) ? undefined : handleSubmit}
    >
      {isEdit && detailQuery.isLoading ? (
        <div className="py-12 text-center text-xs text-[#64748B]">
          Đang tải chi tiết phiếu sửa chữa...
        </div>
      ) : isEdit && detailQuery.isError ? (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-6 text-center text-xs text-[#991B1B]">
          Không thể tải chi tiết phiếu sửa chữa #{editRepairId}. Vui lòng đóng và thử lại.
        </div>
      ) : (
        <div className="space-y-4">
          {isConcurrentConflict && (
            <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-3.5 text-xs text-[#991B1B]">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                <div className="flex-1">
                  <p className="font-bold">Xung đột ghi đè đồng thời (409 CONCURRENT_MODIFICATION)</p>
                  <p className="mt-0.5">
                    Phiếu sửa chữa này vừa được kỹ thuật viên khác cập nhật. Vui lòng tải lại dữ
                    liệu mới nhất trước khi lưu.
                  </p>
                  <button
                    type="button"
                    disabled={isReloadingLatest}
                    onClick={() => void handleReloadLatest()}
                    className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 text-xs font-semibold text-white hover:bg-[#B91C1C]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isReloadingLatest ? 'animate-spin' : ''}`} />
                    <span>Tải lại dữ liệu mới nhất</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {formError && !isConcurrentConflict && (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]">
              {formError}
            </div>
          )}

          {/* Section 1: Device Selection */}
          {isEdit && detailQuery.data ? (
            <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-semibold uppercase text-[#64748B]">
                    Thiết bị đang sửa chữa
                  </span>
                  <p className="mt-0.5 font-bold text-[#00548F]">
                    {detailQuery.data.deviceCode} — {detailQuery.data.deviceName}
                    {detailQuery.data.deviceType ? ` (${detailQuery.data.deviceType})` : ''}
                  </p>
                </div>
                <span className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#475569]">
                  Khoa/Phòng: {detailQuery.data.deptName || 'Trong kho CNTT'}
                </span>
              </div>
            </div>
          ) : (
            <SearchableSelect
              label="Chọn thiết bị cần sửa chữa (*)"
              options={deviceOptions}
              value={deviceId}
              onChange={(val) => {
                setDeviceId(val);
                setSelectedUnitIds([]);
                if (fieldErrors.deviceId) {
                  setFieldErrors((prev) => ({ ...prev, deviceId: '' }));
                }
              }}
              placeholder={
                availableDevicesQuery.isLoading
                  ? 'Đang tải danh sách thiết bị...'
                  : 'Gõ mã hoặc tên thiết bị...'
              }
              error={fieldErrors.deviceId}
            />
          )}

          {/* Section 2: Multi-Select Hardware Units (up to 20) with Warranty Badges */}
          <div className="rounded-xl border border-[#CBD5E1] bg-white p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-[#005A9C]" />
                <div>
                  <h4 className="text-xs font-bold text-[#0F172A]">
                    Chọn linh kiện hư hỏng (tối đa {MAX_REPAIR_UNITS} linh kiện)
                  </h4>
                  <p className="text-[11px] text-[#64748B]">
                    Để trống nếu sửa chữa tổng thể toàn bộ thiết bị. Kiểm tra badge Bảo hành trước
                    khi thay thế.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-[#E0F2FE] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#00548F]">
                  Đã chọn: {selectedUnitIds.length} / {MAX_REPAIR_UNITS}
                </span>
                {selectedUnitIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedUnitIds([])}
                    className="rounded border border-[#CBD5E1] px-2 py-0.5 text-[11px] font-semibold text-[#475569] hover:bg-[#F1F5F9]"
                  >
                    Bỏ chọn hết
                  </button>
                )}
              </div>
            </div>

            {!activeDeviceId ? (
              <p className="py-6 text-center text-xs text-[#64748B]">
                Vui lòng chọn thiết bị phía trên để hiển thị danh sách linh kiện đang gắn kèm tình
                trạng bảo hành.
              </p>
            ) : deviceUnitsQuery.isLoading ? (
              <p className="py-6 text-center text-xs text-[#64748B]">
                Đang tải danh sách linh kiện của thiết bị...
              </p>
            ) : mergedUnits.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#64748B]">
                Thiết bị này chưa gắn cá thể linh kiện rời nào (phiếu sẽ ghi nhận sửa chữa toàn bộ
                thiết bị).
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
                  <input
                    type="text"
                    value={unitSearch}
                    onChange={(e) => setUnitSearch(e.target.value)}
                    placeholder="Lọc nhanh linh kiện theo tên, mã cá thể hoặc số Serial..."
                    className="h-8 w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] pr-3 pl-8 text-xs text-[#0F172A] focus:border-[#005A9C] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                  {filteredUnits.map((unit) => {
                    const isChecked = selectedUnitIds.includes(unit.id);
                    const disabled = unit.isLocked && !isChecked;
                    return (
                      <label
                        key={unit.id}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition ${
                          disabled
                            ? 'cursor-not-allowed border-[#E2E8F0] bg-[#F8FAFC] opacity-60'
                            : isChecked
                              ? 'border-[#005A9C] bg-[#EFF6FF]'
                              : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={disabled}
                            onChange={() => toggleUnitSelection(unit)}
                            className="h-4 w-4 rounded border-[#94A3B8] text-[#005A9C] focus:ring-[#005A9C]"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#0F172A]">
                              {unit.hardwareName || 'Linh kiện'}{' '}
                              <span className="font-mono text-[#005A9C]">({unit.code})</span>
                            </p>
                            <p className="text-[11px] text-[#64748B]">
                              Serial: {unit.serialNumber || 'Không có'}
                              {unit.isInactive ? ' · Đã tạm ngưng' : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          {unit.isLocked && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-semibold text-[#92400E]">
                              <Lock className="h-3 w-3" /> Đang sửa phiếu khác
                            </span>
                          )}
                          <StatusBadge
                            group="warranty"
                            status={unit.warrantyStatus || 'none'}
                            warrantyMonthYear={formatMonthYearVi(unit.warrantyDate)}
                          />
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Ticket Metadata */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569]">
                Người gửi thiết bị (Khoa/Phòng)
              </label>
              <input
                type="text"
                maxLength={100}
                value={userCreateName}
                onChange={(e) => setUserCreateName(e.target.value)}
                placeholder="VD: ĐD. Nguyễn Thị Lan"
                className="bvlk-input w-full text-xs"
              />
            </div>

            <DateInput
              label="Ngày hư hỏng"
              required
              value={brokenDate}
              onChange={(val) => {
                setBrokenDate(val);
                if (fieldErrors.brokenDate) {
                  setFieldErrors((prev) => ({ ...prev, brokenDate: '' }));
                }
              }}
              error={fieldErrors.brokenDate}
            />

            <SearchableSelect
              label="Kỹ thuật viên xử lý (Phòng CNTT)"
              options={technicianOptions}
              value={userResolveId}
              onChange={(val) => setUserResolveId(val)}
              placeholder="Chọn nhân sự Phòng CNTT..."
            />

            <SearchableSelect
              label="Trạng thái phiếu (*)"
              options={REPAIR_STATUS_OPTIONS}
              value={status}
              clearable={false}
              onChange={(val) => handleStatusChange((val as RepairStatus) || 'opened')}
            />

            <DateInput
              label={
                status === 'completed' || status === 'canceled'
                  ? 'Ngày sửa chữa / Hoàn tất'
                  : 'Ngày sửa chữa (tùy chọn)'
              }
              required={status === 'completed' || status === 'canceled'}
              value={repairDate}
              onChange={(val) => {
                setRepairDate(val);
                if (fieldErrors.repairDate) {
                  setFieldErrors((prev) => ({ ...prev, repairDate: '' }));
                }
              }}
              error={fieldErrors.repairDate}
            />
          </div>

          {/* 1-Click Detach & Deactivate Damaged Units Checkbox (Decision 37 / T6.3) */}
          {showDetachCheckbox && (
            <div className="rounded-xl border-2 border-[#F59E0B] bg-[#FFFBEB] p-3.5">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={detachAndDeactivateUnits}
                  onChange={(e) => setDetachAndDeactivateUnits(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#D97706] text-[#D97706] focus:ring-[#D97706]"
                />
                <div className="flex-1 text-xs">
                  <p className="flex items-center gap-1.5 font-bold text-[#92400E]">
                    <ShieldAlert className="h-4 w-4 text-[#D97706]" />
                    <span>
                      Tháo linh kiện hỏng trong phiếu khỏi máy &amp; đánh dấu Tạm ngưng (1-Click)
                    </span>
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#78350F]">
                    Khi bật tùy chọn này, hệ thống sẽ thực hiện trong cùng <strong>1 Transaction</strong>:
                    (1) Hoàn tất phiếu sửa chữa, (2) Soft-detach <strong>{selectedUnitIds.length} linh kiện hỏng</strong>{' '}
                    khỏi thiết bị (giữ trọn lịch sử <code>attachedDate / detachedDate</code>), và (3)
                    đặt trạng thái <code>Tạm ngưng (isInactive = 1)</code> cho các linh kiện hỏng để
                    tránh gắn nhầm vào máy khác.
                  </p>
                </div>
              </label>
            </div>
          )}

          {showAlreadyDetachedNotice && (
            <div className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-xs text-[#166534]">
              Tất cả <strong>{selectedUnitIds.length} linh kiện hỏng</strong> trong phiếu này đã được
              tháo khỏi thiết bị và đánh dấu <code>Tạm ngưng (isInactive = 1)</code> trước đó.
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#475569]">
              Ghi chú hư hỏng / xử lý
            </label>
            <textarea
              rows={2}
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ghi chú nhanh tình trạng ban đầu hoặc phương án xử lý..."
              className="w-full rounded-lg border border-[#CBD5E1] bg-white p-2.5 text-xs text-[#0F172A] focus:border-[#005A9C] focus:outline-none"
            />
          </div>
        </div>
      )}
    </Modal>
  );
}

export default RepairModal;
