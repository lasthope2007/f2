import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  Wallet,
  Landmark,
  HandCoins,
  Receipt,
  Package,
  AlertTriangle,
  FileText,
  Clock,
  Activity as ActivityIcon,
  Plus,
  ArrowUpRight,
  ArrowDownLeft
} from 'lucide-react';
import { useData } from '../hooks/useData';
import { loadDataset } from '../data/dataset';
import { repo } from '../data';
import { useFormat } from '../hooks/useFormat';
import { Card, CardTitle, EmptyState, Money, PageHeader, Spinner, Badge, Button } from '../components/ui';
import {
  activeInvoices,
  contactBalances,
  dailySales,
  dashboardSummary,
  lowStockProducts,
  monthlyFinancials,
  monthlySales,
  paymentMethodBreakdown,
  topProducts,
  totalAccountBalances,
  upcomingChecks,
  upcomingPayments,
  annualSales
} from '../lib/reports';
import { calcInvoiceTotals, effectiveStatus } from '../lib/calc';
import { INVOICE_STATUS_LABELS, INVOICE_TYPE_LABELS, type InvoiceStatus } from '../lib/models';
import { todayISO } from '../lib/format';

const CHART_COLORS = ['#0f766e', '#0ea5e9', '#f59e0b', '#8b5cf6', '#ef4444', '#10b981', '#64748b'];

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

function StatCard({
  title,
  value,
  icon,
  tone = 'default',
  hint,
  to
}: {
  title: string;
  value: React.ReactNode;
  icon: React.ReactNode;
  tone?: 'default' | 'positive' | 'negative' | 'warning';
  hint?: string;
  to?: string;
}) {
  const toneClass =
    tone === 'positive'
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
      : tone === 'negative'
        ? 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
        : tone === 'warning'
          ? 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
          : 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200';
  const inner = (
    <Card className="h-full p-4 transition hover:shadow-md">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{title}</p>
          <div className="mt-1.5 break-words text-base font-bold leading-7 text-slate-900 dark:text-white sm:text-xl">{value}</div>
          {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
        </div>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${toneClass}`}>{icon}</span>
      </div>
    </Card>
  );
  return to ? (
    <Link to={to} className="block h-full">
      {inner}
    </Link>
  ) : (
    inner
  );
}

function ChartTooltip({ active, payload, label, money }: { active?: boolean; payload?: { name?: string; value?: number; color?: string }[]; label?: string; money: (n: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div dir="rtl" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900">
      <p className="mb-1 font-medium text-slate-700 dark:text-slate-200">{label}</p>
      {payload.map((p, i) => (
        <p key={i} className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: p.color }} />
          {p.name}: <span className="num font-medium">{money(Number(p.value) || 0)}</span>
        </p>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { money, num, date, digits, settings } = useFormat();
  const today = todayISO();
  const { data, loading } = useData(async () => {
    const [dataset, checks, activities] = await Promise.all([loadDataset(), repo.listChecks(), repo.listActivities(8)]);
    return { dataset, checks, activities };
  }, []);

  const view = useMemo(() => {
    if (!data) return null;
    const { dataset, checks, activities } = data;
    const summary = dashboardSummary(dataset, today);
    const issued = activeInvoices(dataset.invoices);
    const recentInvoices = dataset.invoices.slice(0, 6);
    const recentTx = dataset.transactions.slice(0, 6);
    const customers = dataset.contacts.filter((c) => c.type === 'customer');
    const debtors = contactBalances(customers, dataset.invoices).filter((r) => r.balance > 0.005).slice(0, 5);
    const lowStock = lowStockProducts(dataset.products).slice(0, 5);
    const upcoming = upcomingPayments(dataset, today, 14).slice(0, 5);
    const dueChecks = upcomingChecks(checks, today, 14).slice(0, 5);
    const contactName = new Map(dataset.contacts.map((c) => [c.id, c.name] as const));
    return {
      summary,
      issued,
      recentInvoices,
      recentTx,
      debtors,
      lowStock,
      upcoming,
      dueChecks,
      activities,
      contactName,
      daily: dailySales(dataset, 14, today),
      monthly: monthlySales(dataset, 12, today),
      annual: annualSales(dataset),
      financials: monthlyFinancials(dataset, 6, today),
      methods: paymentMethodBreakdown(dataset),
      top: topProducts(dataset, 5),
      accounts: dataset.accounts,
      balances: totalAccountBalances(dataset).byAccount
    };
  }, [data, today]);

  if (loading || !view) return <Spinner label="در حال محاسبه داشبورد…" />;

  const { summary } = view;
  const axisTick = { fontSize: 11, fill: '#94a3b8' };
  const shortMoney = (v: number) => {
    if (Math.abs(v) >= 1_000_000_000) return `${num(v / 1_000_000_000, 1)} میلیارد`;
    if (Math.abs(v) >= 1_000_000) return `${num(v / 1_000_000, 1)} میلیون`;
    if (Math.abs(v) >= 1_000) return `${num(v / 1_000, 1)} هزار`;
    return num(v);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={`داشبورد ${settings.businessName}`}
        subtitle={`نمای کلی وضعیت مالی — ${date(today)}`}
        actions={
          <>
            <Button variant="outline" onClick={() => navigate('/transactions')}>
              <Plus size={16} aria-hidden />
              ثبت درآمد / هزینه
            </Button>
            <Button onClick={() => navigate('/invoices/new')}>
              <Plus size={16} aria-hidden />
              فاکتور جدید
            </Button>
          </>
        }
      />

      {/* Primary stats */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        <StatCard title="فروش کل" value={money(summary.totalSales)} icon={<TrendingUp size={18} />} tone="positive" hint="فاکتورهای فروش و خدمات پس از برگشتی" to="/reports" />
        <StatCard title="خرید کل" value={money(summary.totalPurchases)} icon={<TrendingDown size={18} />} hint="فاکتورهای خرید پس از برگشتی" to="/invoices" />
        <StatCard title="درآمد کل" value={money(summary.totalIncome)} icon={<ArrowUpRight size={18} />} tone="positive" hint="فروش + سایر درآمدها" />
        <StatCard title="هزینه کل" value={money(summary.totalExpenses)} icon={<ArrowDownLeft size={18} />} tone="negative" hint="بهای تمام‌شده + هزینه‌های عمومی" />
        <StatCard title="سود ناخالص" value={money(summary.grossProfit)} icon={<TrendingUp size={18} />} tone={summary.grossProfit >= 0 ? 'positive' : 'negative'} hint="فروش منهای بهای تمام‌شده" />
        <StatCard title="سود خالص" value={money(summary.netProfit)} icon={<TrendingUp size={18} />} tone={summary.netProfit >= 0 ? 'positive' : 'negative'} hint="درآمد کل منهای هزینه کل" />
        <StatCard title="موجودی صندوق" value={money(summary.cashBalance)} icon={<Wallet size={18} />} hint="صندوق نقدی و تنخواه" to="/accounts" />
        <StatCard title="موجودی بانک" value={money(summary.bankBalance)} icon={<Landmark size={18} />} hint="حساب‌های بانکی و دلخواه" to="/accounts" />
        <StatCard title="مطالبات (دریافتنی)" value={money(summary.receivables)} icon={<HandCoins size={18} />} tone="warning" hint="مانده بدهی مشتریان" to="/customers" />
        <StatCard title="بدهی‌ها (پرداختنی)" value={money(summary.payables)} icon={<Receipt size={18} />} tone="negative" hint="مانده بدهی به تأمین‌کنندگان" to="/suppliers" />
        <StatCard title="ارزش موجودی انبار" value={money(summary.inventoryValue)} icon={<Package size={18} />} hint="به بهای خرید" to="/inventory" />
        <StatCard
          title="وضعیت فاکتورها"
          value={
            <span className="text-sm sm:text-base">
              {digits(summary.paidInvoices)} تسویه · {digits(summary.unpaidInvoices)} باز · {digits(summary.draftInvoices)} پیش‌نویس
            </span>
          }
          icon={<FileText size={18} />}
          hint={`${digits(summary.overdueInvoices)} فاکتور سررسیدگذشته`}
          to="/invoices"
        />
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardTitle title="فروش روزانه (۱۴ روز اخیر)" />
          <div className="h-64 px-2 pb-3 pt-4" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={view.daily} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0f766e" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#0f766e" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} />
                <YAxis tickFormatter={shortMoney} tick={axisTick} tickLine={false} axisLine={false} width={70} />
                <Tooltip content={<ChartTooltip money={money} />} />
                <Area type="monotone" dataKey="value" name="فروش" stroke="#0f766e" strokeWidth={2} fill="url(#salesGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <CardTitle title="روش‌های پرداخت" />
          {view.methods.length === 0 ? (
            <EmptyState title="پرداختی ثبت نشده است" description="با ثبت پرداخت روی فاکتورها، ترکیب روش‌های پرداخت اینجا نمایش داده می‌شود." />
          ) : (
            <div className="h-64 px-2 pb-3 pt-4" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={view.methods} dataKey="value" nameKey="label" innerRadius={50} outerRadius={80} paddingAngle={2} isAnimationActive={false}>
                    {view.methods.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip money={money} />} />
                  <Legend formatter={(v) => <span style={{ fontSize: 12 }}>{v}</span>} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card>
          <CardTitle title="فروش ماهانه (۱۲ ماه اخیر)" />
          <div className="h-60 px-2 pb-3 pt-4" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={view.monthly} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} interval={0} angle={-35} textAnchor="end" height={55} />
                <YAxis tickFormatter={shortMoney} tick={axisTick} tickLine={false} axisLine={false} width={65} />
                <Tooltip content={<ChartTooltip money={money} />} />
                <Bar dataKey="value" name="فروش" fill="#0d9488" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <CardTitle title="درآمد در مقابل هزینه" />
          <div className="h-60 px-2 pb-3 pt-4" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={view.financials} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} />
                <YAxis tickFormatter={shortMoney} tick={axisTick} tickLine={false} axisLine={false} width={65} />
                <Tooltip content={<ChartTooltip money={money} />} />
                <Legend formatter={(v) => <span style={{ fontSize: 12 }}>{v}</span>} />
                <Bar dataKey="income" name="درآمد" fill="#0d9488" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" name="هزینه" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <CardTitle title="روند سود" />
          <div className="h-60 px-2 pb-3 pt-4" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={view.financials} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} />
                <YAxis tickFormatter={shortMoney} tick={axisTick} tickLine={false} axisLine={false} width={65} />
                <Tooltip content={<ChartTooltip money={money} />} />
                <Line type="monotone" dataKey="profit" name="سود" stroke="#0f766e" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card>
          <CardTitle title="پرفروش‌ترین کالاها" />
          {view.top.length === 0 ? (
            <EmptyState title="هنوز فروشی ثبت نشده است" />
          ) : (
            <div className="h-60 px-2 pb-3 pt-4" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={view.top} layout="vertical" margin={{ top: 5, right: 10, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" tickFormatter={shortMoney} tick={axisTick} tickLine={false} axisLine={false} />
                  <YAxis type="category" dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} width={100} />
                  <Tooltip content={<ChartTooltip money={money} />} />
                  <Bar dataKey="revenue" name="مبلغ فروش" fill="#0f766e" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
        <Card>
          <CardTitle title="فروش سالانه" />
          {view.annual.length === 0 ? (
            <EmptyState title="داده سالانه‌ای وجود ندارد" />
          ) : (
            <div className="h-60 px-2 pb-3 pt-4" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={view.annual} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} />
                  <YAxis tickFormatter={shortMoney} tick={axisTick} tickLine={false} axisLine={false} width={65} />
                  <Tooltip content={<ChartTooltip money={money} />} />
                  <Bar dataKey="value" name="فروش" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
        <Card>
          <CardTitle title="الزامات پرداخت پیش رو" action={<Link to="/checks" className="text-xs text-brand-700 hover:underline">چک‌ها</Link>} />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {view.upcoming.length === 0 && view.dueChecks.length === 0 && (
              <EmptyState title="پرداخت نزدیکی در پیش نیست" description="سررسید فاکتورها و چک‌های ۱۴ روز آینده اینجا نمایش داده می‌شود." />
            )}
            {view.dueChecks.map((c, i) => (
              <div key={`c-${i}`} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <div className="flex items-center gap-2">
                  <Clock size={14} className={c.overdue ? 'text-rose-500' : 'text-amber-500'} aria-hidden />
                  <div>
                    <p className="font-medium text-slate-700 dark:text-slate-200">چک {c.direction === 'received' ? 'دریافتی' : 'صادره'} {digits(c.number)}</p>
                    <p className="text-xs text-slate-400">{date(c.dueDate)}{c.overdue ? ' — سررسید گذشته' : ''}</p>
                  </div>
                </div>
                <Money value={c.amount} className="text-xs font-medium" />
              </div>
            ))}
            {view.upcoming.map((u, i) => (
              <div key={`u-${i}`} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <div className="flex items-center gap-2">
                  <Clock size={14} className="text-sky-500" aria-hidden />
                  <div>
                    <p className="font-medium text-slate-700 dark:text-slate-200">{u.title}</p>
                    <p className="text-xs text-slate-400">{date(u.date)}</p>
                  </div>
                </div>
                <span className={`text-xs font-medium ${u.direction === 'in' ? 'text-emerald-600' : 'text-rose-600'}`}>
                  <Money value={u.amount} />
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardTitle title="آخرین فاکتورها" action={<Link to="/invoices" className="text-xs text-brand-700 hover:underline">مشاهده همه</Link>} />
          {view.recentInvoices.length === 0 ? (
            <EmptyState title="هنوز فاکتوری ثبت نشده است" description="اولین فاکتور خود را بسازید." action={<Button onClick={() => navigate('/invoices/new')}>فاکتور جدید</Button>} />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {view.recentInvoices.map((inv) => {
                const eff = effectiveStatus(inv, today);
                return (
                  <Link key={inv.id} to={`/invoices/${inv.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                        {INVOICE_TYPE_LABELS[inv.type]} · {inv.number}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {view.contactName.get(inv.contactId ?? -1) ?? 'بدون مخاطب'} — {date(inv.date)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={statusTone(eff)}>{INVOICE_STATUS_LABELS[eff]}</Badge>
                      <Money value={calcInvoiceTotals(inv).total} className="text-sm font-semibold" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </Card>
        <Card>
          <CardTitle title="مشتریان با مانده بدهی" action={<Link to="/customers" className="text-xs text-brand-700 hover:underline">همه</Link>} />
          {view.debtors.length === 0 ? (
            <EmptyState title="مطالبه‌ای وجود ندارد" description="همه مشتریان تسویه هستند." />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {view.debtors.map((d) => (
                <Link key={d.contact.id} to={`/customers/${d.contact.id}`} className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <span className="truncate text-sm text-slate-700 dark:text-slate-200">{d.contact.name}</span>
                  <Money value={d.balance} className="text-sm font-medium text-amber-700 dark:text-amber-400" />
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card>
          <CardTitle title="کالاهای کم‌موجودی" action={<Link to="/inventory" className="text-xs text-brand-700 hover:underline">انبار</Link>} />
          {view.lowStock.length === 0 ? (
            <EmptyState title="موجودی همه کالاها کافی است" icon={<Package size={22} />} />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {view.lowStock.map((p) => (
                <Link key={p.id} to={`/products?search=${encodeURIComponent(p.name)}`} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <span className="flex items-center gap-2 truncate">
                    <AlertTriangle size={14} className={p.stock <= 0 ? 'text-rose-500' : 'text-amber-500'} aria-hidden />
                    <span className="truncate text-slate-700 dark:text-slate-200">{p.name}</span>
                  </span>
                  <span className="shrink-0 text-xs text-slate-500">
                    {digits(p.stock)} {p.unit} / حداقل {digits(p.minStock)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <CardTitle title="آخرین تراکنش‌ها" action={<Link to="/transactions" className="text-xs text-brand-700 hover:underline">همه</Link>} />
          {view.recentTx.length === 0 ? (
            <EmptyState title="تراکنشی ثبت نشده است" />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {view.recentTx.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-700 dark:text-slate-200">
                      {t.description || (t.kind === 'income' ? 'درآمد' : t.kind === 'expense' ? 'هزینه' : 'انتقال')}
                    </p>
                    <p className="text-xs text-slate-400">{date(t.date)}</p>
                  </div>
                  <span className={`shrink-0 text-xs font-semibold ${t.kind === 'income' ? 'text-emerald-600' : t.kind === 'expense' ? 'text-rose-600' : 'text-slate-500'}`}>
                    {t.kind === 'income' ? '+' : t.kind === 'expense' ? '−' : ''}
                    <Money value={t.amount} />
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <CardTitle title="فعالیت‌های اخیر" />
          {view.activities.length === 0 ? (
            <EmptyState title="فعالیتی ثبت نشده است" icon={<ActivityIcon size={22} />} />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {view.activities.map((a) => (
                <li key={a.id} className="flex items-start gap-2 px-4 py-2.5 text-sm">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
                  <div className="min-w-0">
                    <p className="truncate text-slate-700 dark:text-slate-200">{a.description}</p>
                    <p className="text-xs text-slate-400">
                      {a.action} · {date(a.date.slice(0, 10))}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <CardTitle title="موجودی حساب‌های مالی" action={<Link to="/accounts" className="text-xs text-brand-700 hover:underline">مدیریت حساب‌ها</Link>} />
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          {view.accounts.map((acc) => {
            const bal = view.balances.get(acc.id!) ?? 0;
            return (
              <div key={acc.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <p className="text-xs text-slate-500">{acc.name}</p>
                <p className={`num mt-1 text-base font-bold ${bal >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600'}`}>{money(bal)}</p>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

