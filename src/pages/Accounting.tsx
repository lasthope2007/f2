import { useMemo, useState } from 'react';
import { BookOpen, Plus, Scale, Library, Trash2, Undo2, ChevronDown, ChevronLeft } from 'lucide-react';
import clsx from 'clsx';
import { repo } from '../data';
import { useData, useAction } from '../hooks/useData';
import { useFormat } from '../hooks/useFormat';
import { Badge, Button, Card, ConfirmDialog, DataTable, DateInput, EmptyState, ErrorNote, Field, Input, Modal, NumberInput, PageHeader, Select, Spinner, Tabs, type Column } from '../components/ui';
import { ledgerForAccount, ledgerOpeningBalance, trialBalance, type LedgerRow, type TrialBalanceRow } from '../lib/reports';
import { LEDGER_TYPE_LABELS, type JournalEntry, type LedgerAccount } from '../lib/models';
import { todayISO, uid } from '../lib/format';
import { validateJournal } from '../lib/calc';

interface LineDraft {
  key: string;
  account: string;
  debit: number;
  credit: number;
  description: string;
}

const emptyLine = (): LineDraft => ({ key: uid(), account: '', debit: 0, credit: 0, description: '' });

export default function Accounting() {
  const { money, date, digits, settings } = useFormat();
  const { run, busy } = useAction();
  const [tab, setTab] = useState<'journal' | 'trial' | 'ledger'>('journal');
  const [expanded, setExpanded] = useState<number | null>(null);
  const [reverseTarget, setReverseTarget] = useState<JournalEntry | null>(null);

  // manual journal modal
  const [entryOpen, setEntryOpen] = useState(false);
  const [entryDate, setEntryDate] = useState(todayISO());
  const [entryDesc, setEntryDesc] = useState('');
  const [entryLines, setEntryLines] = useState<LineDraft[]>([emptyLine(), emptyLine()]);
  const [entryError, setEntryError] = useState<string | null>(null);

  // ledger filters
  const [ledgerAccount, setLedgerAccount] = useState('1001');
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);

  const { data, loading, error } = useData(async () => {
    const [entries, ledgerAccounts] = await Promise.all([repo.database.journalEntries.toArray(), repo.listLedgerAccounts()]);
    entries.sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number);
    return { entries, ledgerAccounts };
  }, []);

  const trial = useMemo(() => (data ? trialBalance(data.entries, data.ledgerAccounts, from ?? undefined, to ?? undefined) : []), [data, from, to]);
  const ledgerRows = useMemo<LedgerRow[]>(() => {
    if (!data) return [];
    const rows = ledgerForAccount(data.entries, ledgerAccount, from ?? undefined, to ?? undefined);
    return rows;
  }, [data, ledgerAccount, from, to]);
  const opening = useMemo(() => (data && from ? ledgerOpeningBalance(data.entries, ledgerAccount, from) : 0), [data, ledgerAccount, from]);

  const refLabel = (t: string) =>
    t === 'invoice' ? 'فاکتور' : t === 'invoice_payment' ? 'پرداخت فاکتور' : t === 'invoice_reversal' ? 'برگشت فاکتور' : t === 'transaction' ? 'تراکنش' : t === 'check' ? 'چک' : t === 'manual' ? 'دستی' : t === 'manual_reversal' ? 'برگشت دستی' : t === 'account_opening' || t === 'contact_opening' ? 'مانده افتتاحیه' : t === 'invoice_cancel' ? 'لغو فاکتور' : 'سایر';

  const openEntry = () => {
    setEntryDate(todayISO());
    setEntryDesc('');
    setEntryLines([emptyLine(), emptyLine()]);
    setEntryError(null);
    setEntryOpen(true);
  };

  const entryTotals = useMemo(() => {
    let d = 0;
    let c = 0;
    for (const l of entryLines) {
      d += Number(l.debit) || 0;
      c += Number(l.credit) || 0;
    }
    return { debit: Math.round(d * 100) / 100, credit: Math.round(c * 100) / 100 };
  }, [entryLines]);

  const saveEntry = async () => {
    const check = validateJournal(entryLines.map((l) => ({ account: l.account, debit: l.debit, credit: l.credit, description: l.description })));
    if (!check.ok) {
      setEntryError(check.errors.join(' '));
      return;
    }
    if (!entryDesc.trim()) {
      setEntryError('شرح سند را وارد کنید.');
      return;
    }
    setEntryError(null);
    const res = await run(
      () => repo.addManualJournal({
        date: entryDate || todayISO(),
        description: entryDesc.trim(),
        lines: entryLines.map((l) => ({ account: l.account, debit: l.debit, credit: l.credit, description: l.description }))
      }),
      'سند حسابداری ثبت شد.'
    );
    if (res !== undefined) setEntryOpen(false);
  };

  if (loading) return <Spinner label="در حال بارگذاری دفاتر…" />;
  if (error) return <ErrorNote message={error} />;

  const entries = data?.entries ?? [];
  const ledgerAccounts = data?.ledgerAccounts ?? [];
  const trialTotals = trial.reduce((s, r) => ({ debit: s.debit + r.debit, credit: s.credit + r.credit }), { debit: 0, credit: 0 });

  const trialCols: Column<TrialBalanceRow>[] = [
    { key: 'code', header: 'کد حساب', render: (r) => <span className="num">{r.code}</span> },
    { key: 'name', header: 'نام حساب', render: (r) => r.name },
    { key: 'type', header: 'ماهیت', render: (r) => LEDGER_TYPE_LABELS[r.type as keyof typeof LEDGER_TYPE_LABELS] ?? r.type },
    { key: 'debit', header: 'گردش بدهکار', className: 'text-left', render: (r) => <span className="num">{r.debit ? money(r.debit) : '—'}</span> },
    { key: 'credit', header: 'گردش بستانکار', className: 'text-left', render: (r) => <span className="num">{r.credit ? money(r.credit) : '—'}</span> },
    { key: 'balance', header: 'مانده', className: 'text-left', render: (r) => <span className={clsx('num font-medium', r.balance < 0 && 'text-rose-600')}>{money(Math.abs(r.balance))} {r.balance >= 0 ? 'بدهکار' : 'بستانکار'}</span> }
  ];

  const ledgerCols: Column<LedgerRow>[] = [
    { key: 'number', header: 'سند', render: (r) => <span className="num">{digits(r.number)}</span> },
    { key: 'date', header: 'تاریخ', render: (r) => date(r.date) },
    { key: 'desc', header: 'شرح', render: (r) => <span className="block max-w-[260px] truncate">{r.description}</span> },
    { key: 'debit', header: 'بدهکار', className: 'text-left', render: (r) => <span className="num">{r.debit ? money(r.debit) : '—'}</span> },
    { key: 'credit', header: 'بستانکار', className: 'text-left', render: (r) => <span className="num">{r.credit ? money(r.credit) : '—'}</span> },
    { key: 'balance', header: 'مانده', className: 'text-left', render: (r) => <span className="num font-medium">{money(r.balance)}</span> }
  ];

  return (
    <div>
      <PageHeader
        title="حسابداری"
        subtitle="اسناد حسابداری، تراز آزمایشی و دفتر کل — ثبت خودکار از فاکتورها و تراکنش‌ها"
        actions={
          <>
            <Button variant="outline" onClick={() => window.print()}>
              چاپ / PDF
            </Button>
            <Button onClick={openEntry}>
              <Plus size={16} aria-hidden />
              سند دستی جدید
            </Button>
          </>
        }
      />

      <Card className="mb-4 p-3 no-print">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <Tabs
            tabs={[
              { key: 'journal', label: 'دفتر روزنامه' },
              { key: 'trial', label: 'تراز آزمایشی' },
              { key: 'ledger', label: 'دفتر کل حساب' }
            ]}
            value={tab}
            onChange={setTab}
            className="w-fit"
          />
          <div className="flex flex-wrap items-end gap-2">
            {tab === 'ledger' && (
              <div className="w-56">
                <Field label="حساب">
                  <Select value={ledgerAccount} onChange={(e) => setLedgerAccount(e.target.value)} aria-label="انتخاب حساب دفتر کل">
                    {ledgerAccounts.map((a: LedgerAccount) => (
                      <option key={a.code} value={a.code}>
                        {a.code} — {a.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            )}
            {tab !== 'journal' && (
              <>
                <div className="w-36">
                  <Field label="از تاریخ">
                    <DateInput value={from} onChange={setFrom} />
                  </Field>
                </div>
                <div className="w-36">
                  <Field label="تا تاریخ">
                    <DateInput value={to} onChange={setTo} />
                  </Field>
                </div>
              </>
            )}
          </div>
        </div>
      </Card>

      {tab === 'journal' && (
        <Card>
          {entries.length === 0 ? (
            <EmptyState title="سند حسابداری ثبت نشده است" description="با صدور فاکتور یا ثبت تراکنش، اسناد خودکار ساخته می‌شوند." icon={<BookOpen size={22} />} />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {entries.slice(0, 200).map((e) => {
                const total = e.lines.reduce((s, l) => s + l.debit, 0);
                const isOpen = expanded === e.id;
                return (
                  <div key={e.id}>
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                      <button type="button" onClick={() => setExpanded(isOpen ? null : e.id!)} className="flex min-w-0 flex-1 items-center gap-2 text-right">
                        {isOpen ? <ChevronDown size={16} className="shrink-0 text-slate-400" aria-hidden /> : <ChevronLeft size={16} className="shrink-0 text-slate-400" aria-hidden />}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                            سند {digits(e.number)} — {e.description}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {date(e.date)} · {refLabel(e.refType)}
                            {e.reversedBy ? ` · برگشت‌خورده با سند ${digits(e.reversedBy)}` : ''}
                          </p>
                        </div>
                      </button>
                      <div className="flex items-center gap-2">
                        {e.reversedBy && <Badge tone="gray">برگشت‌خورده</Badge>}
                        <span className="num text-sm font-semibold">{money(total)}</span>
                        {e.refType === 'manual' && e.reversedBy == null && (
                          <Button variant="ghost" size="sm" className="text-rose-600" onClick={() => setReverseTarget(e)} aria-label="برگشت سند">
                            <Undo2 size={14} aria-hidden />
                            برگشت
                          </Button>
                        )}
                      </div>
                    </div>
                    {isOpen && (
                      <div className="overflow-x-auto border-t border-slate-100 bg-slate-50/60 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/40">
                        <table className="w-full min-w-[520px] text-xs">
                          <thead>
                            <tr className="text-slate-500">
                              <th className="py-1.5 text-right font-medium">حساب</th>
                              <th className="py-1.5 text-right font-medium">شرح ردیف</th>
                              <th className="py-1.5 text-left font-medium">بدهکار</th>
                              <th className="py-1.5 text-left font-medium">بستانکار</th>
                            </tr>
                          </thead>
                          <tbody>
                            {e.lines.map((l, i) => {
                              const acc = ledgerAccounts.find((a) => a.code === l.account);
                              return (
                                <tr key={i} className="border-t border-slate-200/70 dark:border-slate-800">
                                  <td className="py-1.5">
                                    <span className="num text-slate-400">{l.account}</span> {acc?.name ?? '—'}
                                  </td>
                                  <td className="py-1.5 text-slate-600 dark:text-slate-300">{l.description}</td>
                                  <td className="num py-1.5 text-left">{l.debit ? money(l.debit) : '—'}</td>
                                  <td className="num py-1.5 text-left">{l.credit ? money(l.credit) : '—'}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {tab === 'trial' && (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                  <th className="px-3 py-2.5 font-medium">کد حساب</th>
                  <th className="px-3 py-2.5 font-medium">نام حساب</th>
                  <th className="px-3 py-2.5 font-medium">ماهیت</th>
                  <th className="px-3 py-2.5 text-left font-medium">گردش بدهکار</th>
                  <th className="px-3 py-2.5 text-left font-medium">گردش بستانکار</th>
                  <th className="px-3 py-2.5 text-left font-medium">مانده</th>
                </tr>
              </thead>
              <tbody>
                {trial.map((r) => (
                  <tr key={r.code} className="border-b border-slate-100 text-slate-700 last:border-0 dark:border-slate-800 dark:text-slate-200">
                    <td className="table-cell num">{r.code}</td>
                    <td className="table-cell">{r.name}</td>
                    <td className="table-cell text-xs text-slate-500">{LEDGER_TYPE_LABELS[r.type as keyof typeof LEDGER_TYPE_LABELS] ?? r.type}</td>
                    <td className="table-cell text-left num">{r.debit ? money(r.debit) : '—'}</td>
                    <td className="table-cell text-left num">{r.credit ? money(r.credit) : '—'}</td>
                    <td className="table-cell text-left num font-medium">
                      {money(Math.abs(r.balance))} {Math.abs(r.balance) < 0.005 ? '' : r.balance > 0 ? 'بدهکار' : 'بستانکار'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 bg-slate-50 font-bold dark:border-slate-700 dark:bg-slate-800/60">
                  <td className="table-cell" colSpan={3}>
                    جمع کل
                  </td>
                  <td className="table-cell text-left num">{money(trialTotals.debit)}</td>
                  <td className="table-cell text-left num">{money(trialTotals.credit)}</td>
                  <td className="table-cell text-left">
                    {Math.abs(trialTotals.debit - trialTotals.credit) < 0.01 ? <Badge tone="green">تراز است</Badge> : <Badge tone="red">عدم تراز</Badge>}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          {trial.length === 0 && <EmptyState title="گردشی در این بازه وجود ندارد" icon={<Scale size={22} />} />}
        </Card>
      )}

      {tab === 'ledger' && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 text-sm dark:border-slate-800">
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {ledgerAccounts.find((a) => a.code === ledgerAccount)?.name ?? '—'}
            </span>
            <span className="text-xs text-slate-500">
              مانده ابتدای دوره: <span className="num font-medium text-slate-700 dark:text-slate-200">{money(opening)}</span>
            </span>
          </div>
          <DataTable
            columns={ledgerCols}
            rows={ledgerRows}
            rowKey={(r) => `${r.number}-${r.date}-${r.debit}-${r.credit}-${r.description}`}
            empty={<EmptyState title="گردشی برای این حساب در بازه انتخابی وجود ندارد" icon={<Library size={22} />} />}
            mobileCard={(r) => (
              <div className="text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">سند {digits(r.number)} — {r.description}</span>
                  <span className="num shrink-0 font-semibold">{money(r.balance)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                  <span>{date(r.date)}</span>
                  <span className="num">{r.debit ? `بدهکار ${money(r.debit)}` : r.credit ? `بستانکار ${money(r.credit)}` : ''}</span>
                </div>
              </div>
            )}
          />
        </Card>
      )}

      <p className="mt-4 text-xs leading-6 text-slate-500 dark:text-slate-400">
        نکته: مبالغ موجودی صندوق و بانک در داشبورد، خلاصه جریان نقدی عملیاتی است. صورت‌های رسمی (تراز آزمایشی، دفتر کل و سود و زیان) از روی اسناد حسابداری دوطرفه محاسبه می‌شوند. اسناد ثبت‌شده حذف یا ویرایش نمی‌شوند و اصلاح آن‌ها فقط با سند برگشتی انجام می‌گیرد.
      </p>

      {/* Manual journal modal */}
      <Modal
        open={entryOpen}
        onClose={() => setEntryOpen(false)}
        title="ثبت سند حسابداری دستی"
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setEntryOpen(false)} disabled={busy}>
              انصراف
            </Button>
            <Button onClick={() => void saveEntry()} loading={busy} disabled={Math.abs(entryTotals.debit - entryTotals.credit) > 0.005 || entryTotals.debit === 0}>
              ثبت سند
            </Button>
          </>
        }
      >
        {entryError && <ErrorNote message={entryError} />}
        <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="تاریخ سند" required>
            <DateInput value={entryDate} onChange={(v) => setEntryDate(v ?? todayISO())} />
          </Field>
          <Field label="شرح سند" required className="sm:col-span-2">
            <Input value={entryDesc} onChange={(e) => setEntryDesc(e.target.value)} placeholder="مثلاً ثبت هزینه‌های پرداختنی" />
          </Field>
        </div>
        <div className="space-y-2">
          {entryLines.map((line, idx) => (
            <div key={line.key} className="grid grid-cols-2 items-end gap-2 rounded-lg border border-slate-200 p-2.5 sm:grid-cols-12 dark:border-slate-800">
              <div className="col-span-2 sm:col-span-4">
                <Field label={`حساب ردیف ${digits(idx + 1)}`}>
                  <Select value={line.account} onChange={(e) => setEntryLines((prev) => prev.map((l) => (l.key === line.key ? { ...l, account: e.target.value } : l)))}>
                    <option value="">— انتخاب حساب —</option>
                    {ledgerAccounts.map((a: LedgerAccount) => (
                      <option key={a.code} value={a.code}>
                        {a.code} — {a.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="sm:col-span-3">
                <Field label="شرح ردیف">
                  <Input value={line.description} onChange={(e) => setEntryLines((prev) => prev.map((l) => (l.key === line.key ? { ...l, description: e.target.value } : l)))} />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="بدهکار">
                  <NumberInput
                    value={line.debit}
                    onChange={(n) => setEntryLines((prev) => prev.map((l) => (l.key === line.key ? { ...l, debit: n, credit: n > 0 ? 0 : l.credit } : l)))}
                    suffix={settings.currency === 'toman' ? 'تومان' : 'ریال'}
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="بستانکار">
                  <NumberInput
                    value={line.credit}
                    onChange={(n) => setEntryLines((prev) => prev.map((l) => (l.key === line.key ? { ...l, credit: n, debit: n > 0 ? 0 : l.debit } : l)))}
                    suffix={settings.currency === 'toman' ? 'تومان' : 'ریال'}
                  />
                </Field>
              </div>
              <div className="flex justify-end sm:col-span-1">
                <button
                  type="button"
                  onClick={() => setEntryLines((prev) => (prev.length > 2 ? prev.filter((l) => l.key !== line.key) : prev))}
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 disabled:opacity-30 dark:hover:bg-rose-950"
                  aria-label="حذف ردیف"
                  disabled={entryLines.length <= 2}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Button variant="outline" size="sm" onClick={() => setEntryLines((prev) => [...prev, emptyLine()])}>
            <Plus size={14} aria-hidden />
            افزودن ردیف
          </Button>
          <div className="flex items-center gap-4 text-sm">
            <span>
              جمع بدهکار: <span className="num font-semibold">{money(entryTotals.debit)}</span>
            </span>
            <span>
              جمع بستانکار: <span className="num font-semibold">{money(entryTotals.credit)}</span>
            </span>
            {Math.abs(entryTotals.debit - entryTotals.credit) < 0.005 && entryTotals.debit > 0 ? (
              <Badge tone="green">تراز است</Badge>
            ) : (
              <Badge tone={entryTotals.debit > 0 ? 'amber' : 'gray'}>اختلاف: {money(Math.abs(entryTotals.debit - entryTotals.credit))}</Badge>
            )}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={reverseTarget !== null}
        title="برگشت سند حسابداری"
        message={`سند شماره ${reverseTarget?.number ?? ''} با یک سند معکوس برگشت داده شود؟ سند اصلی حفظ می‌شود و سابقه آن باقی می‌ماند.`}
        confirmLabel="ثبت سند برگشتی"
        busy={busy}
        onCancel={() => setReverseTarget(null)}
        onConfirm={async () => {
          if (!reverseTarget?.id) return;
          const res = await run(() => repo.reverseManualJournal(reverseTarget.id!), 'سند برگشتی ثبت شد.');
          if (res !== undefined) setReverseTarget(null);
        }}
      />
    </div>
  );
}
