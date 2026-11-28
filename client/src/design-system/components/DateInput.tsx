/**
 * client/src/design-system/components/DateInput.tsx
 * Vietnamese Date Input (`dd/MM/yyyy`) paired with quick native calendar picker synchronization,
 * automatically emitting ISO `yyyy-MM-dd` strings for API calls.
 * Reference: docs/UI-DESIGN.md Section 3 & docs/PROJECT-RULES.md Section 5.4.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';

export interface DateInputProps {
  label?: string;
  /** ISO date string (`yyyy-MM-dd`) or empty string. */
  value: string | null | undefined;
  /** Emits ISO date string (`yyyy-MM-dd`) or `''` when cleared. */
  onChange: (isoDate: string) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  className?: string;
}

function isoToViDisplay(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return iso;
  if (Number(m[1]) <= 1900) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function viDisplayToIso(vi: string): string | null {
  const trimmed = vi.trim();
  if (!trimmed) return '';
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (!m) return null;
  const day = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  const year = Number.parseInt(m[3], 10);
  if (year <= 1900 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function DateInput({
  label,
  value,
  onChange,
  placeholder = 'dd/MM/yyyy',
  required = false,
  disabled = false,
  error,
  className = ''
}: DateInputProps): React.ReactElement {
  const inputId = useId();
  const nativeDateRef = useRef<HTMLInputElement | null>(null);
  const [displayText, setDisplayText] = useState<string>(() => isoToViDisplay(value));
  const [formatError, setFormatError] = useState<string>('');

  useEffect(() => {
    setDisplayText(isoToViDisplay(value));
    setFormatError('');
  }, [value]);

  const handleTextChange = (raw: string): void => {
    setDisplayText(raw);
    if (!raw.trim()) {
      setFormatError('');
      onChange('');
      return;
    }
    const iso = viDisplayToIso(raw);
    if (iso) {
      setFormatError('');
      onChange(iso);
    }
  };

  const handleBlur = (): void => {
    if (!displayText.trim()) {
      setFormatError('');
      return;
    }
    const iso = viDisplayToIso(displayText);
    if (!iso) {
      setFormatError('Định dạng ngày phải là dd/MM/yyyy (VD: 28/11/2026)');
    } else {
      setFormatError('');
      setDisplayText(isoToViDisplay(iso));
    }
  };

  const activeError = error || formatError;
  const normalizedIso = value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '';

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {label ? (
        <label htmlFor={inputId} className="text-xs font-semibold text-[#475569]">
          {label}
          {required ? <span className="ml-0.5 text-[#DC2626]">*</span> : null}
        </label>
      ) : null}

      <div className="relative flex items-center">
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          disabled={disabled}
          value={displayText}
          onChange={(e) => handleTextChange(e.target.value)}
          onBlur={handleBlur}
          placeholder={placeholder}
          className={`bvlk-input w-full pr-9 tabular-nums ${
            activeError ? 'border-[#DC2626]' : ''
          }`}
        />

        <input
          ref={nativeDateRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          disabled={disabled}
          value={normalizedIso}
          onChange={(e) => {
            const pickedIso = e.target.value;
            setDisplayText(isoToViDisplay(pickedIso));
            setFormatError('');
            onChange(pickedIso);
          }}
          className="pointer-events-none absolute right-2 h-0 w-0 opacity-0"
        />

        <button
          type="button"
          disabled={disabled}
          aria-label="Mở lịch chọn ngày"
          onClick={() => {
            if (nativeDateRef.current) {
              if (typeof nativeDateRef.current.showPicker === 'function') {
                nativeDateRef.current.showPicker();
              } else {
                nativeDateRef.current.focus();
              }
            }
          }}
          className="absolute right-2.5 inline-flex h-6 w-6 items-center justify-center rounded text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#005A9C] disabled:opacity-40"
        >
          <Calendar className="h-3.5 w-3.5" />
        </button>
      </div>

      {activeError ? <p className="text-xs font-medium text-[#DC2626]">{activeError}</p> : null}
    </div>
  );
}

export default DateInput;
