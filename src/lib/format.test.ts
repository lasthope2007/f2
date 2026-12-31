import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatMoney,
  formatNumber,
  isoToDateInput,
  isoToJalali,
  jalaliToISO,
  parseDateInput,
  parseNumber,
  toLatinDigits,
  toPersianDigits,
  normalizeFa,
  addDays
} from './format';

describe('Persian digits and numbers', () => {
  it('converts digits both ways', () => {
    expect(toPersianDigits('1405-10-10')).toBe('۱۴۰۵-۱۰-۱۰');
    expect(toLatinDigits('۱۴۰۵/۱۰/۱۰')).toBe('1405/10/10');
  });
  it('parses Persian formatted numbers', () => {
    expect(parseNumber('۱٬۲۳۴٬۵۰۰')).toBe(1234500);
    expect(parseNumber('1,250.5')).toBe(1250.5);
    expect(parseNumber('')).toBe(0);
  });
  it('formats money with Persian digits and currency', () => {
    expect(formatMoney(1500000, 'toman')).toBe('۱٬۵۰۰٬۰۰۰ تومان');
    expect(formatMoney(-2500, 'rial')).toBe('−\u200E۲٬۵۰۰ ریال');
    expect(formatMoney(1500, 'toman', false)).toBe('1,500 تومان');
  });
  it('formats numbers with fractions', () => {
    expect(formatNumber(1234.5, true, 2)).toBe('۱٬۲۳۴٫۵');
  });
});

describe('Jalali dates', () => {
  it('converts Gregorian to Jalali', () => {
    expect(isoToJalali('2025-03-21')).toEqual({ jy: 1404, jm: 1, jd: 1 });
    expect(isoToJalali('2026-12-31')).toEqual({ jy: 1405, jm: 10, jd: 10 });
  });
  it('converts Jalali to Gregorian and back', () => {
    expect(jalaliToISO(1404, 1, 1)).toBe('2025-03-21');
    expect(jalaliToISO(1405, 12, 29)).toBe('2027-03-20');
    expect(jalaliToISO(1405, 13, 1)).toBeNull();
    expect(jalaliToISO(1404, 12, 30)).toBeNull();
  });
  it('formats and parses dates in Jalali mode', () => {
    expect(formatDate('2026-12-31', 'jalali')).toBe('۱۴۰۵/۱۰/۱۰');
    expect(formatDate('2026-12-31', 'gregorian')).toBe('۲۰۲۶/۱۲/۳۱');
    expect(parseDateInput('۱۴۰۵/۱۰/۱۰', 'jalali')).toBe('2026-12-31');
    expect(parseDateInput('1405/10/10', 'jalali')).toBe('2026-12-31');
    expect(parseDateInput('2026-12-31', 'gregorian')).toBe('2026-12-31');
    expect(parseDateInput('نامعتبر', 'jalali')).toBeNull();
    expect(isoToDateInput('2026-12-31', 'jalali')).toBe('1405/10/10');
  });
  it('adds days across month boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2025-03-20', 1)).toBe('2025-03-21');
  });
  it('normalizes Persian letters for search', () => {
    expect(normalizeFa('علي  كريمي')).toBe('علی کریمی');
  });
});
