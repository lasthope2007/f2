import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Copy, CreditCard, Edit3, FileDown, Printer, Send, Trash2, XCircle, Archive, ArchiveRestore, BookOpen } from 'lucide-react';
import { repo } from '../data';
import { useData, useAction } from '../hooks/useData';
import { useFormat } from '../hooks/useFormat';
import { Badge, Button, Card, CardTitle, ConfirmDialog, DateInput, ErrorNote, Field, Modal, Money, NumberInput, PageHeader, Select, Spinner, Textarea } from '../components/ui';
import { InvoiceStatusBadge } from './Invoices';
import { calcInvoiceTotals, calcLine, calcPaid, effectiveStatus, isSettlementType } from '../lib/calc';
import { INVOICE_TYPE_LABELS, type InvoiceStatus } from '../lib/models';
import { todayISO } from '../lib/format';

export default function InvoiceView() {
  const { id } = useParams();
  const invoiceId = Number(id);
  const navigate = useNavigate();
  const { money, date, digits, settings, num } = useFormat();
  const { run, busy } = useAction();
  const today = todayISO();

  const { data, loading, error } = useData(async () => {
    const inv = await repo.getInvoice(invoiceId);
    if (!inv) return { inv: null, contact: null, accounts: [], entries: [] };
    const [contact, accounts, allEntries] = await Promise.all([
      inv.contactId ? repo.getContact(inv.contactId) : Promise.resolve(undefined),
      repo.listAccounts(),
      repo.database.journalEntries.toArray()
    ]);
    const entries = allEntries
      .filter((e) => (e.refType === 'invoice' || e.refType === 'invoice_payment' || e.refType === 'invoice_reversal') && e.refId === invoiceId)
      .sort((a, b) => a.number - b.number);
    return { inv, contact: contact ?? null, accounts, entries };
  }, [invoiceId]);

  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState(0);
  const [payAccount, setPayAccount] = useState<number | null>(null);
  const [payMethod, setPayMethod] = useState(settings.paymentMethods[0] ?? 'نقدی');
  const [payDate, setPayDate] = useState(today);
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<null | 'issue' | 'cancel' | 'delete'>(null);

  const inv = data?.inv;
  const totals = useMemo(() => (inv ? calcInvoiceTotals(inv) : null), [inv]);
  const paid = useMemo(() => (inv ? calcPaid(inv) : 0), [inv]);

  if (loading) return <Spinner label="در حال بارگذاری فاکتور…" />;
  if (error) return <ErrorNote message={error} />;
  if (!inv || !totals) {
    return (
      <Card className="p-6">
        <ErrorNote message="فاکتور مورد نظر یافت نشد یا حذف شده است." />
        <Button variant="outline" onClick={() => navigate('/invoices')}>
          بازگشت به فاکتورها
        </Button>
      </Card>
    );
  }

  const eff = effectiveStatus(inv, today);
  const remaining = Math.round((totals.total - paid) * 100) / 100;
  const settlement = isSettlementType(inv.type);
  const isDraft = inv.status === 'draft';
  const isCancelled = inv.status === 'cancelled';
  const accountName = new Map((data?.accounts ?? []).map((a) => [a.id, a.name] as const));

  const openPayment = () => {
    setPayAmount(remaining);
    setPayAccount(data?.accounts?.[0]?.id ?? null);
    setPayMethod(settings.paymentMethods[0] ?? 'نقدی');
    setPayDate(today);
    setPayNote('');
    setPayError(null);
    setPayOpen(true);
  };

  const submitPayment = async () => {
    if (payAccount == null) {
      setPayError('حساب دریافت/پرداخت را انتخاب کنید.');
      return;
    }
    if (payAmount <= 0) {
      setPayError('مبلغ پرداخت باید بزرگ‌تر از صفر باشد.');
      return;
    }
    if (payAmount > remaining + 0.005) {
      setPayError(`مبلغ پرداخت از مانده فاکتور (${money(remaining)}) بیشتر است.`);
      return;
    }
    const res = await run(
      () => repo.addPayment(invoiceId, { date: payDate || today, amount: payAmount, accountId: payAccount, method: payMethod, note: payNote }),
      'پرداخت با موفقیت ثبت شد.'
    );
    if (res !== undefined) {
      setPayOpen(false);
    }
  };

  const print = () => navigate(`/print/invoice/${invoiceId}`);
  const printPdf = () => navigate(`/print/invoice/${invoiceId}?auto=1`);

  return (
    <div>
      <PageHeader
        title={`${INVOICE_TYPE_LABELS[inv.type]} ${inv.number}`}
        subtitle={`تاریخ صدور: ${date(inv.date)}${inv.dueDate ? ` — سررسید: ${date(inv.dueDate)}` : ''}`}
        actions={
          <>
            <Button variant="outline" onClick={() => navigate('/invoices')}>
              <ArrowRight size={16} aria-hidden />
              بازگشت
            </Button>
            {isDraft && (
              <>
                <Button variant="outline" onClick={() => navigate(`/invoices/${invoiceId}/edit`)}>
                  <Edit3 size={16} aria-hidden />
                  ویرایش
                </Button>
                <Button variant="outline" onClick={() => setConfirmAction('delete')}>
                  <Trash2 size={16} aria-hidden />
                  حذف پیش‌نویس
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <InvoiceStatusBadge status={eff} />
        {inv.archived && <Badge tone="gray">بایگانی‌شده</Badge>}
        {inv.payments.length > 0 && <Badge tone="teal">{digits(inv.payments.length)} پرداخت ثبت‌شده</Badge>}
        <span className="text-sm text-slate-500">
          مخاطب:{' '}
          {data?.contact ? (
            <Link to={`/${inv.contactId && data.contact.type === 'supplier' ? 'suppliers' : 'customers'}/${data.contact.id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">
              {data.contact.name}
            </Link>
          ) : (
            '—'
          )}
        </span>
      </div>

      {isDraft && (
        <Card className="mb-4 flex flex-col gap-3 border-amber-200 bg-amber-50/60 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900 dark:bg-amber-950/30">
          <p className="text-sm text-amber-800 dark:text-amber-200">این فاکتور پیش‌نویس است. تا زمانی که صادر نشود، در انبار و حساب‌ها اثری ندارد و قابل ویرایش است.</p>
          <Button onClick={() => setConfirmAction('issue')} loading={busy} className="shrink-0">
            <Send size={16} aria-hidden />
            صدور فاکتور
          </Button>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardTitle title="اقلام فاکتور" />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-right text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40">
                    <th className="px-3 py-2.5 font-medium">#</th>
                    <th className="px-3 py-2.5 font-medium">شرح</th>
                    <th className="px-3 py-2.5 font-medium">مقدار</th>
                    <th className="px-3 py-2.5 font-medium">قیمت واحد</th>
                    <th className="px-3 py-2.5 font-medium">تخفیف</th>
                    <th className="px-3 py-2.5 font-medium text-left">جمع</th>
                  </tr>
                </thead>
                <tbody>
                  {inv.items.map((it, i) => {
                    const line = calcLine(it);
                    return (
                      <tr key={it.id} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-400">{digits(i + 1)}</td>
                        <td className="px-3 py-2.5">{it.description || '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 num">{num(it.qty, 2)}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 num">{money(it.unitPrice)}</td>
                        <td className="whitespace-nowrap px-3 py-2.5">{it.discountPercent ? `${num(it.discountPercent)}٪` : '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-left num font-medium">{money(line.total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {(inv.notes || inv.terms) && (
              <div className="grid grid-cols-1 gap-3 border-t border-slate-100 p-4 text-sm sm:grid-cols-2 dark:border-slate-800">
                {inv.notes && (
                  <div>
                    <p className="mb-1 text-xs text-slate-400">یادداشت</p>
                    <p className="whitespace-pre-line text-slate-600 dark:text-slate-300">{inv.notes}</p>
                  </div>
                )}
                {inv.terms && (
                  <div>
                    <p className="mb-1 text-xs text-slate-400">شرایط پرداخت</p>
                    <p className="whitespace-pre-line text-slate-600 dark:text-slate-300">{inv.terms}</p>
                  </div>
                )}
              </div>
            )}
          </Card>

          {settlement && !isDraft && !isCancelled && (
            <Card>
              <CardTitle
                title="پرداخت‌ها"
                action={
                  remaining > 0.005 ? (
                    <Button size="sm" onClick={openPayment} loading={busy}>
                      <CreditCard size={14} aria-hidden />
                      ثبت پرداخت
                    </Button>
                  ) : (
                    <Badge tone="green">تسویه کامل</Badge>
                  )
                }
              />
              {inv.payments.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-slate-500">پرداختی برای این فاکتور ثبت نشده است.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {inv.payments.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                      <div>
                        <p className="font-medium text-slate-700 dark:text-slate-200">
                          {p.method} — {accountName.get(p.accountId ?? -1) ?? 'حساب حذف‌شده'}
                        </p>
                        <p className="text-xs text-slate-400">
                          {date(p.date)}
                          {p.note ? ` — ${p.note}` : ''}
                        </p>
                      </div>
                      <Money value={p.amount} className="font-semibold" />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {data && data.entries.length > 0 && (
            <Card>
              <CardTitle title="اسناد حسابداری مرتبط" action={<Link to="/accounting" className="flex items-center gap-1 text-xs text-brand-700 hover:underline"><BookOpen size={13} aria-hidden />دفتر حسابداری</Link>} />
              <div className="space-y-3 p-4">
                {data.entries.map((e) => (
                  <div key={e.id} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        سند {digits(e.number)} — {e.description}
                      </span>
                      <span className="text-xs text-slate-400">
                        {date(e.date)}
                        {e.reversedBy ? ` — برگشت‌خورده با سند ${digits(e.reversedBy)}` : ''}
                      </span>
                    </div>
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-slate-400">
                          <th className="py-1 text-right font-normal">حساب</th>
                          <th className="py-1 text-left font-normal">بدهکار</th>
                          <th className="py-1 text-left font-normal">بستانکار</th>
                        </tr>
                      </thead>
                      <tbody>
                        {e.lines.map((l, i) => (
                          <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                            <td className="py-1.5 text-slate-600 dark:text-slate-300">
                              {l.account} — {l.description}
                            </td>
                            <td className="py-1.5 text-left num">{l.debit ? money(l.debit) : '—'}</td>
                            <td className="py-1.5 text-left num">{l.credit ? money(l.credit) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card className="p-4">
            <h3 className="mb-3 text-sm font-semibold">خلاصه مالی</h3>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">جمع ردیف‌ها</dt>
                <dd className="num">{money(totals.subtotal)}</dd>
              </div>
              {(totals.discount > 0 || totals.lineDiscounts > 0) && (
                <div className="flex justify-between">
                  <dt className="text-slate-500">تخفیف</dt>
                  <dd className="num text-rose-600">− {money(Math.round((totals.discount + totals.lineDiscounts) * 100) / 100)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-slate-500">مبلغ پس از تخفیف</dt>
                <dd className="num">{money(totals.net)}</dd>
              </div>
              {totals.shipping > 0 && (
                <div className="flex justify-between">
                  <dt className="text-slate-500">حمل و خدمات اضافه</dt>
                  <dd className="num">{money(totals.shipping)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-slate-500">مالیات {totals.taxExempt ? '(معاف)' : `(${num(inv.taxRate)}٪)`}</dt>
                <dd className="num">{money(totals.tax)}</dd>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold dark:border-slate-700">
                <dt>مبلغ کل</dt>
                <dd className="num text-brand-700 dark:text-brand-300">{money(totals.total)}</dd>
              </div>
              {settlement && !isDraft && !isCancelled && (
                <>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">پرداخت‌شده</dt>
                    <dd className="num text-emerald-700 dark:text-emerald-400">{money(paid)}</dd>
                  </div>
                  <div className="flex justify-between rounded-lg bg-slate-50 px-2 py-2 font-semibold dark:bg-slate-800">
                    <dt>مانده</dt>
                    <dd className={`num ${remaining > 0.005 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700'}`}>{money(remaining)}</dd>
                  </div>
                </>
              )}
            </dl>
          </Card>

          <Card className="p-4">
            <h3 className="mb-3 text-sm font-semibold">عملیات</h3>
            <div className="grid grid-cols-1 gap-2">
              <Button variant="outline" onClick={print}>
                <Printer size={16} aria-hidden />
                چاپ فاکتور
              </Button>
              <Button variant="outline" onClick={printPdf}>
                <FileDown size={16} aria-hidden />
                خروجی PDF (چاپ به PDF)
              </Button>
              <Button variant="outline" onClick={async () => {
                const newId = await run(() => repo.duplicateInvoice(invoiceId), 'رونوشت پیش‌نویس ساخته شد.');
                if (newId) navigate(`/invoices/${newId}/edit`);
              }}>
                <Copy size={16} aria-hidden />
                ایجاد رونوشت
              </Button>
              <Button variant="outline" onClick={() => run(() => repo.setInvoiceArchived(invoiceId, !inv.archived), inv.archived ? 'از بایگانی خارج شد.' : 'بایگانی شد.')}>
                {inv.archived ? <ArchiveRestore size={16} aria-hidden /> : <Archive size={16} aria-hidden />}
                {inv.archived ? 'خروج از بایگانی' : 'بایگانی'}
              </Button>
              {!isCancelled && !isDraft && (
                <Button variant="outline" className="text-rose-600 dark:text-rose-400" onClick={() => setConfirmAction('cancel')}>
                  <XCircle size={16} aria-hidden />
                  لغو فاکتور (ثبت برگشتی)
                </Button>
              )}
            </div>
            <p className="mt-3 text-xs leading-5 text-slate-400">
              لغو فاکتور صادرشده، سند حسابداری و اثر انبار آن را با ثبت سند برگشتی خنثی می‌کند. فاکتور دارای پرداخت قابل لغو نیست.
            </p>
          </Card>
        </div>
      </div>

      {/* Payment modal */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title={`ثبت پرداخت فاکتور ${inv.number}`}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setPayOpen(false)} disabled={busy}>
              انصراف
            </Button>
            <Button onClick={() => void submitPayment()} loading={busy}>
              ثبت پرداخت
            </Button>
          </>
        }
      >
        {payError && <ErrorNote message={payError} />}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="مبلغ" required hint={`مانده: ${money(remaining)}`}>
            <NumberInput value={payAmount} onChange={setPayAmount} suffix={settings.currency === 'toman' ? 'تومان' : 'ریال'} />
          </Field>
          <Field label="تاریخ" required>
            <DateInput value={payDate} onChange={(v) => setPayDate(v ?? today)} />
          </Field>
          <Field label="حساب" required>
            <Select value={payAccount != null ? String(payAccount) : ''} onChange={(e) => setPayAccount(e.target.value ? Number(e.target.value) : null)}>
              <option value="">— انتخاب —</option>
              {(data?.accounts ?? []).map((a) => (
                <option key={a.id} value={String(a.id)}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="روش پرداخت">
            <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
              {settings.paymentMethods.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="توضیح" className="sm:col-span-2">
            <Textarea value={payNote} onChange={(e) => setPayNote(e.target.value)} rows={2} placeholder="مثلاً شماره پیگیری" />
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmAction === 'issue'}
        title="صدور فاکتور"
        message={`فاکتور ${inv.number} به مبلغ ${money(totals.total)} صادر شود؟ موجودی انبار و سند حسابداری ثبت می‌شود و فاکتور دیگر قابل ویرایش نیست.`}
        confirmLabel="بله، صادر کن"
        tone="primary"
        busy={busy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          await run(() => repo.issueInvoice(invoiceId), 'فاکتور صادر شد.');
          setConfirmAction(null);
        }}
      />
      <ConfirmDialog
        open={confirmAction === 'cancel'}
        title="لغو فاکتور"
        message={`فاکتور ${inv.number} لغو شود؟ اثر انبار و سند حسابداری آن با ثبت سند برگشتی خنثی می‌شود. این عملیات قابل بازگشت نیست.`}
        confirmLabel="بله، لغو کن"
        busy={busy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          await run(() => repo.cancelInvoice(invoiceId), 'فاکتور لغو شد.');
          setConfirmAction(null);
        }}
      />
      <ConfirmDialog
        open={confirmAction === 'delete'}
        title="حذف پیش‌نویس"
        message={`پیش‌نویس فاکتور ${inv.number} برای همیشه حذف شود؟`}
        confirmLabel="حذف کن"
        busy={busy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          const ok = await run(() => repo.deleteDraftInvoice(invoiceId), 'پیش‌نویس حذف شد.');
          setConfirmAction(null);
          if (ok !== undefined) navigate('/invoices');
        }}
      />
    </div>
  );
}
