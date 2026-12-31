import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search, FileDown, Eye, Edit3, Trash2, Users } from 'lucide-react';
import { repo } from '../data';
import { useData, useAction } from '../hooks/useData';
import { useFormat } from '../hooks/useFormat';
import { Button, Card, ConfirmDialog, DataTable, EmptyState, ErrorNote, Field, Input, Modal, NumberInput, PageHeader, Textarea, type Column } from '../components/ui';
import { contactBalances } from '../lib/reports';
import { contactSchema, zodMessages } from '../lib/validation';
import type { Contact, ContactType } from '../lib/models';
import { exportCsv, exportXlsx } from '../lib/exports';

interface FormState {
  id?: number;
  type: ContactType;
  name: string;
  code: string;
  phone: string;
  email: string;
  address: string;
  description: string;
  openingBalance: number;
}

const emptyForm = (type: ContactType): FormState => ({
  type,
  name: '',
  code: '',
  phone: '',
  email: '',
  address: '',
  description: '',
  openingBalance: 0
});

export default function Contacts({ type }: { type: ContactType }) {
  const isCustomer = type === 'customer';
  const navigate = useNavigate();
  const { money, digits } = useFormat();
  const { run, busy } = useAction();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm(type));
  const [errors, setErrors] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Contact | null>(null);

  const { data, loading } = useData(async () => {
    const [contacts, invoices] = await Promise.all([repo.listContacts(type), repo.listInvoices()]);
    return { rows: contactBalances(contacts, invoices) };
  }, [type]);

  const rows = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    if (!q) return data.rows;
    return data.rows.filter((r) => `${r.contact.name} ${r.contact.code} ${r.contact.phone} ${r.contact.email}`.toLowerCase().includes(q));
  }, [data, search]);

  const openNew = async () => {
    setForm({ ...emptyForm(type), code: await repo.nextContactCode(type) });
    setErrors([]);
    setModalOpen(true);
  };

  const openEdit = (c: Contact) => {
    setForm({
      id: c.id,
      type: c.type,
      name: c.name,
      code: c.code,
      phone: c.phone,
      email: c.email,
      address: c.address,
      description: c.description,
      openingBalance: c.openingBalance
    });
    setErrors([]);
    setModalOpen(true);
  };

  const save = async () => {
    try {
      const parsed = contactSchema.parse({ ...form, email: form.email || '' });
      setErrors([]);
      const res = await run(() => repo.saveContact({ ...parsed, id: form.id, type }), form.id ? 'اطلاعات مخاطب ویرایش شد.' : 'مخاطب جدید ثبت شد.');
      if (res !== undefined) setModalOpen(false);
    } catch (e) {
      if (e instanceof Error && 'issues' in e) setErrors(zodMessages(e as Parameters<typeof zodMessages>[0]));
      else setErrors([e instanceof Error ? e.message : 'خطا در ذخیره اطلاعات']);
    }
  };

  const cols: Column<(typeof rows)[number]>[] = [
    {
      key: 'name',
      header: 'نام',
      render: (r) => (
        <Link to={`/${isCustomer ? 'customers' : 'suppliers'}/${r.contact.id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">
          {r.contact.name}
        </Link>
      )
    },
    { key: 'code', header: 'کد', render: (r) => <span className="num">{r.contact.code || '—'}</span> },
    { key: 'phone', header: 'تلفن', render: (r) => <span className="num" dir="ltr">{r.contact.phone ? digits(r.contact.phone) : '—'}</span> },
    { key: 'invoiced', header: isCustomer ? 'کل فروش' : 'کل خرید', className: 'text-left', render: (r) => <span className="num">{money(r.invoiced)}</span> },
    {
      key: 'balance',
      header: isCustomer ? 'بدهی مشتری' : 'بدهی ما',
      className: 'text-left',
      render: (r) => <span className={`num font-medium ${r.balance > 0.005 ? 'text-amber-700 dark:text-amber-400' : r.balance < -0.005 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}`}>{money(r.balance)}</span>
    },
    {
      key: 'actions',
      header: 'عملیات',
      render: (r) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => navigate(`/${isCustomer ? 'customers' : 'suppliers'}/${r.contact.id}`)} aria-label="مشاهده پروفایل">
            <Eye size={15} aria-hidden />
            پرونده
          </Button>
          <Button variant="ghost" size="sm" onClick={() => openEdit(r.contact)} aria-label="ویرایش">
            <Edit3 size={15} aria-hidden />
          </Button>
          <Button variant="ghost" size="sm" className="text-rose-600" onClick={() => setDeleteTarget(r.contact)} aria-label="حذف">
            <Trash2 size={15} aria-hidden />
          </Button>
        </div>
      )
    }
  ];

  const exportRows = () =>
    rows.map((r) => ({
      'نام': r.contact.name,
      'کد': r.contact.code,
      'تلفن': r.contact.phone,
      'ایمیل': r.contact.email,
      'آدرس': r.contact.address,
      'مانده افتتاحیه': r.contact.openingBalance,
      [isCustomer ? 'کل فروش' : 'کل خرید']: r.invoiced,
      'پرداخت‌شده': r.paid,
      [isCustomer ? 'بدهی مشتری' : 'بدهی ما']: r.balance
    }));

  const title = isCustomer ? 'مشتریان' : 'تأمین‌کنندگان';
  const fileBase = isCustomer ? 'customers' : 'suppliers';

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={isCustomer ? 'مدیریت مشتریان، مانده حساب و صورت‌حساب' : 'مدیریت تأمین‌کنندگان، مانده حساب و صورت‌حساب'}
        actions={
          <>
            <Button variant="outline" onClick={() => exportXlsx([{ name: title, rows: exportRows() }], fileBase)} disabled={!rows.length}>
              <FileDown size={16} aria-hidden />
              اکسل
            </Button>
            <Button variant="outline" onClick={() => exportCsv(exportRows(), fileBase)} disabled={!rows.length}>
              CSV
            </Button>
            <Button onClick={() => void openNew()}>
              <Plus size={16} aria-hidden />
              {isCustomer ? 'مشتری جدید' : 'تأمین‌کننده جدید'}
            </Button>
          </>
        }
      />

      <Card className="mb-4 p-3">
        <div className="relative max-w-md">
          <Search size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
          <input className="input-base pr-9" placeholder="جستجو بر اساس نام، کد یا تلفن…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="جستجوی مخاطب" />
        </div>
      </Card>

      <Card>
        <DataTable
          columns={cols}
          rows={rows}
          rowKey={(r) => r.contact.id!}
          loading={loading}
          empty={
            <EmptyState
              title={isCustomer ? 'هنوز مشتری ثبت نشده است' : 'هنوز تأمین‌کننده‌ای ثبت نشده است'}
              description="برای شروع، اولین مخاطب خود را اضافه کنید."
              icon={<Users size={22} />}
              action={<Button onClick={() => void openNew()}><Plus size={16} aria-hidden />افزودن</Button>}
            />
          }
          mobileCard={(r) => (
            <Link to={`/${isCustomer ? 'customers' : 'suppliers'}/${r.contact.id}`} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{r.contact.name}</p>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {r.contact.code || '—'} {r.contact.phone ? `· ${digits(r.contact.phone)}` : ''}
                </p>
              </div>
              <div className="shrink-0 text-left">
                <p className={`num text-sm font-semibold ${r.balance > 0.005 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-600 dark:text-slate-300'}`}>{money(r.balance)}</p>
                <p className="text-[11px] text-slate-400">{isCustomer ? 'بدهی مشتری' : 'بدهی ما'}</p>
              </div>
            </Link>
          )}
        />
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? `ویرایش ${isCustomer ? 'مشتری' : 'تأمین‌کننده'}` : form.type === 'customer' ? 'مشتری جدید' : 'تأمین‌کننده جدید'}
        size="lg"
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
          <Field label="نام" required error={null}>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
          </Field>
          <Field label="کد مخاطب" hint="در صورت خالی بودن به‌صورت خودکار ساخته می‌شود.">
            <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} dir="ltr" className="text-left" />
          </Field>
          <Field label="تلفن">
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" dir="ltr" className="text-left" />
          </Field>
          <Field label="ایمیل">
            <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} inputMode="email" dir="ltr" className="text-left" />
          </Field>
          <Field label="آدرس" className="sm:col-span-2">
            <Textarea value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} rows={2} />
          </Field>
          <Field
            label="مانده افتتاحیه"
            hint={isCustomer ? 'مثبت یعنی مشتری به شما بدهکار است.' : 'مثبت یعنی شما به تأمین‌کننده بدهکار هستید.'}
          >
            <NumberInput value={form.openingBalance} onChange={(n) => setForm({ ...form, openingBalance: n })} allowNegative />
          </Field>
          <Field label="توضیحات">
            <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="حذف مخاطب"
        message={`«${deleteTarget?.name}» حذف شود؟ مخاطبی که فاکتور یا چک دارد قابل حذف نیست.`}
        confirmLabel="حذف کن"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget?.id) return;
          const res = await run(() => repo.deleteContact(deleteTarget.id!), 'مخاطب حذف شد.');
          if (res !== undefined) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
