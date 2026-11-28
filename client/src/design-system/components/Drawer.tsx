/**
 * client/src/design-system/components/Drawer.tsx
 * Reusable Slide-Over Drawer (`md`, `lg`, `xl`) for detail views, mobile menus, and side inspection panels.
 * Reference: docs/UI-DESIGN.md Section 2 & 3.
 */

import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import type { ModalSize } from './Modal';

export interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: ModalSize;
  side?: 'right' | 'left';
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const WIDTH_CLASSES: Record<ModalSize, string> = {
  md: 'max-w-md',
  lg: 'max-w-xl',
  xl: 'max-w-3xl'
};

export function Drawer({
  isOpen,
  onClose,
  title,
  subtitle,
  size = 'lg',
  side = 'right',
  footer,
  children
}: DrawerProps): React.ReactElement | null {
  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className={`fixed inset-0 z-50 flex bg-[#0F172A]/50 backdrop-blur-[1px] ${
        side === 'right' ? 'justify-end' : 'justify-start'
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`flex h-full w-full flex-col bg-white shadow-2xl ${WIDTH_CLASSES[size]}`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4">
          <div className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className="mt-0.5 h-5 w-1 shrink-0 rounded-full bg-[#005A9C]"
            />
            <div>
              <h2 className="text-base font-bold text-[#0F172A]">{title}</h2>
              {subtitle ? <p className="mt-0.5 text-xs text-[#475569]">{subtitle}</p> : null}
            </div>
          </div>

          <button
            type="button"
            aria-label="Đóng ngăn kéo"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] transition hover:bg-[#E2E8F0]/60 hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer ? (
          <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}

export default Drawer;
