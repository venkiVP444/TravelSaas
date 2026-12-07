export interface ParsedDateOnly {
  year: number;
  month: number;
  day: number;
  iso: string; // YYYY-MM-DD
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

export function todayLocalIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Strictly parses YYYY-MM-DD or DD/MM/YYYY without timezone shifts or silent rollover.
 * Returns null for impossible dates like 31/02/2026, 29/02/2025, 32/01/2026, 00/12/2026.
 */
export function parseStrictDateOnly(raw?: string | null): ParsedDateOnly | null {
  const val = (raw || '').trim();
  if (!val) return null;

  let year: number;
  let month: number;
  let day: number;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(val);
  const slashMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(val);

  if (isoMatch) {
    year = parseInt(isoMatch[1], 10);
    month = parseInt(isoMatch[2], 10);
    day = parseInt(isoMatch[3], 10);
  } else if (slashMatch) {
    day = parseInt(slashMatch[1], 10);
    month = parseInt(slashMatch[2], 10);
    year = parseInt(slashMatch[3], 10);
  } else {
    return null;
  }

  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1) {
    return null;
  }

  const maxDays = daysInMonth(year, month);
  if (day > maxDays) {
    return null;
  }

  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, iso };
}

/**
 * Strictly parses YYYY-MM-DDTHH:mm (or with seconds) validating the calendar date part.
 */
export function parseStrictDateTimeLocal(raw?: string | null): { date: ParsedDateOnly; hours: number; minutes: number; localDate: Date } | null {
  const val = (raw || '').trim();
  if (!val) return null;
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/.exec(val);
  if (!m) return null;
  const date = parseStrictDateOnly(m[1]);
  if (!date) return null;
  const hours = parseInt(m[2], 10);
  const minutes = parseInt(m[3], 10);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  const localDate = new Date(date.year, date.month - 1, date.day, hours, minutes, 0, 0);
  return { date, hours, minutes, localDate };
}

export interface DateValidationOptions {
  required?: boolean;
  isDateTime?: boolean;
  notInFuture?: boolean;
  notInPast?: boolean;
  minIso?: string;
  maxIso?: string;
  label?: string;
}

export function validateDateValue(raw?: string | null, opts: DateValidationOptions = {}): string | null {
  const val = (raw || '').trim();
  const label = opts.label || 'date';

  if (!val) {
    return opts.required ? `Please enter a valid ${label}.` : null;
  }

  const parsed = opts.isDateTime
    ? parseStrictDateTimeLocal(val)?.date ?? null
    : parseStrictDateOnly(val);

  if (!parsed) {
    return `Please enter a valid calendar ${label}.`;
  }

  const today = todayLocalIso();
  if (opts.notInFuture && parsed.iso > today) {
    return `${label.charAt(0).toUpperCase() + label.slice(1)} cannot be in the future.`;
  }
  if (opts.notInPast && parsed.iso < today) {
    return `${label.charAt(0).toUpperCase() + label.slice(1)} cannot be in the past.`;
  }
  if (opts.minIso && parsed.iso < opts.minIso) {
    return `${label.charAt(0).toUpperCase() + label.slice(1)} cannot be before ${opts.minIso}.`;
  }
  if (opts.maxIso && parsed.iso > opts.maxIso) {
    return `${label.charAt(0).toUpperCase() + label.slice(1)} cannot be after ${opts.maxIso}.`;
  }

  return null;
}

export function formatDobSlashInput(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function calculateAgeFromIso(iso: string): number {
  const parsed = parseStrictDateOnly(iso);
  if (!parsed) return 28;
  const today = new Date();
  let age = today.getFullYear() - parsed.year;
  const m = (today.getMonth() + 1) - parsed.month;
  if (m < 0 || (m === 0 && today.getDate() < parsed.day)) {
    age--;
  }
  return Math.max(0, age);
}
