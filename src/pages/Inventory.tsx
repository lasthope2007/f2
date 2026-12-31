import { useMemo, useState } from 'react';
import { SlidersHorizontal, FileDown, Search, Package, AlertTriangle, History } from 'lucide-react';
import { repo } from '../data';
import { useData, useAction } from '../hooks/useData';
import { useFormat } from '../hooks/useFormat';
import { Badge, Button, Card, DataTable, DateInput, EmptyState, ErrorNote, Field, Input, Modal, NumberInput, PageHeader, Select, Tabs, type Column } from '../components/ui';
import { inventoryReport } from '../lib/reports';
import type { Product, StockMovement } from '../lib/models';
import { todayISO, uid } from '../lib/format';
import { exportCsv, exportXlsx } from '../lib/exports';

export default function Inventory() {
  const { money, digits, num, date } = useFormat();
  const { run, busy } = useAction();
  const [tab, setTab] = useState<'levels' | 'movements'>('levels');
  const [search, setSearch] = useState('');
  const [movProduct, setMovProduct] = useState('');
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjProductId, setAdjProductId] = useState<number | null>(null);
  const [adjStock, setAdjStock] = useState(0);
  const [adjDate, setAdjDate] = useState(todayISO());
  const [adjNote, setAdjNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data, loading } = useData(async () => {
    const [products, categories, movements] = await Promise.all([repo.listProducts(), repo.listProductCategories(), repo.listStockMovements()]);
    return { products, categories, movements };
  }, []);

  const productMap = useMemo(() => new Map((data?.products ?? []).map((p) => [p.id, p] as const)), [data]);

  const rows = useMemo(() => (data ? inventoryReport(data.products, data.categories) : []), [data]);
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => `${r.name} ${r.code} ${r.category}`.toLowerCase().includes(q));
  }, [rows, search]);

  const movements = useMemo(() => {
    if (!data) return [];
    return data.movements.filter((m) => (movProduct ? String(m.productId) === movProduct : true)).slice(0, 200);
  }, [data, movProduct]);

  const totals = useMemo(() => {
    let value = 0;
    let saleValue = 0;
    let lowCount = 0;
    for (const r of rows) {
      value += r.value;
      saleValue += r.saleValue;
      if (r.low) lowCount++;
    }
    return { value: Math.round(value * 100) / 100, saleValue: Math.round(saleValue * 100) / 100, lowCount };
  }, [rows]);

  const openAdjust = (p?: Product) => {
    const target = p ?? data?.products[0];
    if (!target) return;
    setAdjProductId(target.id!);
    setAdjStock(target.stock);
    setAdjDate(todayISO());
    setAdjNote('');
    setError(null);
    setAdjustOpen(true);
  };

  const submitAdjust = async () => {
    if (adjProductId == null) {
      setError('کالا را انتخاب کنید.');
      return;
    }
    const res = await run(() => repo.adjustStock({ productId: adjProductId, newStock: adjStock, date: adjDate || todayISO(), note: adjNote || 'اصلاح شمارش موجودی' }), 'موجودی اصلاح شد.');
    if (res !== undefined) setAdjustOpen(false);
  };

  const levelCols: Column<(typeof rows)[number]>[] = [
    {
      key: 'name',
      header: 'کالا',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-800 dark:text-slate-100">{r.name}</p>
          <p className="text-[11px] text-slate-400">
            {r.code} · {r.category}
          </p>
        </div>
      )
    },
    {
      key: 'stock',
      header: 'موجودی',
      className: 'text-left',
      render: (r) => (
        <span className={`num font-medium ${r.stock < 0 ? 'text-rose-600' : r.low ? 'text-amber-700 dark:text-amber-400' : ''}`}>
          {num(r.stock, 2)} {r.unit}
        </span>
      )
    },
    { key: 'min', header: 'حداقل', className: 'text-left', render: (r) => <span className="num text-slate-500">{num(r.minStock, 2)}</span> },
    { key: 'cost', header: 'بهای میانگین', className: 'text-left', render: (r) => <span className="num">{money(r.avgCost)}</span> },
    { key: 'value', header: 'ارزش موجودی', className: 'text-left', render: (r) => <span className="num font-medium">{money(r.value)}</span> },
    { key: 'status', header: 'وضعیت', render: (r) => (r.stock < 0 ? <Badge tone="red">منفی</Badge> : r.low ? <Badge tone="amber">کمبود موجودی</Badge> : <Badge tone="green">کافی</Badge>) },
    {
      key: 'actions',
      header: 'عملیات',
      render: (r) => {
        const p = productMap.get(r.id!);
        return (
          <Button variant="ghost" size="sm" onClick={() => p && openAdjust(p)} aria-label="اصلاح موجودی">
            <SlidersHorizontal size={14} aria-hidden />
            اصلاح
          </Button>
        );
      }
    }
  ];

  const movCols: Column<StockMovement>[] = [
    { key: 'date', header: 'تاریخ', render: (m) => date(m.date) },
    { key: 'product', header: 'کالا', render: (m) => productMap.get(m.productId)?.name ?? 'کالای حذف‌شده' },
    {
      key: 'qty',
      header: 'تغییر',
      className: 'text-left',
      render: (m) => <span className={`num font-medium ${m.qtyChange > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'}`}>{m.qtyChange > 0 ? '+' : ''}{num(m.qtyChange, 2)}</span>
    },
    { key: 'type', header: 'نوع', render: (m) => (m.type === 'in' ? 'ورود' : m.type === 'out' ? 'خروج' : 'اصلاح') },
    { key: 'ref', header: 'مرجع', render: (m) => m.refType === 'invoice' ? 'فاکتور' : m.refType === 'invoice_cancel' ? 'لغو فاکتور' : m.refType === 'opening' ? 'اولیه' : 'دستی' },
    { key: 'note', header: 'توضیح', render: (m) => <span className="block max-w-[220px] truncate text-slate-500">{m.note}</span> }
  ];

  const exportLevels = () =>
    filteredRows.map((r) => ({
      'نام': r.name,
      'کد': r.code,
      'دسته‌بندی': r.category,
      'واحد': r.unit,
      'موجودی': r.stock,
      'حداقل موجودی': r.minStock,
      'بهای میانگین': r.avgCost,
      'ارزش موجودی': r.value,
      'ارزش به قیمت فروش': r.saleValue,
      'وضعیت': r.stock < 0 ? 'منفی' : r.low ? 'کمبود' : 'کافی'
    }));

  return (
    <div>
      <PageHeader
        title="انبار"
        subtitle="موجودی کالاها، ارزش‌گذاری و گردش انبار"
        actions={
          <>
            <Button variant="outline" onClick={() => exportXlsx([{ name: 'موجودی', rows: exportLevels() }], 'inventory')} disabled={!filteredRows.length}>
              <FileDown size={16} aria-hidden />
              اکسل
            </Button>
            <Button variant="outline" onClick={() => exportCsv(exportLevels(), 'inventory')} disabled={!filteredRows.length}>
              CSV
            </Button>
            <Button onClick={() => openAdjust()} disabled={!data?.products.length}>
              <SlidersHorizontal size={16} aria-hidden />
              اصلاح موجودی
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-slate-500">ارزش موجودی (بهای خرید)</p>
          <p className="num mt-1.5 text-lg font-bold">{money(totals.value)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">ارزش موجودی (قیمت فروش)</p>
          <p className="num mt-1.5 text-lg font-bold">{money(totals.saleValue)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">کالاهای کم‌موجود</p>
          <p className={`num mt-1.5 text-lg font-bold ${totals.lowCount ? 'text-amber-700 dark:text-amber-400' : ''}`}>{digits(totals.lowCount)} کالا</p>
        </Card>
      </div>

      <div className="mb-4">
        <Tabs
          tabs={[
            { key: 'levels', label: 'موجودی و ارزش‌گذاری' },
            { key: 'movements', label: 'گردش انبار' }
          ]}
          value={tab}
          onChange={setTab}
          className="w-fit"
        />
      </div>

      {tab === 'levels' ? (
        <Card>
          <div className="border-b border-slate-100 p-3 dark:border-slate-800">
            <div className="relative max-w-md">
              <Search size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
              <input className="input-base pr-9" placeholder="جستجوی کالا…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="جستجوی موجودی" />
            </div>
          </div>
          <DataTable
            columns={levelCols}
            rows={filteredRows}
            rowKey={(r) => r.id!}
            loading={loading}
            empty={<EmptyState title="کالای انباری ثبت نشده است" description="برای پیگیری موجودی، کالاها را در بخش کالا و خدمات اضافه کنید." icon={<Package size={22} />} />}
            mobileCard={(r) => (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{r.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {r.code} · {r.category}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="num text-sm font-semibold">
                      {num(r.stock, 2)} {r.unit}
                    </span>
                    {r.low && <Badge tone="amber">کمبود</Badge>}
                  </div>
                </div>
                <div className="shrink-0 text-left">
                  <p className="num text-sm font-semibold">{money(r.value)}</p>
                  <p className="text-[11px] text-slate-400">ارزش موجودی</p>
                </div>
              </div>
            )}
          />
        </Card>
      ) : (
        <Card>
          <div className="border-b border-slate-100 p-3 dark:border-slate-800">
            <Select value={movProduct} onChange={(e) => setMovProduct(e.target.value)} className="max-w-xs" aria-label="فیلتر کالا">
              <option value="">همه کالاها</option>
              {(data?.products ?? []).map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <DataTable
            columns={movCols}
            rows={movements}
            rowKey={(m) => m.id!}
            loading={loading}
            empty={<EmptyState title="گردش انباری ثبت نشده است" description="با صدور فاکتور خرید و فروش، گردش انبار ثبت می‌شود." icon={<History size={22} />} />}
            mobileCard={(m) => (
              <div className="flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{productMap.get(m.productId)?.name ?? 'کالای حذف‌شده'}</p>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {date(m.date)} · {m.note}
                  </p>
                </div>
                <span className={`num shrink-0 font-semibold ${m.qtyChange > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'}`}>
                  {m.qtyChange > 0 ? '+' : ''}
                  {num(m.qtyChange, 2)}
                </span>
              </div>
            )}
          />
        </Card>
      )}

      <Modal
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        title="اصلاح موجودی انبار"
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setAdjustOpen(false)} disabled={busy}>
              انصراف
            </Button>
            <Button onClick={() => void submitAdjust()} loading={busy}>
              ثبت اصلاح
            </Button>
          </>
        }
      >
        {error && <ErrorNote message={error} />}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="کالا" required className="sm:col-span-2">
            <Select
              value={adjProductId != null ? String(adjProductId) : ''}
              onChange={(e) => {
                const id = e.target.value ? Number(e.target.value) : null;
                setAdjProductId(id);
                const p = data?.products.find((x) => x.id === id);
                setAdjStock(p?.stock ?? 0);
              }}
            >
              {(data?.products ?? []).filter((p) => p.trackStock).map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name} (موجودی فعلی: {p.stock} {p.unit})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="موجودی جدید (شمارش‌شده)" required hint="مقدار واقعی پس از شمارش انبار را وارد کنید.">
            <NumberInput value={adjStock} onChange={setAdjStock} allowNegative />
          </Field>
          <Field label="تاریخ">
            <DateInput value={adjDate} onChange={(v) => setAdjDate(v ?? todayISO())} />
          </Field>
          <Field label="توضیح" className="sm:col-span-2">
            <Input value={adjNote} onChange={(e) => setAdjNote(e.target.value)} placeholder="مثلاً: مغایرت شمارش پایان ماه" />
          </Field>
        </div>
        <p className="mt-3 flex items-start gap-1.5 text-xs text-slate-500">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden />
          اختلاف موجودی به‌صورت یک گردش «اصلاح» ثبت می‌شود و سابقه آن باقی می‌ماند.
        </p>
      </Modal>
    </div>
  );
}
