import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ArrowRight, Plus, Trash2, Save, Send, AlertTriangle } from 'lucide-react';
import { repo } from '../data';
import { useAppStore } from '../store/appStore';
import { useFormat } from '../hooks/useFormat';
import { Button, Card, CardTitle, DateInput, ErrorNote, Field, Input, Modal, NumberInput, PageHeader, Select, Spinner, Textarea } from '../components/ui';
import { calcInvoiceTotals, calcLine } from '../lib/calc';
import { INVOICE_TYPE_LABELS, type Contact, type Invoice, type InvoiceItem, type InvoiceType, type Product, type Settings } from '../lib/models';
import { addDays, todayISO, uid } from '../lib/format';
import { invoiceSchema, zodMessages } from '../lib/validation';

const CUSTOMER_TYPES: InvoiceType[] = ['sales', 'service', 'proforma', 'return_sales', 'credit_note'];
const SUPPLIER_TYPES: InvoiceType[] = ['purchase', 'return_purchase'];

function emptyItem(): InvoiceItem {
  return { id: uid(), productId: null, description: '', qty: 1, unitPrice: 0, discountPercent: 0 };
}

export default function InvoiceForm() {
  const { id } = useParams();
  const editId = id ? Number(id) : null;
  const navigate = useNavigate();
  const { money, num, digits } = useFormat();
  const settings = useAppStore((s) => s.settings);
  const toast = useAppStore((s) => s.toast);
  const bump = useAppStore((s) => s.bump);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const [type, setType] = useState<InvoiceType>('sales');
  const [number, setNumber] = useState('');
  const [contactId, setContactId] = useState<number | null>(null);
  const [date, setDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState<string | null>(addDays(todayISO(), 7));
  const [items, setItems] = useState<InvoiceItem[]>([emptyItem()]);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [taxEnabled, setTaxEnabled] = useState(settings.taxEnabledDefault);
  const [taxRate, setTaxRate] = useState(settings.taxRate);
  const [shipping, setShipping] = useState(0);
  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [issueConfirm, setIssueConfirm] = useState(false);
  const [newContactName, setNewContactName] = useState('');
  const [contactModal, setContactModal] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [cs, ps, s] = await Promise.all([repo.listContacts(), repo.listProducts(), repo.getSettings()]);
        if (!alive) return;
        setContacts(cs);
        setProducts(ps);
        if (editId) {
          const inv = await repo.getInvoice(editId);
          if (!inv) throw new Error('فاکتور یافت نشد.');
          if (inv.status !== 'draft') throw new Error('فقط پیش‌نویس فاکتور قابل ویرایش است. برای تغییر فاکتور صادرشده، آن را برگشت یا فاکتور اصلاحی صادر کنید.');
          setType(inv.type);
          setNumber(inv.number);
          setContactId(inv.contactId);
          setDate(inv.date);
          setDueDate(inv.dueDate);
          setItems(inv.items.length ? inv.items : [emptyItem()]);
          setDiscountAmount(inv.discountAmount);
          setTaxEnabled(inv.taxEnabled);
          setTaxRate(inv.taxRate);
          setShipping(inv.shipping);
          setNotes(inv.notes);
          setTerms(inv.terms);
        } else {
          setTaxEnabled(s.taxEnabledDefault);
          setTaxRate(s.taxRate);
          setNumber(await repo.nextInvoiceNumber('sales', s));
        }
        if (alive) setLoading(false);
      } catch (e) {
        if (alive) {
          setLoadError(e instanceof Error ? e.message : 'خطا در بارگذاری');
          setLoading(false);
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  const isSupplierDoc = SUPPLIER_TYPES.includes(type);
  const relevantContacts = useMemo(() => contacts.filter((c) => c.type === (isSupplierDoc ? 'supplier' : 'customer')), [contacts, isSupplierDoc]);

  const changeType = async (next: InvoiceType) => {
    setType(next);
    setContactId(null);
    if (!editId) setNumber(await repo.nextInvoiceNumber(next, settings));
    if (next === 'proforma' || next === 'return_sales' || next === 'return_purchase' || next === 'credit_note') {
      setDueDate(null);
    } else if (!dueDate) {
      setDueDate(addDays(date, 7));
    }
  };

  const updateItem = (itemId: string, patch: Partial<InvoiceItem>) => {
    setItems((prev) => prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it)));
  };

  const chooseProduct = (itemId: string, value: string) => {
    if (!value) {
      updateItem(itemId, { productId: null });
      return;
    }
    const p = products.find((x) => String(x.id) === value);
    if (!p) return;
    updateItem(itemId, {
      productId: p.id!,
      description: p.name,
      unitPrice: isSupplierDoc ? p.purchasePrice : p.salePrice,
      discountPercent: 0
    });
  };

  const addRow = (productId?: number) => {
    const p = productId != null ? products.find((x) => x.id === productId) : undefined;
    setItems((prev) => [
      ...prev,
      p
        ? { id: uid(), productId: p.id!, description: p.name, qty: 1, unitPrice: isSupplierDoc ? p.purchasePrice : p.salePrice, discountPercent: 0 }
        : emptyItem()
    ]);
  };

  const totals = useMemo(
    () => calcInvoiceTotals({ items, discountAmount, taxEnabled, taxRate, shipping }),
    [items, discountAmount, taxEnabled, taxRate, shipping]
  );

  const buildPayload = () => ({
    number: number.trim(),
    type,
    contactId,
    date,
    dueDate: dueDate || null,
    items: items.map((it) => ({ ...it, qty: Number(it.qty) || 0, unitPrice: Number(it.unitPrice) || 0, discountPercent: Number(it.discountPercent) || 0 })),
    discountAmount: Number(discountAmount) || 0,
    taxEnabled,
    taxRate: Number(taxRate) || 0,
    shipping: Number(shipping) || 0,
    notes,
    terms,
    archived: false
  });

  const validate = (): boolean => {
    try {
      invoiceSchema.parse(buildPayload());
      setErrors([]);
      return true;
    } catch (e) {
      if (e instanceof Error && 'issues' in e) {
        setErrors(zodMessages(e as Parameters<typeof zodMessages>[0]));
      } else {
        setErrors(['اطلاعات فاکتور معتبر نیست.']);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return false;
    }
  };

  const save = async (issueNow: boolean) => {
    if (!validate()) return;
    if (issueNow && !contactId && type !== 'proforma') {
      setErrors([isSupplierDoc ? 'برای فاکتور خرید تأمین‌کننده را انتخاب کنید.' : 'برای صدور فاکتور مشتری را انتخاب کنید.']);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setSaving(true);
    try {
      const payload = buildPayload();
      let invId = editId;
      if (editId) {
        await repo.updateInvoice(editId, payload);
      } else {
        invId = await repo.createInvoice(payload);
      }
      if (issueNow && invId != null) {
        try {
          await repo.issueInvoice(invId);
          bump();
          toast('فاکتور با موفقیت صادر شد.');
        } catch (e) {
          bump();
          toast(`پیش‌نویس ذخیره شد اما صدور ناموفق بود: ${e instanceof Error ? e.message : ''}`, 'error');
          navigate(`/invoices/${invId}`);
          return;
        }
      } else {
        toast('پیش‌نویس فاکتور ذخیره شد.');
      }
      bump();
      navigate(`/invoices/${invId}`);
    } catch (e) {
      setErrors([e instanceof Error ? e.message : 'خطا در ذخیره فاکتور']);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
      setIssueConfirm(false);
    }
  };

  const quickAddContact = async () => {
    const name = newContactName.trim();
    if (!name) return;
    try {
      const newId = await repo.saveContact({
        type: isSupplierDoc ? 'supplier' : 'customer',
        name,
        code: '',
        phone: '',
        email: '',
        address: '',
        description: '',
        openingBalance: 0
      });
      const cs = await repo.listContacts();
      setContacts(cs);
      setContactId(newId);
      setContactModal(false);
      setNewContactName('');
      toast('مخاطب جدید ثبت شد.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'خطا', 'error');
    }
  };

  if (loading) return <Spinner label="در حال بارگذاری فرم فاکتور…" />;
  if (loadError) {
    return (
      <div>
        <Card className="p-6">
          <ErrorNote message={loadError} />
          <Button variant="outline" onClick={() => navigate('/invoices')}>
            بازگشت به فاکتورها
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={editId ? `ویرایش پیش‌نویس ${number}` : 'فاکتور جدید'}
        subtitle="ردیف‌ها را تکمیل کنید، سپس پیش‌نویس را ذخیره یا فاکتور را صادر کنید."
        actions={
          <Button variant="outline" onClick={() => navigate('/invoices')}>
            <ArrowRight size={16} aria-hidden />
            بازگشت
          </Button>
        }
      />

      {errors.length > 0 && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300" role="alert">
          <p className="mb-1 flex items-center gap-1.5 font-medium">
            <AlertTriangle size={15} aria-hidden />
            لطفاً خطاهای زیر را برطرف کنید:
          </p>
          <ul className="list-inside list-disc space-y-0.5 pr-1">
            {errors.map((er, i) => (
              <li key={i}>{er}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="نوع سند" required>
                <Select value={type} onChange={(e) => void changeType(e.target.value as InvoiceType)} aria-label="نوع سند">
                  {Object.entries(INVOICE_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="شماره فاکتور" required hint="می‌توانید شماره دلخواه وارد کنید.">
                <Input value={number} onChange={(e) => setNumber(e.target.value)} dir="ltr" className="text-left" />
              </Field>
              <Field label={isSupplierDoc ? 'تأمین‌کننده' : 'مشتری'} required={type !== 'proforma'}>
                <div className="flex gap-1.5">
                  <Select value={contactId != null ? String(contactId) : ''} onChange={(e) => setContactId(e.target.value ? Number(e.target.value) : null)} aria-label={isSupplierDoc ? 'تأمین‌کننده' : 'مشتری'}>
                    <option value="">— انتخاب —</option>
                    {relevantContacts.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                  <Button variant="outline" onClick={() => setContactModal(true)} aria-label="افزودن مخاطب جدید" className="shrink-0 px-3">
                    <Plus size={16} aria-hidden />
                  </Button>
                </div>
              </Field>
              <Field label="تاریخ صدور" required>
                <DateInput value={date} onChange={(v) => setDate(v ?? todayISO())} />
              </Field>
              <Field label="تاریخ سررسید">
                <DateInput value={dueDate} onChange={setDueDate} />
              </Field>
              <Field label="شرایط پرداخت">
                <Input value={terms} onChange={(e) => setTerms(e.target.value)} placeholder="مثلاً: تسویه نقدی، ۳۰ روزه…" />
              </Field>
            </div>
          </Card>

          <Card>
            <CardTitle
              title="ردیف‌های فاکتور"
              action={
                <Button variant="outline" size="sm" onClick={() => addRow()}>
                  <Plus size={14} aria-hidden />
                  ردیف آزاد
                </Button>
              }
            />
            <div className="space-y-3 p-3 sm:p-4">
              {items.length === 0 && <p className="py-6 text-center text-sm text-slate-500">هنوز ردیفی اضافه نشده است.</p>}
              {items.map((item, idx) => {
                const line = calcLine(item);
                const product = products.find((p) => p.id === item.productId);
                return (
                  <div key={item.id} className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-500">ردیف {digits(idx + 1)}</span>
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950"
                        aria-label={`حذف ردیف ${idx + 1}`}
                      >
                        <Trash2 size={15} aria-hidden />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-12">
                      <div className="col-span-2 sm:col-span-5">
                        <Field label="کالا / خدمت">
                          <Select value={item.productId != null ? String(item.productId) : ''} onChange={(e) => chooseProduct(item.id, e.target.value)} aria-label="انتخاب کالا">
                            <option value="">— ردیف آزاد (بدون کالا) —</option>
                            {products.map((p) => (
                              <option key={p.id} value={String(p.id)}>
                                {p.name} {p.trackStock ? `(موجودی: ${p.stock})` : ''}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <div className="mt-2">
                          <Field label="شرح ردیف">
                            <Input value={item.description} onChange={(e) => updateItem(item.id, { description: e.target.value })} placeholder="شرح کالا یا خدمت" />
                          </Field>
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <Field label={`مقدار${product ? ` (${product.unit})` : ''}`}>
                          <NumberInput value={item.qty} onChange={(n) => updateItem(item.id, { qty: n })} />
                        </Field>
                      </div>
                      <div className="sm:col-span-2">
                        <Field label="قیمت واحد">
                          <NumberInput value={item.unitPrice} onChange={(n) => updateItem(item.id, { unitPrice: n })} suffix={settings.currency === 'toman' ? 'تومان' : 'ریال'} />
                        </Field>
                      </div>
                      <div className="sm:col-span-1">
                        <Field label="تخفیف ٪">
                          <NumberInput value={item.discountPercent} onChange={(n) => updateItem(item.id, { discountPercent: Math.min(100, Math.max(0, n)) })} />
                        </Field>
                      </div>
                      <div className="sm:col-span-2">
                        <Field label="جمع ردیف">
                          <div className="input-base flex items-center justify-between bg-slate-100 text-xs font-semibold dark:bg-slate-800">
                            <span className="num truncate">{money(line.total)}</span>
                          </div>
                        </Field>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {products.length > 0 && (
              <div className="border-t border-slate-100 px-4 py-3 dark:border-slate-800">
                <p className="mb-2 text-xs font-medium text-slate-500">افزودن سریع کالا:</p>
                <div className="flex flex-wrap gap-1.5">
                  {products.slice(0, 12).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addRow(p.id)}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 transition hover:border-brand-400 hover:text-brand-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      + {p.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Card>

          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="یادداشت فاکتور">
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="توضیحات داخلی یا پیام برای مشتری" />
              </Field>
              <div className="space-y-3">
                <Field label="تخفیف ثابت کل فاکتور">
                  <NumberInput value={discountAmount} onChange={setDiscountAmount} suffix={settings.currency === 'toman' ? 'تومان' : 'ریال'} />
                </Field>
                <Field label="هزینه حمل و خدمات اضافه">
                  <NumberInput value={shipping} onChange={setShipping} suffix={settings.currency === 'toman' ? 'تومان' : 'ریال'} />
                </Field>
              </div>
            </div>
          </Card>
        </div>

        {/* Summary sticky */}
        <div className="space-y-4">
          <Card className="p-4 xl:sticky xl:top-20">
            <h3 className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">جمع فاکتور</h3>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">جمع ردیف‌ها</dt>
                <dd className="num font-medium">{money(totals.subtotal)}</dd>
              </div>
              {totals.lineDiscounts > 0 && (
                <div className="flex justify-between">
                  <dt className="text-slate-500">تخفیف ردیف‌ها</dt>
                  <dd className="num font-medium text-rose-600">− {money(totals.lineDiscounts)}</dd>
                </div>
              )}
              {totals.discount > 0 && (
                <div className="flex justify-between">
                  <dt className="text-slate-500">تخفیف کل فاکتور</dt>
                  <dd className="num font-medium text-rose-600">− {money(totals.discount)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
                <dt className="text-slate-500">مبلغ پس از تخفیف</dt>
                <dd className="num font-medium">{money(totals.net)}</dd>
              </div>
              {totals.shipping > 0 && (
                <div className="flex justify-between">
                  <dt className="text-slate-500">حمل و خدمات اضافه</dt>
                  <dd className="num font-medium">{money(totals.shipping)}</dd>
                </div>
              )}
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
                <label className="flex cursor-pointer items-center justify-between gap-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                  <span className="flex items-center gap-2">
                    <input type="checkbox" checked={taxEnabled} onChange={(e) => setTaxEnabled(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand-700" />
                    اعمال مالیات
                  </span>
                  {taxEnabled && (
                    <span className="flex items-center gap-1">
                      <span className="w-16">
                        <NumberInput value={taxRate} onChange={(n) => setTaxRate(Math.min(100, Math.max(0, n)))} />
                      </span>
                      <span className="text-xs text-slate-500">٪</span>
                    </span>
                  )}
                </label>
                {!taxEnabled && <p className="mt-1 text-xs text-slate-400">این فاکتور معاف از مالیات است.</p>}
                {taxEnabled && (
                  <div className="mt-2 flex justify-between text-sm">
                    <span className="text-slate-500">مالیات ({num(taxRate)}٪)</span>
                    <span className="num font-medium">{money(totals.tax)}</span>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-base dark:border-slate-700">
                <dt className="font-bold">مبلغ قابل پرداخت</dt>
                <dd className="num font-bold text-brand-700 dark:text-brand-300">{money(totals.total)}</dd>
              </div>
            </dl>

            <div className="mt-4 space-y-2">
              <Button className="w-full" size="lg" onClick={() => setIssueConfirm(true)} disabled={saving}>
                <Send size={16} aria-hidden />
                ذخیره و صدور فاکتور
              </Button>
              <Button variant="outline" className="w-full" onClick={() => void save(false)} loading={saving}>
                <Save size={16} aria-hidden />
                ذخیره پیش‌نویس
              </Button>
              <p className="text-center text-xs text-slate-400">با صدور فاکتور، موجودی انبار و اسناد حسابداری به‌روز می‌شوند و ویرایش قفل می‌شود.</p>
            </div>
          </Card>
        </div>
      </div>

      <Modal
        open={issueConfirm}
        onClose={() => setIssueConfirm(false)}
        title="صدور فاکتور"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setIssueConfirm(false)} disabled={saving}>
              انصراف
            </Button>
            <Button onClick={() => void save(true)} loading={saving}>
              بله، صادر کن
            </Button>
          </>
        }
      >
        <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">
          فاکتور {number} به مبلغ <strong className="num">{money(totals.total)}</strong> صادر شود؟ پس از صدور، موجودی انبار و سند حسابداری ثبت می‌شود و فاکتور دیگر قابل ویرایش نیست.
        </p>
      </Modal>

      <Modal
        open={contactModal}
        onClose={() => setContactModal(false)}
        title={isSupplierDoc ? 'تأمین‌کننده جدید' : 'مشتری جدید'}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setContactModal(false)}>
              انصراف
            </Button>
            <Button onClick={() => void quickAddContact()} disabled={!newContactName.trim()}>
              ثبت
            </Button>
          </>
        }
      >
        <Field label="نام" required>
          <Input value={newContactName} onChange={(e) => setNewContactName(e.target.value)} autoFocus />
        </Field>
        <p className="mt-2 text-xs text-slate-500">
          اطلاعات تکمیلی را بعداً از بخش <Link to={isSupplierDoc ? '/suppliers' : '/customers'} className="text-brand-700 underline">مخاطبان</Link> وارد کنید.
        </p>
      </Modal>
    </div>
  );
}
