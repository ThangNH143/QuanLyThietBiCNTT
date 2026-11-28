/**
 * client/src/design-system/components/Toast.tsx
 * Top-Right Notification Toast System (auto-dismisses after 3.5 seconds).
 * Reference: docs/UI-DESIGN.md Section 3.
 */

import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

export interface ToastContextValue {
  toasts: readonly ToastItem[];
  showToast: (toast: Omit<ToastItem, 'id'> & { durationMs?: number }) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue>({
  toasts: [],
  showToast: () => {},
  dismissToast: () => {}
});

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

const VARIANT_CONFIG: Record<
  ToastVariant,
  { border: string; bg: string; iconColor: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  success: {
    border: 'border-l-4 border-l-[#0B8A5C]',
    bg: 'bg-white',
    iconColor: 'text-[#0B8A5C]',
    Icon: CheckCircle2
  },
  error: {
    border: 'border-l-4 border-l-[#DC2626]',
    bg: 'bg-white',
    iconColor: 'text-[#DC2626]',
    Icon: AlertCircle
  },
  warning: {
    border: 'border-l-4 border-l-[#D97706]',
    bg: 'bg-white',
    iconColor: 'text-[#D97706]',
    Icon: TriangleAlert
  },
  info: {
    border: 'border-l-4 border-l-[#005A9C]',
    bg: 'bg-white',
    iconColor: 'text-[#005A9C]',
    Icon: Info
  }
};

export function ToastProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    ({
      title,
      description,
      variant,
      durationMs = 3500
    }: Omit<ToastItem, 'id'> & { durationMs?: number }) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, title, description, variant }]);
      setTimeout(() => {
        dismissToast(id);
      }, durationMs);
    },
    [dismissToast]
  );

  return (
    <ToastContext.Provider value={{ toasts, showToast, dismissToast }}>
      {children}

      {/* Top-right floating toast stack */}
      <div
        aria-live="polite"
        className="no-print pointer-events-none fixed top-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2"
      >
        {toasts.map((t) => {
          const cfg = VARIANT_CONFIG[t.variant];
          const IconComponent = cfg.Icon;

          return (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto flex items-start justify-between gap-3 rounded-xl border border-[#E2E8F0] p-3.5 shadow-lg ${cfg.bg} ${cfg.border}`}
            >
              <div className="flex items-start gap-2.5">
                <IconComponent className={`mt-0.5 h-4 w-4 shrink-0 ${cfg.iconColor}`} />
                <div>
                  <p className="text-xs font-bold text-[#0F172A]">{t.title}</p>
                  {t.description ? (
                    <p className="mt-0.5 text-xs text-[#475569]">{t.description}</p>
                  ) : null}
                </div>
              </div>

              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => dismissToast(t.id)}
                className="rounded p-0.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export default ToastProvider;
