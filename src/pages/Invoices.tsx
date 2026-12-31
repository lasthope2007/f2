import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search, FileDown, Eye, Archive, ArchiveRestore } from 'lucide-react';
import { useData, useAction } from '../hooks/useData';
import { repo } from '../data';
import { useFormat } from '../hooks/useFormat';
import { Badge, Button, Card, DataTable, DateInput, EmptyState, PageHeader, Pagination, Select, type Column } from '../components/ui';
import { calcInvoiceTotals, calcPaid, effectiveStatus } from '../lib/calc';
import { INVOICE_STATUS_LABELS, INVOICE_TYPE_LABELS, type Invoice, type InvoiceStatus } from '../lib/models';
import { todayISO } from '../lib/format';
import { exportCsv, exportXlsx } from '../lib/exports';

const PAGE_SIZE = 10;

function statusTone(s: InvoiceStatus): 'gray' | 'green' | 'amber' | 'red' | 'blue' | 'teal' {
  switch (s) {
    case 'paid':
      return 'green';
    case 'partially_paid':
      return 'teal';
    case 'overdue':
      return 'red';
    case 'draft':
      return 'gray';
    case 'cancelled':
      return 'gray';
    default:
      return 'blue';
  }
}

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  return <Badge tone={statusTone(status)}>{INVOICE_STATUS_LABELS[status]}</Badge>;
}

export default function Invoices() {
  const navigate = useNavigate();
  const today = todayISO();
  const { money, date, digits, settings } = useFormat();
  const { run } = useAction();
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [contactId, setContactId] = useState('');
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [page, setPage] = useState(1);

  const { data, loading } = useData(async () => {
    const [invoices, contacts] = await Promise.all([repo.listInvoices(), repo.listContacts()]);
    return { invoices, contacts };
  }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    const contactName = new Map(data.contacts.map((c) => [c.id, c.name] as const));
    const q = search.trim().toLowerCase();
    return data.invoices
      .filter((inv) => {
        if (inv.archived !== showArchived) return false;
        if (type && inv.type !== type) return false;
        if (contactId && String(inv.contactId ?? '') !== contactId) return false;
        if (from && inv.date < from) return false;
        if (to && inv.date > to) return false;
        const eff = effectiveStatus(inv, today);
        if (status) {
          if (status === 'unpaid') {
            if (!['issued', 'partially_paid', 'overdue'].includes(eff)) return false;
          } else if (status === 'overdue') {
            if (eff !== 'overdue' && !(inv.dueDate && inv.dueDate < today && !['draft', 'cancelled', 'paid'].includes(eff))) return false;
          } else if (eff !== status) return false;
        }
        if (q) {
          const hay = `${inv.number} ${contactName.get(inv.contactId ?? -1) ?? ''} ${inv.notes} ${inv.items.map((i) => i.description).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((inv) => {
        const totals = calcInvoiceTotals(inv);
        const eff = effectiveStatus(inv, today);
        return { inv, totals, eff, contact: contactName.get(inv.contactId ?? -1) ?? '—', paid: calcPaid(inv) };
      });
  }, [data, search, type, status, contactId, from, to, showArchived, today]);

  useMemo(() => setPage(1), [search, type, status, contactId, from, to, showArchived]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const exportRows = () =>
    rows.map((r) => ({
      'شماره فاکتور': r.inv.number,
      'نوع': INVOICE_TYPE_LABELS[r.inv.type],
      'مخاطب': r.contact,
      'تاریخ': date(r.inv.date),
      'سررسید': r.inv.dueDate ? date(r.inv.dueDate) : '',
      'جمع کل': r.totals.total,
      'پرداخت‌شده': r.paid,
      'مانده': Math.round((r.totals.total - r.paid) * 100) / 100,
      'وضعیت': INVOICE_STATUS_LABELS[r.eff]
    }));

  const cols: Column<(typeof rows)[number]>[] = [
    {
      key: 'number',
      header: 'شماره',
      render: (r) => (
        <Link to={`/invoices/${r.inv.id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">
          {r.inv.number}
        </Link>
      )
    },
    { key: 'type', header: 'نوع', render: (r) => INVOICE_TYPE_LABELS[r.inv.type] },
    { key: 'contact', header: 'مخاطب', render: (r) => <span className="block max-w-[160px] truncate">{r.contact}</span> },
    { key: 'date', header: 'تاریخ', render: (r) => date(r.inv.date) },
    { key: 'total', header: 'جمع کل', className: 'text-left', render: (r) => <span className="num">{money(r.totals.total)}</span> },
    {
      key: 'remaining',
      header: 'مانده',
      className: 'text-left',
      render: (r) => {
        const rem = Math.round((r.totals.total - r.paid) * 100) / 100;
        const show = ['sales', 'service', 'purchase'].includes(r.inv.type) && !['draft', 'cancelled'].includes(r.eff);
        return <span className={`num ${show && rem > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500'}`}>{show ? money(rem) : '—'}</span>;
      }
    },
    { key: 'status', header: 'وضعیت', render: (r) => <InvoiceStatusBadge status={r.eff} /> },
    {
      key: 'actions',
      header: 'عملیات',
      render: (r) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => navigate(`/invoices/${r.inv.id}`)} aria-label={`مشاهده ${r.inv.number}`}>
            <Eye size={15} aria-hidden />
            مشاهده
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={r.inv.archived ? 'خروج از بایگانی' : 'بایگانی'}
            onClick={() => run(() => repo.setInvoiceArchived(r.inv.id!, !r.inv.archived), r.inv.archived ? 'از بایگانی خارج شد.' : 'بایگانی شد.')}
          >
            {r.inv.archived ? <ArchiveRestore size={15} aria-hidden /> : <Archive size={15} aria-hidden />}
          </Button>
        </div>
      )
    }
  ];

  return (
    <div>
      <PageHeader
        title="فاکتورها"
        subtitle="مدیریت فاکتورهای فروش، خرید، خدمات، پیش‌فاکتور، برگشتی و اعتبارنامه"
        actions={
          <>
            <Button variant="outline" onClick={() => exportXlsx([{ name: 'فاکتورها', rows: exportRows() }], 'invoices')} disabled={!rows.length}>
              <FileDown size={16} aria-hidden />
              اکسل
            </Button>
            <Button variant="outline" onClick={() => exportCsv(exportRows(), 'invoices')} disabled={!rows.length}>
              CSV
            </Button>
            <Button onClick={() => navigate('/invoices/new')}>
              <Plus size={16} aria-hidden />
              فاکتور جدید
            </Button>
          </>
        }
      />

      <Card className="mb-4 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          <div className="relative sm:col-span-2 xl:col-span-2">
            <Search size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <input className="input-base pr-9" placeholder="جستجو در شماره، مخاطب، شرح…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="جستجوی فاکتور" />
          </div>
          <Select value={type} onChange={(e) => setType(e.target.value)} aria-label="نوع فاکتور">
            <option value="">همه انواع</option>
            {Object.entries(INVOICE_TYPE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="وضعیت فاکتور">
            <option value="">همه وضعیت‌ها</option>
            <option value="draft">پیش‌نویس</option>
            <option value="issued">صادرشده</option>
            <option value="unpaid">پرداخت‌نشده</option>
            <option value="partially_paid">پرداخت جزئی</option>
            <option value="paid">تسویه‌شده</option>
            <option value="overdue">سررسید گذشته</option>
            <option value="cancelled">لغوشده</option>
          </Select>
          <Select value={contactId} onChange={(e) => setContactId(e.target.value)} aria-label="مخاطب">
            <option value="">همه مخاطبان</option>
            {(data?.contacts ?? []).map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </Select>
          <DateInput value={from} onChange={setFrom} />
          <DateInput value={to} onChange={setTo} />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <label className="flex cursor-pointer items-center gap-2 text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand-700" />
            نمایش بایگانی‌شده‌ها
          </label>
          <span className="text-xs text-slate-500">{digits(rows.length)} سند یافت شد</span>
        </div>
      </Card>

      <Card>
        <DataTable
          columns={cols}
          rows={pageRows}
          rowKey={(r) => r.inv.id!}
          loading={loading}
          empty={
            <EmptyState
              title="فاکتوری یافت نشد"
              description={data?.invoices.length ? 'فیلترها را تغییر دهید.' : 'اولین فاکتور خود را صادر کنید.'}
              action={<Button onClick={() => navigate('/invoices/new')}><Plus size={16} aria-hidden />فاکتور جدید</Button>}
            />
          }
          mobileCard={(r) => (
            <Link to={`/invoices/${r.inv.id}`} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-brand-700 dark:text-brand-300">
                  {INVOICE_TYPE_LABELS[r.inv.type]} · {r.inv.number}
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {r.contact} — {date(r.inv.date)}
                </p>
                <div className="mt-1.5">
                  <InvoiceStatusBadge status={r.eff} />
                </div>
              </div>
              <div className="shrink-0 text-left">
                <p className="num text-sm font-bold">{money(r.totals.total)}</p>
                {['sales', 'service', 'purchase'].includes(r.inv.type) && !['draft', 'cancelled'].includes(r.eff) && r.totals.total - r.paid > 0.005 && (
                  <p className="num mt-0.5 text-xs text-amber-700 dark:text-amber-400">مانده {money(Math.round((r.totals.total - r.paid) * 100) / 100)}</p>
                )}
              </div>
            </Link>
          )}
        />
        <Pagination page={page} pageCount={pageCount} onChange={setPage} />
      </Card>
    </div>
  );
}
