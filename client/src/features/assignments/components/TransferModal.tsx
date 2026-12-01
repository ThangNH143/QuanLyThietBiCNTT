/**
 * client/src/features/assignments/components/TransferModal.tsx
 * 1-Step Atomic Department Transfer Modal (Khoa A -> Khoa B in 1 SQL Transaction).
 * Reference: docs/API-CONTRACTS.md Section 3.4 & docs/UI-DESIGN.md Section 4.4.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, RefreshCw } from 'lucide-react';
import {
  DateInput,
  Modal,
  SearchableSelect,
  useToast,
  type SearchableSelectOption
} from '../../../design-system';
import { ApiClientError } from '../../../shared/apiClient';
import {
  fetchAssignmentById,
  fetchDepartmentsDropdown,
  transferAssignmentApi,
  type AssignmentRow,
  type AssignmentTransferResult
} from '../api';

export interface TransferModalProps {
  target: AssignmentRow | null;
  onClose: () => void;
  onTransferred: (result: AssignmentTransferResult) => void;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function TransferModal({
  target,
  onClose,
  onTransferred
}: TransferModalProps): React.ReactElement {
  const isOpen = Boolean(target);
  const { showToast } = useToast();

  const [newDeptId, setNewDeptId] = useState<string | number | null>(null);
  const [transferDate, setTransferDate] = useState<string>(getTodayIso());
  const [note, setNote] = useState<string>('');
  const [rowVersion, setRowVersion] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>('');
  const [isConcurrentConflict, setIsConcurrentConflict] = useState<boolean>(false);
  const [isReloadingLatest, setIsReloadingLatest] = useState<boolean>(false);

  const departmentsQuery = useQuery({
    queryKey: ['core-departments-dropdown-transfer'],
    queryFn: () => fetchDepartmentsDropdown(),
    enabled: isOpen
  });

  useEffect(() => {
    if (!target) return;
    setNewDeptId(null);
    setTransferDate(getTodayIso());
    setNote(`Luân chuyển từ ${target.deptName || 'Khoa cũ'}`);
    setRowVersion(target.rowVersion);
    setFieldErrors({});
    setFormError('');
    setIsConcurrentConflict(false);
  }, [target]);

  const deptOptions = useMemo<SearchableSelectOption[]>(
    () =>
      (departmentsQuery.data || [])
        .filter((d) => !target || d.id !== target.deptId)
        .map((dept) => ({
          value: dept.id,
          label: `${dept.code} — ${dept.name}`
        })),
    [departmentsQuery.data, target]
  );

  const selectedNewDept = useMemo(
    () => (departmentsQuery.data || []).find((d) => String(d.id) === String(newDeptId)) || null,
    [departmentsQuery.data, newDeptId]
  );

  const transferMutation = useMutation({
    mutationFn: () =>
      transferAssignmentApi(target!.id, {
        newDeptId: Number(newDeptId),
        transferDate: transferDate || null,
        note: note.trim() || null,
        rowVersion
      }),
    onSuccess: (result) => {
      showToast({
        title: 'Luân chuyển thiết bị thành công (1 Transaction)',
        description: `${result.deviceCode || ''} đã chuyển sang ${result.deptName || ''}. Có thể xuất Biên bản Bàn giao ngay.`,
        variant: 'success'
      });
      onTransferred(result);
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
        setFormError('Không thể thực hiện luân chuyển thiết bị.');
      }
    }
  });

  const handleReloadLatest = async (): Promise<void> => {
    if (!target) return;
    setIsReloadingLatest(true);
    try {
      const latest = await fetchAssignmentById(target.id);
      setRowVersion(latest.rowVersion);
      setIsConcurrentConflict(false);
      setFormError('');
      showToast({
        title: 'Đã tải lại phiên bản mới nhất của lượt bàn giao',
        variant: 'info'
      });
    } catch {
      showToast({
        title: 'Không thể tải lại dữ liệu bàn giao',
        variant: 'error'
      });
    } finally {
      setIsReloadingLatest(false);
    }
  };

  const handleSubmit = (): void => {
    const errors: Record<string, string> = {};
    if (!newDeptId) {
      errors.newDeptId = 'Vui lòng chọn Khoa / Phòng nhận luân chuyển.';
    }
    if (!transferDate) {
      errors.transferDate = 'Vui lòng nhập ngày luân chuyển.';
    } else if (target?.startDate && transferDate.slice(0, 10) < target.startDate.slice(0, 10)) {
      errors.transferDate = 'Ngày luân chuyển không được nhỏ hơn ngày bàn giao hiện tại.';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setFormError('');
    setIsConcurrentConflict(false);
    transferMutation.mutate();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Luân chuyển thiết bị 1 bước giữa Khoa / Phòng"
      subtitle="Đóng lượt bàn giao hiện tại và mở lượt bàn giao mới trong cùng 1 giao dịch SQL an toàn"
      size="lg"
      confirmLabel="Xác nhận luân chuyển"
      isPending={transferMutation.isPending}
      onConfirm={handleSubmit}
    >
      {target && (
        <div className="space-y-4">
          {isConcurrentConflict && (
            <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-3.5 text-xs text-[#991B1B]">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                <div className="flex-1">
                  <p className="font-bold">Xung đột ghi đè đồng thời (409 CONCURRENT_MODIFICATION)</p>
                  <p className="mt-0.5">
                    Bản ghi bàn giao vừa bị thay đổi bởi phiên làm việc khác. Vui lòng tải lại trước
                    khi tiếp tục luân chuyển.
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

          {/* Visual Transfer Flow Summary */}
          <div className="rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-semibold uppercase text-[#64748B]">
                  Thiết bị luân chuyển
                </span>
                <p className="mt-0.5 font-bold text-[#00548F]">
                  {target.deviceCode} — {target.deviceName}
                </p>
              </div>
              {target.deviceType && (
                <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-[#005A9C] border border-[#BAE6FD]">
                  {target.deviceType}
                </span>
              )}
            </div>

            <div className="mt-3 flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
              <div className="flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2">
                <span className="text-[10px] font-semibold uppercase text-[#64748B]">
                  Từ Khoa / Phòng hiện tại
                </span>
                <p className="mt-0.5 font-bold text-[#0F172A]">
                  {target.deptCode ? `${target.deptCode} — ` : ''}
                  {target.deptName}
                </p>
              </div>

              <div className="flex items-center justify-center text-[#005A9C]">
                <ArrowRight className="h-5 w-5" />
              </div>

              <div className="flex-1 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2">
                <span className="text-[10px] font-semibold uppercase text-[#166534]">
                  Đến Khoa / Phòng đích
                </span>
                <p className="mt-0.5 font-bold text-[#166534]">
                  {selectedNewDept
                    ? `${selectedNewDept.code} — ${selectedNewDept.name}`
                    : 'Chọn bên dưới...'}
                </p>
              </div>
            </div>
          </div>

          <SearchableSelect
            label="Khoa / Phòng nhận luân chuyển (*)"
            options={deptOptions}
            value={newDeptId}
            onChange={(val) => {
              setNewDeptId(val);
              if (fieldErrors.newDeptId) {
                setFieldErrors((prev) => ({ ...prev, newDeptId: '' }));
              }
            }}
            placeholder="Chọn Khoa / Phòng đích khác Khoa hiện tại..."
            error={fieldErrors.newDeptId}
          />

          <DateInput
            label="Ngày luân chuyển"
            required
            value={transferDate}
            onChange={(val) => {
              setTransferDate(val);
              if (fieldErrors.transferDate) {
                setFieldErrors((prev) => ({ ...prev, transferDate: '' }));
              }
            }}
            error={fieldErrors.transferDate}
          />

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#475569]">
              Ghi chú / Lý do luân chuyển
            </label>
            <textarea
              rows={3}
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ví dụ: Điều chuyển bổ sung máy trạm theo đề xuất của khoa..."
              className="w-full rounded-lg border border-[#CBD5E1] bg-white p-2.5 text-xs text-[#0F172A] focus:border-[#005A9C] focus:outline-none"
            />
          </div>
        </div>
      )}
    </Modal>
  );
}

export default TransferModal;
