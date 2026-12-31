import { useMemo, useState } from 'react';
import { Plus, Search, FileDown, Edit3, Trash2, CheckCircle2, Undo2, Ban, ReceiptText } from 'lucide-react';
import { repo } from '../data';
import { useData, useAction } from '../hooks/useData';
import { useFormat } from '../hooks/useFormat';
import { Badge, Button, Card, ConfirmDialog, DataTable, DateInput, EmptyState, ErrorNote, Field, Input, Modal, NumberInput, PageHeader, Select, Tabs, Textarea, type Column } from '../components/ui';
import { CHECK_STATUS_LABELS, type Check, type CheckDirection, type CheckStatus } from '../lib/models';
import { addDays, todayISO } from '../lib/format';
import { checkSchema, zodMessages } from '../lib/validation';
import { exportCsv, exportXlsx } from '../lib/exports';

interface FormState {
  id?: number;
  direction: CheckDirection;
  number: string;
  bankName: string;
  amount: number;
  issueDate: string;
  dueDate: string;
  contactId: number | null;
  note: string;
}

const emptyForm = (direction: CheckDirection): FormState => ({
  direction,
  number: '',
  bankName: '',
  amount: 0,
  issueDate: todayISO(),
  dueDate: addDays(todayISO(), 30),
  contactId: null,
  note: ''
});

function statusTone(s: CheckStatus): 'amber' | 'green' | 'red' | 'gray' {
  return s === 'pending' ? 'amber' : s === 'cashed' ? 'green' : s === 'returned' ? 'red' : 'gray';
}

export default function Checks() {
  const { money, date, digits, settings } = useFormat();
  const { run, busy } = useAction();
  const today = todayISO();
  const [directionFilter, setDirectionFilter] = useState<'all' | CheckDirection>('all');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm('received'));
  const [errors, setErrors] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Check | null>(null);
  const [statusTarget, setStatusTarget] = useState<{ check: Check; next: CheckStatus } | null>(null);
  const [statusAccount, setStatusAccount] = useState<number | null>(null);
  const [statusDate, setStatusDate] = useState(today);
  const [statusError, setStatusError] = useState<string | null>(null);

  const { data, loading } = useData(async () => {
    const [checks, contacts, accounts] = await Promise.all([repo.listChecks(), repo.listContacts(), repo.listAccounts()]);
    return { checks, contacts, accounts };
  }, []);

  const contactName = useMemo(() => new Map((data?.contacts ?? []).map((c) => [c.id, c.name] as const)), [data]);

  const rows = useMemo(() => {
    if (!data) return [];
    let list = data.checks.map((c) => ({ check: c, overdue: c.status === 'pending' && c.dueDate < today }));
    if (directionFilter !== 'all') list = list.filter((r) => r.check.direction === directionFilter);
    if (statusFilter) list = list.filter((r) => r.check.status === statusFilter);
    const q = search.trim().toLowerCase();
    if (q) list = list.filter((r) => `${r.check.number} ${r.check.bankName} ${contactName.get(r.check.contactId ?? -1) ?? ''}`.toLowerCase().includes(q));
    return list;
  }, [data, directionFilter, statusFilter, search, contactName, today]);

  const sums = useMemo(() => {
    let rec = 0;
    let iss = 0;
    for (const r of rows) {
      if (r.check.status !== 'pending') continue;
      if (r.check.direction === 'received') rec += r.check.amount;
      else iss += r.check.amount;
    }
    return { rec: Math.round(rec * 100) / 100, iss: Math.round(iss * 100) / 100, overdue: rows.filter((r) => r.overdue).length };
  }, [rows]);

  const openNew = (direction: CheckDirection = 'received') => {
    setForm(emptyForm(direction));
    setErrors([]);
    setModalOpen(true);
  };

  const openEdit = (c: Check) => {
    setForm({
      id: c.id,
      direction: c.direction,
      number: c.number,
      bankName: c.bankName,
      amount: c.amount,
      issueDate: c.issueDate,
      dueDate: c.dueDate,
      contactId: c.contactId,
      note: c.note
    });
    setErrors([]);
    setModalOpen(true);
  };

  const save = async () => {
    try {
      const parsed = checkSchema.parse({
        direction: form.direction,
        number: form.number,
        bankName: form.bankName,
        amount: form.amount,
        issueDate: form.issueDate,
        dueDate: form.dueDate,
        contactId: form.contactId,
        note: form.note
      });
      setErrors([]);
      const res = await run(() => repo.saveCheck({ ...parsed, id: form.id }), form.id ? 'چک ویرایش شد.' : 'چک ثبت شد.');
      if (res !== undefined) setModalOpen(false);
    } catch (e) {
      if (e instanceof Error && 'issues' in e) setErrors(zodMessages(e as Parameters<typeof zodMessages>[0]));
      else setErrors([e instanceof Error ? e.message : 'خطا در ثبت چک']);
    }
  };

  const openStatus = (check: Check, next: CheckStatus) => {
    setStatusTarget({ check, next });
    setStatusAccount(data?.accounts?.[0]?.id ?? null);
    setStatusDate(todayISO());
    setStatusError(null);
  };

  const submitStatus = async () => {
    if (!statusTarget) return;
    if (statusTarget.next === 'cashed' && statusAccount == null) {
      setStatusError('حساب مالی را انتخاب کنید.');
      return;
    }
    const res = await run(
      () => repo.changeCheckStatus(statusTarget.check.id!, statusTarget.next, statusAccount, statusDate || today),
      statusTarget.next === 'cashed' ? 'چک وصول شد و سند حسابداری ثبت گردید.' : statusTarget.next === 'returned' ? 'چک برگشتی ثبت شد.' : 'چک لغو شد.'
    );
    if (res !== undefined) setStatusTarget(null);
  };

  const cols: Column<(typeof rows)[number]>[] = [
    {
      key: 'number',
      header: 'شماره چک',
      render: (r) => (
        <div>
          <p className="num font-medium text-slate-800 dark:text-slate-100">{r.check.number}</p>
          <p className="text-[11px] text-slate-400">{r.check.bankName || '—'}</p>
        </div>
      )
    },
    { key: 'direction', header: 'نوع', render: (r) => <Badge tone={r.check.direction === 'received' ? 'green' : 'blue'}>{r.check.direction === 'received' ? 'دریافتی' : 'صادره'}</Badge> },
    { key: 'contact', header: 'مخاطب', render: (r) => <span className="block max-w-[140px] truncate">{contactName.get(r.check.contactId ?? -1) ?? '—'}</span> },
    { key: 'amount', header: 'مبلغ', className: 'text-left', render: (r) => <span className="num font-medium">{money(r.check.amount)}</span> },
    { key: 'issueDate', header: 'تاریخ صدور', render: (r) => date(r.check.issueDate) },
    {
      key: 'dueDate',
      header: 'سررسید',
      render: (r) => (
        <span className={r.overdue ? 'font-medium text-rose-600' : ''}>
          {date(r.check.dueDate)}
          {r.overdue && <span className="mr-1 text-[10px]">(سررسید گذشته)</span>}
        </span>
      )
    },
    { key: 'status', header: 'وضعیت', render: (r) => <Badge tone={statusTone(r.check.status)}>{CHECK_STATUS_LABELS[r.check.status]}</Badge> },
    {
      key: 'actions',
      header: 'عملیات',
      render: (r) => (
        <div className="flex items-center gap-1">
          {r.check.status === 'pending' ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => openStatus(r.check, 'cashed')} aria-label="وصول چک" className="text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 size={15} aria-hidden />
                وصول
              </Button>
              <Button variant="ghost" size="sm" onClick={() => openStatus(r.check, 'returned')} aria-label="برگشت چک" className="text-amber-700 dark:text-amber-400">
                <Undo2 size={15} aria-hidden />
              </Button>
              <Button variant="ghost" size="sm" onClick={() => openStatus(r.check, 'cancelled')} aria-label="لغو چک" className="text-slate-500">
                <Ban size={15} aria-hidden />
              </Button>
              <Button variant="ghost" size="sm" onClick={() => openEdit(r.check)} aria-label="ویرایش چک">
                <Edit3 size={15} aria-hidden />
              </Button>
              <Button variant="ghost" size="sm" className="text-rose-600" onClick={() => setDeleteTarget(r.check)} aria-label="حذف چک">
                <Trash2 size={15} aria-hidden />
              </Button>
            </>
          ) : (
            <span className="text-xs text-slate-400">نهایی‌شده</span>
          )}
        </div>
      )
    }
  ];

  const exportRows = () =>
    rows.map((r) => ({
      'شماره چک': r.check.number,
      'نوع': r.check.direction === 'received' ? 'دریافتی' : 'صادره',
      'بانک': r.check.bankName,
      'مخاطب': contactName.get(r.check.contactId ?? -1) ?? '',
      'مبلغ': r.check.amount,
      'تاریخ صدور': date(r.check.issueDate),
      'سررسید': date(r.check.dueDate),
      'وضعیت': CHECK_STATUS_LABELS[r.check.status]
    }));

  return (
    <div>
      <PageHeader
        title="مدیریت چک‌ها"
        subtitle="ثبت چک‌های دریافتی و صادره، پیگیری سررسید و وصول"
        actions={
          <>
            <Button variant="outline" onClick={() => exportXlsx([{ name: 'چک‌ها', rows: exportRows() }], 'checks')} disabled={!rows.length}>
              <FileDown size={16} aria-hidden />
              اکسل
            </Button>
            <Button variant="outline" onClick={() => exportCsv(exportRows(), 'checks')} disabled={!rows.length}>
              CSV
            </Button>
            <Button variant="outline" onClick={() => openNew('issued')}>
              <Plus size={16} aria-hidden />
              چک صادره
            </Button>
            <Button onClick={() => openNew('received')}>
              <Plus size={16} aria-hidden />
              چک دریافتی
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-slate-500">چک‌های دریافتی در انتظار</p>
          <p className="num mt-1.5 text-lg font-bold text-emerald-700 dark:text-emerald-400">{money(sums.rec)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">چک‌های صادره در انتظار</p>
          <p className="num mt-1.5 text-lg font-bold text-rose-600">{money(sums.iss)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">چک‌های سررسید گذشته</p>
          <p className={`num mt-1.5 text-lg font-bold ${sums.overdue ? 'text-rose-600' : ''}`}>{digits(sums.overdue)} چک</p>
        </Card>
      </div>

      <Card className="mb-4 p-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <input className="input-base pr-9" placeholder="جستجوی شماره چک، بانک، مخاطب…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="جستجوی چک" />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="فیلتر وضعیت">
            <option value="">همه وضعیت‌ها</option>
            {Object.entries(CHECK_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Tabs
            tabs={[
              { key: 'all', label: 'همه' },
              { key: 'received', label: 'دریافتی' },
              { key: 'issued', label: 'صادره' }
            ]}
            value={directionFilter}
            onChange={setDirectionFilter}
          />
        </div>
      </Card>

      <Card>
        <DataTable
          columns={cols}
          rows={rows}
          rowKey={(r) => r.check.id!}
          loading={loading}
          empty={<EmptyState title="چکی ثبت نشده است" description="چک‌های دریافتی و صادره را اینجا ثبت و پیگیری کنید." icon={<ReceiptText size={22} />} action={<Button onClick={() => openNew('received')}><Plus size={16} aria-hidden />ثبت چک</Button>} />}
          mobileCard={(r) => (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  چک {r.check.direction === 'received' ? 'دریافتی' : 'صادره'} <span className="num">{r.check.number}</span>
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {contactName.get(r.check.contactId ?? -1) ?? 'بدون مخاطب'} · {r.check.bankName || '—'}
                </p>
                <p className={`mt-1 text-xs ${r.overdue ? 'font-medium text-rose-600' : 'text-slate-500'}`}>سررسید: {date(r.check.dueDate)}{r.overdue ? ' (گذشته)' : ''}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <Badge tone={statusTone(r.check.status)}>{CHECK_STATUS_LABELS[r.check.status]}</Badge>
                </div>
              </div>
              <div className="shrink-0 text-left">
                <p className="num text-sm font-bold">{money(r.check.amount)}</p>
                {r.check.status === 'pending' && (
                  <div className="mt-2 flex flex-col gap-1">
                    <Button size="sm" onClick={() => openStatus(r.check, 'cashed')}>
                      وصول
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => openStatus(r.check, 'returned')}>
                      برگشتی
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}
        />
      </Card>

      {/* Check form modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'ویرایش چک' : form.direction === 'received' ? 'ثبت چک دریافتی' : 'ثبت چک صادره'}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={busy}>
              انصراف
            </Button>
            <Button onClick={() => void save()} loading={busy}>
              ذخیره
            </Button>
          </>
        }
      >
        {errors.length > 0 && (
          <div className="mb-3">
            <ErrorNote message={errors.join(' ')} />
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="نوع چک" required>
            <Select value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value as CheckDirection, contactId: null })} disabled={!!form.id}>
              <option value="received">دریافتی (از مشتری)</option>
              <option value="issued">صادره (به تأمین‌کننده)</option>
            </Select>
          </Field>
          <Field label="شماره چک" required>
            <Input value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} dir="ltr" className="text-left" inputMode="numeric" />
          </Field>
          <Field label="نام بانک">
            <Input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} placeholder="مثلاً بانک ملت" />
          </Field>
          <Field label="مبلغ" required>
            <NumberInput value={form.amount} onChange={(n) => setForm({ ...form, amount: n })} suffix={settings.currency === 'toman' ? 'تومان' : 'ریال'} />
          </Field>
          <Field label="تاریخ صدور" required>
            <DateInput value={form.issueDate} onChange={(v) => setForm({ ...form, issueDate: v ?? todayISO() })} />
          </Field>
          <Field label="تاریخ سررسید" required>
            <DateInput value={form.dueDate} onChange={(v) => setForm({ ...form, dueDate: v ?? addDays(todayISO(), 30) })} />
          </Field>
          <Field label={form.direction === 'received' ? 'مشتری' : 'تأمین‌کننده'}>
            <Select value={form.contactId != null ? String(form.contactId) : ''} onChange={(e) => setForm({ ...form, contactId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">— بدون مخاطب —</option>
              {(data?.contacts ?? [])
                .filter((c) => c.type === (form.direction === 'received' ? 'customer' : 'supplier'))
                .map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="توضیحات" className="sm:col-span-2">
            <Textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} rows={2} />
          </Field>
        </div>
      </Modal>

      {/* Status change modal */}
      <Modal
        open={statusTarget !== null}
        onClose={() => setStatusTarget(null)}
        title={statusTarget?.next === 'cashed' ? 'وصول چک' : statusTarget?.next === 'returned' ? 'ثبت چک برگشتی' : 'لغو چک'}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setStatusTarget(null)} disabled={busy}>
              انصراف
            </Button>
            <Button onClick={() => void submitStatus()} loading={busy} variant={statusTarget?.next === 'cashed' ? 'primary' : 'danger'}>
              تأیید
            </Button>
          </>
        }
      >
        {statusError && <ErrorNote message={statusError} />}
        {statusTarget && (
          <>
            <p className="mb-3 text-sm leading-6 text-slate-600 dark:text-slate-300">
              چک {statusTarget.check.direction === 'received' ? 'دریافتی' : 'صادره'} شماره <span className="num font-medium">{statusTarget.check.number}</span> به مبلغ{' '}
              <span className="num font-medium">{money(statusTarget.check.amount)}</span>
              {statusTarget.next === 'cashed'
                ? ' وصول شود؟ سند حسابداری آن به‌صورت خودکار ثبت می‌شود.'
                : statusTarget.next === 'returned'
                  ? ' برگشتی ثبت شود؟'
                  : ' لغو شود؟'}
            </p>
            {statusTarget.next === 'cashed' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="واریز / برداشت از حساب" required>
                  <Select value={statusAccount != null ? String(statusAccount) : ''} onChange={(e) => setStatusAccount(e.target.value ? Number(e.target.value) : null)}>
                    <option value="">— انتخاب —</option>
                    {(data?.accounts ?? []).map((a) => (
                      <option key={a.id} value={String(a.id)}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="تاریخ وصول" required>
                  <DateInput value={statusDate} onChange={(v) => setStatusDate(v ?? todayISO())} />
                </Field>
              </div>
            )}
          </>
        )}
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="حذف چک"
        message={`چک شماره ${deleteTarget?.number ?? ''} حذف شود؟ فقط چک در انتظار قابل حذف است.`}
        confirmLabel="حذف کن"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget?.id) return;
          const res = await run(() => repo.deleteCheck(deleteTarget.id!), 'چک حذف شد.');
          if (res !== undefined) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
