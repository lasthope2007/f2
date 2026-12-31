import { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Coins,
  FileText,
  Palette,
  Database,
  Download,
  Upload,
  RotateCcw,
  Save,
  ImageUp,
  Trash2,
  AlertTriangle,
  CheckCircle2
} from 'lucide-react';
import { repo } from '../data';
import { useAppStore } from '../store/appStore';
import { useAction } from '../hooks/useData';
import { useFormat } from '../hooks/useFormat';
import { Button, Card, CardTitle, ConfirmDialog, ErrorNote, Field, Input, Modal, NumberInput, PageHeader, Select, Tabs, Textarea } from '../components/ui';
import { INVOICE_TYPE_LABELS, TEMPLATE_LABELS, type InvoicePrefixes, type InvoiceType, type Settings as SettingsType, type TemplateId } from '../lib/models';
import { downloadBlob } from '../lib/exports';

type TabKey = 'business' | 'financial' | 'invoice' | 'appearance' | 'data';

export default function SettingsPage() {
  const settings = useAppStore((s) => s.settings);
  const applySettings = useAppStore((s) => s.applySettings);
  const bump = useAppStore((s) => s.bump);
  const toast = useAppStore((s) => s.toast);
  const { run, busy } = useAction();
  const { digits } = useFormat();
  const [tab, setTab] = useState<TabKey>('business');
  const [form, setForm] = useState<SettingsType>(settings);
  const [methodsText, setMethodsText] = useState(settings.paymentMethods.join('، '));
  const [dirty, setDirty] = useState(false);
  const [restoreConfirm, setRestoreConfirm] = useState<unknown | null>(null);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [storageInfo, setStorageInfo] = useState<string>('');
  const logoRef = useRef<HTMLInputElement>(null);
  const backupRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setForm(settings);
    setMethodsText(settings.paymentMethods.join('، '));
    setDirty(false);
  }, [settings]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (navigator.storage?.estimate) {
          const est = await navigator.storage.estimate();
          const used = ((est.usage ?? 0) / 1024 / 1024).toFixed(2);
          if (alive) setStorageInfo(`${digits(used)} مگابایت`);
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      alive = false;
    };
  }, [digits]);

  const patch = (p: Partial<SettingsType>) => {
    setForm((prev) => ({ ...prev, ...p }));
    setDirty(true);
  };

  const save = async () => {
    const methods = methodsText
      .split(/[,،\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    await applySettings({ ...form, paymentMethods: methods.length ? Array.from(new Set(methods)) : ['نقدی'] });
    setDirty(false);
    toast('تنظیمات ذخیره شد.');
  };

  const handleLogo = (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast('فقط فایل تصویری مجاز است.', 'error');
      return;
    }
    if (file.size > 300 * 1024) {
      toast('حجم لوگو باید کمتر از ۳۰۰ کیلوبایت باشد.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      patch({ logoDataUrl: String(reader.result) });
      toast('لوگو بارگذاری شد. برای ذخیره، دکمه ذخیره تنظیمات را بزنید.', 'info');
    };
    reader.readAsDataURL(file);
  };

  const exportBackup = async () => {
    const backup = await repo.exportBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `f2-backup-${backup.exportedAt.slice(0, 10)}.json`);
    toast('فایل پشتیبان دانلود شد.', 'success');
  };

  const handleRestoreFile = async (file: File) => {
    setDataError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      // basic sanity check before confirm; full validation happens on restore
      if (!parsed || typeof parsed !== 'object') throw new Error('فایل پشتیبان معتبر نیست.');
      setRestoreConfirm(parsed);
    } catch (e) {
      setDataError(e instanceof Error ? e.message : 'فایل پشتیبان قابل خواندن نیست.');
    }
  };

  const doRestore = async () => {
    if (restoreConfirm == null) return;
    const res = await run(async () => {
      await repo.restoreBackup(restoreConfirm);
      await useAppStore.getState().loadSettings();
      return true;
    }, 'اطلاعات با موفقیت از فایل پشتیبان بازیابی شد.');
    setRestoreConfirm(null);
    if (res) bump();
  };

  const doReset = async () => {
    const res = await run(async () => {
      await repo.resetAllData();
      await useAppStore.getState().loadSettings();
      return true;
    }, 'همه اطلاعات پاک و سامانه بازنشانی شد.');
    setResetConfirm(false);
    if (res) bump();
  };

  const prefixKeys = Object.keys(INVOICE_TYPE_LABELS) as InvoiceType[];

  return (
    <div>
      <PageHeader
        title="تنظیمات"
        subtitle="اطلاعات کسب‌وکار، مالیات، فاکتور، ظاهر و مدیریت داده‌ها"
        actions={
          tab !== 'data' ? (
            <Button onClick={() => void save()} loading={busy} disabled={!dirty}>
              <Save size={16} aria-hidden />
              ذخیره تنظیمات
            </Button>
          ) : undefined
        }
      />

      {dirty && tab !== 'data' && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          تغییرات ذخیره‌نشده دارید. برای اعمال، «ذخیره تنظیمات» را بزنید.
        </div>
      )}

      <div className="mb-4">
        <Tabs
          tabs={[
            { key: 'business', label: 'مشخصات کسب‌وکار' },
            { key: 'financial', label: 'مالی و مالیات' },
            { key: 'invoice', label: 'فاکتور و پرداخت' },
            { key: 'appearance', label: 'ظاهر' },
            { key: 'data', label: 'مدیریت داده‌ها' }
          ]}
          value={tab}
          onChange={setTab}
          className="w-fit max-w-full"
        />
      </div>

      {tab === 'business' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardTitle title="مشخصات کسب‌وکار (روی فاکتورها چاپ می‌شود)" />
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
              <Field label="نام کسب‌وکار" className="sm:col-span-2">
                <Input value={form.businessName} onChange={(e) => patch({ businessName: e.target.value })} />
              </Field>
              <Field label="تلفن">
                <Input value={form.phone} onChange={(e) => patch({ phone: e.target.value })} dir="ltr" className="text-left" inputMode="tel" />
              </Field>
              <Field label="ایمیل">
                <Input value={form.email} onChange={(e) => patch({ email: e.target.value })} dir="ltr" className="text-left" inputMode="email" />
              </Field>
              <Field label="آدرس" className="sm:col-span-2">
                <Textarea value={form.address} onChange={(e) => patch({ address: e.target.value })} rows={2} />
              </Field>
              <Field label="شناسه ملی / کد ملی">
                <Input value={form.nationalId} onChange={(e) => patch({ nationalId: e.target.value })} dir="ltr" className="text-left" inputMode="numeric" />
              </Field>
              <Field label="کد اقتصادی">
                <Input value={form.economicCode} onChange={(e) => patch({ economicCode: e.target.value })} dir="ltr" className="text-left" inputMode="numeric" />
              </Field>
              <Field label="اطلاعات بانکی (روی فاکتور چاپ می‌شود)" className="sm:col-span-2" hint="مثلاً شماره شبا و نام بانک">
                <Textarea value={form.bankInfo} onChange={(e) => patch({ bankInfo: e.target.value })} rows={2} />
              </Field>
              <Field label="متن بخش امضا">
                <Input value={form.signatureText} onChange={(e) => patch({ signatureText: e.target.value })} placeholder="مهر و امضا" />
              </Field>
              <Field label="متن پاورقی فاکتور">
                <Input value={form.footerText} onChange={(e) => patch({ footerText: e.target.value })} />
              </Field>
            </div>
          </Card>
          <Card className="h-fit">
            <CardTitle title="لوگو" />
            <div className="p-4">
              {form.logoDataUrl ? (
                <div className="mb-3 flex items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-950">
                  <img src={form.logoDataUrl} alt="پیش‌نمایش لوگو" className="max-h-28 max-w-full object-contain" />
                </div>
              ) : (
                <div className="mb-3 flex h-28 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-400 dark:border-slate-700 dark:bg-slate-950">
                  لوگویی انتخاب نشده است
                </div>
              )}
              <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleLogo(f); e.target.value = ''; }} />
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => logoRef.current?.click()}>
                  <ImageUp size={16} aria-hidden />
                  انتخاب تصویر
                </Button>
                {form.logoDataUrl && (
                  <Button variant="ghost" className="text-rose-600" onClick={() => patch({ logoDataUrl: '' })}>
                    <Trash2 size={16} aria-hidden />
                    حذف لوگو
                  </Button>
                )}
              </div>
              <p className="mt-2 text-xs leading-5 text-slate-500">تصویر PNG یا JPG با حجم کمتر از ۳۰۰ کیلوبایت. لوگو به‌صورت محلی در همین مرورگر ذخیره می‌شود.</p>
            </div>
          </Card>
        </div>
      )}

      {tab === 'financial' && (
        <Card>
          <CardTitle title="تنظیمات مالی، ارز و مالیات" />
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="واحد پول" hint="همه مبالغ با این واحد نمایش داده می‌شوند.">
              <Select value={form.currency} onChange={(e) => patch({ currency: e.target.value as 'toman' | 'rial' })}>
                <option value="toman">تومان</option>
                <option value="rial">ریال</option>
              </Select>
            </Field>
            <Field label="نمایش ارقام">
              <Select value={form.numberFormat} onChange={(e) => patch({ numberFormat: e.target.value as 'fa' | 'en' })}>
                <option value="fa">اعداد فارسی (۱۲۳)</option>
                <option value="en">اعداد لاتین (123)</option>
              </Select>
            </Field>
            <Field label="تقویم و نمایش تاریخ">
              <Select value={form.dateFormat} onChange={(e) => patch({ dateFormat: e.target.value as 'jalali' | 'gregorian' })}>
                <option value="jalali">شمسی (جلالی)</option>
                <option value="gregorian">میلادی</option>
              </Select>
            </Field>
            <Field label="نرخ مالیات پیش‌فرض (٪)" hint="نرخ مالیات را می‌توانید برای هر فاکتور تغییر دهید یا فاکتور را معاف کنید. این مقدار را بر اساس قوانین جاری بررسی کنید.">
              <NumberInput value={form.taxRate} onChange={(n) => patch({ taxRate: Math.min(100, Math.max(0, n)) })} suffix="٪" />
            </Field>
            <Field label="وضعیت پیش‌فرض مالیات در فاکتور جدید">
              <Select value={form.taxEnabledDefault ? 'yes' : 'no'} onChange={(e) => patch({ taxEnabledDefault: e.target.value === 'yes' })}>
                <option value="no">معاف از مالیات</option>
                <option value="yes">با احتساب مالیات</option>
              </Select>
            </Field>
            <Field label="حداقل موجودی پیش‌فرض کالا" hint="برای هشدار کمبود موجودی در کالاهای جدید.">
              <NumberInput value={form.lowStockDefault} onChange={(n) => patch({ lowStockDefault: n })} />
            </Field>
            <Field label="اجازه موجودی منفی انبار">
              <Select value={form.allowNegativeStock ? 'yes' : 'no'} onChange={(e) => patch({ allowNegativeStock: e.target.value === 'yes' })}>
                <option value="no">خیر — جلوگیری از موجودی منفی</option>
                <option value="yes">بله — مجاز است</option>
              </Select>
            </Field>
          </div>
        </Card>
      )}

      {tab === 'invoice' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Card>
            <CardTitle title="پیش‌شماره شماره‌گذاری فاکتورها" />
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
              {prefixKeys.map((k) => (
                <Field key={k} label={`پیش‌شماره ${INVOICE_TYPE_LABELS[k]}`}>
                  <Input
                    value={form.invoicePrefixes[k]}
                    onChange={(e) => patch({ invoicePrefixes: { ...form.invoicePrefixes, [k]: e.target.value.toUpperCase() } as InvoicePrefixes })}
                    dir="ltr"
                    className="text-left"
                  />
                </Field>
              ))}
              <p className="text-xs leading-5 text-slate-500 sm:col-span-2">
                شماره فاکتور بعدی به‌صورت خودکار از پیش‌شماره و شمارنده ساخته می‌شود (مثلاً {digits(form.invoicePrefixes.sales || 'F')}-{digits('0001')}). شمارنده هر نوع سند جداگانه افزایش می‌یابد و هنگام ساخت فاکتور می‌توانید شماره دلخواه وارد کنید.
              </p>
            </div>
          </Card>
          <Card>
            <CardTitle title="قالب چاپ فاکتور" />
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
              {(Object.keys(TEMPLATE_LABELS) as TemplateId[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => patch({ invoiceTemplate: t })}
                  className={`rounded-xl border-2 p-3 text-right transition ${form.invoiceTemplate === t ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/30' : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'}`}
                  aria-pressed={form.invoiceTemplate === t}
                >
                  <div className="mb-2 space-y-1">
                    <div className={`h-3 w-10 rounded ${t === 'classic' ? 'bg-brand-700' : t === 'modern' ? 'bg-slate-800' : 'bg-slate-400'}`} />
                    <div className="h-2 w-full rounded bg-slate-200 dark:bg-slate-700" />
                    <div className="h-2 w-2/3 rounded bg-slate-200 dark:bg-slate-700" />
                    <div className="h-2 w-1/2 rounded bg-slate-200 dark:bg-slate-700" />
                  </div>
                  <p className="text-sm font-medium">{TEMPLATE_LABELS[t]}</p>
                </button>
              ))}
              <p className="text-xs leading-5 text-slate-500 sm:col-span-3">برای دیدن قالب، یک فاکتور را باز کرده و «چاپ فاکتور» را بزنید.</p>
            </div>
          </Card>
          <Card className="xl:col-span-2">
            <CardTitle title="روش‌های پرداخت" />
            <div className="p-4">
              <Field label="روش‌های پرداخت (با ویرگول جدا کنید)">
                <Textarea value={methodsText} onChange={(e) => { setMethodsText(e.target.value); setDirty(true); }} rows={2} />
              </Field>
              <p className="mt-2 text-xs text-slate-500">این روش‌ها در فرم ثبت پرداخت فاکتور قابل انتخاب هستند.</p>
            </div>
          </Card>
        </div>
      )}

      {tab === 'appearance' && (
        <Card>
          <CardTitle title="پوسته برنامه" />
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
            {(['light', 'dark'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => patch({ theme: t })}
                aria-pressed={form.theme === t}
                className={`rounded-xl border-2 p-4 text-right transition ${form.theme === t ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/30' : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'}`}
              >
                <div className={`mb-3 h-16 rounded-lg border ${t === 'light' ? 'border-slate-200 bg-slate-100' : 'border-slate-700 bg-slate-900'}`}>
                  <div className={`m-2 h-3 w-1/2 rounded ${t === 'light' ? 'bg-white' : 'bg-slate-700'}`} />
                  <div className={`m-2 h-3 w-2/3 rounded ${t === 'light' ? 'bg-brand-600/70' : 'bg-brand-500/70'}`} />
                </div>
                <p className="text-sm font-medium">{t === 'light' ? 'روشن' : 'تاریک'}</p>
                <p className="mt-1 text-xs text-slate-500">فقط روی همین دستگاه اعمال می‌شود.</p>
              </button>
            ))}
          </div>
        </Card>
      )}

      {tab === 'data' && (
        <div className="space-y-4">
          <Card className="border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/20">
            <div className="flex items-start gap-3 p-4">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" aria-hidden />
              <div className="text-sm leading-6 text-amber-900 dark:text-amber-200">
                <p className="font-semibold">درباره نگهداری اطلاعات</p>
                <p>
                  همه اطلاعات این برنامه فقط در همین مرورگر و روی همین دستگاه (IndexedDB) ذخیره می‌شود و به‌صورت خودکار در فضای ابری یا روی دستگاه دیگر همگام‌سازی نمی‌شود. پاک کردن داده‌های مرورگر، استفاده از حالت ناشناس یا تعویض دستگاه می‌تواند باعث از بین رفتن اطلاعات شود.
                  <strong> حتماً به‌صورت دوره‌ای از اطلاعات پشتیبان بگیرید.</strong>
                </p>
              </div>
            </div>
          </Card>

          {dataError && <ErrorNote message={dataError} />}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card>
              <CardTitle title="تهیه پشتیبان" />
              <div className="p-4">
                <p className="mb-3 text-sm leading-6 text-slate-600 dark:text-slate-300">فایل JSON شامل همه اطلاعات (فاکتورها، مخاطبان، کالاها، حساب‌ها، اسناد حسابداری و تنظیمات) دانلود می‌شود.</p>
                <Button onClick={() => void exportBackup()} className="w-full">
                  <Download size={16} aria-hidden />
                  دانلود فایل پشتیبان
                </Button>
              </div>
            </Card>
            <Card>
              <CardTitle title="بازیابی پشتیبان" />
              <div className="p-4">
                <p className="mb-3 text-sm leading-6 text-slate-600 dark:text-slate-300">با بازیابی، اطلاعات فعلی به‌طور کامل با محتوای فایل پشتیبان جایگزین می‌شود. پیش از بازیابی، از اطلاعات فعلی پشتیبان بگیرید.</p>
                <input ref={backupRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleRestoreFile(f); e.target.value = ''; }} />
                <Button variant="outline" onClick={() => backupRef.current?.click()} className="w-full">
                  <Upload size={16} aria-hidden />
                  انتخاب فایل پشتیبان
                </Button>
              </div>
            </Card>
            <Card>
              <CardTitle title="بازنشانی کامل" />
              <div className="p-4">
                <p className="mb-3 text-sm leading-6 text-slate-600 dark:text-slate-300">همه اطلاعات پاک و برنامه به حالت اولیه برمی‌گردد. این عملیات قابل بازگشت نیست.</p>
                <Button variant="danger" onClick={() => setResetConfirm(true)} className="w-full">
                  <RotateCcw size={16} aria-hidden />
                  پاک کردن همه اطلاعات
                </Button>
              </div>
            </Card>
          </div>

          <Card>
            <CardTitle title="وضعیت ذخیره‌سازی محلی" />
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
              <div>
                <p className="text-xs text-slate-500">حجم اطلاعات استفاده‌شده</p>
                <p className="mt-1 text-sm font-semibold">{storageInfo || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">محل ذخیره‌سازی</p>
                <p className="mt-1 text-sm font-semibold">IndexedDB همین مرورگر</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">همگام‌سازی آنلاین</p>
                <p className="mt-1 flex items-center gap-1 text-sm font-semibold text-amber-700 dark:text-amber-400">
                  <CheckCircle2 size={14} aria-hidden />
                  غیرفعال (فقط محلی)
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={restoreConfirm !== null}
        title="بازیابی پشتیبان"
        message="با تأیید بازیابی، همه اطلاعات فعلی (فاکتورها، مخاطبان، کالاها، اسناد و تنظیمات) پاک و با محتوای فایل پشتیبان جایگزین می‌شود. این عملیات قابل بازگشت نیست. ادامه می‌دهید؟"
        confirmLabel="بازیابی کن"
        busy={busy}
        onCancel={() => setRestoreConfirm(null)}
        onConfirm={() => void doRestore()}
      />
      <ConfirmDialog
        open={resetConfirm}
        title="پاک کردن همه اطلاعات"
        message="همه فاکتورها، مخاطبان، کالاها، تراکنش‌ها و اسناد حسابداری برای همیشه پاک می‌شوند. مطمئن هستید؟"
        confirmLabel="بله، همه را پاک کن"
        busy={busy}
        onCancel={() => setResetConfirm(false)}
        onConfirm={() => void doReset()}
      />
    </div>
  );
}
