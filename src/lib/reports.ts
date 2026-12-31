import {
  calcInvoiceTotals,
  calcLine,
  calcPaid,
  effectiveStatus,
  isIssuedStatus
} from './calc';
import {
  addDays,
  isoToJalali,
  jalaliMonthName,
  jalaliToISO,
  round2,
  toISODate,
  fromISODate
} from './format';
import type {
  Contact,
  FinancialAccount,
  Invoice,
  InvoiceType,
  JournalEntry,
  LedgerAccount,
  Product,
  Settings,
  Transaction,
  TxCategory
} from './models';

export interface Dataset {
  invoices: Invoice[];
  transactions: Transaction[];
  products: Product[];
  contacts: Contact[];
  accounts: FinancialAccount[];
  journalEntries: JournalEntry[];
  ledgerAccounts: LedgerAccount[];
  txCategories: TxCategory[];
  settings: Settings;
}

export const REPORT_REVENUE_TYPES: InvoiceType[] = ['sales', 'service'];
export const REPORT_RETURN_TYPES: InvoiceType[] = ['return_sales', 'credit_note'];

export function activeInvoices(invoices: Invoice[]): Invoice[] {
  return invoices.filter((i) => isIssuedStatus(i.status));
}

export function invoiceRevenue(inv: Invoice): number {
  const t = calcInvoiceTotals(inv);
  return round2(t.net + t.shipping);
}

export function inRange(date: string, from?: string, to?: string): boolean {
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

export function costByProductMap(products: Product[]): Map<number, number> {
  const map = new Map<number, number>();
  for (const p of products) if (p.id != null) map.set(p.id, p.purchasePrice || 0);
  return map;
}

/** Cost of goods for one invoice using current product purchase cost. */
export function invoiceCogs(inv: Invoice, products: Product[]): number {
  const byId = new Map(products.map((p) => [p.id, p] as const));
  let cost = 0;
  for (const item of inv.items) {
    if (item.productId == null) continue;
    const p = byId.get(item.productId);
    if (!p || !p.trackStock) continue;
    cost += Math.abs(Number(item.qty) || 0) * (p.purchasePrice || 0);
  }
  return round2(cost);
}

// ================= Account balances =================

export function accountBalance(acc: FinancialAccount, txs: Transaction[], invoices: Invoice[]): number {
  let bal = acc.openingBalance || 0;
  for (const t of txs) {
    if (t.kind === 'income' && t.accountId === acc.id) bal += t.amount;
    else if (t.kind === 'expense' && t.accountId === acc.id) bal -= t.amount;
    else if (t.kind === 'transfer') {
      if (t.accountId === acc.id) bal -= t.amount;
      if (t.toAccountId === acc.id) bal += t.amount;
    }
  }
  for (const inv of invoices) {
    if (!isIssuedStatus(inv.status)) continue;
    for (const p of inv.payments || []) {
      if (p.accountId !== acc.id) continue;
      if (inv.type === 'sales' || inv.type === 'service') bal += p.amount;
      else if (inv.type === 'purchase') bal -= p.amount;
    }
  }
  return round2(bal);
}

export function totalAccountBalances(data: Pick<Dataset, 'accounts' | 'transactions' | 'invoices'>): { cash: number; bank: number; total: number; byAccount: Map<number, number> } {
  let cash = 0;
  let bank = 0;
  const byAccount = new Map<number, number>();
  for (const acc of data.accounts) {
    const bal = accountBalance(acc, data.transactions, data.invoices);
    if (acc.id != null) byAccount.set(acc.id, bal);
    if (acc.type === 'cash' || acc.type === 'petty') cash += bal;
    else bank += bal;
  }
  return { cash: round2(cash), bank: round2(bank), total: round2(cash + bank), byAccount };
}

// ================= Contact balance =================

/** Positive = customer owes us / we owe supplier. */
export function contactBalance(contact: Contact, invoices: Invoice[]): number {
  let bal = contact.openingBalance || 0;
  for (const inv of invoices) {
    if (inv.contactId !== contact.id || !isIssuedStatus(inv.status)) continue;
    const remaining = calcInvoiceTotals(inv).total - calcPaid(inv);
    if (contact.type === 'customer') {
      if (inv.type === 'sales' || inv.type === 'service') bal += remaining;
      else if (inv.type === 'return_sales' || inv.type === 'credit_note') bal -= remaining;
    } else {
      if (inv.type === 'purchase') bal += remaining;
      else if (inv.type === 'return_purchase') bal -= remaining;
    }
  }
  return round2(bal);
}

export function contactBalances(contacts: Contact[], invoices: Invoice[]): { contact: Contact; balance: number; invoiced: number; paid: number }[] {
  return contacts
    .map((contact) => {
      let invoiced = 0;
      let paid = 0;
      for (const inv of invoices) {
        if (inv.contactId !== contact.id || !isIssuedStatus(inv.status)) continue;
        if (contact.type === 'customer') {
          if (inv.type === 'sales' || inv.type === 'service') {
            const t = calcInvoiceTotals(inv).total;
            invoiced += t;
            paid += calcPaid(inv);
          } else if (inv.type === 'return_sales' || inv.type === 'credit_note') {
            invoiced -= calcInvoiceTotals(inv).total;
          }
        } else {
          if (inv.type === 'purchase') {
            const t = calcInvoiceTotals(inv).total;
            invoiced += t;
            paid += calcPaid(inv);
          } else if (inv.type === 'return_purchase') {
            invoiced -= calcInvoiceTotals(inv).total;
          }
        }
      }
      return { contact, balance: contactBalance(contact, invoices), invoiced: round2(invoiced), paid: round2(paid) };
    })
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
}

// ================= Dashboard =================

export interface DashboardSummary {
  totalSales: number;
  totalPurchases: number;
  totalIncome: number;
  totalExpenses: number;
  grossProfit: number;
  netProfit: number;
  cashBalance: number;
  bankBalance: number;
  receivables: number;
  payables: number;
  unpaidInvoices: number;
  paidInvoices: number;
  pendingInvoices: number;
  overdueInvoices: number;
  draftInvoices: number;
  inventoryValue: number;
  cogs: number;
  revenue: number;
  otherIncome: number;
  otherExpenses: number;
}

export function dashboardSummary(data: Dataset, today = toISODate(new Date())): DashboardSummary {
  const issued = activeInvoices(data.invoices);
  let revenue = 0;
  let purchaseNet = 0;
  let cogs = 0;
  let paidCount = 0;
  let unpaidCount = 0;
  let pending = 0;
  let overdue = 0;
  let draft = 0;

  for (const inv of data.invoices) {
    if (inv.status === 'draft') {
      draft++;
      continue;
    }
    if (inv.status === 'cancelled') continue;
    const eff = effectiveStatus(inv, today);
    const totals = calcInvoiceTotals(inv);
    if (inv.type === 'sales' || inv.type === 'service') {
      revenue += invoiceRevenue(inv);
      cogs += invoiceCogs(inv, data.products);
      if (totals.total > 0) {
        if (eff === 'paid') paidCount++;
        else {
          unpaidCount++;
          if (eff === 'overdue') overdue++;
          else pending++;
        }
      }
    } else if (inv.type === 'return_sales' || inv.type === 'credit_note') {
      revenue -= invoiceRevenue(inv);
      cogs -= invoiceCogs(inv, data.products);
    } else if (inv.type === 'purchase') {
      purchaseNet += totals.net;
    } else if (inv.type === 'return_purchase') {
      purchaseNet -= totals.net;
    }
  }
  revenue = round2(revenue);
  cogs = round2(cogs);
  purchaseNet = round2(purchaseNet);

  let otherIncome = 0;
  let otherExpenses = 0;
  for (const t of data.transactions) {
    if (t.kind === 'income') otherIncome += t.amount;
    else if (t.kind === 'expense') otherExpenses += t.amount;
  }
  otherIncome = round2(otherIncome);
  otherExpenses = round2(otherExpenses);

  const { cash, bank } = totalAccountBalances(data);

  let receivables = 0;
  let payables = 0;
  for (const c of data.contacts) {
    const bal = contactBalance(c, data.invoices);
    if (c.type === 'customer' && bal > 0) receivables += bal;
    if (c.type === 'supplier' && bal > 0) payables += bal;
  }

  let inventoryValue = 0;
  for (const p of data.products) {
    if (p.trackStock) inventoryValue += (p.stock || 0) * (p.purchasePrice || 0);
  }

  const totalIncome = round2(revenue + otherIncome);
  const totalExpenses = round2(cogs + otherExpenses);
  const grossProfit = round2(revenue - cogs);
  const netProfit = round2(totalIncome - totalExpenses);

  return {
    totalSales: revenue,
    totalPurchases: purchaseNet,
    totalIncome,
    totalExpenses,
    grossProfit,
    netProfit,
    cashBalance: cash,
    bankBalance: bank,
    receivables: round2(receivables),
    payables: round2(payables),
    unpaidInvoices: unpaidCount,
    paidInvoices: paidCount,
    pendingInvoices: pending,
    overdueInvoices: overdue,
    draftInvoices: draft,
    inventoryValue: round2(inventoryValue),
    cogs,
    revenue,
    otherIncome,
    otherExpenses
  };
}

// ================= Chart series =================

export interface SeriesPoint {
  label: string;
  value: number;
  income?: number;
  expense?: number;
  profit?: number;
  [key: string]: string | number | undefined;
}

export function dailySales(data: Dataset, days = 14, today = toISODate(new Date())): SeriesPoint[] {
  const issued = activeInvoices(data.invoices);
  const out: SeriesPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = addDays(today, -i);
    const { jy, jm, jd } = isoToJalali(day);
    let sum = 0;
    for (const inv of issued) {
      if (inv.date !== day) continue;
      if (inv.type === 'sales' || inv.type === 'service') sum += invoiceRevenue(inv);
      else if (inv.type === 'return_sales' || inv.type === 'credit_note') sum -= invoiceRevenue(inv);
    }
    out.push({ label: `${jd}/${jm}`, value: round2(sum) });
  }
  return out;
}

export function monthlySales(data: Dataset, months = 12, today = toISODate(new Date())): SeriesPoint[] {
  const issued = activeInvoices(data.invoices);
  const { jy, jm } = isoToJalali(today);
  const keys: { key: string; label: string }[] = [];
  let y = jy;
  let m = jm;
  for (let i = 0; i < months; i++) {
    keys.unshift({ key: `${y}-${m}`, label: jalaliMonthName(m) });
    m--;
    if (m === 0) {
      m = 12;
      y--;
    }
  }
  const sums = new Map<string, number>();
  for (const inv of issued) {
    const j = isoToJalali(inv.date);
    const key = `${j.jy}-${j.jm}`;
    let amount = 0;
    if (inv.type === 'sales' || inv.type === 'service') amount = invoiceRevenue(inv);
    else if (inv.type === 'return_sales' || inv.type === 'credit_note') amount = -invoiceRevenue(inv);
    else continue;
    sums.set(key, (sums.get(key) ?? 0) + amount);
  }
  return keys.map((k) => ({ label: k.label, value: round2(sums.get(k.key) ?? 0) }));
}

export function annualSales(data: Dataset): SeriesPoint[] {
  const issued = activeInvoices(data.invoices);
  const sums = new Map<number, number>();
  for (const inv of issued) {
    let amount = 0;
    if (inv.type === 'sales' || inv.type === 'service') amount = invoiceRevenue(inv);
    else if (inv.type === 'return_sales' || inv.type === 'credit_note') amount = -invoiceRevenue(inv);
    else continue;
    const { jy } = isoToJalali(inv.date);
    sums.set(jy, (sums.get(jy) ?? 0) + amount);
  }
  return [...sums.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([jy, value]) => ({ label: String(jy), value: round2(value) }));
}

/** Monthly income, expense and profit series for the last N Jalali months. */
export function monthlyFinancials(data: Dataset, months = 6, today = toISODate(new Date())): SeriesPoint[] {
  const issued = activeInvoices(data.invoices);
  const { jy, jm } = isoToJalali(today);
  const keys: { key: string; label: string }[] = [];
  let y = jy;
  let m = jm;
  for (let i = 0; i < months; i++) {
    keys.unshift({ key: `${y}-${m}`, label: `${jalaliMonthName(m)} ${y}` });
    m--;
    if (m === 0) {
      m = 12;
      y--;
    }
  }
  const buckets = new Map<string, { income: number; expense: number }>();
  for (const k of keys) buckets.set(k.key, { income: 0, expense: 0 });

  for (const inv of issued) {
    const j = isoToJalali(inv.date);
    const b = buckets.get(`${j.jy}-${j.jm}`);
    if (!b) continue;
    if (inv.type === 'sales' || inv.type === 'service') {
      b.income += invoiceRevenue(inv);
      b.expense += invoiceCogs(inv, data.products);
    } else if (inv.type === 'return_sales' || inv.type === 'credit_note') {
      b.income -= invoiceRevenue(inv);
      b.expense -= invoiceCogs(inv, data.products);
    }
  }
  for (const t of data.transactions) {
    const j = isoToJalali(t.date);
    const b = buckets.get(`${j.jy}-${j.jm}`);
    if (!b) continue;
    if (t.kind === 'income') b.income += t.amount;
    else if (t.kind === 'expense') b.expense += t.amount;
  }
  return keys.map((k) => {
    const b = buckets.get(k.key)!;
    return {
      label: k.label,
      value: round2(b.income - b.expense),
      income: round2(b.income),
      expense: round2(b.expense),
      profit: round2(b.income - b.expense)
    };
  });
}

export function paymentMethodBreakdown(data: Dataset): SeriesPoint[] {
  const sums = new Map<string, number>();
  for (const inv of activeInvoices(data.invoices)) {
    if (inv.type !== 'sales' && inv.type !== 'service') continue;
    for (const p of inv.payments || []) {
      const key = p.method || 'نامشخص';
      sums.set(key, (sums.get(key) ?? 0) + p.amount);
    }
  }
  return [...sums.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value: round2(value) }));
}

export function topProducts(data: Dataset, limit = 5, from?: string, to?: string): { label: string; qty: number; revenue: number }[] {
  const byId = new Map(data.products.map((p) => [p.id, p] as const));
  const sums = new Map<number, { qty: number; revenue: number }>();
  for (const inv of activeInvoices(data.invoices)) {
    if (!inRange(inv.date, from, to)) continue;
    const sign = inv.type === 'sales' || inv.type === 'service' ? 1 : inv.type === 'return_sales' ? -1 : 0;
    if (!sign) continue;
    for (const item of inv.items) {
      if (item.productId == null) continue;
      const cur = sums.get(item.productId) ?? { qty: 0, revenue: 0 };
      cur.qty += sign * (Number(item.qty) || 0);
      cur.revenue += sign * calcLine(item).total;
      sums.set(item.productId, cur);
    }
  }
  return [...sums.entries()]
    .map(([id, s]) => ({ label: byId.get(id)?.name ?? 'حذف‌شده', qty: round2(s.qty), revenue: round2(s.revenue) }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit);
}

// ================= Reports =================

export function profitAndLoss(data: Dataset, from: string, to: string) {
  const issued = activeInvoices(data.invoices).filter((i) => inRange(i.date, from, to));
  let sales = 0;
  let salesReturns = 0;
  let cogs = 0;
  let outputTax = 0;
  let inputTax = 0;
  for (const inv of issued) {
    const totals = calcInvoiceTotals(inv);
    if (inv.type === 'sales' || inv.type === 'service') {
      sales += invoiceRevenue(inv);
      cogs += invoiceCogs(inv, data.products);
      outputTax += totals.tax;
    } else if (inv.type === 'return_sales' || inv.type === 'credit_note') {
      salesReturns += invoiceRevenue(inv);
      cogs -= invoiceCogs(inv, data.products);
      outputTax -= totals.tax;
    } else if (inv.type === 'purchase') {
      inputTax += totals.tax;
    } else if (inv.type === 'return_purchase') {
      inputTax -= totals.tax;
    }
  }
  const txs = data.transactions.filter((t) => inRange(t.date, from, to));
  const otherIncome = round2(txs.filter((t) => t.kind === 'income').reduce((s, t) => s + t.amount, 0));
  const catNames = new Map(data.txCategories.map((c) => [c.id, c.name] as const));
  const expenseByCat = new Map<string, number>();
  for (const t of txs) {
    if (t.kind !== 'expense') continue;
    const name = catNames.get(t.categoryId ?? -1) ?? 'دسته‌بندی‌نشده';
    expenseByCat.set(name, round2((expenseByCat.get(name) ?? 0) + t.amount));
  }
  const otherExpenses = round2([...expenseByCat.values()].reduce((s, v) => s + v, 0));
  const netSales = round2(sales - salesReturns);
  const grossProfit = round2(netSales - cogs);
  const netProfit = round2(grossProfit + otherIncome - otherExpenses);
  return {
    sales: round2(sales),
    salesReturns: round2(salesReturns),
    netSales,
    cogs: round2(cogs),
    grossProfit,
    otherIncome,
    expenses: [...expenseByCat.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
    otherExpenses,
    netProfit,
    outputTax: round2(outputTax),
    inputTax: round2(inputTax)
  };
}

export interface ReportFilters {
  from?: string;
  to?: string;
  contactId?: number | null;
  productId?: number | null;
  categoryId?: number | null;
  paymentMethod?: string;
  type?: InvoiceType | '';
}

export function filterInvoices(data: Dataset, f: ReportFilters, types?: InvoiceType[]): Invoice[] {
  return activeInvoices(data.invoices).filter((inv) => {
    if (!inRange(inv.date, f.from, f.to)) return false;
    if (f.contactId != null && inv.contactId !== f.contactId) return false;
    if (types && !types.includes(inv.type)) return false;
    if (f.type && inv.type !== f.type) return false;
    if (f.productId != null && !inv.items.some((it) => it.productId === f.productId)) return false;
    if (f.paymentMethod && !(inv.payments ?? []).some((p) => p.method === f.paymentMethod)) return false;
    return true;
  });
}

export function invoiceReportRows(invoices: Invoice[], contacts: Contact[], products: Product[]) {
  const cMap = new Map(contacts.map((c) => [c.id, c.name] as const));
  const pMap = new Map(products.map((p) => [p.id, p] as const));
  return invoices.map((inv) => {
    const totals = calcInvoiceTotals(inv);
    return {
      id: inv.id,
      number: inv.number,
      type: inv.type,
      date: inv.date,
      contact: cMap.get(inv.contactId ?? -1) ?? '—',
      items: inv.items.map((it) => pMap.get(it.productId ?? -1)?.name ?? (it.description || '—')).join('، '),
      qty: round2(inv.items.reduce((s, it) => s + (Number(it.qty) || 0), 0)),
      subtotal: totals.subtotal,
      discount: round2(totals.discount + totals.lineDiscounts),
      net: totals.net,
      tax: totals.tax,
      shipping: totals.shipping,
      total: totals.total,
      paid: calcPaid(inv),
      remaining: round2(totals.total - calcPaid(inv)),
      cogs: invoiceCogs(inv, products),
      status: inv.status
    };
  });
}

export function txReportRows(txs: Transaction[], accounts: FinancialAccount[], cats: TxCategory[], kind?: 'income' | 'expense') {
  const aMap = new Map(accounts.map((a) => [a.id, a.name] as const));
  const cMap = new Map(cats.map((c) => [c.id, c.name] as const));
  return txs
    .filter((t) => (kind ? t.kind === kind : t.kind !== 'transfer'))
    .map((t) => ({
      id: t.id,
      date: t.date,
      kind: t.kind,
      category: cMap.get(t.categoryId ?? -1) ?? '—',
      account: aMap.get(t.accountId) ?? '—',
      toAccount: t.toAccountId != null ? aMap.get(t.toAccountId) ?? '—' : '',
      amount: t.amount,
      description: t.description
    }));
}

/** Cash flow based on operating cash accounts (cash, bank, petty, custom). */
export function cashFlow(data: Dataset, from: string, to: string) {
  const before = data.invoices.filter((i) => isIssuedStatus(i.status) && i.date < from);
  const beforeTxs = data.transactions.filter((t) => t.date < from);
  let opening = 0;
  for (const acc of data.accounts) opening += accountBalance(acc, beforeTxs, before);
  opening = round2(opening);

  const inflows: { label: string; amount: number }[] = [];
  const outflows: { label: string; amount: number }[] = [];

  let salesReceipts = 0;
  let supplierPayments = 0;
  for (const inv of activeInvoices(data.invoices)) {
    for (const p of inv.payments || []) {
      if (!inRange(p.date, from, to)) continue;
      if (inv.type === 'sales' || inv.type === 'service') salesReceipts += p.amount;
      else if (inv.type === 'purchase') supplierPayments += p.amount;
    }
  }
  let otherIncome = 0;
  let otherExpense = 0;
  for (const t of data.transactions) {
    if (!inRange(t.date, from, to)) continue;
    if (t.kind === 'income') otherIncome += t.amount;
    else if (t.kind === 'expense') otherExpense += t.amount;
  }
  inflows.push({ label: 'دریافت از فروش و خدمات', amount: round2(salesReceipts) });
  inflows.push({ label: 'سایر درآمدها', amount: round2(otherIncome) });
  outflows.push({ label: 'پرداخت به تأمین‌کنندگان', amount: round2(supplierPayments) });
  outflows.push({ label: 'هزینه‌های عمومی', amount: round2(otherExpense) });

  const totalIn = round2(inflows.reduce((s, r) => s + r.amount, 0));
  const totalOut = round2(outflows.reduce((s, r) => s + r.amount, 0));
  return { opening, inflows, outflows, totalIn, totalOut, closing: round2(opening + totalIn - totalOut) };
}

export function inventoryReport(products: Product[], categories: { id?: number; name: string }[]) {
  const cMap = new Map(categories.map((c) => [c.id, c.name] as const));
  return products.map((p) => {
    const value = round2((p.stock || 0) * (p.purchasePrice || 0));
    const saleValue = round2((p.stock || 0) * (p.salePrice || 0));
    return {
      id: p.id,
      name: p.name,
      code: p.code,
      category: cMap.get(p.categoryId ?? -1) ?? '—',
      unit: p.unit,
      stock: p.stock,
      minStock: p.minStock,
      avgCost: p.purchasePrice,
      value,
      saleValue,
      low: p.trackStock && p.stock <= p.minStock
    };
  });
}

export function receivablesReport(data: Dataset, today = toISODate(new Date())) {
  const rows: {
    invoiceId: number | undefined;
    number: string;
    contact: string;
    contactId: number | null;
    date: string;
    dueDate: string | null;
    total: number;
    paid: number;
    remaining: number;
    overdueDays: number;
    daysUntilDue: number | null;
  }[] = [];
  const cMap = new Map(data.contacts.map((c) => [c.id, c.name] as const));
  for (const inv of activeInvoices(data.invoices)) {
    if (!['sales', 'service', 'purchase'].includes(inv.type)) continue;
    const totals = calcInvoiceTotals(inv);
    const paid = calcPaid(inv);
    const remaining = round2(totals.total - paid);
    if (remaining <= 0.005) continue;
    const overdueDays = inv.dueDate && inv.dueDate < today ? Math.round((fromISODate(today).getTime() - fromISODate(inv.dueDate).getTime()) / 86400000) : 0;
    const daysUntilDue = inv.dueDate ? Math.round((fromISODate(inv.dueDate).getTime() - fromISODate(today).getTime()) / 86400000) : null;
    rows.push({
      invoiceId: inv.id,
      number: inv.number,
      contact: cMap.get(inv.contactId ?? -1) ?? '—',
      contactId: inv.contactId,
      date: inv.date,
      dueDate: inv.dueDate,
      total: totals.total,
      paid,
      remaining,
      overdueDays,
      daysUntilDue
    });
  }
  return rows.sort((a, b) => b.overdueDays - a.overdueDays || b.remaining - a.remaining);
}

export function taxSummary(data: Dataset, from: string, to: string) {
  let outputTax = 0;
  let inputTax = 0;
  for (const inv of activeInvoices(data.invoices)) {
    if (!inRange(inv.date, from, to)) continue;
    const tax = calcInvoiceTotals(inv).tax;
    if (inv.type === 'sales' || inv.type === 'service') outputTax += tax;
    else if (inv.type === 'return_sales' || inv.type === 'credit_note') outputTax -= tax;
    else if (inv.type === 'purchase') inputTax += tax;
    else if (inv.type === 'return_purchase') inputTax -= tax;
  }
  return { outputTax: round2(outputTax), inputTax: round2(inputTax), payable: round2(outputTax - inputTax) };
}

// ================= Accounting reports =================

export interface TrialBalanceRow {
  code: string;
  name: string;
  type: string;
  debit: number;
  credit: number;
  balance: number;
}

export function trialBalance(journalEntries: JournalEntry[], ledgerAccounts: LedgerAccount[], from?: string, to?: string): TrialBalanceRow[] {
  const meta = new Map(ledgerAccounts.map((a) => [a.code, a] as const));
  const sums = new Map<string, { debit: number; credit: number }>();
  for (const entry of journalEntries) {
    if (!inRange(entry.date, from, to)) continue;
    for (const line of entry.lines) {
      const cur = sums.get(line.account) ?? { debit: 0, credit: 0 };
      cur.debit += line.debit;
      cur.credit += line.credit;
      sums.set(line.account, cur);
    }
  }
  // include accounts that only appear in journals but not in ledger list
  const rows: TrialBalanceRow[] = [];
  for (const [code, s] of sums.entries()) {
    const acc = meta.get(code);
    const debit = round2(s.debit);
    const credit = round2(s.credit);
    rows.push({
      code,
      name: acc?.name ?? 'حساب نامشخص',
      type: acc?.type ?? 'asset',
      debit,
      credit,
      balance: round2(debit - credit)
    });
  }
  return rows.sort((a, b) => a.code.localeCompare(b.code));
}

export interface LedgerRow {
  entryId?: number;
  number: number;
  date: string;
  description: string;
  lineDescription: string;
  debit: number;
  credit: number;
  balance: number;
}

export function ledgerForAccount(journalEntries: JournalEntry[], code: string, from?: string, to?: string): LedgerRow[] {
  const rows: LedgerRow[] = [];
  let running = 0;
  const sorted = [...journalEntries].sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number);
  for (const entry of sorted) {
    for (const line of entry.lines) {
      if (line.account !== code) continue;
      running = round2(running + line.debit - line.credit);
      if (!inRange(entry.date, from, to)) continue;
      rows.push({
        entryId: entry.id,
        number: entry.number,
        date: entry.date,
        description: entry.description,
        lineDescription: line.description,
        debit: round2(line.debit),
        credit: round2(line.credit),
        balance: running
      });
    }
  }
  return rows;
}

/** Opening balance for an account in a period. */
export function ledgerOpeningBalance(journalEntries: JournalEntry[], code: string, from: string): number {
  let bal = 0;
  for (const entry of journalEntries) {
    if (entry.date >= from) continue;
    for (const line of entry.lines) {
      if (line.account === code) bal += line.debit - line.credit;
    }
  }
  return round2(bal);
}

// ================= Contact statement =================

export interface StatementRow {
  date: string;
  reference: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
}

/** Customer/supplier statement. Debit increases what the customer owes (or reduces what we owe). */
export function contactStatementRows(contact: Contact, invoices: Invoice[], from?: string, to?: string): StatementRow[] {
  type Ev = { date: string; order: number; reference: string; description: string; debit: number; credit: number };
  const events: Ev[] = [];
  if (contact.openingBalance) {
    const isDebit = contact.type === 'customer' ? contact.openingBalance > 0 : contact.openingBalance < 0;
    events.push({
      date: '0000-01-01',
      order: 0,
      reference: 'افتتاحیه',
      description: 'مانده افتتاحیه',
      debit: isDebit ? Math.abs(contact.openingBalance) : 0,
      credit: isDebit ? 0 : Math.abs(contact.openingBalance)
    });
  }
  const isSaleLike = (t: InvoiceType) => (contact.type === 'customer' ? t === 'sales' || t === 'service' : t === 'purchase');
  const isReturnLike = (t: InvoiceType) => (contact.type === 'customer' ? t === 'return_sales' || t === 'credit_note' : t === 'return_purchase');
  for (const inv of invoices) {
    if (inv.contactId !== contact.id || !isIssuedStatus(inv.status)) continue;
    const totals = calcInvoiceTotals(inv);
    const label = inv.type === 'sales' ? 'فاکتور فروش' : inv.type === 'service' ? 'فاکتور خدمات' : inv.type === 'purchase' ? 'فاکتور خرید' : inv.type === 'return_sales' ? 'برگشت از فروش' : inv.type === 'return_purchase' ? 'برگشت از خرید' : 'اعتبارنامه';
    if (isSaleLike(inv.type)) {
      events.push({ date: inv.date, order: 1, reference: inv.number, description: label, debit: totals.total, credit: 0 });
    } else if (isReturnLike(inv.type)) {
      events.push({ date: inv.date, order: 1, reference: inv.number, description: label, debit: 0, credit: totals.total });
    }
    for (const p of inv.payments || []) {
      events.push({
        date: p.date,
        order: 2,
        reference: inv.number,
        description: `پرداخت (${p.method || '—'})`,
        debit: isSaleLike(inv.type) ? 0 : p.amount,
        credit: isSaleLike(inv.type) ? p.amount : 0
      });
    }
  }
  events.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
  let balance = 0;
  const rows: StatementRow[] = [];
  for (const e of events) {
    balance = round2(balance + e.debit - e.credit);
    if (!inRange(e.date, from, to)) continue;
    rows.push({
      date: e.date === '0000-01-01' ? '' : e.date,
      reference: e.reference,
      description: e.description,
      debit: round2(e.debit),
      credit: round2(e.credit),
      balance
    });
  }
  return rows;
}

/** Upcoming obligations: unpaid invoice due dates and pending checks. */
export function upcomingPayments(data: Dataset, today = toISODate(new Date()), days = 30) {
  const horizon = addDays(today, days);
  const cMap = new Map(data.contacts.map((c) => [c.id, c.name] as const));
  const items: { date: string; title: string; amount: number; kind: 'invoice' | 'check'; direction: 'in' | 'out' }[] = [];
  for (const inv of activeInvoices(data.invoices)) {
    if (!['sales', 'service', 'purchase'].includes(inv.type) || !inv.dueDate) continue;
    const remaining = round2(calcInvoiceTotals(inv).total - calcPaid(inv));
    if (remaining <= 0.005) continue;
    if (inv.dueDate > horizon) continue;
    items.push({
      date: inv.dueDate,
      title: `${inv.type === 'purchase' ? 'پرداخت' : 'دریافت'} فاکتور ${inv.number} — ${cMap.get(inv.contactId ?? -1) ?? '—'}`,
      amount: remaining,
      kind: 'invoice',
      direction: inv.type === 'purchase' ? 'out' : 'in'
    });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

export function upcomingChecks(checks: { dueDate: string; status: string; direction: 'received' | 'issued'; number: string; amount: number; bankName: string }[], today = toISODate(new Date()), days = 30) {
  const horizon = addDays(today, days);
  return checks
    .filter((c) => c.status === 'pending' && c.dueDate <= horizon)
    .map((c) => ({ ...c, overdue: c.dueDate < today }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/** Low stock products. */
export function lowStockProducts(products: Product[]): Product[] {
  return products
    .filter((p) => p.trackStock && p.stock <= p.minStock)
    .sort((a, b) => a.stock - a.minStock - (b.stock - b.minStock));
}

/** Build month range helper for quick report ranges. */
export function jalaliMonthRange(iso: string): { from: string; to: string } {
  return { from: iso, to: iso };
}

export function yearStartISO(iso: string): string {
  const { jy } = isoToJalali(iso);
  return jalaliToISO(jy, 1, 1) ?? iso;
}
