import { useEffect, useMemo } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Printer } from 'lucide-react';
import clsx from 'clsx';
import { repo } from '../data';
import { useData } from '../hooks/useData';
import { calcInvoiceTotals, calcLine, calcPaid } from '../lib/calc';
import { INVOICE_TYPE_LABELS, type Invoice, type Settings } from '../lib/models';
import { formatDate, formatMoney, formatNumber, toPersianDigits } from '../lib/format';
import { Button, Spinner } from '../components/ui';

function money(n: number, s: Settings) {
  return formatMoney(n, s.currency, s.numberFormat !== 'en');
}
function dateStr(iso: string | null | undefined, s: Settings) {
  return iso ? formatDate(iso, s.dateFormat) : '—';
}
function num(n: number, s: Settings) {
  return formatNumber(n, s.numberFormat !== 'en', 2);
}

export default function InvoicePrint() {
  const { id } = useParams();
  const invoiceId = Number(id);
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const { data, loading } = useData(async () => {
    const inv = await repo.getInvoice(invoiceId);
    if (!inv) return { inv: null, contact: null, settings: await repo.getSettings() };
    const [contact, settings] = await Promise.all([inv.contactId ? repo.getContact(inv.contactId) : Promise.resolve(undefined), repo.getSettings()]);
    return { inv, contact: contact ?? null, settings };
  }, [invoiceId]);

  const inv = data?.inv as Invoice | null | undefined;
  const settings = data?.settings;
  const totals = useMemo(() => (inv ? calcInvoiceTotals(inv) : null), [inv]);

  useEffect(() => {
    if (inv) {
      document.title = `${inv.number}`;
    }
    return () => {
      document.title = 'F2 حسابداری | سامانه حسابداری و فاکتورفروش';
    };
  }, [inv]);

  useEffect(() => {
    if (!loading && inv && params.get('auto') === '1') {
      const t = window.setTimeout(() => window.print(), 350);
      return () => window.clearTimeout(t);
    }
  }, [loading, inv, params]);

  if (loading || !settings) {
    return (
      <div className="p-8">
        <Spinner label="در حال آماده‌سازی چاپ…" />
      </div>
    );
  }

  if (!inv || !totals) {
    return (
      <div className="p-8 text-center">
        <p className="mb-4 text-slate-600">فاکتور یافت نشد.</p>
        <Button onClick={() => navigate('/invoices')}>بازگشت به فاکتورها</Button>
      </div>
    );
  }

  const tpl = settings.invoiceTemplate;
  const paid = calcPaid(inv);
  const remaining = Math.round((totals.total - paid) * 100) / 100;
  const isPurchase = inv.type === 'purchase' || inv.type === 'return_purchase';
  const contactLabel = isPurchase ? 'تأمین‌کننده' : 'خریدار';

  const accent = tpl === 'classic' ? '#0f766e' : tpl === 'modern' ? '#1e293b' : '#111827';
  const softBg = tpl === 'classic' ? '#f0fdfa' : tpl === 'modern' ? '#f1f5f9' : '#ffffff';

  return (
    <div className="min-h-screen bg-slate-200 py-6 print:bg-white print:py-0" dir="rtl">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2 px-4">
        <Button variant="outline" onClick={() => navigate(`/invoices/${invoiceId}`)}>
          <ArrowRight size={16} aria-hidden />
          بازگشت به فاکتور
        </Button>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">قالب: {tpl === 'classic' ? 'کلاسیک' : tpl === 'modern' ? 'مدرن' : 'مینیمال'}</span>
          <Button onClick={() => window.print()}>
            <Printer size={16} aria-hidden />
            چاپ / ذخیره PDF
          </Button>
        </div>
      </div>

      <div
        className={clsx(
          'print-sheet relative mx-auto w-full max-w-[210mm] bg-white p-6 text-slate-900 shadow-xl sm:p-10 print:shadow-none',
          tpl === 'classic' && 'rounded-md',
          tpl === 'minimal' && 'text-[13px]'
        )}
        style={{ minHeight: '270mm' }}
      >
        {tpl === 'modern' && <div className="absolute inset-y-0 right-0 w-2.5 print:w-2" style={{ background: accent }} />}

        {/* Header */}
        <header className="flex flex-col gap-4 border-b-2 pb-4 sm:flex-row sm:items-start sm:justify-between" style={{ borderColor: accent }}>
          <div className="flex items-start gap-3">
            {settings.logoDataUrl ? (
              <img src={settings.logoDataUrl} alt="لوگوی کسب‌وکار" className="h-16 w-16 shrink-0 rounded-lg object-contain" />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white" style={{ background: accent }}>
                {settings.businessName.trim().slice(0, 2) || 'F2'}
              </div>
            )}
            <div>
              <h1 className="text-xl font-bold" style={{ color: tpl === 'minimal' ? '#111827' : accent }}>
                {settings.businessName || 'نام کسب‌وکار'}
              </h1>
              {settings.address && <p className="mt-1 max-w-xs text-xs leading-5 text-slate-600">{settings.address}</p>}
              <p className="mt-1 text-xs text-slate-600" dir="ltr" style={{ textAlign: 'right' }}>
                {settings.phone && <span>تلفن: {toPersianDigits(settings.phone)}</span>}
                {settings.phone && settings.email && <span> · </span>}
                {settings.email && <span>{settings.email}</span>}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {settings.nationalId && <span>شناسه ملی: {toPersianDigits(settings.nationalId)} </span>}
                {settings.economicCode && <span>· کد اقتصادی: {toPersianDigits(settings.economicCode)}</span>}
              </p>
            </div>
          </div>
          <div className="shrink-0 text-right sm:text-left">
            <div className="inline-block rounded-lg px-4 py-2 text-white" style={{ background: accent }}>
              <span className="text-base font-bold">{INVOICE_TYPE_LABELS[inv.type]}</span>
            </div>
            <p className="mt-2 text-sm font-semibold">
              شماره: <span className="num">{inv.number}</span>
            </p>
            <p className="text-xs text-slate-600">تاریخ: {dateStr(inv.date, settings)}</p>
            {inv.dueDate && <p className="text-xs text-slate-600">سررسید: {dateStr(inv.dueDate, settings)}</p>}
          </div>
        </header>

        {/* Party */}
        <section className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-lg border p-3" style={{ borderColor: '#e2e8f0', background: softBg }}>
            <p className="mb-1.5 text-xs font-bold" style={{ color: accent }}>
              {contactLabel}
            </p>
            {data?.contact ? (
              <>
                <p className="text-sm font-semibold">{data.contact.name}</p>
                {data.contact.address && <p className="mt-0.5 text-xs leading-5 text-slate-600">{data.contact.address}</p>}
                <p className="mt-0.5 text-xs text-slate-600">
                  {data.contact.phone && <span>تلفن: {toPersianDigits(data.contact.phone)}</span>}
                  {data.contact.code && <span> · کد: {toPersianDigits(data.contact.code)}</span>}
                </p>
              </>
            ) : (
              <p className="text-sm text-slate-500">—</p>
            )}
          </div>
          <div className="rounded-lg border p-3" style={{ borderColor: '#e2e8f0' }}>
            <p className="mb-1.5 text-xs font-bold" style={{ color: accent }}>
              مشخصات سند
            </p>
            <div className="grid grid-cols-2 gap-y-1 text-xs text-slate-600">
              <span>شماره سند:</span>
              <span className="num font-medium text-slate-800">{inv.number}</span>
              <span>تاریخ صدور:</span>
              <span>{dateStr(inv.date, settings)}</span>
              <span>تاریخ سررسید:</span>
              <span>{inv.dueDate ? dateStr(inv.dueDate, settings) : '—'}</span>
              {inv.terms && (
                <>
                  <span>شرایط پرداخت:</span>
                  <span>{inv.terms}</span>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Items */}
        <table className="mt-5 w-full border-collapse text-right text-xs">
          <thead>
            <tr style={{ background: accent, color: '#fff' }}>
              <th className="border-r border-white/20 px-2 py-2 font-medium first:border-r-0">#</th>
              <th className="border-r border-white/20 px-2 py-2 font-medium first:border-r-0">شرح کالا / خدمات</th>
              <th className="border-r border-white/20 px-2 py-2 font-medium first:border-r-0">مقدار</th>
              <th className="border-r border-white/20 px-2 py-2 font-medium first:border-r-0">قیمت واحد</th>
              <th className="border-r border-white/20 px-2 py-2 font-medium first:border-r-0">تخفیف</th>
              <th className="px-2 py-2 font-medium">مبلغ</th>
            </tr>
          </thead>
          <tbody>
            {inv.items.map((it, i) => {
              const line = calcLine(it);
              return (
                <tr key={it.id} className="print-break border-b" style={{ borderColor: '#e2e8f0' }}>
                  <td className="px-2 py-2 text-slate-500">{toPersianDigits(i + 1)}</td>
                  <td className="px-2 py-2 font-medium">{it.description || '—'}</td>
                  <td className="whitespace-nowrap px-2 py-2 num">{num(it.qty, settings)}</td>
                  <td className="whitespace-nowrap px-2 py-2 num">{money(it.unitPrice, settings)}</td>
                  <td className="whitespace-nowrap px-2 py-2">{it.discountPercent ? `${num(it.discountPercent, settings)}٪` : '—'}</td>
                  <td className="whitespace-nowrap px-2 py-2 num font-medium">{money(line.total, settings)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Totals */}
        <section className="mt-5 flex flex-col gap-4 sm:flex-row sm:justify-between">
          <div className="flex-1 space-y-2 text-xs text-slate-600">
            {inv.notes && (
              <div>
                <p className="font-bold text-slate-700">توضیحات:</p>
                <p className="mt-0.5 whitespace-pre-line leading-5">{inv.notes}</p>
              </div>
            )}
            {settings.bankInfo && (
              <div>
                <p className="font-bold text-slate-700">اطلاعات بانکی:</p>
                <p className="mt-0.5 whitespace-pre-line leading-5">{settings.bankInfo}</p>
              </div>
            )}
          </div>
          <div className="w-full sm:w-72">
            <table className="w-full text-xs">
              <tbody>
                <tr>
                  <td className="py-1.5 text-slate-600">جمع ردیف‌ها</td>
                  <td className="num py-1.5 text-left font-medium">{money(totals.subtotal, settings)}</td>
                </tr>
                {(totals.discount > 0 || totals.lineDiscounts > 0) && (
                  <tr>
                    <td className="py-1.5 text-slate-600">تخفیف</td>
                    <td className="num py-1.5 text-left font-medium">− {money(Math.round((totals.discount + totals.lineDiscounts) * 100) / 100, settings)}</td>
                  </tr>
                )}
                <tr className="border-t" style={{ borderColor: '#e2e8f0' }}>
                  <td className="py-1.5 text-slate-600">مبلغ پس از تخفیف</td>
                  <td className="num py-1.5 text-left font-medium">{money(totals.net, settings)}</td>
                </tr>
                {totals.shipping > 0 && (
                  <tr>
                    <td className="py-1.5 text-slate-600">حمل و خدمات اضافه</td>
                    <td className="num py-1.5 text-left font-medium">{money(totals.shipping, settings)}</td>
                  </tr>
                )}
                <tr>
                  <td className="py-1.5 text-slate-600">{totals.taxExempt ? 'مالیات (معاف)' : `مالیات (${num(inv.taxRate, settings)}٪)`}</td>
                  <td className="num py-1.5 text-left font-medium">{money(totals.tax, settings)}</td>
                </tr>
                <tr style={{ background: accent, color: '#fff' }}>
                  <td className="px-2 py-2 font-bold">مبلغ قابل پرداخت</td>
                  <td className="num px-2 py-2 text-left font-bold">{money(totals.total, settings)}</td>
                </tr>
                {paid > 0 && (
                  <>
                    <tr>
                      <td className="py-1.5 text-slate-600">پرداخت‌شده</td>
                      <td className="num py-1.5 text-left font-medium">{money(paid, settings)}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 font-bold text-slate-700">مانده</td>
                      <td className="num py-1.5 text-left font-bold">{money(remaining, settings)}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Signatures */}
        <section className="mt-10 grid grid-cols-2 gap-8 text-center text-xs text-slate-600">
          <div>
            <p className="font-medium text-slate-700">{settings.signatureText || 'مهر و امضای فروشنده'}</p>
            <div className="mx-auto mt-12 w-40 border-t border-dashed border-slate-400" />
          </div>
          <div>
            <p className="font-medium text-slate-700">مهر و امضای {contactLabel}</p>
            <div className="mx-auto mt-12 w-40 border-t border-dashed border-slate-400" />
          </div>
        </section>

        <footer className="mt-8 border-t pt-3 text-center text-[11px] text-slate-500" style={{ borderColor: '#e2e8f0' }}>
          {settings.footerText || 'از اعتماد و خرید شما سپاسگزاریم.'}
        </footer>
      </div>
    </div>
  );
}
