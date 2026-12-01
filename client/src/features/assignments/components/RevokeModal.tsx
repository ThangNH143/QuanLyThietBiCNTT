/**
 * client/src/features/assignments/components/RevokeModal.tsx
 * Revoke Device Assignment Modal (preserves full assignment history with `endDate` & `isInactive = 1`).
 * Reference: docs/API-CONTRACTS.md Section 3.4 & db/sql/procedures/04_sp_assignments.sql.
 */

import React, { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { DateInput, Modal, useToast } from '../../../design-system';
import { ApiClientError } from '../../../shared/apiClient';
import { fetchAssignmentById, revokeAssignmentApi, type AssignmentRow } from '../api';

export interface RevokeModalProps {
  target: AssignmentRow | null;
  onClose: () => void;
  onRevoked: (revoked: AssignmentRow) => void;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function RevokeModal({
  target,
  onClose,
  onRevoked
}: RevokeModalProps): React.ReactElement {
  const isOpen = Boolean(target);
  const { showToast } = useToast();

  const [endDate, setEndDate] = useState<string>(getTodayIso());
  const [note, setNote] = useState<string>('');
  const [rowVersion, setRowVersion] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>('');
  const [isConcurrentConflict, setIsConcurrentConflict] = useState<boolean>(false);
  const [isReloadingLatest, setIsReloadingLatest] = useState<boolean>(false);

  useEffect(() => {
    if (!target) return;
    setEndDate(getTodayIso());
    setNote(target.note || '');
    setRowVersion(target.rowVersion);
    setFieldErrors({});
    setFormError('');
    setIsConcurrentConflict(false);
  }, [target]);

  const revokeMutation = useMutation({
    mutationFn: () =>
      revokeAssignmentApi(target!.id, {
        endDate: endDate || null,
        note: note.trim() || null,
        rowVersion
      }),
    onSuccess: (revoked) => {
      showToast({
        title: 'Đã thu hồi thiết bị về kho CNTT',
        description: `${revoked.deviceCode || ''} đã kết thúc bàn giao tại ${revoked.deptName || ''}.`,
        variant: 'success'
      });
      onRevoked(revoked);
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
        setFormError('Không thể thu hồi thiết bị.');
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
      showToast({ title: 'Đã tải lại phiên bản mới nhất', variant: 'info' });
    } catch {
      showToast({ title: 'Không thể tải lại dữ liệu', variant: 'error' });
    } finally {
      setIsReloadingLatest(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Thu hồi thiết bị về kho CNTT"
      subtitle="Lịch sử bàn giao sẽ được giữ nguyên để tra cứu và xuất Biên bản Thu hồi PDF"
      size="md"
      confirmVariant="danger"
      confirmLabel="Xác nhận thu hồi"
      isPending={revokeMutation.isPending}
      onConfirm={() => {
        const errors: Record<string, string> = {};
        if (!endDate.trim()) {
          errors.endDate = 'Vui lòng nhập ngày thu hồi.';
        } else if (target?.startDate && endDate.slice(0, 10) < target.startDate.slice(0, 10)) {
          errors.endDate = 'Ngày thu hồi không được nhỏ hơn ngày bàn giao.';
        }
        if (Object.keys(errors).length > 0) {
          setFieldErrors(errors);
          return;
        }
        setFieldErrors({});
        setFormError('');
        setIsConcurrentConflict(false);
        revokeMutation.mutate();
      }}
    >
      {target && (
        <div className="space-y-4">
          {isConcurrentConflict && (
            <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                <div className="flex-1">
                  <p className="font-bold">Xung đột dữ liệu (409 CONCURRENT_MODIFICATION)</p>
                  <button
                    type="button"
                    disabled={isReloadingLatest}
                    onClick={() => void handleReloadLatest()}
                    className="mt-2 inline-flex h-7 items-center gap-1 rounded bg-[#DC2626] px-2.5 text-[11px] font-semibold text-white"
                  >
                    <RefreshCw className={`h-3 w-3 ${isReloadingLatest ? 'animate-spin' : ''}`} />
                    <span>Tải lại dữ liệu mới nhất</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {formError && !isConcurrentConflict && (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#991B1B]">
              {formError}
            </div>
          )}

          <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
            <p className="font-bold">
              {target.deviceCode} — {target.deviceName}
            </p>
            <p className="mt-0.5">
              Khoa / Phòng đang sử dụng: <strong>{target.deptName}</strong>
            </p>
          </div>

          <DateInput
            label="Ngày thu hồi"
            required
            value={endDate}
            onChange={(val) => {
              setEndDate(val);
              if (fieldErrors.endDate) {
                setFieldErrors((prev) => ({ ...prev, endDate: '' }));
              }
            }}
            error={fieldErrors.endDate}
          />

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#475569]">
              Ghi chú thu hồi
            </label>
            <textarea
              rows={3}
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ví dụ: Thu hồi về kho bảo trì / đổi máy mới..."
              className="w-full rounded-lg border border-[#CBD5E1] bg-white p-2.5 text-xs text-[#0F172A] focus:border-[#005A9C] focus:outline-none"
            />
          </div>
        </div>
      )}
    </Modal>
  );
}

export default RevokeModal;
