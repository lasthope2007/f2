import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import {
  LayoutDashboard,
  FileText,
  Users,
  Truck,
  Package,
  Warehouse,
  Wallet,
  ArrowLeftRight,
  ReceiptText,
  BookOpen,
  BarChart3,
  Settings,
  HelpCircle,
  Menu,
  X,
  Moon,
  Sun,
  WifiOff,
  RefreshCw,
  Plus
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { GlobalSearch } from './GlobalSearch';
import { Toaster } from './ui';

const NAV = [
  { to: '/', label: 'داشبورد', icon: LayoutDashboard, end: true },
  { to: '/invoices', label: 'فاکتورها', icon: FileText },
  { to: '/customers', label: 'مشتریان', icon: Users },
  { to: '/suppliers', label: 'تأمین‌کنندگان', icon: Truck },
  { to: '/products', label: 'کالا و خدمات', icon: Package },
  { to: '/inventory', label: 'انبار', icon: Warehouse },
  { to: '/transactions', label: 'درآمد و هزینه', icon: ArrowLeftRight },
  { to: '/accounts', label: 'حساب‌های مالی', icon: Wallet },
  { to: '/checks', label: 'چک‌ها', icon: ReceiptText },
  { to: '/accounting', label: 'حسابداری', icon: BookOpen },
  { to: '/reports', label: 'گزارش‌ها', icon: BarChart3 },
  { to: '/settings', label: 'تنظیمات', icon: Settings },
  { to: '/help', label: 'راهنما', icon: HelpCircle }
];

function Brand({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-sm font-bold text-white shadow-sm">F2</span>
      {!compact && (
        <span className="leading-tight">
          <span className="block text-sm font-bold text-slate-900 dark:text-white">F2 حسابداری</span>
          <span className="block text-[11px] text-slate-500 dark:text-slate-400">مدیریت مالی کسب‌وکار</span>
        </span>
      )}
    </div>
  );
}

export default function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { sidebarOpen, setSidebarOpen, settings, applySettings, applyTheme } = useAppStore();
  const [online, setOnline] = useState(navigator.onLine);
  const [updateReady, setUpdateReady] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname, setSidebarOpen]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    const onUpdate = () => setUpdateReady(true);
    const onOffline = () => {
      setOfflineReady(true);
      window.setTimeout(() => setOfflineReady(false), 5000);
    };
    window.addEventListener('f2:sw-update', onUpdate);
    window.addEventListener('f2:sw-offline-ready', onOffline);
    return () => {
      window.removeEventListener('f2:sw-update', onUpdate);
      window.removeEventListener('f2:sw-offline-ready', onOffline);
    };
  }, []);

  const toggleTheme = () => {
    const next = settings.theme === 'dark' ? 'light' : 'dark';
    void applySettings({ theme: next });
    applyTheme(next);
  };

  const nav = (
    <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 py-4" aria-label="منوی اصلی">
      {NAV.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              clsx(
                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition',
                isActive
                  ? 'bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-200'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              )
            }
          >
            <Icon size={18} aria-hidden className="shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 right-0 z-30 hidden w-64 flex-col border-l border-slate-200 bg-white lg:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="flex h-16 items-center border-b border-slate-100 px-5 dark:border-slate-800">
          <Brand />
        </div>
        {nav}
        <div className="border-t border-slate-100 p-3 dark:border-slate-800">
          <button
            type="button"
            onClick={() => navigate('/invoices/new')}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-700 px-3 py-2.5 text-sm font-medium text-white transition hover:bg-brand-800"
          >
            <Plus size={16} aria-hidden />
            فاکتور جدید
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="منوی ناوبری">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setSidebarOpen(false)} aria-hidden />
          <aside className="absolute inset-y-0 right-0 flex w-72 max-w-[85%] flex-col bg-white shadow-2xl animate-fade-up dark:bg-slate-900">
            <div className="flex h-16 items-center justify-between border-b border-slate-100 px-4 dark:border-slate-800">
              <Brand />
              <button type="button" onClick={() => setSidebarOpen(false)} aria-label="بستن منو" className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X size={20} aria-hidden />
              </button>
            </div>
            {nav}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="lg:pr-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur sm:gap-3 sm:px-5 dark:border-slate-800 dark:bg-slate-900/95 no-print">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="باز کردن منو"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Menu size={20} aria-hidden />
          </button>
          <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg lg:hidden">
            <Brand compact />
          </div>
          <div className="min-w-0 flex-1">
            <GlobalSearch />
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => navigate('/invoices/new')}
              className="hidden h-10 items-center gap-1.5 rounded-lg bg-brand-700 px-3 text-sm font-medium text-white hover:bg-brand-800 sm:inline-flex lg:hidden"
            >
              <Plus size={16} aria-hidden />
              فاکتور
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={settings.theme === 'dark' ? 'حالت روشن' : 'حالت تاریک'}
              title={settings.theme === 'dark' ? 'حالت روشن' : 'حالت تاریک'}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {settings.theme === 'dark' ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
            </button>
          </div>
        </header>

        {!online && (
          <div className="flex items-center justify-center gap-2 bg-amber-50 px-4 py-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200 no-print" role="status">
            <WifiOff size={14} aria-hidden />
            اتصال اینترنت قطع است. برنامه به‌صورت محلی کار می‌کند و اطلاعات روی همین دستگاه ذخیره می‌شود.
          </div>
        )}
        {updateReady && (
          <div className="flex items-center justify-center gap-3 bg-brand-700 px-4 py-2 text-xs text-white no-print" role="status">
            <RefreshCw size={14} aria-hidden />
            نسخه جدید برنامه آماده است.
            <button type="button" className="rounded-md bg-white/20 px-2 py-1 font-medium hover:bg-white/30" onClick={() => window.__f2UpdateSW?.(true)}>
              بروزرسانی
            </button>
          </div>
        )}
        {offlineReady && (
          <div className="bg-emerald-50 px-4 py-2 text-center text-xs text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200 no-print" role="status">
            برنامه برای استفاده آفلاین آماده شد.
          </div>
        )}

        <main className="mx-auto w-full max-w-[1600px] px-3 py-5 sm:px-5 lg:px-6">
          <Outlet />
        </main>
      </div>
      <Toaster />
    </div>
  );
}
