import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, FileDown, Trash2, Tags, ArrowLeftRight, ArrowUpRight, ArrowDownLeft } from 'lucide-react';
import { repo } from '../data';
import { useData, useAction } from '../hooks/useData';
import { useFormat } from '../hooks/useFormat';
import { Badge, Button, Card, ConfirmDialog, DataTable, DateInput, EmptyState, ErrorNote, Field, Input, Modal, NumberInput, PageHeader, Select, Tabs, type Column } from '../components/ui';
import { transactionSchema, zodMessages } from '../lib/validation';
import type { Transaction, TxCategory, TxKind } from '../lib/models';
import { todayISO } from '../lib/format';
import { exportCsv, exportXlsx } from '../lib/exports';

interface FormState {
  kind: TxKind;
  accountId: number | null;
  toAccountId: number | null;
  categoryId: number | null;
  amount: number;
  date: string;
  description: string;
}

export default function Transactions() {
  const [params] = useSearchParams();
  const { money, date, digits, settings } = useFormat();
  const { run, busy } = useAction();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [kindFilter, setKindFilter] = useState<'all' | TxKind>('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>({ kind: 'expense', accountId: null, toAccountId: null, categoryId: null, amount: 0, date: todayISO(), description: '' });
  const [errors, setErrors] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [catModal, setCatModal] = useState(false);
  const [newCat, setNewCat] = useState('');
  const [newCatKind, setNewCatKind] = useState<'income' | 'expense'>('expense');

  const { data, loading } = useData(async () => {
    const [transactions, accounts, categories] = await Promise.all([repo.listTransactions(), repo.listAccounts(), repo.listTxCategories()]);
    return { transactions, accounts, categories };
  }, []);

  const accountName = useMemo(() => new Map((data?.accounts ?? []).map((a) => [a.id, a.name] as const)), [data]);
  const catName = useMemo(() => new Map((data?.categories ?? []).map((c) => [c.id, c.name] as const)), [data]);

  const rows = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.transactions.filter((t) => {
      if (kindFilter !== 'all' && t.kind !== kindFilter) return false;
      if (categoryFilter && String(t.categoryId ?? '') !== categoryFilter) return false;
      if (from && t.date < from) return false;
      if (to && t.date > to) return false;
      if (q && !`${t.description} ${catName.get(t.categoryId ?? -1) ?? ''} ${accountName.get(t.accountId) ?? ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, search, kindFilter, categoryFilter, from, to, accountName, catName]);

  const sums = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const t of rows) {
      if (t.kind === 'income') income += t.amount;
      else if (t.kind === 'expense') expense += t.amount;
    }
    return { income: Math.round(income * 100) / 100, expense: Math.round(expense * 100) / 100 };
  }, [rows]);

  const openNew = (kind: TxKind = 'expense') => {
    setForm({
      kind,
      accountId: data?.accounts?.[0]?.id ?? null,
      toAccountId: data?.accounts?.[1]?.id ?? null,
      categoryId: null,
      amount: 0,
      date: todayISO(),
      description: ''
    });
    setErrors([]);
    setModalOpen(true);
  };

  const categoriesForKind = (kind: TxKind) => (data?.categories ?? []).filter((c) => c.kind === kind);

  const save = async () => {
    try {
      if (form.kind !== 'transfer' && form.categoryId == null) {
        setErrors(['دسته‌بندی را انتخاب کنید.']);
        return;
      }
      const parsed = transactionSchema.parse({
        kind: form.kind,
        accountId: form.accountId ?? 0,
        toAccountId: form.kind === 'transfer' ? form.toAccountId : null,
        categoryId: form.kind === 'transfer' ? null : form.categoryId,
        amount: form.amount,
        date: form.date,
        description: form.description
      });
      if (parsed.accountId === 0) {
        setErrors(['حساب مالی را انتخاب کنید.']);
        return;
      }
      setErrors([]);
      const res = await run(() => repo.saveTransaction(parsed), 'تراکنش ثبت شد.');
      if (res !== undefined) setModalOpen(false);
    } catch (e) {
      if (e instanceof Error && 'issues' in e) setErrors(zodMessages(e as Parameters<typeof zodMessages>[0]));
      else setErrors([e instanceof Error ? e.message : 'خطا در ثبت تراکنش']);
    }
  };

  const cols: Column<Transaction>[] = [
    { key: 'date', header: 'تاریخ', render: (t) => date(t.date) },
    {
      key: 'kind',
      header: 'نوع',
      render: (t) => <Badge tone={t.kind === 'income' ? 'green' : t.kind === 'expense' ? 'red' : 'blue'}>{t.kind === 'income' ? 'درآمد' : t.kind === 'expense' ? 'هزینه' : 'انتقال'}</Badge>
    },
    { key: 'category', header: 'دسته‌بندی', render: (t) => (t.kind === 'transfer' ? '—' : catName.get(t.categoryId ?? -1) ?? '—') },
    {
      key: 'account',
      header: 'حساب',
      render: (t) => (t.kind === 'transfer' ? `${accountName.get(t.accountId) ?? '—'} ← ${accountName.get(t.toAccountId ?? -1) ?? '—'}` : accountName.get(t.accountId) ?? '—')
    },
    { key: 'desc', header: 'شرح', render: (t) => <span className="block max-w-[220px] truncate">{t.description || '—'}</span> },
    {
      key: 'amount',
      header: 'مبلغ',
      className: 'text-left',
      render: (t) => <span className={`num font-medium ${t.kind === 'income' ? 'text-emerald-700 dark:text-emerald-400' : t.kind === 'expense' ? 'text-rose-600' : ''}`}>{money(t.amount)}</span>
    },
    {
      key: 'actions',
      header: 'عملیات',
      render: (t) =>
        t.refType === 'manual' ? (
          <Button variant="ghost" size="sm" className="text-rose-600" onClick={() => setDeleteTarget(t)} aria-label="حذف تراکنش">
            <Trash2 size={15} aria-hidden />
          </Button>
        ) : (
          <span className="text-xs text-slate-400">متصل به سند</span>
        )
    }
  ];

  const exportRows = () =>
    rows.map((t) => ({
      'تاریخ': date(t.date),
      'نوع': t.kind === 'income' ? 'درآمد' : t.kind === 'expense' ? 'هزینه' : 'انتقال',
      'دسته‌بندی': t.kind === 'transfer' ? '' : catName.get(t.categoryId ?? -1) ?? '',
      'حساب': accountName.get(t.accountId) ?? '',
      'حساب مقصد': t.toAccountId != null ? accountName.get(t.toAccountId) ?? '' : '',
      'شرح': t.description,
      'مبلغ': t.amount
    }));

  return (
    <div>
      <PageHeader
        title="درآمد و هزینه"
        subtitle="ثبت درآمدها، هزینه‌ها و انتقال بین حساب‌ها"
        actions={
          <>
            <Button variant="outline" onClick={() => setCatModal(true)}>
              <Tags size={16} aria-hidden />
              دسته‌بندی‌ها
            </Button>
            <Button variant="outline" onClick={() => exportXlsx([{ name: 'تراکنش‌ها', rows: exportRows() }], 'transactions')} disabled={!rows.length}>
              <FileDown size={16} aria-hidden />
              اکسل
            </Button>
            <Button variant="outline" onClick={() => exportCsv(exportRows(), 'transactions')} disabled={!rows.length}>
              CSV
            </Button>
            <Button variant="outline" onClick={() => openNew('transfer')}>
              <ArrowLeftRight size={16} aria-hidden />
              انتقال
            </Button>
            <Button onClick={() => openNew('expense')}>
              <Plus size={16} aria-hidden />
              ثبت تراکنش
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="flex items-center justify-between p-4">
          <div>
            <p className="text-xs text-slate-500">جمع درآمدها</p>
            <p className="num mt-1.5 text-lg font-bold text-emerald-700 dark:text-emerald-400">{money(sums.income)}</p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <ArrowUpRight size={18} aria-hidden />
          </span>
        </Card>
        <Card className="flex items-center justify-between p-4">
          <div>
            <p className="text-xs text-slate-500">جمع هزینه‌ها</p>
            <p className="num mt-1.5 text-lg font-bold text-rose-600">{money(sums.expense)}</p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-300">
            <ArrowDownLeft size={18} aria-hidden />
          </span>
        </Card>
        <Card className="flex items-center justify-between p-4">
          <div>
            <p className="text-xs text-slate-500">خالص</p>
            <p className={`num mt-1.5 text-lg font-bold ${sums.income - sums.expense >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600'}`}>{money(Math.round((sums.income - sums.expense) * 100) / 100)}</p>
          </div>
        </Card>
      </div>

      <Card className="mb-4 p-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <input className="input-base pr-9" placeholder="جستجو در شرح، دسته‌بندی، حساب…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="جستجوی تراکنش" />
          </div>
          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="فیلتر دسته‌بندی">
            <option value="">همه دسته‌بندی‌ها</option>
            {(data?.categories ?? []).map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </Select>
          <DateInput value={from} onChange={setFrom} />
          <DateInput value={to} onChange={setTo} />
        </div>
        <div className="mt-3">
          <Tabs
            tabs={[
              { key: 'all', label: 'همه' },
              { key: 'income', label: 'درآمدها' },
              { key: 'expense', label: 'هزینه‌ها' },
              { key: 'transfer', label: 'انتقال‌ها' }
            ]}
            value={kindFilter}
            onChange={setKindFilter}
            className="w-fit"
          />
        </div>
      </Card>

      <Card>
        <DataTable
          columns={cols}
          rows={rows}
          rowKey={(t) => t.id!}
          loading={loading}
          empty={<EmptyState title="تراکنشی یافت نشد" description="اولین درآمد یا هزینه خود را ثبت کنید." action={<Button onClick={() => openNew('expense')}><Plus size={16} aria-hidden />ثبت تراکنش</Button>} />}
          mobileCard={(t) => (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                  {t.description || (t.kind === 'income' ? 'درآمد' : t.kind === 'expense' ? 'هزینه' : 'انتقال')}
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {date(t.date)} · {t.kind === 'transfer' ? `${accountName.get(t.accountId) ?? '—'} ← ${accountName.get(t.toAccountId ?? -1) ?? '—'}` : `${catName.get(t.categoryId ?? -1) ?? '—'} · ${accountName.get(t.accountId) ?? '—'}`}
                </p>
              </div>
              <span className={`num shrink-0 text-sm font-semibold ${t.kind === 'income' ? 'text-emerald-700 dark:text-emerald-400' : t.kind === 'expense' ? 'text-rose-600' : ''}`}>{money(t.amount)}</span>
            </div>
          )}
        />
      </Card>

      {/* Transaction modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.kind === 'transfer' ? 'انتقال بین حساب‌ها' : form.kind === 'income' ? 'ثبت درآمد' : 'ثبت هزینه'}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={busy}>
              انصراف
            </Button>
            <Button onClick={() => void save()} loading={busy}>
              ثبت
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
          <Field label="نوع تراکنش" required>
            <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as TxKind, categoryId: null })}>
              <option value="income">درآمد</option>
              <option value="expense">هزینه</option>
              <option value="transfer">انتقال بین حساب‌ها</option>
            </Select>
          </Field>
          <Field label={form.kind === 'transfer' ? 'از حساب' : form.kind === 'income' ? 'واریز به حساب' : 'پرداخت از حساب'} required>
            <Select value={form.accountId != null ? String(form.accountId) : ''} onChange={(e) => setForm({ ...form, accountId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">— انتخاب —</option>
              {(data?.accounts ?? []).map((a) => (
                <option key={a.id} value={String(a.id)}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
          {form.kind === 'transfer' ? (
            <Field label="به حساب" required>
              <Select value={form.toAccountId != null ? String(form.toAccountId) : ''} onChange={(e) => setForm({ ...form, toAccountId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">— انتخاب —</option>
                {(data?.accounts ?? []).map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <Field label="دسته‌بندی" required>
              <Select value={form.categoryId != null ? String(form.categoryId) : ''} onChange={(e) => setForm({ ...form, categoryId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">— انتخاب —</option>
                {categoriesForKind(form.kind).map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="مبلغ" required>
            <NumberInput value={form.amount} onChange={(n) => setForm({ ...form, amount: n })} suffix={settings.currency === 'toman' ? 'تومان' : 'ریال'} />
          </Field>
          <Field label="تاریخ" required>
            <DateInput value={form.date} onChange={(v) => setForm({ ...form, date: v ?? todayISO() })} />
          </Field>
          <Field label="شرح" className="sm:col-span-2">
            <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="مثلاً اجاره مغازه دی ماه" />
          </Field>
        </div>
      </Modal>

      {/* Categories modal */}
      <Modal open={catModal} onClose={() => setCatModal(false)} title="دسته‌بندی درآمد و هزینه" size="md">
        <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Select value={newCatKind} onChange={(e) => setNewCatKind(e.target.value as 'income' | 'expense')} className="sm:col-span-1" aria-label="نوع دسته‌بندی">
            <option value="expense">هزینه</option>
            <option value="income">درآمد</option>
          </Select>
          <Input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="نام دسته‌بندی جدید" className="sm:col-span-2" />
        </div>
        <Button
          className="mb-4 w-full"
          onClick={async () => {
            const res = await run(() => repo.saveTxCategory({ name: newCat, kind: newCatKind }), 'دسته‌بندی اضافه شد.');
            if (res !== undefined) setNewCat('');
          }}
          loading={busy}
        >
          افزودن دسته‌بندی
        </Button>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {(['income', 'expense'] as const).map((kind) => (
            <div key={kind}>
              <p className="mb-1.5 text-xs font-semibold text-slate-500">{kind === 'income' ? 'دسته‌های درآمد' : 'دسته‌های هزینه'}</p>
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {(data?.categories ?? []).filter((c: TxCategory) => c.kind === kind).map((c) => (
                  <li key={c.id} className="flex items-center justify-between px-3 py-2 text-sm">
                    <span>{c.name}</span>
                    <button type="button" onClick={() => run(() => repo.deleteTxCategory(c.id!), 'دسته‌بندی حذف شد.')} className="rounded-md p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950" aria-label={`حذف ${c.name}`}>
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="حذف تراکنش"
        message={`تراکنش «${deleteTarget?.description || 'بدون شرح'}» به مبلغ ${deleteTarget ? money(deleteTarget.amount) : ''} حذف شود؟ سند حسابداری معکوس آن ثبت می‌شود.`}
        confirmLabel="حذف کن"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget?.id) return;
          const res = await run(() => repo.deleteTransaction(deleteTarget.id!), 'تراکنش حذف شد.');
          if (res !== undefined) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
