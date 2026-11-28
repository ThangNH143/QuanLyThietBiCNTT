/**
 * client/src/shared/formatters.ts
 * Centralized Vietnamese formatting helpers for dates (dd/MM/yyyy), currency (1.500.000 đ),
 * numbers (tabular-nums), and accent-insensitive Vietnamese search normalization.
 * Reference: docs/PROJECT-RULES.md Section 5.4 & 12.2, docs/UI-DESIGN.md Section 1.2 & 3.
 */

const INVALID_SENTINEL_YEAR = 1900;

/**
 * Checks whether a Date or date string represents the legacy SQL sentinel '1900-01-01' or is invalid.
 */
export function isValidBusinessDate(value: string | Date | null | undefined): boolean {
  if (!value) {
    return false;
  }
  if (typeof value === 'string' && value.trim().startsWith('1900-01-01')) {
    return false;
  }
  const parsed = value instanceof Date ? value : parseFlexibleDate(value);
  if (!parsed || Number.isNaN(parsed.getTime())) {
    return false;
  }
  if (parsed.getUTCFullYear() <= INVALID_SENTINEL_YEAR && parsed.getFullYear() <= INVALID_SENTINEL_YEAR) {
    return false;
  }
  return true;
}

/**
 * Parses either an ISO date string ('2026-11-20', '2026-11-20T00:00:00.000Z')
 * or a Vietnamese date string ('20/11/2026') into a Date instance.
 */
export function parseFlexibleDate(raw: string): Date | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  // Match dd/MM/yyyy
  const viMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (viMatch) {
    const day = Number.parseInt(viMatch[1], 10);
    const month = Number.parseInt(viMatch[2], 10);
    const year = Number.parseInt(viMatch[3], 10);
    if (month < 1 || month > 12 || day < 1 || day > 31 || year <= INVALID_SENTINEL_YEAR) {
      return null;
    }
    const candidate = new Date(Date.UTC(year, month - 1, day));
    if (
      candidate.getUTCFullYear() !== year ||
      candidate.getUTCMonth() !== month - 1 ||
      candidate.getUTCDate() !== day
    ) {
      return null;
    }
    return candidate;
  }

  // Match yyyy-MM-dd (without time)
  const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoDateOnly) {
    const year = Number.parseInt(isoDateOnly[1], 10);
    const month = Number.parseInt(isoDateOnly[2], 10);
    const day = Number.parseInt(isoDateOnly[3], 10);
    if (year <= INVALID_SENTINEL_YEAR || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    const candidate = new Date(Date.UTC(year, month - 1, day));
    if (
      candidate.getUTCFullYear() !== year ||
      candidate.getUTCMonth() !== month - 1 ||
      candidate.getUTCDate() !== day
    ) {
      return null;
    }
    return candidate;
  }

  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime()) || d.getFullYear() <= INVALID_SENTINEL_YEAR) {
    return null;
  }
  return d;
}

/**
 * Formats a date into Vietnamese standard `dd/MM/yyyy`.
 * Returns `fallback` (default `'—'`) if null, empty, or sentinel `'1900-01-01'`.
 */
export function formatDateVi(
  value: string | Date | null | undefined,
  fallback = '—'
): string {
  if (!value) {
    return fallback;
  }
  if (typeof value === 'string' && value.trim().startsWith('1900-01-01')) {
    return fallback;
  }

  // Fast-path for exact yyyy-MM-dd prefix to avoid local timezone day shift
  if (typeof value === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
    if (m) {
      const year = Number.parseInt(m[1], 10);
      if (year <= INVALID_SENTINEL_YEAR) {
        return fallback;
      }
      return `${m[3]}/${m[2]}/${m[1]}`;
    }
  }

  const parsed = value instanceof Date ? value : parseFlexibleDate(value);
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.getFullYear() <= INVALID_SENTINEL_YEAR) {
    return fallback;
  }

  const day = String(parsed.getDate()).padStart(2, '0');
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const year = parsed.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Formats a timestamp into `dd/MM/yyyy HH:mm`.
 */
export function formatDateTimeVi(
  value: string | Date | null | undefined,
  fallback = '—'
): string {
  if (!value) {
    return fallback;
  }
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime()) || parsed.getFullYear() <= INVALID_SENTINEL_YEAR) {
    return fallback;
  }

  const day = String(parsed.getDate()).padStart(2, '0');
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const year = parsed.getFullYear();
  const hours = String(parsed.getHours()).padStart(2, '0');
  const minutes = String(parsed.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

/**
 * Formats a date into `MM/yyyy` (used in warranty status pills, e.g. `Còn BH (11/2027)`).
 */
export function formatMonthYearVi(
  value: string | Date | null | undefined,
  fallback = ''
): string {
  if (!value) {
    return fallback;
  }
  if (typeof value === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
    if (m) {
      const year = Number.parseInt(m[1], 10);
      if (year <= INVALID_SENTINEL_YEAR) {
        return fallback;
      }
      return `${m[2]}/${m[1]}`;
    }
  }
  const parsed = value instanceof Date ? value : parseFlexibleDate(value);
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.getFullYear() <= INVALID_SENTINEL_YEAR) {
    return fallback;
  }
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  return `${month}/${parsed.getFullYear()}`;
}

/**
 * Converts a Vietnamese date string (`dd/MM/yyyy`) or ISO string (`yyyy-MM-dd`) into ISO `yyyy-MM-dd`
 * for API submission and `<input type="date">`. Returns `null` if invalid.
 */
export function parseViDateToIso(input: string | null | undefined): string | null {
  if (!input) {
    return null;
  }
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  const parsed = parseFlexibleDate(trimmed);
  if (!parsed) {
    return null;
  }

  const year = parsed.getUTCFullYear();
  const month = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  const day = String(parsed.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats an numeric amount into Vietnamese currency (`1.500.000 đ`).
 */
export function formatCurrencyVnd(
  amount: number | string | null | undefined,
  fallback = '0 đ'
): string {
  if (amount === null || amount === undefined || amount === '') {
    return fallback;
  }
  const num = typeof amount === 'number' ? amount : Number(String(amount).replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(num)) {
    return fallback;
  }
  const rounded = Math.round(num);
  const sign = rounded < 0 ? '-' : '';
  const absStr = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${absStr} đ`;
}

/**
 * Formats a number with Vietnamese dot thousands separator (`2.154`).
 */
export function formatNumberVi(
  value: number | string | null | undefined,
  fallback = '0'
): string {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  const [intPart, decPart] = num.toString().split('.');
  const sign = intPart.startsWith('-') ? '-' : '';
  const cleanInt = intPart.replace(/^-/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decPart ? `${sign}${cleanInt},${decPart}` : `${sign}${cleanInt}`;
}

/**
 * Removes Vietnamese diacritics/accents for fast accent-insensitive filtering in `<SearchableSelect>`.
 */
export function removeVietnameseTones(text: string): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}
