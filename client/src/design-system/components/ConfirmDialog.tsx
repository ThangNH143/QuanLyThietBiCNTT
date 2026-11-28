/**
 * client/src/design-system/components/ConfirmDialog.tsx
 * Confirmation Dialog for destructive or state-changing actions (Delete, Revoke, Soft-Cancel)
 * with optional mandatory Reason input (when canceling ink stock receipts or service logs).
 * Reference: docs/UI-DESIGN.md Section 3.
 */

import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (reason?: string) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  /** When true, requires the user to enter a non-empty reason (e.g. canceling ink receipt/log). */
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  isPending?: boolean;
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Xác nhận thực hiện',
  cancelLabel = 'Hủy bỏ',
  variant = 'danger',
  requireReason = false,
  reasonLabel = 'Lý do hủy / thu hồi (*)',
  reasonPlaceholder = 'Nhập lý do cụ thể để lưu vào nhật ký kiểm toán...',
  isPending = false
}: ConfirmDialogProps): React.ReactElement | null {
  const [reason, setReason] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      setReason('');
      setErrorMsg('');
    }
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const handleConfirmClick = (): void => {
    const trimmed = reason.trim();
    if (requireReason && trimmed.length < 3) {
      setErrorMsg('Vui lòng nhập lý do rõ ràng (tối thiểu 3 ký tự).');
      return;
    }
    setErrorMsg('');
    onConfirm(requireReason ? trimmed : undefined);
  };

  const confirmBtnClass =
    variant === 'danger'
      ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
      : 'bg-[#0B8A5C] hover:bg-[#09704A]';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="bvlk-confirm-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-[1px]"
    >
      <div className="bvlk-card w-full max-w-md overflow-hidden shadow-xl">
        <div className="p-5">
          <div className="flex items-start gap-3.5">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                variant === 'danger'
                  ? 'bg-[#FEE2E2] text-[#DC2626]'
                  : 'bg-[#DCFCE7] text-[#0B8A5C]'
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>

            <div className="flex-1">
              <h3 id="bvlk-confirm-title" className="text-base font-bold text-[#0F172A]">
                {title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#475569]">{description}</p>

              {requireReason ? (
                <div className="mt-3">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    {reasonLabel}
                  </label>
                  <textarea
                    rows={2}
                    value={reason}
                    onChange={(e) => {
                      setReason(e.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder={reasonPlaceholder}
                    className="mt-1 w-full rounded-lg border border-[#CBD5E1] p-2 text-xs text-[#0F172A] focus:border-[#005A9C] focus:outline-none"
                  />
                  {errorMsg ? (
                    <p className="mt-1 text-xs font-medium text-[#DC2626]">{errorMsg}</p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
          <button
            type="button"
            disabled={isPending}
            onClick={onClose}
            className="inline-flex h-9 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-xs font-semibold text-[#475569] transition hover:bg-[#F1F5F9] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={handleConfirmClick}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-semibold text-white shadow-xs transition disabled:cursor-not-allowed disabled:opacity-60 ${confirmBtnClass}`}
          >
            {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            <span>{isPending ? 'Đang xử lý...' : confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default ConfirmDialog;
