/**
 * client/src/design-system/components/Modal.tsx
 * Reusable Modal Dialog (`md`, `lg`, `xl`) for BVĐKKV Long Khánh UI Kit.
 * Reference: docs/UI-DESIGN.md Section 3 & docs/PROJECT-RULES.md Section 5.4.
 *
 * Key UX guarantees:
 *  - Supports 3 sizes (`md`, `lg`, `xl`).
 *  - Closes via `Esc` or `X` button unless `preventClose = true` (mandatory password change modal).
 *  - Automatically locks the primary Save button (`disabled` + spinner) when `isPending = true`
 *    to prevent double-submit.
 */

import React, { useEffect } from 'react';
import { Loader2, Save, X } from 'lucide-react';

export type ModalSize = 'md' | 'lg' | 'xl';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: ModalSize;
  /** When true, hides the X button and disables Escape / backdrop dismissal (used for forced password change). */
  preventClose?: boolean;
  /** Primary Save/Submit handler. */
  onConfirm?: () => void;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Locks confirm button and renders spinner to prevent double-submit. */
  isPending?: boolean;
  confirmVariant?: 'primary' | 'danger';
  /** Custom footer override if needed. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const SIZE_CLASSES: Record<ModalSize, string> = {
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl'
};

export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  size = 'lg',
  preventClose = false,
  onConfirm,
  confirmLabel = 'Lưu thông tin',
  cancelLabel = 'Đóng',
  isPending = false,
  confirmVariant = 'primary',
  footer,
  children
}: ModalProps): React.ReactElement | null {
  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !preventClose && !isPending) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, preventClose, isPending]);

  if (!isOpen) {
    return null;
  }

  const confirmBtnClass =
    confirmVariant === 'danger'
      ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
      : 'bg-[#0B8A5C] hover:bg-[#09704A]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bvlk-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !preventClose && !isPending) {
          onClose();
        }
      }}
    >
      <div
        className={`bvlk-card flex max-h-[90vh] w-full flex-col overflow-hidden shadow-xl ${SIZE_CLASSES[size]}`}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
          <div className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className="mt-0.5 h-5 w-1 shrink-0 rounded-full bg-[#005A9C]"
            />
            <div>
              <h2 id="bvlk-modal-title" className="text-base font-bold text-[#0F172A]">
                {title}
              </h2>
              {subtitle ? <p className="mt-0.5 text-xs text-[#475569]">{subtitle}</p> : null}
            </div>
          </div>

          {!preventClose ? (
            <button
              type="button"
              aria-label="Đóng hộp thoại"
              disabled={isPending}
              onClick={onClose}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] transition hover:bg-[#E2E8F0]/60 hover:text-[#0F172A] disabled:opacity-40"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {/* Modal Footer */}
        {footer !== undefined ? (
          <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">{footer}</div>
        ) : onConfirm || !preventClose ? (
          <div className="flex items-center justify-end gap-2.5 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
            {!preventClose ? (
              <button
                type="button"
                disabled={isPending}
                onClick={onClose}
                className="inline-flex h-9 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#475569] transition hover:bg-[#F1F5F9] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {cancelLabel}
              </button>
            ) : null}

            {onConfirm ? (
              <button
                type="button"
                disabled={isPending}
                onClick={onConfirm}
                className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-semibold text-white shadow-xs transition disabled:cursor-not-allowed disabled:opacity-60 ${confirmBtnClass}`}
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>{isPending ? 'Đang xử lý...' : confirmLabel}</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default Modal;
