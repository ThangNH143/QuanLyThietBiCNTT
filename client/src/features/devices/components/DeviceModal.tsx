/**
 * client/src/features/devices/components/DeviceModal.tsx
 * 1-Step Quick Hardware Config Modal for Creating, Editing, and 1-Click Cloning IT Devices.
 * Features:
 *  - Part 1: Core Info + Warranty Date (`warrantyDate`) + Immediate Department Assignment (`deptId`, confirmation on change in Edit mode)
 *  - Part 2: Dynamic Hardware Models + Qty (`1..20`) with inline `[+ Thêm nhanh mẫu mới]`
 *  - Edit Mode: Read-only "Linh kiện đang gắn" block (additive-only: never auto-detaches existing units)
 *  - Optimistic Concurrency Guard: Detects `409 CONCURRENT_MODIFICATION` and offers `[Tải lại dữ liệu mới nhất]`
 * Reference: docs/PRD.md Section 3.3, docs/API-CONTRACTS.md Section 3.3, docs/UI-DESIGN.md Section 4.3.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Cpu, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  DateInput,
  Modal,
  SearchableSelect,
  useToast,
  type SearchableSelectOption
} from '../../../design-system';
import { ApiClientError } from '../../../shared/apiClient';
import {
  createDeviceQuickConfigApi,
  createHardwareQuickApi,
  fetchDepartmentsDropdown,
  fetchDeviceProfile360,
  fetchDeviceTypesDropdown,
  fetchHardwaresDropdown,
  fetchHardwareTypesDropdown,
  updateDeviceQuickConfigApi,
  type ActiveHardwareItemSummary,
  type DeviceRow
} from '../api';

export type DeviceModalMode = 'create' | 'edit' | 'clone';

export interface DeviceModalProps {
  isOpen: boolean;
  mode: DeviceModalMode;
  targetDevice: DeviceRow | null;
  onClose: () => void;
  onSaved: () => void;
}

interface HardwareDraftRow {
  localKey: string;
  hardwareId: number | null;
  qty: number;
}

function toIsoDateOnly(val: string | null | undefined): string {
  if (!val) return '';
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(val.trim());
  if (!m) return '';
  if (Number(m[1].slice(0, 4)) <= 1900) return '';
  return m[1];
}

function makeDraftKey(): string {
  return `hw-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function DeviceModal({
  isOpen,
  mode,
  targetDevice,
  onClose,
  onSaved
}: DeviceModalProps): React.ReactElement {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  // Form fields
  const [code, setCode] = useState<string>('');
  const [name, setName] = useState<string>('');
  const [deviceTypeId, setDeviceTypeId] = useState<string | number | null>(null);
  const [purchaseDate, setPurchaseDate] = useState<string>('');
  const [warrantyDate, setWarrantyDate] = useState<string>('');
  const [deptId, setDeptId] = useState<string | number | null>(null);
  const [initialDeptId, setInitialDeptId] = useState<number | null>(null);
  const [confirmDeptChange, setConfirmDeptChange] = useState<boolean>(false);
  const [note, setNote] = useState<string>('');
  const [rowVersion, setRowVersion] = useState<string | null>(null);

  // Quick Config Hardware rows
  const [existingAttachedItems, setExistingAttachedItems] = useState<ActiveHardwareItemSummary[]>([]);
  const [hardwareRows, setHardwareRows] = useState<HardwareDraftRow[]>([]);

  // Inline Quick Add Hardware Model sub-panel
  const [showQuickAddHw, setShowQuickAddHw] = useState<boolean>(false);
  const [quickHwCode, setQuickHwCode] = useState<string>('');
  const [quickHwName, setQuickHwName] = useState<string>('');
  const [quickHwTypeId, setQuickHwTypeId] = useState<string | number | null>(null);

  // Validation & 409 Concurrency banner state
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);

  const deviceTypesQuery = useQuery({
    queryKey: ['itam-device-types-dropdown', targetDevice?.deviceTypeId ?? null],
    queryFn: () => fetchDeviceTypesDropdown(targetDevice?.deviceTypeId ?? null),
    enabled: isOpen
  });

  const departmentsQuery = useQuery({
    queryKey: ['core-departments-dropdown', targetDevice?.currentDeptId ?? null],
    queryFn: () => fetchDepartmentsDropdown(targetDevice?.currentDeptId ?? null),
    enabled: isOpen
  });

  const hardwaresQuery = useQuery({
    queryKey: ['itam-hardwares-dropdown'],
    queryFn: fetchHardwaresDropdown,
    enabled: isOpen
  });

  const hardwareTypesQuery = useQuery({
    queryKey: ['itam-hardware-types-dropdown'],
    queryFn: fetchHardwareTypesDropdown,
    enabled: isOpen && showQuickAddHw
  });

  // Load full 360 profile in Edit or Clone mode to populate existing attached hardware & fresh rowVersion
  const profileQuery = useQuery({
    queryKey: ['itam-device-profile-360-modal', targetDevice?.id ?? null, mode],
    queryFn: () => fetchDeviceProfile360(targetDevice!.id),
    enabled: isOpen && Boolean(targetDevice?.id) && (mode === 'edit' || mode === 'clone'),
    staleTime: 0
  });

  // Reset form cleanly on modal open / mode change
  useEffect(() => {
    if (!isOpen) return;
    setFieldErrors({});
    setConflictMessage(null);
    setConfirmDeptChange(false);
    setShowQuickAddHw(false);
    setQuickHwCode('');
    setQuickHwName('');
    setQuickHwTypeId(null);

    if (mode === 'create' || !targetDevice) {
      setCode('');
      setName('');
      setDeviceTypeId(null);
      setPurchaseDate(new Date().toISOString().slice(0, 10));
      setWarrantyDate('');
      setDeptId(null);
      setInitialDeptId(null);
      setNote('');
      setRowVersion(null);
      setExistingAttachedItems([]);
      setHardwareRows([]);
      return;
    }

    if (mode === 'edit') {
      setCode(targetDevice.code);
      setName(targetDevice.name);
      setDeviceTypeId(targetDevice.deviceTypeId);
      setPurchaseDate(toIsoDateOnly(targetDevice.purchaseDate));
      setWarrantyDate(toIsoDateOnly(targetDevice.warrantyDate));
      setDeptId(targetDevice.currentDeptId ?? null);
      setInitialDeptId(targetDevice.currentDeptId ?? null);
      setNote(targetDevice.note || '');
      setRowVersion(targetDevice.rowVersion ?? null);
      setExistingAttachedItems([]);
      setHardwareRows([]);
    } else if (mode === 'clone') {
      setCode('');
      setName(`${targetDevice.name} (Bản sao)`);
      setDeviceTypeId(targetDevice.deviceTypeId);
      setPurchaseDate(toIsoDateOnly(targetDevice.purchaseDate) || new Date().toISOString().slice(0, 10));
      setWarrantyDate(toIsoDateOnly(targetDevice.warrantyDate));
      setDeptId(targetDevice.currentDeptId ?? null);
      setInitialDeptId(null);
      setNote(targetDevice.note || '');
      setRowVersion(null);
      setExistingAttachedItems([]);
      setHardwareRows([]);
    }
  }, [isOpen, mode, targetDevice]);

  // Hydrate existing hardware items & latest rowVersion once profileQuery arrives
  useEffect(() => {
    if (!isOpen || !profileQuery.data) return;
    const { device, activeHardwareItems } = profileQuery.data;

    if (mode === 'edit') {
      setExistingAttachedItems(activeHardwareItems);
      setRowVersion(device.rowVersion ?? null);
      setInitialDeptId(device.currentDeptId ?? null);
    } else if (mode === 'clone') {
      setExistingAttachedItems([]);
      setHardwareRows(
        activeHardwareItems.map((item) => ({
          localKey: makeDraftKey(),
          hardwareId: item.hardwareId,
          qty: Math.min(20, Math.max(1, item.qty))
        }))
      );
    }
  }, [isOpen, mode, profileQuery.data]);

  const deviceTypeOptions: readonly SearchableSelectOption[] = useMemo(
    () =>
      (deviceTypesQuery.data || []).map((dt) => ({
        value: dt.id,
        label: `${dt.code} — ${dt.name}${dt.isPrinter ? ' (Máy in)' : ''}`
      })),
    [deviceTypesQuery.data]
  );

  const departmentOptions: readonly SearchableSelectOption[] = useMemo(
    () => [
      { value: '', label: '— Chưa bàn giao (Lưu kho CNTT) —' },
      ...(departmentsQuery.data || []).map((d) => ({
        value: d.id,
        label: `${d.code} — ${d.name}`
      }))
    ],
    [departmentsQuery.data]
  );

  const hardwareOptions: readonly SearchableSelectOption[] = useMemo(
    () =>
      (hardwaresQuery.data || []).map((h) => ({
        value: h.id,
        label: `${h.code} — ${h.name}${h.hardwareTypeName ? ` (${h.hardwareTypeName})` : ''}`
      })),
    [hardwaresQuery.data]
  );

  const hardwareTypeOptions: readonly SearchableSelectOption[] = useMemo(
    () =>
      (hardwareTypesQuery.data || []).map((t) => ({
        value: t.id,
        label: `${t.code} — ${t.name}`
      })),
    [hardwareTypesQuery.data]
  );

  const isDeptChangedInEdit =
    mode === 'edit' &&
    initialDeptId !== null &&
    deptId !== null &&
    deptId !== '' &&
    Number(deptId) !== initialDeptId;

  const quickAddHwMutation = useMutation({
    mutationFn: () =>
      createHardwareQuickApi({
        code: quickHwCode.trim(),
        name: quickHwName.trim(),
        hardwareTypeId: Number(quickHwTypeId)
      }),
    onSuccess: (createdHw) => {
      showToast({
        title: 'Đã thêm nhanh mẫu linh kiện mới',
        description: `${createdHw.code} — ${createdHw.name}`,
        variant: 'success'
      });
      void queryClient.invalidateQueries({ queryKey: ['itam-hardwares-dropdown'] });
      setHardwareRows((prev) => [
        ...prev,
        { localKey: makeDraftKey(), hardwareId: createdHw.id, qty: 1 }
      ]);
      setQuickHwCode('');
      setQuickHwName('');
      setQuickHwTypeId(null);
      setShowQuickAddHw(false);
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        showToast({
          title: 'Không thể thêm nhanh mẫu linh kiện',
          description: err.message,
          variant: 'error'
        });
      }
    }
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      // Combine existing + newly requested quantities in edit mode so additive-only SP calculates delta accurately
      const mergedItems: Array<{ hardwareId: number; qty: number }> = [];
      const existingMap = new Map<number, number>();
      if (mode === 'edit') {
        for (const ex of existingAttachedItems) {
          existingMap.set(ex.hardwareId, ex.qty);
        }
      }

      const draftQtyByHw = new Map<number, number>();
      for (const r of hardwareRows) {
        if (r.hardwareId && r.qty >= 1) {
          draftQtyByHw.set(r.hardwareId, (draftQtyByHw.get(r.hardwareId) || 0) + r.qty);
        }
      }

      for (const [hwId, addQty] of draftQtyByHw.entries()) {
        const baseQty = mode === 'edit' ? existingMap.get(hwId) || 0 : 0;
        mergedItems.push({ hardwareId: hwId, qty: Math.min(20, baseQty + addQty) });
      }

      const payload = {
        code: code.trim(),
        name: name.trim(),
        deviceTypeId: Number(deviceTypeId),
        purchaseDate,
        warrantyDate: warrantyDate || null,
        note: note.trim() || null,
        deptId: deptId !== null && deptId !== '' ? Number(deptId) : null,
        hardwareItems: mergedItems,
        rowVersion: mode === 'edit' ? rowVersion : null
      };

      if (mode === 'edit' && targetDevice) {
        return updateDeviceQuickConfigApi(targetDevice.id, payload);
      }
      return createDeviceQuickConfigApi(payload);
    },
    onSuccess: (saved) => {
      const unitsDesc =
        saved.createdUnitsCount > 0
          ? `Đã tự sinh ${saved.createdUnitsCount} cá thể linh kiện mới.`
          : '';
      showToast({
        title:
          mode === 'edit'
            ? 'Đã cập nhật Thiết bị'
            : mode === 'clone'
              ? 'Đã nhân bản Thiết bị thành công'
              : 'Đã thêm Thiết bị mới',
        description: `${saved.code} — ${saved.name}${unitsDesc ? ` · ${unitsDesc}` : ''}`,
        variant: 'success'
      });

      if (saved.warnings && saved.warnings.length > 0) {
        showToast({
          title: 'Cảnh báo giữ nguyên linh kiện đang gắn',
          description: saved.warnings.map((w) => w.message).join(' '),
          variant: 'warning'
        });
      }

      onSaved();
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        if (err.status === 409 && err.code === 'CONCURRENT_MODIFICATION') {
          setConflictMessage(
            err.message ||
              'Thiết bị này vừa được người dùng hoặc tab khác cập nhật trước bạn. Vui lòng bấm "Tải lại dữ liệu mới nhất" để tránh ghi đè.'
          );
          return;
        }
        setFieldErrors(err.fieldErrors);
        showToast({
          title: 'Không thể lưu Thiết bị',
          description: err.message,
          variant: 'error'
        });
      }
    }
  });

  const handleReloadLatestAfterConflict = async (): Promise<void> => {
    if (!targetDevice) return;
    setConflictMessage(null);
    const refreshed = await profileQuery.refetch();
    if (refreshed.data?.device) {
      const d = refreshed.data.device;
      setCode(d.code);
      setName(d.name);
      setDeviceTypeId(d.deviceTypeId);
      setPurchaseDate(toIsoDateOnly(d.purchaseDate));
      setWarrantyDate(toIsoDateOnly(d.warrantyDate));
      setDeptId(d.currentDeptId ?? null);
      setInitialDeptId(d.currentDeptId ?? null);
      setNote(d.note || '');
      setRowVersion(d.rowVersion ?? null);
      setExistingAttachedItems(refreshed.data.activeHardwareItems);
      showToast({
        title: 'Đã tải lại phiên bản mới nhất',
        description: `Phiên bản rowVersion của ${d.code} đã được đồng bộ.`,
        variant: 'info'
      });
    }
  };

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!code.trim()) errs.code = 'Mã thiết bị không được để trống.';
    if (code.trim().length > 50) errs.code = 'Mã thiết bị tối đa 50 ký tự.';
    if (!name.trim()) errs.name = 'Tên thiết bị không được để trống.';
    if (!deviceTypeId) errs.deviceTypeId = 'Vui lòng chọn loại thiết bị.';
    if (!purchaseDate) errs.purchaseDate = 'Ngày mua là bắt buộc.';
    if (purchaseDate && warrantyDate && warrantyDate < purchaseDate) {
      errs.warrantyDate = 'Hạn bảo hành không được nhỏ hơn ngày mua.';
    }
    if (isDeptChangedInEdit && !confirmDeptChange) {
      errs.deptId = 'Vui lòng tick xác nhận luân chuyển Khoa/Phòng trước khi lưu.';
    }

    for (const row of hardwareRows) {
      if (!row.hardwareId) {
        errs.hardwareItems = 'Vui lòng chọn mẫu linh kiện cho tất cả các dòng hoặc xóa dòng trống.';
        break;
      }
      if (!Number.isInteger(row.qty) || row.qty < 1 || row.qty > 20) {
        errs.hardwareItems = 'Số lượng mỗi dòng linh kiện phải từ 1 đến 20.';
        break;
      }
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setFieldErrors({});
    setConflictMessage(null);
    saveMutation.mutate();
  };

  const modalTitle =
    mode === 'edit' && targetDevice
      ? `Cập nhật Thiết bị & Bổ sung Cấu hình: ${targetDevice.code}`
      : mode === 'clone' && targetDevice
        ? `Nhân bản 1-Click từ Thiết bị: ${targetDevice.code}`
        : 'Thêm Thiết bị Mới — Cấu hình Nhanh 1 Bước';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={modalTitle}
      subtitle="Điền thông tin cơ bản, hạn bảo hành, bàn giao Khoa/Phòng và tự sinh linh kiện ngay trong 1 lần lưu"
      size="xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
          >
            Hủy bỏ
          </button>
          <button
            type="submit"
            form="device-quick-config-form"
            disabled={saveMutation.isPending}
            className="inline-flex h-9 items-center rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white hover:bg-[#09704A] disabled:opacity-60"
          >
            {saveMutation.isPending
              ? 'Đang lưu...'
              : mode === 'edit'
                ? 'Lưu Cập nhật'
                : mode === 'clone'
                  ? 'Tạo Bản sao Thiết bị'
                  : 'Lưu Thiết bị Mới'}
          </button>
        </>
      }
    >
      <form id="device-quick-config-form" onSubmit={handleSubmit} className="space-y-5">
        {/* 409 CONCURRENT_MODIFICATION Alert Banner */}
        {conflictMessage && (
          <div
            role="alert"
            className="flex flex-col gap-2.5 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
              <div>
                <p className="text-xs font-bold text-[#991B1B]">
                  Cảnh báo Xung đột Ghi đè Đồng thời (409 CONCURRENT_MODIFICATION)
                </p>
                <p className="mt-0.5 text-xs text-[#7F1D1D]">{conflictMessage}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleReloadLatestAfterConflict()}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 text-xs font-semibold text-white hover:bg-[#B91C1C]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Tải lại dữ liệu mới nhất</span>
            </button>
          </div>
        )}

        {/* Clone helper notice */}
        {mode === 'clone' && targetDevice && (
          <div className="rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] px-3.5 py-2.5 text-xs text-[#0369A1]">
            Đang nhân bản từ thiết bị <strong>{targetDevice.code}</strong> ({targetDevice.name}).
            Cấu hình mẫu linh kiện bên dưới đã được sao chép sẵn — bạn chỉ cần nhập{' '}
            <strong>Mã thiết bị mới</strong> và bấm lưu.
          </div>
        )}

        {/* PART 1: Core Info & Department Assignment */}
        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/70 p-4">
          <h4 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#00548F]">
            <span className="h-4 w-1 rounded-full bg-[#005A9C]" />
            Phần 1 · Thông tin cơ bản, Bảo hành &amp; Bàn giao Khoa/Phòng
          </h4>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334155]">
                Mã thiết bị <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                maxLength={50}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="VD: PC-KNOI-01, IN-CC-02"
                className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 font-mono text-xs focus:border-[#005A9C] focus:outline-none"
              />
              {fieldErrors.code && (
                <p className="mt-1 text-xs text-[#DC2626]">{fieldErrors.code}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#334155]">
                Tên thiết bị <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                maxLength={200}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Máy tính để bàn Khoa Nội 01"
                className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs focus:border-[#005A9C] focus:outline-none"
              />
              {fieldErrors.name && (
                <p className="mt-1 text-xs text-[#DC2626]">{fieldErrors.name}</p>
              )}
            </div>

            <div>
              <SearchableSelect
                label="Loại thiết bị (*)"
                options={deviceTypeOptions}
                value={deviceTypeId}
                onChange={setDeviceTypeId}
                placeholder="Chọn loại thiết bị..."
              />
              {fieldErrors.deviceTypeId && (
                <p className="mt-1 text-xs text-[#DC2626]">{fieldErrors.deviceTypeId}</p>
              )}
            </div>

            <DateInput
              label="Ngày mua (*)"
              required
              value={purchaseDate}
              onChange={setPurchaseDate}
              error={fieldErrors.purchaseDate}
            />

            <DateInput
              label="Hạn bảo hành (Không bắt buộc)"
              value={warrantyDate}
              onChange={setWarrantyDate}
              error={fieldErrors.warrantyDate}
            />

            <div className="sm:col-span-2">
              <SearchableSelect
                label="Bàn giao ngay cho Khoa / Phòng (Tùy chọn)"
                options={departmentOptions}
                value={deptId ?? ''}
                onChange={(val) => {
                  setDeptId(val === '' ? null : val);
                  setConfirmDeptChange(false);
                }}
                placeholder="Chọn Khoa / Phòng sử dụng..."
              />
              {isDeptChangedInEdit && (
                <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
                  <input
                    type="checkbox"
                    checked={confirmDeptChange}
                    onChange={(e) => setConfirmDeptChange(e.target.checked)}
                    className="h-4 w-4 rounded border-[#D97706] text-[#005A9C]"
                  />
                  <span>
                    Xác nhận <strong>luân chuyển thiết bị</strong> sang Khoa/Phòng mới (đóng lượt bàn
                    giao cũ &amp; mở lượt mới trong 1 transaction).
                  </span>
                </label>
              )}
              {fieldErrors.deptId && (
                <p className="mt-1 text-xs text-[#DC2626]">{fieldErrors.deptId}</p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334155]">Ghi chú</label>
              <input
                type="text"
                maxLength={200}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Vị trí phòng, nguồn mua sắm..."
                className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs focus:border-[#005A9C] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* PART 2: 1-Step Quick Hardware Config */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#00548F]">
                <Cpu className="h-4 w-4 text-[#005A9C]" />
                Phần 2 · Cấu hình Nhanh Linh kiện (Tự sinh Cá thể linh kiện)
              </h4>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                {mode === 'edit'
                  ? 'Chế độ Sửa chỉ bổ sung thêm linh kiện mới, tuyệt đối không tự gỡ linh kiện đang gắn.'
                  : 'Chọn mẫu phần cứng kèm số lượng (VD: RAM 8GB × 2) — hệ thống tự sinh mã cá thể và gắn ngay cho máy.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowQuickAddHw((v) => !v)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#005A9C] bg-white px-2.5 text-xs font-semibold text-[#005A9C] hover:bg-[#EFF6FF]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm nhanh mẫu mới</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setHardwareRows((prev) => [
                    ...prev,
                    { localKey: makeDraftKey(), hardwareId: null, qty: 1 }
                  ])
                }
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#005A9C] px-3 text-xs font-semibold text-white hover:bg-[#004475]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm dòng linh kiện</span>
              </button>
            </div>
          </div>

          {/* Read-only Existing Hardware Block in Edit Mode */}
          {mode === 'edit' && (
            <div className="mb-3.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#475569]">
                Linh kiện đang gắn trên máy ({existingAttachedItems.reduce((s, x) => s + x.qty, 0)} cá
                thể — Chỉ đọc)
              </p>
              {profileQuery.isLoading ? (
                <p className="mt-1 text-xs text-[#64748B]">Đang tải cấu hình hiện tại...</p>
              ) : existingAttachedItems.length === 0 ? (
                <p className="mt-1 text-xs italic text-[#94A3B8]">
                  Thiết bị hiện chưa gắn linh kiện nào. Bạn có thể bổ sung ngay bên dưới.
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {existingAttachedItems.map((item) => (
                    <span
                      key={item.hardwareId}
                      className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs text-[#0F172A]"
                    >
                      <span className="font-semibold">{item.hardwareName}</span>
                      <span className="rounded bg-[#EFF6FF] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#005A9C]">
                        ×{item.qty}
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Inline Quick Add Hardware Model Sub-panel */}
          {showQuickAddHw && (
            <div className="mb-3.5 rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] p-3">
              <p className="mb-2 text-xs font-bold text-[#00548F]">
                Tạo nhanh Mẫu phần cứng mới (lưu trực tiếp vào danh mục Hardwares)
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                <SearchableSelect
                  label="Loại PC (*)"
                  options={hardwareTypeOptions}
                  value={quickHwTypeId}
                  onChange={setQuickHwTypeId}
                  placeholder="Chọn loại..."
                />
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#334155]">
                    Mã mẫu (*)
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    value={quickHwCode}
                    onChange={(e) => setQuickHwCode(e.target.value)}
                    placeholder="VD: RAM16G"
                    className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs focus:border-[#005A9C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#334155]">
                    Tên mẫu (*)
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={quickHwName}
                    onChange={(e) => setQuickHwName(e.target.value)}
                    placeholder="VD: RAM DDR4 16GB"
                    className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs focus:border-[#005A9C] focus:outline-none"
                  />
                </div>
                <div className="flex items-end gap-1.5">
                  <button
                    type="button"
                    disabled={
                      quickAddHwMutation.isPending ||
                      !quickHwTypeId ||
                      !quickHwCode.trim() ||
                      !quickHwName.trim()
                    }
                    onClick={() => quickAddHwMutation.mutate()}
                    className="inline-flex h-9 flex-1 items-center justify-center rounded-lg bg-[#0B8A5C] px-3 text-xs font-semibold text-white hover:bg-[#09704A] disabled:opacity-50"
                  >
                    {quickAddHwMutation.isPending ? 'Đang tạo...' : 'Tạo & Chọn'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Dynamic Hardware Items Rows */}
          {hardwareRows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#CBD5E1] p-4 text-center text-xs text-[#64748B]">
              {mode === 'edit'
                ? 'Không bổ sung thêm linh kiện mới. Bấm "+ Thêm dòng linh kiện" nếu cần gắn thêm.'
                : 'Chưa chọn linh kiện cấu hình nhanh (có thể bỏ qua với Máy in/Scan hoặc bấm "+ Thêm dòng linh kiện").'}
            </div>
          ) : (
            <div className="space-y-2.5">
              {hardwareRows.map((row, idx) => (
                <div
                  key={row.localKey}
                  className="grid grid-cols-1 items-end gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 sm:grid-cols-12"
                >
                  <div className="sm:col-span-8">
                    <SearchableSelect
                      label={idx === 0 ? 'Mẫu linh kiện (*)' : undefined}
                      options={hardwareOptions}
                      value={row.hardwareId}
                      onChange={(val) =>
                        setHardwareRows((prev) =>
                          prev.map((item) =>
                            item.localKey === row.localKey
                              ? { ...item, hardwareId: val ? Number(val) : null }
                              : item
                          )
                        )
                      }
                      placeholder="Chọn mẫu linh kiện (VD: CPU Core i3, RAM 8GB, SSD 256GB)..."
                    />
                  </div>
                  <div className="sm:col-span-2">
                    {idx === 0 && (
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Số lượng (1–20)
                      </label>
                    )}
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={row.qty}
                      onChange={(e) => {
                        const n = Number.parseInt(e.target.value, 10);
                        setHardwareRows((prev) =>
                          prev.map((item) =>
                            item.localKey === row.localKey
                              ? { ...item, qty: Number.isNaN(n) ? 1 : Math.min(20, Math.max(1, n)) }
                              : item
                          )
                        );
                      }}
                      className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-center text-xs font-bold tabular-nums focus:border-[#005A9C] focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-end sm:col-span-2">
                    <button
                      type="button"
                      onClick={() =>
                        setHardwareRows((prev) =>
                          prev.filter((item) => item.localKey !== row.localKey)
                        )
                      }
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#FECACA] bg-white px-2.5 text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Bỏ</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {fieldErrors.hardwareItems && (
            <p className="mt-2 text-xs text-[#DC2626]">{fieldErrors.hardwareItems}</p>
          )}
        </div>
      </form>
    </Modal>
  );
}

export default DeviceModal;
