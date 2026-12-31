import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, FileDown, Upload, Edit3, Trash2, Package, Tags } from 'lucide-react';
import { repo } from '../data';
import { useData, useAction } from '../hooks/useData';
import { useFormat } from '../hooks/useFormat';
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, ErrorNote, Field, Input, Modal, NumberInput, PageHeader, Select, type Column } from '../components/ui';
import { productSchema, zodMessages } from '../lib/validation';
import type { Product, ProductCategory } from '../lib/models';
import { parseNumber } from '../lib/format';
import { exportCsv, exportXlsx, readSpreadsheet } from '../lib/exports';

interface FormState {
  id?: number;
  name: string;
  code: string;
  barcode: string;
  unit: string;
  categoryId: number | null;
  purchasePrice: number;
  salePrice: number;
  wholesalePrice: number;
  minStock: number;
  stock: number;
  trackStock: boolean;
}

const emptyForm = (categoryId: number | null, lowStock: number): FormState => ({
  name: '',
  code: '',
  barcode: '',
  unit: 'عدد',
  categoryId,
  purchasePrice: 0,
  salePrice: 0,
  wholesalePrice: 0,
  minStock: lowStock,
  stock: 0,
  trackStock: true
});

export default function Products() {
  const [params] = useSearchParams();
  const { money, digits, num, settings } = useFormat();
  const { run, busy } = useAction();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm(null, 5));
  const [errors, setErrors] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [catModal, setCatModal] = useState(false);
  const [newCat, setNewCat] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [importLog, setImportLog] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data, loading } = useData(async () => {
    const [products, categories] = await Promise.all([repo.listProducts(), repo.listProductCategories()]);
    return { products, categories };
  }, []);

  const catName = useMemo(() => new Map((data?.categories ?? []).map((c) => [c.id, c.name] as const)), [data]);

  const rows = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.products.filter((p) => {
      if (categoryFilter && String(p.categoryId ?? '') !== categoryFilter) return false;
      if (q && !`${p.name} ${p.code} ${p.barcode}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, search, categoryFilter]);

  const openNew = async () => {
    setForm({ ...emptyForm(data?.categories?.[0]?.id ?? null, settings.lowStockDefault || 5), code: await repo.nextProductCode() });
    setErrors([]);
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setForm({
      id: p.id,
      name: p.name,
      code: p.code,
      barcode: p.barcode,
      unit: p.unit,
      categoryId: p.categoryId,
      purchasePrice: p.purchasePrice,
      salePrice: p.salePrice,
      wholesalePrice: p.wholesalePrice,
      minStock: p.minStock,
      stock: p.stock,
      trackStock: p.trackStock
    });
    setErrors([]);
    setModalOpen(true);
  };

  const save = async () => {
    try {
      const parsed = productSchema.parse({
        name: form.name,
        code: form.code,
        barcode: form.barcode,
        unit: form.unit,
        categoryId: form.categoryId,
        purchasePrice: form.purchasePrice,
        salePrice: form.salePrice,
        wholesalePrice: form.wholesalePrice,
        minStock: form.minStock,
        stock: form.stock,
        trackStock: form.trackStock
      });
      setErrors([]);
      const res = await run(() => repo.saveProduct({ ...parsed, id: form.id }), form.id ? 'کالا ویرایش شد.' : 'کالای جدید ثبت شد.');
      if (res !== undefined) setModalOpen(false);
    } catch (e) {
      if (e instanceof Error && 'issues' in e) setErrors(zodMessages(e as Parameters<typeof zodMessages>[0]));
      else setErrors([e instanceof Error ? e.message : 'خطا در ذخیره کالا']);
    }
  };

  const exportRows = () =>
    rows.map((p) => ({
      'نام': p.name,
      'کد': p.code,
      'بارکد': p.barcode,
      'دسته‌بندی': catName.get(p.categoryId ?? -1) ?? '',
      'واحد': p.unit,
      'قیمت خرید': p.purchasePrice,
      'قیمت فروش': p.salePrice,
      'قیمت عمده': p.wholesalePrice,
      'حداقل موجودی': p.minStock,
      'موجودی': p.stock,
      'کالای انباری': p.trackStock ? 'بله' : 'خیر'
    }));

  const cols: Column<Product>[] = [
    {
      key: 'name',
      header: 'نام کالا / خدمت',
      render: (p) => (
        <div>
          <p className="font-medium text-slate-800 dark:text-slate-100">{p.name}</p>
          {p.barcode && <p className="text-[11px] text-slate-400" dir="ltr">{digits(p.barcode)}</p>}
        </div>
      )
    },
    { key: 'code', header: 'کد', render: (p) => <span className="num">{p.code}</span> },
    { key: 'category', header: 'دسته‌بندی', render: (p) => catName.get(p.categoryId ?? -1) ?? '—' },
    { key: 'purchase', header: 'قیمت خرید', className: 'text-left', render: (p) => <span className="num">{money(p.purchasePrice)}</span> },
    { key: 'sale', header: 'قیمت فروش', className: 'text-left', render: (p) => <span className="num">{money(p.salePrice)}</span> },
    {
      key: 'stock',
      header: 'موجودی',
      className: 'text-left',
      render: (p) =>
        !p.trackStock ? (
          <Badge tone="gray">خدمت</Badge>
        ) : (
          <span className={`num font-medium ${p.stock < 0 ? 'text-rose-600' : p.stock <= p.minStock ? 'text-amber-700 dark:text-amber-400' : 'text-slate-700 dark:text-slate-200'}`}>
            {num(p.stock, 2)} {p.unit}
          </span>
        )
    },
    {
      key: 'actions',
      header: 'عملیات',
      render: (p) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => openEdit(p)} aria-label="ویرایش">
            <Edit3 size={15} aria-hidden />
            ویرایش
          </Button>
          <Button variant="ghost" size="sm" className="text-rose-600" onClick={() => setDeleteTarget(p)} aria-label="حذف">
            <Trash2 size={15} aria-hidden />
          </Button>
        </div>
      )
    }
  ];

  const handleImport = async (file: File) => {
    setImportLog([]);
    try {
      const sheet = await readSpreadsheet(file);
      if (!sheet.rows.length) throw new Error('فایل هیچ ردیف داده‌ای ندارد.');
      const log: string[] = [];
      let added = 0;
      const existing = await repo.listProducts();
      const cats = await repo.listProductCategories();
      for (const [i, r] of sheet.rows.entries()) {
        const name = (r['نام'] ?? r['name'] ?? '').trim();
        if (!name) {
          log.push(`ردیف ${i + 2}: نام کالا خالی است — رد شد.`);
          continue;
        }
        const code = (r['کد'] ?? r['code'] ?? '').trim();
        if (code && existing.some((p) => p.code === code)) {
          log.push(`ردیف ${i + 2}: کد «${code}» تکراری است — رد شد.`);
          continue;
        }
        const catNameRaw = (r['دسته‌بندی'] ?? r['category'] ?? '').trim();
        let categoryId: number | null = null;
        if (catNameRaw) {
          const found = cats.find((c) => c.name === catNameRaw);
          categoryId = found?.id ?? (await repo.saveProductCategory({ name: catNameRaw }));
        }
        const trackRaw = (r['کالای انباری'] ?? '').trim();
        try {
          await repo.saveProduct({
            name,
            code,
            barcode: (r['بارکد'] ?? '').trim(),
            unit: (r['واحد'] ?? '').trim() || 'عدد',
            categoryId,
            purchasePrice: parseNumber(r['قیمت خرید'] ?? '0'),
            salePrice: parseNumber(r['قیمت فروش'] ?? '0'),
            wholesalePrice: parseNumber(r['قیمت عمده'] ?? '0'),
            minStock: parseNumber(r['حداقل موجودی'] ?? '0'),
            stock: parseNumber(r['موجودی'] ?? '0'),
            trackStock: trackRaw ? ['بله', 'yes', 'true', '1'].includes(trackRaw.toLowerCase()) : true
          });
          added++;
        } catch (e) {
          log.push(`ردیف ${i + 2}: ${e instanceof Error ? e.message : 'خطا'}`);
        }
      }
      log.unshift(`${digits(added)} کالا با موفقیت افزوده شد.`);
      setImportLog(log);
      run(async () => undefined);
    } catch (e) {
      setImportLog([e instanceof Error ? e.message : 'خطا در خواندن فایل']);
    }
  };

  return (
    <div>
      <PageHeader
        title="کالا و خدمات"
        subtitle="مدیریت کالاها، خدمات، قیمت‌ها و موجودی"
        actions={
          <>
            <Button variant="outline" onClick={() => setCatModal(true)}>
              <Tags size={16} aria-hidden />
              دسته‌بندی‌ها
            </Button>
            <Button variant="outline" onClick={() => { setImportLog([]); setImportOpen(true); }}>
              <Upload size={16} aria-hidden />
              ورود از اکسل
            </Button>
            <Button variant="outline" onClick={() => exportXlsx([{ name: 'کالاها', rows: exportRows() }], 'products')} disabled={!rows.length}>
              <FileDown size={16} aria-hidden />
              اکسل
            </Button>
            <Button variant="outline" onClick={() => exportCsv(exportRows(), 'products')} disabled={!rows.length}>
              CSV
            </Button>
            <Button onClick={() => void openNew()}>
              <Plus size={16} aria-hidden />
              کالای جدید
            </Button>
          </>
        }
      />

      <Card className="mb-4 p-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="relative sm:col-span-2">
            <Search size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <input className="input-base pr-9" placeholder="جستجو بر اساس نام، کد یا بارکد…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="جستجوی کالا" />
          </div>
          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="فیلتر دسته‌بندی">
            <option value="">همه دسته‌بندی‌ها</option>
            {(data?.categories ?? []).map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      <Card>
        <DataTable
          columns={cols}
          rows={rows}
          rowKey={(p) => p.id!}
          loading={loading}
          empty={
            <EmptyState
              title="کالا یا خدمتی ثبت نشده است"
              description="برای شروع کالاها و خدمات خود را اضافه کنید."
              icon={<Package size={22} />}
              action={<Button onClick={() => void openNew()}><Plus size={16} aria-hidden />کالای جدید</Button>}
            />
          }
          mobileCard={(p) => (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{p.name}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {p.code} · {catName.get(p.categoryId ?? -1) ?? 'بدون دسته'}
                </p>
                <p className="num mt-1 text-xs text-slate-600 dark:text-slate-300">فروش: {money(p.salePrice)}</p>
              </div>
              <div className="shrink-0 text-left">
                {p.trackStock ? (
                  <span className={`num text-sm font-semibold ${p.stock <= p.minStock ? 'text-amber-700 dark:text-amber-400' : 'text-slate-700 dark:text-slate-200'}`}>
                    {num(p.stock, 2)} {p.unit}
                  </span>
                ) : (
                  <Badge tone="gray">خدمت</Badge>
                )}
                <div className="mt-1.5 flex justify-end gap-1">
                  <button type="button" onClick={() => openEdit(p)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="ویرایش">
                    <Edit3 size={15} />
                  </button>
                  <button type="button" onClick={() => setDeleteTarget(p)} className="rounded-md p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950" aria-label="حذف">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </div>
          )}
        />
      </Card>

      {/* Product form modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'ویرایش کالا / خدمت' : 'کالای جدید'}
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
          <Field label="نام کالا یا خدمت" required className="sm:col-span-2">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
          </Field>
          <Field label="کد کالا" hint="در صورت خالی بودن خودکار ساخته می‌شود.">
            <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} dir="ltr" className="text-left" />
          </Field>
          <Field label="بارکد">
            <Input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} dir="ltr" className="text-left" inputMode="numeric" />
          </Field>
          <Field label="دسته‌بندی">
            <Select value={form.categoryId != null ? String(form.categoryId) : ''} onChange={(e) => setForm({ ...form, categoryId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">بدون دسته‌بندی</option>
              {(data?.categories ?? []).map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="واحد" required>
            <Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="عدد، کیلوگرم، متر، ساعت…" />
          </Field>
          <Field label="قیمت خرید" required>
            <NumberInput value={form.purchasePrice} onChange={(n) => setForm({ ...form, purchasePrice: n })} suffix={settings.currency === 'toman' ? 'تومان' : 'ریال'} />
          </Field>
          <Field label="قیمت فروش" required>
            <NumberInput value={form.salePrice} onChange={(n) => setForm({ ...form, salePrice: n })} suffix={settings.currency === 'toman' ? 'تومان' : 'ریال'} />
          </Field>
          <Field label="قیمت عمده">
            <NumberInput value={form.wholesalePrice} onChange={(n) => setForm({ ...form, wholesalePrice: n })} suffix={settings.currency === 'toman' ? 'تومان' : 'ریال'} />
          </Field>
          <Field label="حداقل موجودی (هشدار کمبود)">
            <NumberInput value={form.minStock} onChange={(n) => setForm({ ...form, minStock: n })} />
          </Field>
          <Field label={form.id ? 'موجودی فعلی' : 'موجودی اولیه'} hint={form.id ? 'تغییر موجودی به‌صورت اصلاح انبار ثبت می‌شود.' : 'موجودی اولیه در گردش انبار ثبت می‌شود.'}>
            <NumberInput value={form.stock} onChange={(n) => setForm({ ...form, stock: n })} allowNegative />
          </Field>
          <div className="flex items-end pb-1 sm:col-span-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <input type="checkbox" checked={form.trackStock} onChange={(e) => setForm({ ...form, trackStock: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-brand-700" />
              این مورد کالای انباری است و موجودی آن پیگیری شود
            </label>
          </div>
        </div>
      </Modal>

      {/* Categories modal */}
      <Modal open={catModal} onClose={() => setCatModal(false)} title="دسته‌بندی کالاها" size="sm">
        <div className="mb-3 flex gap-2">
          <Input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="نام دسته‌بندی جدید" />
          <Button
            onClick={async () => {
              const res = await run(() => repo.saveProductCategory({ name: newCat }), 'دسته‌بندی اضافه شد.');
              if (res !== undefined) setNewCat('');
            }}
            loading={busy}
          >
            افزودن
          </Button>
        </div>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {(data?.categories ?? []).map((c: ProductCategory) => (
            <li key={c.id} className="flex items-center justify-between py-2 text-sm">
              <span>{c.name}</span>
              <button
                type="button"
                onClick={() => run(() => repo.deleteProductCategory(c.id!), 'دسته‌بندی حذف شد.')}
                className="rounded-md p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950"
                aria-label={`حذف ${c.name}`}
              >
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      </Modal>

      {/* Import modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="ورود کالاها از فایل اکسل یا CSV"
        size="md"
        footer={<Button variant="outline" onClick={() => setImportOpen(false)}>بستن</Button>}
      >
        <p className="mb-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          فایل باید ستون‌های زیر را در ردیف اول داشته باشد: <strong>نام</strong> (الزامی)، کد، بارکد، دسته‌بندی، واحد، قیمت خرید، قیمت فروش، قیمت عمده، حداقل موجودی، موجودی، کالای انباری.
          برای نمونه دقیق، ابتدا از همین صفحه خروجی اکسل بگیرید و آن را ویرایش کنید.
        </p>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleImport(f); }} className="block w-full text-sm text-slate-600 file:ml-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:text-brand-700 dark:text-slate-300" />
        {importLog.length > 0 && (
          <div className="mt-3 max-h-48 overflow-y-auto rounded-lg bg-slate-50 p-3 text-xs leading-6 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {importLog.map((l, i) => (
              <p key={i}>{l}</p>
            ))}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="حذف کالا"
        message={`«${deleteTarget?.name}» حذف شود؟ کالایی که در فاکتورها استفاده شده قابل حذف نیست.`}
        confirmLabel="حذف کن"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget?.id) return;
          const res = await run(() => repo.deleteProduct(deleteTarget.id!), 'کالا حذف شد.');
          if (res !== undefined) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
