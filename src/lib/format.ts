import jalaali from 'jalaali-js';

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/** Convert every ASCII digit in a string to a Persian digit. */
export function toPersianDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}

/** Convert Persian/Arabic digits to ASCII digits. */
export function toLatinDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/،/g, ',');
}

/** Parse a number written with Persian digits, separators or decimals. */
export function parseNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const normalized = toLatinDigits(String(value)).replace(/[,٬\s]/g, '').replace(/[^0-9.\-]/g, '');
  const n = Number(normalized);
  return Number.isFinite(n) ? n : 0;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Format a number with thousand separators. */
export function formatNumber(n: number, persian = true, maxFraction = 0): string {
  if (!Number.isFinite(n)) return persian ? '۰' : '0';
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFraction
  }).format(n);
  return persian ? toPersianDigits(formatted).replace(/,/g, '٬').replace(/\./g, '٫') : formatted;
}

export type Currency = 'toman' | 'rial';

export const CURRENCY_LABEL: Record<Currency, string> = {
  toman: 'تومان',
  rial: 'ریال'
};

export function formatMoney(n: number, currency: Currency = 'toman', persian = true): string {
  // LRM after the minus keeps it on the left of the digits in RTL text.
  const sign = n < 0 ? '\u2212\u200E' : '';
  return `${sign}${formatNumber(Math.abs(n), persian)} ${CURRENCY_LABEL[currency]}`;
}

// ---------- Dates ----------

export function todayISO(): string {
  const d = new Date();
  return toISODate(d);
}

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fromISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(iso: string, days: number): string {
  const d = fromISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function isValidISO(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = fromISODate(iso);
  return !Number.isNaN(d.getTime()) && toISODate(d) === iso;
}

export function isoToJalali(iso: string): { jy: number; jm: number; jd: number } {
  if (!isValidISO(iso)) return { jy: 1400, jm: 1, jd: 1 };
  const d = fromISODate(iso);
  return jalaali.toJalaali(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function jalaliToISO(jy: number, jm: number, jd: number): string | null {
  if (!Number.isFinite(jy) || !Number.isFinite(jm) || !Number.isFinite(jd)) return null;
  if (jy < 1300 || jy > 1500 || jm < 1 || jm > 12 || jd < 1 || jd > 31) return null;
  try {
    if (!jalaali.isValidJalaaliDate(jy, jm, jd)) return null;
    const g = jalaali.toGregorian(jy, jm, jd);
    return toISODate(new Date(g.gy, g.gm - 1, g.gd));
  } catch {
    return null;
  }
}

const JALALI_MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'
];

export function jalaliMonthName(jm: number): string {
  return JALALI_MONTHS[jm - 1] ?? '';
}

/** Display an ISO date in Jalali (default) or Gregorian, with Persian digits. */
export function formatDate(iso: string | undefined, mode: 'jalali' | 'gregorian' = 'jalali'): string {
  if (!iso || !isValidISO(iso)) return '—';
  if (mode === 'gregorian') {
    const d = fromISODate(iso);
    return toPersianDigits(`${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`);
  }
  const { jy, jm, jd } = isoToJalali(iso);
  return toPersianDigits(`${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`);
}

/** Long Jalali date, e.g. ۱۰ دی ۱۴۰۵ */
export function formatDateLong(iso: string | undefined): string {
  if (!iso || !isValidISO(iso)) return '—';
  const { jy, jm, jd } = isoToJalali(iso);
  return `${toPersianDigits(jd)} ${jalaliMonthName(jm)} ${toPersianDigits(jy)}`;
}

/** Parse a user date input. Accepts Jalali (1405/10/10) or Gregorian (2026-12-31). */
export function parseDateInput(value: string, mode: 'jalali' | 'gregorian' = 'jalali'): string | null {
  const raw = toLatinDigits(value.trim()).replace(/[-.]/g, '/');
  if (!raw) return null;
  const parts = raw.split('/').map((p) => Number(p));
  if (parts.length !== 3 || parts.some((p) => !Number.isFinite(p))) return null;
  const [a, b, c] = parts;
  if (mode === 'jalali' || a < 1600) return jalaliToISO(a, b, c);
  return isValidISO(`${a}-${String(b).padStart(2, '0')}-${String(c).padStart(2, '0')}`)
    ? `${a}-${String(b).padStart(2, '0')}-${String(c).padStart(2, '0')}`
    : null;
}

/** Convert ISO date to Jalali text suitable for a date input. */
export function isoToDateInput(iso: string | undefined, mode: 'jalali' | 'gregorian' = 'jalali'): string {
  if (!iso || !isValidISO(iso)) return '';
  if (mode === 'gregorian') return toLatinDigits(iso);
  const { jy, jm, jd } = isoToJalali(iso);
  return `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`;
}

export function daysBetween(fromISO: string, toISO: string): number {
  const a = fromISODate(fromISO).getTime();
  const b = fromISODate(toISO).getTime();
  return Math.round((b - a) / 86400000);
}

export function startOfJalaliYearISO(iso: string): string {
  const { jy } = isoToJalali(iso);
  return jalaliToISO(jy, 1, 1) ?? iso;
}

export function startOfJalaliMonthISO(iso: string): string {
  const { jy, jm } = isoToJalali(iso);
  return jalaliToISO(jy, jm, 1) ?? iso;
}

export function endOfJalaliMonthISO(iso: string): string {
  const { jy, jm } = isoToJalali(iso);
  const nextMonth = jm === 12 ? 1 : jm + 1;
  const nextYear = jm === 12 ? jy + 1 : jy;
  const first = jalaliToISO(nextYear, nextMonth, 1);
  return first ? addDays(first, -1) : iso;
}

/** Normalize Persian text for search (ي→ی, ك→ک, remove diacritics). */
export function normalizeFa(text: string): string {
  return toLatinDigits(String(text ?? ''))
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
