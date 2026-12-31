import React, { useEffect, useId, useRef, useState } from 'react';
import { X, AlertTriangle, Inbox, Loader2, Check, Info, ChevronLeft, ChevronRight } from 'lucide-react';
import clsx from 'clsx';
import { useAppStore } from '../store/appStore';
import { formatNumber, isoToDateInput, parseDateInput, parseNumber, toPersianDigits } from '../lib/format';
import { useFormat } from '../hooks/useFormat';

// ---------------- Button ----------------

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';

const buttonStyles: Record<ButtonVariant, string> = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800 active:bg-brand-900 shadow-sm',
  secondary: 'bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700',
  ghost: 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
  outline: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
};

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  children,
  loading,
  type = 'button',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'md' | 'lg'; loading?: boolean }) {
  return (
    <button
      type={type}
      className={clsx(
        'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'min-h-9 px-3 text-xs' : size === 'lg' ? 'min-h-12 px-5 text-base' : 'min-h-10 px-4 text-sm',
        buttonStyles[variant],
        className
      )}
      disabled={loading || rest.disabled}
      {...rest}
    >
      {loading && <Loader2 size={16} className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function IconButton({ label, className, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={clsx(
        'inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

// ---------------- Form fields ----------------

export function Field({
  label,
  error,
  hint,
  required,
  children,
  className
}: {
  label: string;
  error?: string | null;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const autoId = useId();
  const child = React.isValidElement(children) ? (children as React.ReactElement<{ id?: string }>) : null;
  const id = child?.props?.id ?? autoId;
  const control = child && !child.props?.id ? React.cloneElement(child, { id }) : children;
  return (
    <div className={className}>
      <label htmlFor={id} className="label-base">
        {label}
        {required && <span className="mr-1 text-rose-500">*</span>}
      </label>
      {control}
      {hint && !error && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
      {error && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={clsx('input-base', className)} {...rest} />;
});

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} rows={3} className={clsx('input-base', className)} {...rest} />;
});

export function Select({ className, children, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={clsx('input-base', className)} {...rest}>
      {children}
    </select>
  );
}

/** Text input for money/quantity. Accepts Persian digits and shows formatted value on blur. */
export function NumberInput({
  value,
  onChange,
  allowNegative = false,
  placeholder,
  className,
  disabled,
  id,
  suffix
}: {
  value: number;
  onChange: (n: number) => void;
  allowNegative?: boolean;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  id?: string;
  suffix?: string;
}) {
  const { settings } = useFormat();
  const persian = settings.numberFormat !== 'en';
  const inputRef = useRef<HTMLInputElement>(null);

  const display = (v: number) => (v === 0 ? '' : persian ? toPersianDigits(formatNumber(v, false, 2)) : formatNumber(v, false, 2));

  // Uncontrolled input: sync formatted text from outside only while not focused,
  // so typing never fights with React re-renders.
  useEffect(() => {
    const el = inputRef.current;
    if (el && document.activeElement !== el) el.value = display(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, persian]);

  return (
    <div className="relative">
      <input
        ref={inputRef}
        id={id}
        inputMode="decimal"
        dir="ltr"
        className={clsx('input-base text-left num', suffix && 'pl-14', className)}
        defaultValue={display(value)}
        placeholder={placeholder ?? (persian ? '۰' : '0')}
        disabled={disabled}
        onBlur={(e) => {
          e.target.value = display(value);
        }}
        onChange={(e) => {
          const raw = e.target.value;
          let n = parseNumber(raw);
          if (!allowNegative && n < 0) n = 0;
          onChange(n);
        }}
      />
      {suffix && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">{suffix}</span>}
    </div>
  );
}

/** Jalali (or Gregorian) date input. Value is ISO (YYYY-MM-DD). */
export function DateInput({
  value,
  onChange,
  mode,
  className,
  id,
  disabled
}: {
  value: string | null | undefined;
  onChange: (iso: string | null) => void;
  mode?: 'jalali' | 'gregorian';
  className?: string;
  id?: string;
  disabled?: boolean;
}) {
  const { settings } = useFormat();
  const dateMode = mode ?? settings.dateFormat;
  const [text, setText] = useState(isoToDateInput(value ?? '', dateMode));
  const [invalid, setInvalid] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(isoToDateInput(value ?? '', dateMode));
      setInvalid(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, dateMode, focused]);

  return (
    <div>
      <input
        id={id}
        dir="ltr"
        inputMode="numeric"
        className={clsx('input-base text-left num', invalid && 'border-rose-500', className)}
        placeholder={dateMode === 'jalali' ? '۱۴۰۵/۰۱/۰۱' : '2026-01-01'}
        value={text}
        disabled={disabled}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          if (!text.trim()) {
            onChange(null);
            setInvalid(false);
            return;
          }
          const iso = parseDateInput(text, dateMode);
          if (iso) {
            onChange(iso);
            setInvalid(false);
            setText(isoToDateInput(iso, dateMode));
          } else {
            setInvalid(true);
          }
        }}
        onChange={(e) => setText(e.target.value)}
      />
      {invalid && <p className="mt-1 text-xs text-rose-600">تاریخ نامعتبر است. قالب درست: {dateMode === 'jalali' ? '۱۴۰۵/۱۰/۱۰' : '2026-12-31'}</p>}
    </div>
  );
}

// ---------------- Display ----------------

export function Money({ value, className, showCurrency = true }: { value: number; className?: string; showCurrency?: boolean }) {
  const { money, num } = useFormat();
  return <span className={clsx('num', className)}>{showCurrency ? money(value) : num(value)}</span>;
}

type BadgeTone = 'gray' | 'green' | 'amber' | 'red' | 'blue' | 'teal';

const badgeTones: Record<BadgeTone, string> = {
  gray: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  red: 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
  blue: 'bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
  teal: 'bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-200'
};

export function Badge({ tone = 'gray', children, className }: { tone?: BadgeTone; children: React.ReactNode; className?: string }) {
  return <span className={clsx('inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium', badgeTones[tone], className)}>{children}</span>;
}

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={clsx('card', className)} {...rest}>
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Spinner({ label = 'در حال بارگذاری…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500" role="status">
      <Loader2 className="animate-spin" size={18} aria-hidden />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: string; action?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800">
        {icon ?? <Inbox size={22} aria-hidden />}
      </div>
      <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="mb-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300" role="alert">
      <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}

// ---------------- Modal ----------------

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md'
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && panelRef.current) {
        const nodes = panelRef.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        const list = Array.from(nodes).filter((n) => !n.hasAttribute('disabled') && n.offsetParent !== null);
        if (!list.length) return;
        const first = list[0];
        const last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = window.setTimeout(() => {
      const focusable = panelRef.current?.querySelector<HTMLElement>('input, select, textarea, button');
      focusable?.focus();
    }, 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      window.clearTimeout(t);
    };
  }, [open, onClose]);

  if (!open) return null;
  const maxW = size === 'sm' ? 'max-w-md' : size === 'lg' ? 'max-w-3xl' : size === 'xl' ? 'max-w-5xl' : 'max-w-xl';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div
        ref={panelRef}
        className={clsx(
          'relative z-10 flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl animate-fade-up dark:bg-slate-900 sm:rounded-2xl',
          maxW
        )}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h2 id={titleId} className="text-base font-semibold text-slate-900 dark:text-white">
            {title}
          </h2>
          <IconButton label="بستن" onClick={onClose} className="-ml-1">
            <X size={18} aria-hidden />
          </IconButton>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'تأیید',
  cancelLabel = 'انصراف',
  tone = 'danger',
  onConfirm,
  onCancel,
  busy
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex gap-3">
        <div className={clsx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', tone === 'danger' ? 'bg-rose-50 text-rose-600 dark:bg-rose-950' : 'bg-brand-50 text-brand-700')}>
          <AlertTriangle size={18} aria-hidden />
        </div>
        <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">{message}</p>
      </div>
    </Modal>
  );
}

// ---------------- Tabs ----------------

export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { key: T; label: string }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={clsx('flex gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 dark:bg-slate-800', className)} role="tablist">
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={clsx(
            'whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition',
            value === t.key ? 'bg-white text-brand-800 shadow-sm dark:bg-slate-900 dark:text-brand-300' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ---------------- DataTable ----------------

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  empty,
  mobileCard,
  onRowClick,
  footer
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  loading?: boolean;
  empty?: React.ReactNode;
  mobileCard?: (row: T) => React.ReactNode;
  onRowClick?: (row: T) => void;
  footer?: React.ReactNode;
}) {
  if (loading) return <Spinner />;
  if (!rows.length) return <>{empty ?? <EmptyState title="موردی برای نمایش وجود ندارد." />}</>;

  return (
    <div>
      {/* Desktop / tablet table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-right">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
              {columns.map((c) => (
                <th key={c.key} scope="col" className={clsx('whitespace-nowrap px-3 py-2.5 font-medium', c.className)}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={clsx(
                  'border-b border-slate-100 last:border-0 dark:border-slate-800/70',
                  onRowClick && 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40'
                )}
              >
                {columns.map((c) => (
                  <td key={c.key} className={clsx('table-cell text-slate-700 dark:text-slate-200', c.className)}>
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {footer && <tfoot>{footer}</tfoot>}
        </table>
      </div>
      {/* Mobile cards */}
      <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
        {rows.map((row) => (
          <div
            key={rowKey(row)}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            className={clsx('px-1 py-3', onRowClick && 'cursor-pointer active:bg-slate-50 dark:active:bg-slate-800/40')}
          >
            {mobileCard ? (
              mobileCard(row)
            ) : (
              <dl className="space-y-1.5">
                {columns.map((c) => (
                  <div key={c.key} className="flex items-start justify-between gap-3 text-sm">
                    <dt className="shrink-0 text-slate-500 dark:text-slate-400">{c.header}</dt>
                    <dd className="text-left text-slate-800 dark:text-slate-100">{c.render(row)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Pagination({ page, pageCount, onChange }: { page: number; pageCount: number; onChange: (p: number) => void }) {
  const { digits } = useFormat();
  if (pageCount <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-3 py-3 text-sm dark:border-slate-800">
      <span className="text-slate-500">
        صفحه {digits(page)} از {digits(pageCount)}
      </span>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="sm" onClick={() => onChange(page - 1)} disabled={page <= 1} aria-label="صفحه قبل">
          <ChevronRight size={16} aria-hidden />
          قبلی
        </Button>
        <Button variant="outline" size="sm" onClick={() => onChange(page + 1)} disabled={page >= pageCount} aria-label="صفحه بعد">
          بعدی
          <ChevronLeft size={16} aria-hidden />
        </Button>
      </div>
    </div>
  );
}

// ---------------- Toaster ----------------

export function Toaster() {
  const toasts = useAppStore((s) => s.toasts);
  const dismiss = useAppStore((s) => s.dismissToast);
  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.type === 'error' ? 'alert' : 'status'}
          className={clsx(
            'pointer-events-auto flex items-start gap-2 rounded-xl px-4 py-3 text-sm shadow-lg animate-fade-up',
            t.type === 'error' && 'bg-rose-600 text-white',
            t.type === 'success' && 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900',
            t.type === 'info' && 'bg-sky-600 text-white'
          )}
        >
          {t.type === 'success' ? <Check size={16} className="mt-0.5 shrink-0" aria-hidden /> : t.type === 'error' ? <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden /> : <Info size={16} className="mt-0.5 shrink-0" aria-hidden />}
          <span className="flex-1 leading-6">{t.message}</span>
          <button type="button" onClick={() => dismiss(t.id)} aria-label="بستن پیام" className="opacity-70 hover:opacity-100">
            <X size={16} aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}

/** Section title inside cards */
export function CardTitle({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
      <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
      {action}
    </div>
  );
}
