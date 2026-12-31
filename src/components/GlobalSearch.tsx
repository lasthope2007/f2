import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Users, Truck, Package, FileText, ArrowLeftRight, X } from 'lucide-react';
import { useData } from '../hooks/useData';
import { repo } from '../data';
import { normalizeFa, formatDate } from '../lib/format';
import { INVOICE_TYPE_LABELS } from '../lib/models';
import { useFormat } from '../hooks/useFormat';

interface Result {
  group: string;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  to: string;
}

export function GlobalSearch() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { date, money } = useFormat();

  const { data: snapshot } = useData(
    async () => {
      const [contacts, products, invoices, transactions] = await Promise.all([
        repo.listContacts(),
        repo.listProducts(),
        repo.listInvoices(),
        repo.listTransactions()
      ]);
      return { contacts, products, invoices, transactions };
    },
    []
  );

  const results = useMemo<Result[]>(() => {
    const q = normalizeFa(query);
    if (q.length < 2 || !snapshot) return [];
    const out: Result[] = [];
    const has = (s: string | undefined | null) => normalizeFa(s ?? '').includes(q);

    for (const c of snapshot.contacts) {
      if (has(c.name) || has(c.code) || has(c.phone)) {
        out.push({
          group: c.type === 'customer' ? 'مشتریان' : 'تأمین‌کنندگان',
          icon: c.type === 'customer' ? <Users size={16} /> : <Truck size={16} />,
          title: c.name,
          subtitle: `${c.code}${c.phone ? ` — ${c.phone}` : ''}`,
          to: `/${c.type === 'customer' ? 'customers' : 'suppliers'}/${c.id}`
        });
      }
    }
    for (const p of snapshot.products) {
      if (has(p.name) || has(p.code) || has(p.barcode)) {
        out.push({
          group: 'کالا و خدمات',
          icon: <Package size={16} />,
          title: p.name,
          subtitle: `${p.code}${p.barcode ? ` — بارکد ${p.barcode}` : ''}`,
          to: `/products?search=${encodeURIComponent(p.name)}`
        });
      }
    }
    for (const inv of snapshot.invoices) {
      if (has(inv.number) || has(inv.notes) || inv.items.some((it) => has(it.description))) {
        out.push({
          group: 'فاکتورها',
          icon: <FileText size={16} />,
          title: `${INVOICE_TYPE_LABELS[inv.type]} ${inv.number}`,
          subtitle: date(inv.date),
          to: `/invoices/${inv.id}`
        });
      }
    }
    for (const t of snapshot.transactions) {
      if (has(t.description)) {
        out.push({
          group: 'تراکنش‌ها',
          icon: <ArrowLeftRight size={16} />,
          title: t.description || (t.kind === 'income' ? 'درآمد' : t.kind === 'expense' ? 'هزینه' : 'انتقال'),
          subtitle: `${date(t.date)} — ${money(t.amount)}`,
          to: `/transactions?search=${encodeURIComponent(t.description)}`
        });
      }
    }
    return out.slice(0, 12);
  }, [query, snapshot, date, money]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const el = boxRef.current?.querySelector('input');
        el?.focus();
        setOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const grouped = useMemo(() => {
    const map = new Map<string, Result[]>();
    for (const r of results) {
      if (!map.has(r.group)) map.set(r.group, []);
      map.get(r.group)!.push(r);
    }
    return [...map.entries()];
  }, [results]);

  const go = (to: string) => {
    setOpen(false);
    setQuery('');
    navigate(to);
  };

  return (
    <div ref={boxRef} className="relative w-full max-w-md">
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="جستجوی مشتری، کالا، فاکتور…"
          aria-label="جستجوی سراسری"
          className="input-base h-10 pr-9 pl-12"
        />
        <kbd className="pointer-events-none absolute left-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-400 dark:border-slate-700 dark:bg-slate-800 lg:block">
          Ctrl K
        </kbd>
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="پاک کردن جستجو"
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 lg:hidden"
          >
            <X size={16} />
          </button>
        )}
      </div>
      {open && query.trim().length >= 2 && (
        <div className="absolute right-0 left-0 top-12 z-50 max-h-[70vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          {results.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-slate-500">نتیجه‌ای یافت نشد.</p>
          ) : (
            grouped.map(([group, items]) => (
              <div key={group} className="mb-1 last:mb-0">
                <div className="px-2 py-1.5 text-xs font-medium text-slate-400">{group}</div>
                {items.map((r, i) => (
                  <button
                    key={`${r.to}-${i}`}
                    type="button"
                    onClick={() => go(r.to)}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-right hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300">{r.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">{r.title}</span>
                      <span className="block truncate text-xs text-slate-500">{r.subtitle}</span>
                    </span>
                  </button>
                ))}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function formatSearchHint(n: number): string {
  return formatDate(new Date(n).toISOString().slice(0, 10));
}
