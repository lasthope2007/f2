import { useCallback, useMemo } from 'react';
import { useAppStore } from '../store/appStore';
import { formatDate, formatDateLong, formatMoney, formatNumber, toPersianDigits } from '../lib/format';

/** Formatting helpers bound to the current user settings. */
export function useFormat() {
  const settings = useAppStore((s) => s.settings);
  const persian = settings.numberFormat !== 'en';
  const currency = settings.currency;
  const dateMode = settings.dateFormat;

  const money = useCallback((n: number) => formatMoney(n, currency, persian), [currency, persian]);
  const num = useCallback((n: number, maxFraction = 0) => formatNumber(n, persian, maxFraction), [persian]);
  const date = useCallback((iso: string | undefined) => formatDate(iso, dateMode), [dateMode]);
  const dateLong = useCallback((iso: string | undefined) => formatDateLong(iso), []);
  const digits = useCallback((v: string | number) => (persian ? toPersianDigits(v) : String(v)), [persian]);

  return useMemo(
    () => ({ money, num, date, dateLong, digits, currency, persian, dateMode, settings }),
    [money, num, date, dateLong, digits, currency, persian, dateMode, settings]
  );
}
