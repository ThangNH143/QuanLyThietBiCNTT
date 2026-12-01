/**
 * client/src/features/assignments/components/AssignmentModal.tsx
 * Create / Edit Device Assignment Modal with `rowVersion` 409 CONCURRENT_MODIFICATION reload banner.
 * Reference: docs/API-CONTRACTS.md Section 3.4 & docs/UI-DESIGN.md Section 4.4.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import {
  DateInput,
  Modal,
  SearchableSelect,
  useToast,
  type SearchableSelectOption
} from '../../../design-system';
import { ApiClientError } from '../../../shared/apiClient';
import {
  createAssignmentApi,
  fetchAssignableDevicesDropdown,
  fetchAssignmentById,
  fetchDepartmentsDropdown,
  updateAssignmentApi,
  type AssignmentRow
} from '../api';

export interface AssignmentModalProps {
  isOpen: boolean;
  target: AssignmentRow | null;
  onClose: () => void;
  onSaved: (saved: AssignmentRow, isEdit: boolean) => void;
}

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

export function AssignmentModal({
  isOpen,
  target,
  onClose,
  onSaved
}: AssignmentModalProps): React.ReactElement {
  const isEdit = Boolean(target);
  const { showToast } = useToast();

  const [deviceId, setDeviceId] = useState<string | number | null>(null);
  const [deptId, setDeptId] = useState<string | number | null>(null);
  const [startDate, setStartDate] = useState<string>(getTodayIso());
  const [endDate, setEndDate] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [rowVersion, setRowVersion] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>('');
  const [isConcurrentConflict, setIsConcurrentConflict] = useState<boolean>(false);
  const [isReloadingLatest, setIsReloadingLatest] = useState<boolean>(false);

  const devicesQuery = useQuery({
    queryKey: ['itam-assignable-devices-dropdown', isOpen],
    queryFn: () => fetchAssignableDevicesDropdown(),
    enabled: isOpen && !isEdit
  });

  const departmentsQuery = useQuery({
    queryKey: ['core-departments-dropdown', target?.deptId ?? null],
    queryFn: () => fetchDepartmentsDropdown(target?.deptId ?? null),
    enabled: isOpen
  });

  useEffect(() => {
    if (!isOpen) return;
    setFieldErrors({});
    setFormError('');
    setIsConcurrentConflict(false);

    if (target) {
      setDeviceId(target.deviceId);
      setDeptId(target.deptId);
      setStartDate(toIsoDatePart(target.startDate) || getTodayIso());
      setEndDate(toIsoDatePart(target.endDate));
      setNote(target.note || '');
      setRowVersion(target.rowVersion);
    } else {
      setDeviceId(null);
      setDeptId(null);
      setStartDate(getTodayIso());
      setEndDate('');
      setNote('');
      setRowVersion(null);
    }
  }, [isOpen, target]);

  const deviceOptions = useMemo<SearchableSelectOption[]>(
    () =>
      (devicesQuery.data || []).map((d) => ({
        value: d.id,
        label: `${d.code} — ${d.name}`,
        sublabel: d.deviceTypeName || 'Trong kho'
      })),
    [devicesQuery.data]
  );

  const deptOptions = useMemo<SearchableSelectOption[]>(
    () =>
      (departmentsQuery.data || []).map((dept) => ({
        value: dept.id,
        label: `${dept.code} — ${dept.name}`
      })),
    [departmentsQuery.data]
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (isEdit && target) {
        return updateAssignmentApi(target.id, {
          deptId: Number(deptId),
          startDate,
          endDate: endDate.trim() ? endDate.trim() : null,
          note: note.trim() || null,
          rowVersion
        });
      }
      return createAssignmentApi({
        deviceId: Number(deviceId),
        deptId: Number(deptId),
        startDate,
        note: note.trim() || null
      });
    },
    onSuccess: (saved) => {
      showToast({
        title: isEdit ? 'Đã cập nhật bản ghi bàn giao' : 'Đã bàn giao thiết bị thành công',
        description: `${saved.deviceCode || ''} → ${saved.deptName || ''}`,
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
        setFormError('Không thể lưu thông tin bàn giao. Vui lòng thử lại.');
      }
    }
  });

  const handleReloadLatest = async (): Promise<void> => {
    if (!target) return;
    setIsReloadingLatest(true);
    try {
      const latest = await fetchAssignmentById(target.id);
      setDeptId(latest.deptId);
      setStartDate(toIsoDatePart(latest.startDate));
      setEndDate(toIsoDatePart(latest.endDate));
      setNote(latest.note || '');
      setRowVersion(latest.rowVersion);
      setIsConcurrentConflict(false);
      setFormError('');
      showToast({
        title: 'Đã tải lại dữ liệu bàn giao mới nhất',
        variant: 'info'
      });
    } catch {
      showToast({
        title: 'Không thể tải lại bản ghi bàn giao',
        variant: 'error'
      });
    } finally {
      setIsReloadingLatest(false);
    }
  };

  const handleSubmit = (): void => {
    const errors: Record<string, string> = {};
    if (!isEdit && !deviceId) {
      errors.deviceId = 'Vui lòng chọn thiết bị trong kho cần bàn giao.';
    }
    if (!deptId) {
      errors.deptId = 'Vui lòng chọn Khoa / Phòng tiếp nhận.';
    }
    if (!startDate) {
      errors.startDate = 'Vui lòng nhập ngày bàn giao.';
    }
    if (endDate && startDate && endDate < startDate) {
      errors.endDate = 'Ngày kết thúc không được nhỏ hơn ngày bàn giao.';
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

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? `Chỉnh sửa bàn giao #${target?.id}` : 'Bàn giao thiết bị cho Khoa / Phòng'}
      subtitle={
        isEdit
          ? `${target?.deviceCode || ''} — ${target?.deviceName || ''}`
          : 'Chỉ hiển thị các thiết bị đang ở trạng thái Trong kho và không có phiếu sửa chữa mở'
      }
      size="lg"
      confirmLabel={isEdit ? 'Lưu thay đổi' : 'Xác nhận bàn giao'}
      isPending={saveMutation.isPending}
      onConfirm={handleSubmit}
    >
      <div className="space-y-4">
        {isConcurrentConflict && (
          <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-3.5 text-xs text-[#991B1B]">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
              <div className="flex-1">
                <p className="font-bold">Xung đột ghi đè đồng thời (409 CONCURRENT_MODIFICATION)</p>
                <p className="mt-0.5">
                  Bản ghi bàn giao này vừa được người dùng khác cập nhật. Vui lòng tải lại dữ liệu
                  mới nhất trước khi lưu.
                </p>
                <button
                  type="button"
                  disabled={isReloadingLatest}
                  onClick={() => void handleReloadLatest()}
                  className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isReloadingLatest ? 'animate-spin' : ''}`} />
                  <span>{isReloadingLatest ? 'Đang tải lại...' : 'Tải lại dữ liệu mới nhất'}</span>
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

        {isEdit && target ? (
          <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3 text-xs">
            <span className="text-[11px] font-semibold uppercase text-[#64748B]">Thiết bị</span>
            <p className="mt-0.5 font-bold text-[#00548F]">
              {target.deviceCode} — {target.deviceName}
              {target.deviceType ? ` (${target.deviceType})` : ''}
            </p>
          </div>
        ) : (
          <SearchableSelect
            label="Thiết bị bàn giao (*)"
            options={deviceOptions}
            value={deviceId}
            onChange={(val) => {
              setDeviceId(val);
              if (fieldErrors.deviceId) {
                setFieldErrors((prev) => ({ ...prev, deviceId: '' }));
              }
            }}
            placeholder={
              devicesQuery.isLoading
                ? 'Đang tải danh sách thiết bị trong kho...'
                : 'Chọn thiết bị đang ở trong kho...'
            }
            emptyMessage="Không có thiết bị nào sẵn sàng trong kho để bàn giao"
            error={fieldErrors.deviceId}
          />
        )}

        <SearchableSelect
          label="Khoa / Phòng tiếp nhận (*)"
          options={deptOptions}
          value={deptId}
          onChange={(val) => {
            setDeptId(val);
            if (fieldErrors.deptId) {
              setFieldErrors((prev) => ({ ...prev, deptId: '' }));
            }
          }}
          placeholder="Chọn Khoa / Phòng..."
          error={fieldErrors.deptId}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DateInput
            label="Ngày bàn giao"
            required
            value={startDate}
            onChange={(val) => {
              setStartDate(val);
              if (fieldErrors.startDate) {
                setFieldErrors((prev) => ({ ...prev, startDate: '' }));
              }
            }}
            error={fieldErrors.startDate}
          />

          {isEdit && (
            <DateInput
              label="Ngày kết thúc / thu hồi (để trống nếu đang dùng)"
              value={endDate}
              onChange={(val) => {
                setEndDate(val);
                if (fieldErrors.endDate) {
                  setFieldErrors((prev) => ({ ...prev, endDate: '' }));
                }
              }}
              error={fieldErrors.endDate}
            />
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#475569]">
            Ghi chú bàn giao
          </label>
          <textarea
            rows={3}
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ví dụ: Bàn giao kèm dây nguồn, chuột, bàn phím..."
            className="w-full rounded-lg border border-[#CBD5E1] bg-white p-2.5 text-xs text-[#0F172A] focus:border-[#005A9C] focus:outline-none"
          />
          {fieldErrors.note && (
            <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.note}</p>
          )}
        </div>
      </div>
    </Modal>
  );
}

export default AssignmentModal;
