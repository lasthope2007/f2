import { useMemo, useState } from 'react';
import { FileDown, Printer, BarChart3, FilterX } from 'lucide-react';
import { repo } from '../data';
import { loadDataset } from '../data/dataset';
import { useData } from '../hooks/useData';
import { useFormat } from '../hooks/useFormat';
import { Button, Card, CardTitle, DateInput, EmptyState, Field, PageHeader, Select, Spinner } from '../components/ui';
import {
  cashFlow,
  contactBalances,
  filterInvoices,
  invoiceReportRows,
  inventoryReport,
  ledgerForAccount,
  ledgerOpeningBalance,
  profitAndLoss,
  receivablesReport,
  taxSummary,
  trialBalance,
  txReportRows,
  yearStartISO
} from '../lib/reports';
import { calcInvoiceTotals, isIssuedStatus } from '../lib/calc';
import { INVOICE_TYPE_LABELS, type InvoiceType, type Product, type Settings } from '../lib/models';
import { isoToJalali, jalaliMonthName, round2, todayISO } from '../lib/format';
import { exportCsv, exportXlsx } from '../lib/exports';

type ReportKey =
  | 'profit_loss' | 'sales' | 'purchase' | 'income' | 'expense' | 'cashflow'
  | 'inventory' | 'customer_balance' | 'supplier_balance' | 'receivables' | 'payables'
  | 'trial_balance' | 'ledger' | 'tax' | 'period_daily' | 'period_monthly' | 'period_yearly';

const REPORT_LABELS: Record<ReportKey, string> = {
  profit_loss: 'صورت سود و زیان',
  sales: 'گزارش فروش',
  purchase: 'گزارش خرید',
  income: 'گزارش درآمدها',
  expense: 'گزارش هزینه‌ها',
  cashflow: 'جریان نقدی (وصول و پرداخت)',
  inventory: 'گزارش موجودی و ارزش انبار',
  customer_balance: 'مانده حساب مشتریان',
  supplier_balance: 'مانده حساب تأمین‌کنندگان',
  receivables: 'گزارش مطالبات (دریافتنی‌ها)',
  payables: 'گزارش بدهی‌ها (پرداختنی‌ها)',
  trial_balance: 'تراز آزمایشی',
  ledger: 'دفتر کل حساب',
  tax: 'خلاصه مالیات',
  period_daily: 'خلاصه روزانه',
  period_monthly: 'خلاصه ماهانه',
  period_yearly: 'خلاصه سالانه'
};

interface ColumnDef {
  key: string;
  label: string;
  align?: 'right' | 'left';
  money?: boolean;
}

interface ReportResult {
  title: string;
  summary?: { label: string; value: string; negative?: boolean }[];
  columns: ColumnDef[];
  rows: { display: Record<string, string>; raw: Record<string, string | number> }[];
  notes?: string[];
}

function fmt(n: number, s: Settings) {
  const m = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(round2(n));
  return s.numberFormat === 'en' ? m : m.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

export default function Reports() {
  const today = todayISO();
  const { money, date, settings, digits } = useFormat();
  const [type, setType] = useState<ReportKey>('profit_loss');
  const [from, setFrom] = useState<string | null>(yearStartISO(today));
  const [to, setTo] = useState<string | null>(today);
  const [contactId, setContactId] = useState('');
  const [productId, setProductId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [invoiceType, setInvoiceType] = useState('');
  const [ledgerCode, setLedgerCode] = useState('1001');

  const { data, loading } = useData(async () => {
    const [dataset, productCategories, checks] = await Promise.all([loadDataset(), repo.listProductCategories(), repo.listChecks()]);
    return { dataset, productCategories, checks };
  }, []);

  const result = useMemo<ReportResult | null>(() => {
    if (!data) return null;
    const { dataset, productCategories } = data;
    const f = {
      from: from ?? undefined,
      to: to ?? undefined,
      contactId: contactId ? Number(contactId) : null,
      productId: productId ? Number(productId) : null,
      categoryId: categoryId ? Number(categoryId) : null,
      paymentMethod: paymentMethod || undefined,
      type: (invoiceType || '') as InvoiceType | ''
    };
    const fromS = from ?? '0000-01-01';
    const toS = to ?? '9999-12-31';
    const row = (display: Record<string, string>, raw: Record<string, string | number>) => ({ display, raw });
    const contactName = new Map(dataset.contacts.map((c) => [c.id, c.name] as const));

    if (type === 'profit_loss') {
      const pl = profitAndLoss(dataset, fromS, toS);
      const rows: ReportResult['rows'] = [];
      const push = (label: string, amount: number, rawLabel = label) => rows.push(row({ item: label, amount: money(amount) }, { 'شرح': rawLabel, 'مبلغ': amount }));
      push('فروش و درآمد خدمات', pl.sales);
      push('برگشت از فروش و اعتبارنامه‌ها', -pl.salesReturns);
      push('فروش خالص', pl.netSales);
      push('بهای تمام‌شده کالای فروش‌رفته', -pl.cogs);
      push('سود ناخالص', pl.grossProfit);
      push('سایر درآمدها', pl.otherIncome);
      for (const e of pl.expenses) push(`هزینه: ${e.name}`, -e.amount, `هزینه: ${e.name}`);
      push('جمع هزینه‌های عمومی', -pl.otherExpenses);
      push('سود خالص', pl.netProfit);
      return {
        title: 'صورت سود و زیان',
        summary: [
          { label: 'درآمد خالص', value: money(round2(pl.netSales + pl.otherIncome)) },
          { label: 'هزینه‌ها', value: money(round2(pl.cogs + pl.otherExpenses)) },
          { label: 'سود خالص', value: money(pl.netProfit), negative: pl.netProfit < 0 }
        ],
        columns: [
          { key: 'item', label: 'شرح' },
          { key: 'amount', label: 'مبلغ', align: 'left' }
        ],
        rows,
        notes: ['این گزارش بر پایه فاکتورهای صادرشده (به‌جز پیش‌نویس و لغوشده) و تراکنش‌های درآمد و هزینه محاسبه می‌شود. بهای تمام‌شده بر اساس قیمت خرید فعلی کالاها در انبار است.']
      };
    }

    if (type === 'sales' || type === 'purchase') {
      const types: InvoiceType[] = type === 'sales' ? ['sales', 'service', 'return_sales', 'credit_note'] : ['purchase', 'return_purchase'];
      const invs = filterInvoices(dataset, f, types);
      if (f.type) {
        // explicit type filter overrides the group default only if compatible
      }
      const rowsRaw = invoiceReportRows(invs, dataset.contacts, dataset.products);
      const neg = (inv: (typeof invs)[number]) => (type === 'sales' ? ['return_sales', 'credit_note'].includes(inv.type) : inv.type === 'return_purchase');
      const signMap = new Map(invs.map((i) => [i.id, neg(i) ? -1 : 1] as const));
      const columns: ColumnDef[] = [
        { key: 'number', label: 'شماره' },
        { key: 'type', label: 'نوع' },
        { key: 'date', label: 'تاریخ' },
        { key: 'contact', label: 'مخاطب' },
        { key: 'items', label: 'اقلام' },
        { key: 'net', label: 'مبلغ پس از تخفیف', align: 'left', money: true },
        { key: 'tax', label: 'مالیات', align: 'left', money: true },
        { key: 'total', label: 'جمع کل', align: 'left', money: true },
        { key: 'paid', label: 'پرداختی', align: 'left', money: true },
        { key: 'remaining', label: 'مانده', align: 'left', money: true }
      ];
      let totalNet = 0;
      let totalTax = 0;
      let totalSum = 0;
      let totalPaid = 0;
      const rows = rowsRaw.map((r) => {
        const sign = signMap.get(r.id) ?? 1;
        totalNet += sign * r.net;
        totalTax += sign * r.tax;
        totalSum += sign * r.total;
        totalPaid += sign * r.paid;
        return row(
          {
            number: r.number,
            type: INVOICE_TYPE_LABELS[r.type],
            date: date(r.date),
            contact: r.contact,
            items: r.items,
            net: money(r.net * sign),
            tax: money(r.tax * sign),
            total: money(r.total * sign),
            paid: money(r.paid * sign),
            remaining: money(r.remaining * sign)
          },
          {
            'شماره': r.number,
            'نوع': INVOICE_TYPE_LABELS[r.type],
            'تاریخ': date(r.date),
            'مخاطب': r.contact,
            'اقلام': r.items,
            'مبلغ پس از تخفیف': round2(r.net * sign),
            'مالیات': round2(r.tax * sign),
            'جمع کل': round2(r.total * sign),
            'پرداختی': round2(r.paid * sign),
            'مانده': round2(r.remaining * sign)
          }
        );
      });
      return {
        title: `${type === 'sales' ? 'گزارش فروش' : 'گزارش خرید'} (${digits(invs.length)} سند)`,
        summary: [
          { label: 'جمع مبلغ پس از تخفیف', value: money(round2(totalNet)) },
          { label: 'جمع مالیات', value: money(round2(totalTax)) },
          { label: 'جمع کل', value: money(round2(totalSum)) },
          { label: 'جمع پرداخت‌شده', value: money(round2(totalPaid)) }
        ],
        columns,
        rows
      };
    }

    if (type === 'income' || type === 'expense') {
      const txs = dataset.transactions.filter((t) => t.kind === type && (!from || t.date >= from) && (!to || t.date <= to) && (!f.contactId) && (!f.categoryId || t.categoryId === f.categoryId));
      const rowsRaw = txReportRows(txs, dataset.accounts, dataset.txCategories, type);
      const total = rowsRaw.reduce((s, r) => s + r.amount, 0);
      return {
        title: type === 'income' ? 'گزارش درآمدها' : 'گزارش هزینه‌ها',
        summary: [{ label: total >= 0 ? 'جمع کل' : 'جمع', value: money(round2(total)) }],
        columns: [
          { key: 'date', label: 'تاریخ' },
          { key: 'category', label: 'دسته‌بندی' },
          { key: 'account', label: 'حساب' },
          { key: 'description', label: 'شرح' },
          { key: 'amount', label: 'مبلغ', align: 'left', money: true }
        ],
        rows: rowsRaw.map((r) =>
          row(
            { date: date(r.date), category: r.category, account: r.account, description: r.description || '—', amount: money(r.amount) },
            { 'تاریخ': date(r.date), 'دسته‌بندی': r.category, 'حساب': r.account, 'شرح': r.description, 'مبلغ': r.amount }
          )
        )
      };
    }

    if (type === 'cashflow') {
      const cf = cashFlow(dataset, fromS, toS);
      const rows: ReportResult['rows'] = [];
      rows.push(row({ item: 'موجودی ابتدای دوره', amount: money(cf.opening) }, { 'شرح': 'موجودی ابتدای دوره', 'مبلغ': cf.opening }));
      rows.push(row({ item: 'جمع ورودی‌های نقدی', amount: money(cf.totalIn) }, { 'شرح': 'جمع ورودی‌های نقدی', 'مبلغ': cf.totalIn }));
      for (const i of cf.inflows) rows.push(row({ item: `   ${i.label}`, amount: money(i.amount) }, { 'شرح': `ورودی: ${i.label}`, 'مبلغ': i.amount }));
      rows.push(row({ item: 'جمع خروجی‌های نقدی', amount: money(-cf.totalOut) }, { 'شرح': 'جمع خروجی‌های نقدی', 'مبلغ': -cf.totalOut }));
      for (const o of cf.outflows) rows.push(row({ item: `   ${o.label}`, amount: money(-o.amount) }, { 'شرح': `خروجی: ${o.label}`, 'مبلغ': -o.amount }));
      rows.push(row({ item: 'موجودی پایان دوره', amount: money(cf.closing) }, { 'شرح': 'موجودی پایان دوره', 'مبلغ': cf.closing }));
      return {
        title: 'جریان نقدی (بر پایه حساب‌های پرداخت و دریافت)',
        summary: [
          { label: 'موجودی ابتدا', value: money(cf.opening) },
          { label: 'ورودی', value: money(cf.totalIn) },
          { label: 'خروجی', value: money(cf.totalOut) },
          { label: 'موجودی پایان', value: money(cf.closing), negative: cf.closing < 0 }
        ],
        columns: [
          { key: 'item', label: 'شرح' },
          { key: 'amount', label: 'مبلغ', align: 'left' }
        ],
        rows,
        notes: ['این گزارش، جریان نقدی عملیاتی از حساب‌های مالی (صندوق، بانک، تنخواه و حساب‌های دلخواه) است و با صورت جریان وجوه نقد رسمی حسابداری تفاوت دارد.']
      };
    }

    if (type === 'inventory') {
      const rowsRaw = inventoryReport(dataset.products, productCategories).filter((r) => (!f.productId || r.id === f.productId) && (!f.categoryId || dataset.products.find((p) => p.id === r.id)?.categoryId === f.categoryId));
      const total = rowsRaw.reduce((s, r) => s + r.value, 0);
      return {
        title: 'گزارش موجودی و ارزش انبار',
        summary: [
          { label: 'تعداد کالا', value: digits(rowsRaw.length) },
          { label: 'ارزش کل موجودی', value: money(round2(total)) }
        ],
        columns: [
          { key: 'name', label: 'کالا' },
          { key: 'code', label: 'کد' },
          { key: 'category', label: 'دسته‌بندی' },
          { key: 'stock', label: 'موجودی', align: 'left' },
          { key: 'avgCost', label: 'بهای میانگین', align: 'left', money: true },
          { key: 'value', label: 'ارزش موجودی', align: 'left', money: true },
          { key: 'status', label: 'وضعیت' }
        ],
        rows: rowsRaw.map((r) =>
          row(
            {
              name: r.name,
              code: r.code,
              category: r.category,
              stock: `${fmt(r.stock, settings)} ${r.unit}`,
              avgCost: money(r.avgCost),
              value: money(r.value),
              status: r.low ? 'کمبود موجودی' : 'کافی'
            },
            { 'کالا': r.name, 'کد': r.code, 'دسته‌بندی': r.category, 'واحد': r.unit, 'موجودی': r.stock, 'بهای میانگین': r.avgCost, 'ارزش موجودی': r.value }
          )
        )
      };
    }

    if (type === 'customer_balance' || type === 'supplier_balance') {
      const isCustomer = type === 'customer_balance';
      const contacts = dataset.contacts.filter((c) => c.type === (isCustomer ? 'customer' : 'supplier') && (!f.contactId || c.id === f.contactId));
      const rowsRaw = contactBalances(contacts, dataset.invoices);
      const totalBalance = rowsRaw.reduce((s, r) => s + r.balance, 0);
      return {
        title: isCustomer ? 'مانده حساب مشتریان' : 'مانده حساب تأمین‌کنندگان',
        summary: [
          { label: 'تعداد مخاطب', value: digits(rowsRaw.length) },
          { label: 'جمع مانده', value: money(round2(totalBalance)) }
        ],
        columns: [
          { key: 'name', label: 'نام' },
          { key: 'code', label: 'کد' },
          { key: 'opening', label: 'مانده افتتاحیه', align: 'left', money: true },
          { key: 'invoiced', label: isCustomer ? 'کل فروش' : 'کل خرید', align: 'left', money: true },
          { key: 'paid', label: 'پرداختی', align: 'left', money: true },
          { key: 'balance', label: 'مانده', align: 'left', money: true }
        ],
        rows: rowsRaw.map((r) =>
          row(
            {
              name: r.contact.name,
              code: r.contact.code || '—',
              opening: money(r.contact.openingBalance),
              invoiced: money(r.invoiced),
              paid: money(r.paid),
              balance: money(r.balance)
            },
            { 'نام': r.contact.name, 'کد': r.contact.code, 'تلفن': r.contact.phone, 'مانده افتتاحیه': r.contact.openingBalance, [isCustomer ? 'کل فروش' : 'کل خرید']: r.invoiced, 'پرداختی': r.paid, 'مانده': r.balance }
          )
        ),
        notes: ['مانده مثبت برای مشتری یعنی طلب شما از او و برای تأمین‌کننده یعنی بدهی شما به او.']
      };
    }

    if (type === 'receivables' || type === 'payables') {
      const isRec = type === 'receivables';
      const rowsRaw = receivablesReport(dataset, today).filter((r) => {
        const inv = dataset.invoices.find((i) => i.id === r.invoiceId);
        if (!inv) return false;
        if (isRec && inv.type === 'purchase') return false;
        if (!isRec && inv.type !== 'purchase') return false;
        if (f.from && inv.date < f.from) return false;
        if (f.to && inv.date > f.to) return false;
        if (f.contactId && inv.contactId !== f.contactId) return false;
        return true;
      });
      const total = rowsRaw.reduce((s, r) => s + r.remaining, 0);
      return {
        title: isRec ? 'گزارش مطالبات (دریافتنی‌ها)' : 'گزارش بدهی‌ها (پرداختنی‌ها)',
        summary: [
          { label: 'تعداد فاکتور باز', value: digits(rowsRaw.length) },
          { label: 'جمع مانده', value: money(round2(total)) },
          { label: 'سررسید گذشته', value: money(round2(rowsRaw.filter((r) => r.overdueDays > 0).reduce((s, r) => s + r.remaining, 0))), negative: true }
        ],
        columns: [
          { key: 'number', label: 'شماره فاکتور' },
          { key: 'contact', label: 'مخاطب' },
          { key: 'date', label: 'تاریخ' },
          { key: 'dueDate', label: 'سررسید' },
          { key: 'total', label: 'مبلغ کل', align: 'left', money: true },
          { key: 'paid', label: 'پرداختی', align: 'left', money: true },
          { key: 'remaining', label: 'مانده', align: 'left', money: true },
          { key: 'overdue', label: 'تأخیر (روز)', align: 'left' }
        ],
        rows: rowsRaw.map((r) =>
          row(
            {
              number: r.number,
              contact: r.contact,
              date: date(r.date),
              dueDate: r.dueDate ? date(r.dueDate) : '—',
              total: money(r.total),
              paid: money(r.paid),
              remaining: money(r.remaining),
              overdue: r.overdueDays > 0 ? fmt(r.overdueDays, settings) : '—'
            },
            { 'شماره فاکتور': r.number, 'مخاطب': r.contact, 'تاریخ': date(r.date), 'سررسید': r.dueDate ? date(r.dueDate) : '', 'مبلغ کل': r.total, 'پرداختی': r.paid, 'مانده': r.remaining, 'تأخیر (روز)': r.overdueDays }
          )
        )
      };
    }

    if (type === 'trial_balance') {
      const rowsRaw = trialBalance(dataset.journalEntries, dataset.ledgerAccounts, f.from, f.to);
      const td = rowsRaw.reduce((s, r) => s + r.debit, 0);
      const tc = rowsRaw.reduce((s, r) => s + r.credit, 0);
      return {
        title: 'تراز آزمایشی',
        summary: [
          { label: 'جمع گردش بدهکار', value: money(round2(td)) },
          { label: 'جمع گردش بستانکار', value: money(round2(tc)) },
          { label: 'وضعیت تراز', value: Math.abs(td - tc) < 0.01 ? 'تراز است' : 'عدم تراز' }
        ],
        columns: [
          { key: 'code', label: 'کد' },
          { key: 'name', label: 'نام حساب' },
          { key: 'debit', label: 'گردش بدهکار', align: 'left', money: true },
          { key: 'credit', label: 'گردش بستانکار', align: 'left', money: true },
          { key: 'balance', label: 'مانده', align: 'left' }
        ],
        rows: rowsRaw.map((r) =>
          row(
            { code: r.code, name: r.name, debit: r.debit ? money(r.debit) : '—', credit: r.credit ? money(r.credit) : '—', balance: `${money(Math.abs(r.balance))} ${r.balance > 0 ? 'بدهکار' : r.balance < 0 ? 'بستانکار' : ''}` },
            { 'کد': r.code, 'نام حساب': r.name, 'گردش بدهکار': r.debit, 'گردش بستانکار': r.credit, 'مانده': r.balance }
          )
        )
      };
    }

    if (type === 'ledger') {
      const rowsRaw = ledgerForAccount(dataset.journalEntries, ledgerCode, f.from, f.to);
      const opening = f.from ? ledgerOpeningBalance(dataset.journalEntries, ledgerCode, f.from) : 0;
      const acc = dataset.ledgerAccounts.find((a) => a.code === ledgerCode);
      return {
        title: `دفتر کل — ${acc ? `${acc.code} ${acc.name}` : ledgerCode}`,
        summary: [
          { label: 'مانده ابتدای دوره', value: money(opening) },
          { label: 'مانده انتهای دوره', value: money(rowsRaw.length ? rowsRaw[rowsRaw.length - 1].balance : opening), negative: (rowsRaw.length ? rowsRaw[rowsRaw.length - 1].balance : opening) < 0 }
        ],
        columns: [
          { key: 'number', label: 'شماره سند' },
          { key: 'date', label: 'تاریخ' },
          { key: 'description', label: 'شرح' },
          { key: 'debit', label: 'بدهکار', align: 'left', money: true },
          { key: 'credit', label: 'بستانکار', align: 'left', money: true },
          { key: 'balance', label: 'مانده', align: 'left', money: true }
        ],
        rows: rowsRaw.map((r) =>
          row(
            { number: digits(r.number), date: date(r.date), description: r.description, debit: r.debit ? money(r.debit) : '—', credit: r.credit ? money(r.credit) : '—', balance: money(r.balance) },
            { 'شماره سند': r.number, 'تاریخ': date(r.date), 'شرح': r.description, 'بدهکار': r.debit, 'بستانکار': r.credit, 'مانده': r.balance }
          )
        )
      };
    }

    if (type === 'tax') {
      const tx = taxSummary(dataset, fromS, toS);
      return {
        title: 'خلاصه مالیات',
        summary: [
          { label: 'مالیات فروش (خروجی)', value: money(tx.outputTax) },
          { label: 'مالیات خرید (ورودی)', value: money(tx.inputTax) },
          { label: tx.payable >= 0 ? 'مالیات قابل پرداخت' : 'مالیات قابل دریافت', value: money(Math.abs(tx.payable)), negative: tx.payable > 0 }
        ],
        columns: [
          { key: 'item', label: 'شرح' },
          { key: 'amount', label: 'مبلغ', align: 'left' }
        ],
        rows: [
          row({ item: 'مالیات فروش و خدمات (خروجی)', amount: money(tx.outputTax) }, { 'شرح': 'مالیات فروش (خروجی)', 'مبلغ': tx.outputTax }),
          row({ item: 'مالیات خرید (ورودی)', amount: money(tx.inputTax) }, { 'شرح': 'مالیات خرید (ورودی)', 'مبلغ': tx.inputTax }),
          row({ item: 'مانده مالیات', amount: money(tx.payable) }, { 'شرح': 'مانده مالیات', 'مبلغ': tx.payable })
        ],
        notes: ['نرخ مالیات در تنظیمات قابل تغییر است. این گزارش فقط جمع مالیات ثبت‌شده در فاکتورها را نشان می‌دهد و سند رسمی مالیاتی محسوب نمی‌شود.']
      };
    }

    // Period summaries
    const granularity = type === 'period_daily' ? 'day' : type === 'period_monthly' ? 'month' : 'year';
    const buckets = new Map<string, { label: string; sales: number; purchases: number; income: number; expense: number; salesAmount: number; purchaseAmount: number }>();
    const keyOf = (iso: string) => {
      const { jy, jm, jd } = isoToJalali(iso);
      if (granularity === 'day') return { key: iso, label: date(iso) };
      if (granularity === 'month') return { key: `${jy}-${String(jm).padStart(2, '0')}`, label: `${jalaliMonthName(jm)} ${digits(jy)}` };
      return { key: String(jy), label: `${digits(jy)}` };
    };
    const get = (iso: string) => {
      const k = keyOf(iso);
      if (!buckets.has(k.key)) buckets.set(k.key, { label: k.label, sales: 0, purchases: 0, income: 0, expense: 0, salesAmount: 0, purchaseAmount: 0 });
      return buckets.get(k.key)!;
    };
    for (const inv of dataset.invoices) {
      if (!isIssuedStatus(inv.status)) continue;
      if (f.from && inv.date < f.from) continue;
      if (f.to && inv.date > f.to) continue;
      const t = calcInvoiceTotals(inv);
      const b = get(inv.date);
      if (inv.type === 'sales' || inv.type === 'service') {
        b.sales += 1;
        b.salesAmount += t.total;
      } else if (inv.type === 'return_sales' || inv.type === 'credit_note') {
        b.sales -= 1;
        b.salesAmount -= t.total;
      } else if (inv.type === 'purchase') {
        b.purchases += 1;
        b.purchaseAmount += t.total;
      } else if (inv.type === 'return_purchase') {
        b.purchases -= 1;
        b.purchaseAmount -= t.total;
      }
    }
    for (const tx of dataset.transactions) {
      if (f.from && tx.date < f.from) continue;
      if (f.to && tx.date > f.to) continue;
      const b = get(tx.date);
      if (tx.kind === 'income') b.income += tx.amount;
      else if (tx.kind === 'expense') b.expense += tx.amount;
    }
    const sorted = [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    return {
      title: type === 'period_daily' ? 'خلاصه روزانه' : type === 'period_monthly' ? 'خلاصه ماهانه' : 'خلاصه سالانه',
      columns: [
        { key: 'label', label: 'دوره' },
        { key: 'countSales', label: 'تعداد فروش', align: 'left' },
        { key: 'salesAmount', label: 'مبلغ فروش', align: 'left', money: true },
        { key: 'purchaseAmount', label: 'مبلغ خرید', align: 'left', money: true },
        { key: 'income', label: 'سایر درآمد', align: 'left', money: true },
        { key: 'expense', label: 'هزینه', align: 'left', money: true },
        { key: 'net', label: 'خالص', align: 'left', money: true }
      ],
      rows: sorted.map(([, b]) =>
        row(
          {
            label: b.label,
            countSales: fmt(b.sales, settings),
            salesAmount: money(round2(b.salesAmount)),
            purchaseAmount: money(round2(b.purchaseAmount)),
            income: money(round2(b.income)),
            expense: money(round2(b.expense)),
            net: money(round2(b.salesAmount - b.purchaseAmount + b.income - b.expense))
          },
          {
            'دوره': b.label,
            'تعداد فروش': b.sales,
            'مبلغ فروش': round2(b.salesAmount),
            'مبلغ خرید': round2(b.purchaseAmount),
            'سایر درآمد': round2(b.income),
            'هزینه': round2(b.expense),
            'خالص': round2(b.salesAmount - b.purchaseAmount + b.income - b.expense)
          }
        )
      )
    };
  }, [data, type, from, to, contactId, productId, categoryId, paymentMethod, invoiceType, ledgerCode, today, money, date, settings, digits]);

  if (loading || !result || !data) return <Spinner label="در حال محاسبه گزارش…" />;

  const exportRows = result.rows.map((r) => r.raw).filter((r) => Object.keys(r).length > 0);

  const resetFilters = () => {
    setFrom(yearStartISO(today));
    setTo(today);
    setContactId('');
    setProductId('');
    setCategoryId('');
    setPaymentMethod('');
    setInvoiceType('');
  };

  return (
    <div>
      <PageHeader
        title="گزارش‌ها"
        subtitle="گزارش‌های مالی محاسبه‌شده از روی اسناد واقعی"
        actions={
          <>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer size={16} aria-hidden />
              چاپ / PDF
            </Button>
            <Button variant="outline" onClick={() => exportXlsx([{ name: result.title.slice(0, 30), rows: exportRows }], `report-${type}`)} disabled={!exportRows.length}>
              <FileDown size={16} aria-hidden />
              اکسل
            </Button>
            <Button variant="outline" onClick={() => exportCsv(exportRows, `report-${type}`)} disabled={!exportRows.length}>
              CSV
            </Button>
          </>
        }
      />

      <Card className="mb-4 p-4 no-print">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="نوع گزارش" className="sm:col-span-2">
            <Select value={type} onChange={(e) => setType(e.target.value as ReportKey)} aria-label="نوع گزارش">
              {(Object.keys(REPORT_LABELS) as ReportKey[]).map((k) => (
                <option key={k} value={k}>
                  {REPORT_LABELS[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="از تاریخ">
            <DateInput value={from} onChange={setFrom} />
          </Field>
          <Field label="تا تاریخ">
            <DateInput value={to} onChange={setTo} />
          </Field>
          {['sales', 'purchase', 'customer_balance', 'supplier_balance', 'receivables', 'payables'].includes(type) && (
            <Field label="مخاطب">
              <Select value={contactId} onChange={(e) => setContactId(e.target.value)}>
                <option value="">همه مخاطبان</option>
                {data.dataset.contacts.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {['sales', 'purchase', 'inventory'].includes(type) && (
            <Field label="کالا">
              <Select value={productId} onChange={(e) => setProductId(e.target.value)}>
                <option value="">همه کالاها</option>
                {data.dataset.products.map((p: Product) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {['sales', 'purchase', 'inventory', 'income', 'expense'].includes(type) && (
            <Field label="دسته‌بندی">
              <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">همه دسته‌بندی‌ها</option>
                {(type === 'income' || type === 'expense'
                  ? data.dataset.txCategories.filter((c) => c.kind === type)
                  : data.productCategories
                ).map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {['sales', 'purchase'].includes(type) && (
            <Field label="روش پرداخت">
              <Select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                <option value="">همه روش‌ها</option>
                {settings.paymentMethods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {['sales', 'purchase'].includes(type) && (
            <Field label="نوع سند">
              <Select value={invoiceType} onChange={(e) => setInvoiceType(e.target.value)}>
                <option value="">همه انواع مرتبط</option>
                {Object.entries(INVOICE_TYPE_LABELS)
                  .filter(([k]) => (type === 'sales' ? ['sales', 'service', 'return_sales', 'credit_note'] : ['purchase', 'return_purchase']).includes(k))
                  .map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
              </Select>
            </Field>
          )}
          {type === 'ledger' && (
            <Field label="حساب دفتر کل">
              <Select value={ledgerCode} onChange={(e) => setLedgerCode(e.target.value)}>
                {data.dataset.ledgerAccounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
        <div className="mt-3 flex justify-end">
          <Button variant="ghost" size="sm" onClick={resetFilters}>
            <FilterX size={14} aria-hidden />
            بازنشانی فیلترها
          </Button>
        </div>
      </Card>

      <div className="print-area space-y-4 rounded-xl bg-white p-1 dark:bg-transparent print:bg-white print:p-0">
        <div className="hidden print:mb-4 print:block">
          <h1 className="text-lg font-bold">{result.title}</h1>
          <p className="text-xs text-slate-500">
            {data.dataset.settings.businessName} — از {date(from ?? undefined)} تا {date(to ?? undefined)}
          </p>
        </div>

        {result.summary && result.summary.length > 0 && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {result.summary.map((s, i) => (
              <Card key={i} className="p-4">
                <p className="text-xs text-slate-500">{s.label}</p>
                <p className={`num mt-1.5 text-base font-bold sm:text-lg ${s.negative ? 'text-rose-600' : 'text-slate-900 dark:text-white'}`}>{s.value}</p>
              </Card>
            ))}
          </div>
        )}

        {result.rows.length === 0 ? (
          <Card>
            <EmptyState title="داده‌ای برای این گزارش وجود ندارد" description="بازه تاریخ یا فیلترها را تغییر دهید." icon={<BarChart3 size={22} />} />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <CardTitle title={result.title} />
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-right text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                    {result.columns.map((c) => (
                      <th key={c.key} className={`whitespace-nowrap px-3 py-2.5 font-medium ${c.align === 'left' ? 'text-left' : ''}`}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((r, i) => (
                    <tr key={i} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
                      {result.columns.map((c) => (
                        <td key={c.key} className={`whitespace-nowrap px-3 py-2.5 text-slate-700 dark:text-slate-200 ${c.money ? 'num' : ''} ${c.align === 'left' ? 'text-left' : ''} ${c.key === 'items' || c.key === 'description' ? 'max-w-[220px] truncate' : ''}`}>
                          {r.display[c.key] ?? '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Mobile cards */}
            <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
              {result.rows.map((r, i) => (
                <div key={i} className="space-y-1.5 px-3 py-3">
                  {result.columns.map((c) => (
                    <div key={c.key} className="flex items-start justify-between gap-3 text-sm">
                      <span className="shrink-0 text-xs text-slate-500">{c.label}</span>
                      <span className={`text-left text-slate-800 dark:text-slate-100 ${c.money ? 'num' : ''}`}>{r.display[c.key] ?? '—'}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </Card>
        )}

        {result.notes?.map((n, i) => (
          <p key={i} className="text-xs leading-6 text-slate-500 dark:text-slate-400">
            {n}
          </p>
        ))}
      </div>
    </div>
  );
}
