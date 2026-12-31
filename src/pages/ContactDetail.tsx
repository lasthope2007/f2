import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, FileDown, Phone, Mail, MapPin, Plus, Receipt, Wallet } from 'lucide-react';
import { repo } from '../data';
import { useData } from '../hooks/useData';
import { useFormat } from '../hooks/useFormat';
import { Badge, Button, Card, CardTitle, DataTable, DateInput, EmptyState, Money, PageHeader, Spinner, Tabs, type Column } from '../components/ui';
import { InvoiceStatusBadge } from './Invoices';
import { calcInvoiceTotals, calcPaid, effectiveStatus } from '../lib/calc';
import { contactBalance, contactStatementRows, type StatementRow } from '../lib/reports';
import { INVOICE_TYPE_LABELS, type Invoice } from '../lib/models';
import { todayISO } from '../lib/format';
import { exportCsv, exportXlsx } from '../lib/exports';

export default function ContactDetail({ type }: { type: 'customer' | 'supplier' }) {
  const { id } = useParams();
  const contactId = Number(id);
  const navigate = useNavigate();
  const { money, date, digits } = useFormat();
  const today = todayISO();
  const [tab, setTab] = useState<'statement' | 'invoices'>('statement');
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);

  const { data, loading } = useData(async () => {
    const contact = await repo.getContact(contactId);
    if (!contact) return { contact: null, invoices: [] as Invoice[] };
    const all = await repo.listInvoices();
    return { contact, invoices: all.filter((i) => i.contactId === contactId) };
  }, [contactId]);

  const view = useMemo(() => {
    if (!data?.contact) return null;
    const contact = data.contact;
    const issued = data.invoices.filter((i) => i.status !== 'draft' && i.status !== 'cancelled');
    const statement = contactStatementRows(contact, data.invoices, from ?? undefined, to ?? undefined);
    const balance = contactBalance(contact, data.invoices);
    let invoiced = 0;
    let paid = 0;
    for (const inv of issued) {
      const isSale = contact.type === 'customer' ? inv.type === 'sales' || inv.type === 'service' : inv.type === 'purchase';
      const isReturn = contact.type === 'customer' ? inv.type === 'return_sales' || inv.type === 'credit_note' : inv.type === 'return_purchase';
      if (isSale) {
        invoiced += calcInvoiceTotals(inv).total;
        paid += calcPaid(inv);
      } else if (isReturn) {
        invoiced -= calcInvoiceTotals(inv).total;
      }
    }
    return { contact, invoices: data.invoices, statement, balance, invoiced, paid };
  }, [data, from, to]);

  if (loading) return <Spinner label="در حال بارگذاری پرونده…" />;
  if (!view) {
    return (
      <Card className="p-6">
        <EmptyState title="مخاطب یافت نشد" action={<Button onClick={() => navigate(type === 'customer' ? '/customers' : '/suppliers')}>بازگشت</Button>} />
      </Card>
    );
  }

  const { contact } = view;
  const isCustomer = type === 'customer';
  const label = isCustomer ? 'مشتری' : 'تأمین‌کننده';

  const statementExport = () =>
    view.statement.map((r) => ({
      'تاریخ': r.date ? date(r.date) : 'افتتاحیه',
      'مرجع': r.reference,
      'شرح': r.description,
      'بدهکار': r.debit,
      'بستانکار': r.credit,
      'مانده': r.balance
    }));

  const stmtCols: Column<StatementRow>[] = [
    { key: 'date', header: 'تاریخ', render: (r) => (r.date ? date(r.date) : 'افتتاحیه') },
    { key: 'ref', header: 'مرجع', render: (r) => <span className="num">{r.reference}</span> },
    { key: 'desc', header: 'شرح', render: (r) => r.description },
    { key: 'debit', header: 'بدهکار', className: 'text-left', render: (r) => <span className="num">{r.debit ? money(r.debit) : '—'}</span> },
    { key: 'credit', header: 'بستانکار', className: 'text-left', render: (r) => <span className="num">{r.credit ? money(r.credit) : '—'}</span> },
    { key: 'balance', header: 'مانده', className: 'text-left', render: (r) => <span className="num font-medium">{money(r.balance)}</span> }
  ];

  const invCols: Column<Invoice>[] = [
    {
      key: 'number',
      header: 'شماره',
      render: (i) => (
        <Link to={`/invoices/${i.id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">
          {i.number}
        </Link>
      )
    },
    { key: 'type', header: 'نوع', render: (i) => INVOICE_TYPE_LABELS[i.type] },
    { key: 'date', header: 'تاریخ', render: (i) => date(i.date) },
    { key: 'total', header: 'مبلغ کل', className: 'text-left', render: (i) => <span className="num">{money(calcInvoiceTotals(i).total)}</span> },
    { key: 'paid', header: 'پرداختی', className: 'text-left', render: (i) => <span className="num">{money(calcPaid(i))}</span> },
    { key: 'status', header: 'وضعیت', render: (i) => <InvoiceStatusBadge status={effectiveStatus(i, today)} /> }
  ];

  return (
    <div>
      <PageHeader
        title={contact.name}
        subtitle={`${label} · کد ${contact.code || '—'}`}
        actions={
          <>
            <Button variant="outline" onClick={() => navigate(isCustomer ? '/customers' : '/suppliers')}>
              <ArrowRight size={16} aria-hidden />
              بازگشت
            </Button>
            <Button onClick={() => navigate('/invoices/new')}>
              <Plus size={16} aria-hidden />
              فاکتور جدید
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs text-slate-500">{isCustomer ? 'کل فروش' : 'کل خرید'}</p>
          <p className="num mt-1.5 text-lg font-bold">{money(view.invoiced)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">کل پرداخت‌شده</p>
          <p className="num mt-1.5 text-lg font-bold text-emerald-700 dark:text-emerald-400">{money(view.paid)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">مانده افتتاحیه</p>
          <p className="num mt-1.5 text-lg font-bold">{money(contact.openingBalance)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">{isCustomer ? 'مانده بدهی مشتری' : 'مانده بدهی ما'}</p>
          <p className={`num mt-1.5 text-lg font-bold ${view.balance > 0.005 ? 'text-amber-700 dark:text-amber-400' : view.balance < -0.005 ? 'text-emerald-700 dark:text-emerald-400' : ''}`}>{money(view.balance)}</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-4">
        <Card className="h-fit p-4">
          <h3 className="mb-3 text-sm font-semibold">اطلاعات تماس</h3>
          <div className="space-y-2.5 text-sm">
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300" dir="ltr">
              <Phone size={15} className="shrink-0 text-slate-400" aria-hidden />
              <span className="num">{contact.phone ? digits(contact.phone) : 'ثبت نشده'}</span>
            </div>
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300" dir="ltr">
              <Mail size={15} className="shrink-0 text-slate-400" aria-hidden />
              <span className="truncate" style={{ direction: 'ltr' }}>{contact.email || 'ثبت نشده'}</span>
            </div>
            <div className="flex items-start gap-2 text-slate-600 dark:text-slate-300">
              <MapPin size={15} className="mt-0.5 shrink-0 text-slate-400" aria-hidden />
              <span>{contact.address || 'آدرس ثبت نشده'}</span>
            </div>
            {contact.description && (
              <div className="rounded-lg bg-slate-50 p-2.5 text-xs leading-5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{contact.description}</div>
            )}
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Badge tone={isCustomer ? 'teal' : 'blue'}>{label}</Badge>
              <Badge tone="gray">{view.invoices.length ? `${digits(view.invoices.length)} سند` : 'بدون سند'}</Badge>
            </div>
          </div>
        </Card>

        <div className="xl:col-span-3">
          <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Tabs
              tabs={[
                { key: 'statement', label: 'صورت‌حساب' },
                { key: 'invoices', label: `فاکتورها (${digits(view.invoices.length)})` }
              ]}
              value={tab}
              onChange={setTab}
            />
            {tab === 'statement' && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-32">
                  <DateInput value={from} onChange={setFrom} />
                </div>
                <span className="text-xs text-slate-400">تا</span>
                <div className="w-32">
                  <DateInput value={to} onChange={setTo} />
                </div>
                <Button variant="outline" size="sm" onClick={() => exportXlsx([{ name: 'صورت‌حساب', rows: statementExport() }], `statement-${contact.code || contact.id}`)} disabled={!view.statement.length}>
                  <FileDown size={14} aria-hidden />
                  اکسل
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportCsv(statementExport(), `statement-${contact.code || contact.id}`)} disabled={!view.statement.length}>
                  CSV
                </Button>
              </div>
            )}
          </div>

          <Card>
            {tab === 'statement' ? (
              <DataTable
                columns={stmtCols}
                rows={view.statement}
                rowKey={(r) => `${r.reference}-${r.date}-${r.debit}-${r.credit}`}
                loading={loading}
                empty={<EmptyState title="گردشی برای نمایش نیست" description="پس از صدور فاکتور و ثبت پرداخت، صورت‌حساب اینجا نمایش داده می‌شود." icon={<Wallet size={22} />} />}
                mobileCard={(r) => (
                  <div className="text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700 dark:text-slate-200">{r.description}</span>
                      <span className="num font-semibold">{money(r.balance)}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {r.date ? date(r.date) : 'افتتاحیه'} {r.reference ? `· ${r.reference}` : ''}
                      </span>
                      <span className="num">
                        {r.debit ? `بدهکار ${money(r.debit)}` : r.credit ? `بستانکار ${money(r.credit)}` : ''}
                      </span>
                    </div>
                  </div>
                )}
              />
            ) : (
              <DataTable
                columns={invCols}
                rows={view.invoices}
                rowKey={(i) => i.id!}
                empty={<EmptyState title="فاکتوری ثبت نشده است" icon={<Receipt size={22} />} />}
                mobileCard={(i) => (
                  <Link to={`/invoices/${i.id}`} className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-brand-700 dark:text-brand-300">
                        {INVOICE_TYPE_LABELS[i.type]} · {i.number}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">{date(i.date)}</p>
                    </div>
                    <div className="text-left">
                      <Money value={calcInvoiceTotals(i).total} className="text-sm font-semibold" />
                      <div className="mt-1">
                        <InvoiceStatusBadge status={effectiveStatus(i, today)} />
                      </div>
                    </div>
                  </Link>
                )}
              />
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
