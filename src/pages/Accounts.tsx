import { useMemo, useState } from 'react';
import { Plus, Edit3, Trash2, Wallet, Landmark, Banknote, Coins, ArrowLeftRight } from 'lucide-react';
import { repo } from '../data';
import { useData, useAction } from '../hooks/useData';
import { useFormat } from '../hooks/useFormat';
import { Badge, Button, Card, ConfirmDialog, DateInput, EmptyState, ErrorNote, Field, Input, Modal, NumberInput, PageHeader, Select } from '../components/ui';
import { accountBalance, totalAccountBalances } from '../lib/reports';
import { ACCOUNT_TYPE_LABELS, type FinancialAccount, type FinancialAccountType } from '../lib/models';
import { todayISO } from '../lib/format';
import { accountSchema, transactionSchema, zodMessages } from '../lib/validation';

interface FormState {
  id?: number;
  name: string;
  type: FinancialAccountType;
  openingBalance: number;
  bankName: string;
  accountNumber: string;
}

const emptyForm: FormState = { name: '', type: 'cash', openingBalance: 0, bankName: '', accountNumber: '' };

const typeIcon: Record<FinancialAccountType, React.ReactNode> = {
  cash: <Banknote size={18} />,
  bank: <Landmark size={18} />,
  petty: <Coins size={18} />,
  custom: <Wallet size={18} />
};

const typeTone: Record<FinancialAccountType, 'green' | 'blue' | 'amber' | 'gray'> = {
  cash: 'green',
  bank: 'blue',
  petty: 'amber',
  custom: 'gray'
};

export default function Accounts() {
  const { money, settings } = useFormat();
  const { run, busy } = useAction();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [errors, setErrors] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<FinancialAccount | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [trFrom, setTrFrom] = useState<number | null>(null);
  const [trTo, setTrTo] = useState<number | null>(null);
  const [trAmount, setTrAmount] = useState(0);
  const [trDate, setTrDate] = useState(todayISO());
  const [trDesc, setTrDesc] = useState('');
  const [trError, setTrError] = useState<string | null>(null);

  const { data, loading } = useData(async () => {
    const [accounts, transactions, invoices] = await Promise.all([repo.listAccounts(), repo.listTransactions(), repo.listInvoices()]);
    return { accounts, transactions, invoices };
  }, []);

  const view = useMemo(() => {
    if (!data) return null;
    const totals = totalAccountBalances(data);
    const accounts = data.accounts.map((a) => ({ account: a, balance: accountBalance(a, data.transactions, data.invoices) }));
    return { ...totals, accounts };
  }, [data]);

  const openNew = (type: FinancialAccountType = 'custom') => {
    setForm({ ...emptyForm, type });
    setErrors([]);
    setModalOpen(true);
  };

  const openEdit = (a: FinancialAccount) => {
    setForm({ id: a.id, name: a.name, type: a.type, openingBalance: a.openingBalance, bankName: a.bankName, accountNumber: a.accountNumber });
    setErrors([]);
    setModalOpen(true);
  };

  const save = async () => {
    try {
      const parsed = accountSchema.parse({
        name: form.name,
        type: form.type,
        openingBalance: form.openingBalance,
        bankName: form.bankName,
        accountNumber: form.accountNumber
      });
      setErrors([]);
      const res = await run(() => repo.saveAccount({ ...parsed, id: form.id }), form.id ? 'حساب ویرایش شد.' : 'حساب مالی جدید ثبت شد.');
      if (res !== undefined) setModalOpen(false);
    } catch (e) {
      if (e instanceof Error && 'issues' in e) setErrors(zodMessages(e as Parameters<typeof zodMessages>[0]));
      else setErrors([e instanceof Error ? e.message : 'خطا در ذخیره حساب']);
    }
  };

  const openTransfer = () => {
    setTrFrom(data?.accounts?.[0]?.id ?? null);
    setTrTo(data?.accounts?.[1]?.id ?? null);
    setTrAmount(0);
    setTrDate(todayISO());
    setTrDesc('');
    setTrError(null);
    setTransferOpen(true);
  };

  const submitTransfer = async () => {
    try {
      const parsed = transactionSchema.parse({
        kind: 'transfer',
        accountId: trFrom ?? 0,
        toAccountId: trTo,
        categoryId: null,
        amount: trAmount,
        date: trDate || todayISO(),
        description: trDesc
      });
      if (parsed.accountId === 0) {
        setTrError('حساب مبدأ را انتخاب کنید.');
        return;
      }
      setTrError(null);
      const res = await run(() => repo.saveTransaction(parsed), 'انتقال با موفقیت ثبت شد.');
      if (res !== undefined) setTransferOpen(false);
    } catch (e) {
      if (e instanceof Error && 'issues' in e) setTrError(zodMessages(e as Parameters<typeof zodMessages>[0]).join(' '));
      else setTrError(e instanceof Error ? e.message : 'خطا در ثبت انتقال');
    }
  };

  return (
    <div>
      <PageHeader
        title="حساب‌های مالی"
        subtitle="صندوق نقدی، حساب‌های بانکی، تنخواه و حساب‌های دلخواه"
        actions={
          <>
            <Button variant="outline" onClick={openTransfer} disabled={!data || data.accounts.length < 2}>
              <ArrowLeftRight size={16} aria-hidden />
              انتقال بین حساب‌ها
            </Button>
            <Button onClick={() => openNew()}>
              <Plus size={16} aria-hidden />
              حساب جدید
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-slate-500">موجودی صندوق‌ها و تنخواه</p>
          <p className="num mt-1.5 text-lg font-bold">{money(view?.cash ?? 0)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">موجودی بانک‌ها</p>
          <p className="num mt-1.5 text-lg font-bold">{money(view?.bank ?? 0)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">جمع کل موجودی</p>
          <p className="num mt-1.5 text-lg font-bold text-brand-700 dark:text-brand-300">{money(view?.total ?? 0)}</p>
        </Card>
      </div>

      {loading ? (
        <Card className="p-8 text-center text-sm text-slate-500">در حال بارگذاری…</Card>
      ) : !view?.accounts.length ? (
        <Card>
          <EmptyState title="حسابی وجود ندارد" icon={<Wallet size={22} />} action={<Button onClick={() => openNew()}>حساب جدید</Button>} />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {view.accounts.map(({ account, balance }) => (
            <Card key={account.id} className="flex flex-col p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200">{typeIcon[account.type]}</span>
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-100">{account.name}</p>
                    <Badge tone={typeTone[account.type]} className="mt-1">
                      {ACCOUNT_TYPE_LABELS[account.type]}
                    </Badge>
                  </div>
                </div>
                <div className="flex items-center gap-0.5">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(account)} aria-label={`ویرایش ${account.name}`}>
                    <Edit3 size={15} aria-hidden />
                  </Button>
                  <Button variant="ghost" size="sm" className="text-rose-600" onClick={() => setDeleteTarget(account)} aria-label={`حذف ${account.name}`}>
                    <Trash2 size={15} aria-hidden />
                  </Button>
                </div>
              </div>
              <div className="mt-4 flex flex-1 flex-col justify-end">
                <p className="text-xs text-slate-500">موجودی فعلی</p>
                <p className={`num mt-1 text-xl font-bold ${balance < 0 ? 'text-rose-600' : 'text-slate-900 dark:text-white'}`}>{money(balance)}</p>
                <p className="num mt-1 text-xs text-slate-400">مانده افتتاحیه: {money(account.openingBalance)}</p>
                {(account.bankName || account.accountNumber) && (
                  <p className="mt-2 text-xs text-slate-500">
                    {account.bankName} {account.accountNumber ? `— ${account.accountNumber}` : ''}
                  </p>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'ویرایش حساب مالی' : 'حساب مالی جدید'}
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
          <Field label="نام حساب" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus placeholder="مثلاً حساب بانک ملت" />
          </Field>
          <Field label="نوع حساب" required>
            <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as FinancialAccountType })}>
              {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="مانده افتتاحیه" hint="موجودی فعلی حساب در ابتدای استفاده از سامانه.">
            <NumberInput value={form.openingBalance} onChange={(n) => setForm({ ...form, openingBalance: n })} allowNegative suffix={settings.currency === 'toman' ? 'تومان' : 'ریال'} />
          </Field>
          <Field label="نام بانک">
            <Input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} />
          </Field>
          <Field label="شماره حساب / کارت" className="sm:col-span-2">
            <Input value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} dir="ltr" className="text-left" inputMode="numeric" />
          </Field>
        </div>
      </Modal>

      <Modal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="انتقال بین حساب‌ها"
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setTransferOpen(false)} disabled={busy}>
              انصراف
            </Button>
            <Button onClick={() => void submitTransfer()} loading={busy}>
              ثبت انتقال
            </Button>
          </>
        }
      >
        {trError && <ErrorNote message={trError} />}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="از حساب" required>
            <Select value={trFrom != null ? String(trFrom) : ''} onChange={(e) => setTrFrom(e.target.value ? Number(e.target.value) : null)}>
              <option value="">— انتخاب —</option>
              {(data?.accounts ?? []).map((a) => (
                <option key={a.id} value={String(a.id)}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="به حساب" required>
            <Select value={trTo != null ? String(trTo) : ''} onChange={(e) => setTrTo(e.target.value ? Number(e.target.value) : null)}>
              <option value="">— انتخاب —</option>
              {(data?.accounts ?? []).map((a) => (
                <option key={a.id} value={String(a.id)}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="مبلغ" required>
            <NumberInput value={trAmount} onChange={setTrAmount} suffix={settings.currency === 'toman' ? 'تومان' : 'ریال'} />
          </Field>
          <Field label="تاریخ" required>
            <DateInput value={trDate} onChange={(v) => setTrDate(v ?? todayISO())} />
          </Field>
          <Field label="توضیح" className="sm:col-span-2">
            <Input value={trDesc} onChange={(e) => setTrDesc(e.target.value)} placeholder="مثلاً واریز نقدی به بانک" />
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="حذف حساب مالی"
        message={`حساب «${deleteTarget?.name}» حذف شود؟ حسابی که گردش مالی دارد قابل حذف نیست.`}
        confirmLabel="حذف کن"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget?.id) return;
          const res = await run(() => repo.deleteAccount(deleteTarget.id!), 'حساب حذف شد.');
          if (res !== undefined) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
