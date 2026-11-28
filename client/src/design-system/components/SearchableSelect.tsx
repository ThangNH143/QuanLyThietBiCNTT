/**
 * client/src/design-system/components/SearchableSelect.tsx
 * Accent-insensitive Vietnamese Searchable Dropdown Component (Select2 replacement).
 * Works seamlessly inside `<Modal>` without focus-trap conflicts or z-index clipping.
 * Reference: docs/UI-DESIGN.md Section 3.
 */

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface SearchableSelectOption {
  value: string | number;
  label: string;
  sublabel?: string;
  disabled?: boolean;
}

export interface SearchableSelectProps {
  label?: string;
  options: readonly SearchableSelectOption[];
  value: string | number | null | undefined;
  onChange: (nextValue: string | number | null) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  clearable?: boolean;
  disabled?: boolean;
  error?: string;
  className?: string;
}

function normalizeVietnameseSearch(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function SearchableSelect({
  label,
  options,
  value,
  onChange,
  placeholder = '— Chọn mục —',
  searchPlaceholder = 'Gõ tiếng Việt có dấu hoặc không dấu để lọc...',
  emptyMessage = 'Không tìm thấy mục phù hợp',
  clearable = true,
  disabled = false,
  error,
  className = ''
}: SearchableSelectProps): React.ReactElement {
  const instanceId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [query, setQuery] = useState<string>('');
  const [highlightedIndex, setHighlightedIndex] = useState<number>(0);

  const selectedOption = useMemo(
    () =>
      options.find(
        (opt) => value !== null && value !== undefined && String(opt.value) === String(value)
      ) ?? null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const normalizedQuery = normalizeVietnameseSearch(query);
    if (!normalizedQuery) {
      return options;
    }
    return options.filter((opt) => {
      const target = `${opt.label} ${opt.sublabel || ''}`;
      return normalizeVietnameseSearch(target).includes(normalizedQuery);
    });
  }, [options, query]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleClickOutside = (event: MouseEvent): void => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setQuery('');
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setHighlightedIndex(0);
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 10);
    }
  }, [isOpen]);

  const handleSelectOption = (opt: SearchableSelectOption): void => {
    if (opt.disabled) return;
    onChange(opt.value);
    setIsOpen(false);
    setQuery('');
  };

  const handleKeyDown = (event: React.KeyboardEvent): void => {
    if (disabled) return;
    if (!isOpen) {
      if (event.key === 'Enter' || event.key === 'ArrowDown' || event.key === ' ') {
        event.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      setIsOpen(false);
      setQuery('');
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((prev) =>
        filteredOptions.length > 0 ? (prev + 1) % filteredOptions.length : 0
      );
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((prev) =>
        filteredOptions.length > 0
          ? (prev - 1 + filteredOptions.length) % filteredOptions.length
          : 0
      );
    } else if (event.key === 'Enter' && filteredOptions[highlightedIndex]) {
      event.preventDefault();
      handleSelectOption(filteredOptions[highlightedIndex]);
    }
  };

  return (
    <div ref={containerRef} className={`relative flex flex-col gap-1 ${className}`}>
      {label ? (
        <label htmlFor={instanceId} className="text-xs font-semibold text-[#475569]">
          {label}
        </label>
      ) : null}

      <div
        id={instanceId}
        role="combobox"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={`${instanceId}-listbox`}
        tabIndex={disabled ? -1 : 0}
        onKeyDown={handleKeyDown}
        onClick={() => {
          if (!disabled) {
            setIsOpen((prev) => !prev);
          }
        }}
        className={`bvlk-input flex cursor-pointer items-center justify-between gap-2 select-none ${
          disabled ? 'cursor-not-allowed bg-[#F1F5F9] opacity-60' : ''
        } ${error ? 'border-[#DC2626]' : ''}`}
      >
        <span
          className={`truncate text-[13.5px] ${
            selectedOption ? 'font-medium text-[#0F172A]' : 'text-[#64748B]'
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>

        <div className="flex items-center gap-1">
          {clearable && selectedOption && !disabled ? (
            <button
              type="button"
              aria-label="Xóa lựa chọn"
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
              }}
              className="rounded p-0.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <ChevronDown
            className={`h-4 w-4 text-[#64748B] transition-transform ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </div>
      </div>

      {isOpen ? (
        <div
          id={`${instanceId}-listbox`}
          role="listbox"
          className="absolute top-full left-0 z-50 mt-1 w-full overflow-hidden rounded-xl border border-[#CBD5E1] bg-white shadow-lg"
        >
          <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] p-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setHighlightedIndex(0);
                }}
                onKeyDown={handleKeyDown}
                placeholder={searchPlaceholder}
                className="h-8 w-full rounded-lg border border-[#CBD5E1] bg-white pr-3 pl-8 text-xs text-[#0F172A] focus:border-[#005A9C] focus:outline-none"
              />
            </div>
          </div>

          <ul className="max-h-56 overflow-y-auto py-1">
            {filteredOptions.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-[#64748B]">{emptyMessage}</li>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected =
                  value !== null && value !== undefined && String(opt.value) === String(value);
                const isHighlighted = idx === highlightedIndex;

                return (
                  <li
                    key={opt.value}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => handleSelectOption(opt)}
                    className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs transition ${
                      opt.disabled
                        ? 'cursor-not-allowed opacity-40'
                        : isSelected
                          ? 'bg-[#005A9C]/10 font-semibold text-[#005A9C]'
                          : isHighlighted
                            ? 'bg-[#F1F5F9] text-[#0F172A]'
                            : 'text-[#0F172A]'
                    }`}
                  >
                    <div className="truncate">
                      <span>{opt.label}</span>
                      {opt.sublabel ? (
                        <span className="ml-1.5 text-[11px] text-[#64748B]">({opt.sublabel})</span>
                      ) : null}
                    </div>
                    {isSelected ? <Check className="h-3.5 w-3.5 shrink-0 text-[#005A9C]" /> : null}
                  </li>
                );
              })
            )}
          </ul>
        </div>
      ) : null}

      {error ? <p className="text-xs font-medium text-[#DC2626]">{error}</p> : null}
    </div>
  );
}

export default SearchableSelect;
