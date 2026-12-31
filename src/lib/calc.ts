import { round2 } from './format';
import type { Invoice, InvoiceItem, InvoiceType } from './models';

export interface LineCalc {
  gross: number;
  discount: number;
  total: number;
}

/** Quantity × unit price, then percentage discount. */
export function calcLine(item: Pick<InvoiceItem, 'qty' | 'unitPrice' | 'discountPercent'>): LineCalc {
  const qty = Number(item.qty) || 0;
  const price = Number(item.unitPrice) || 0;
  const pct = Math.min(100, Math.max(0, Number(item.discountPercent) || 0));
  const gross = round2(qty * price);
  const discount = round2((gross * pct) / 100);
  return { gross, discount, total: round2(gross - discount) };
}

export interface InvoiceTotals {
  subtotal: number;
  discount: number;
  net: number;
  tax: number;
  shipping: number;
  total: number;
  taxExempt: boolean;
  lineDiscounts: number;
}

export type TaxInputs = Pick<Invoice, 'items' | 'discountAmount' | 'taxEnabled' | 'taxRate' | 'shipping'>;

/**
 * Invoice totals.
 * subtotal = Σ line totals (after line discounts)
 * net = subtotal − invoice-level fixed discount
 * tax = taxEnabled ? net × taxRate% : 0
 * total = net + tax + shipping
 */
export function calcInvoiceTotals(inv: TaxInputs): InvoiceTotals {
  let subtotal = 0;
  let lineDiscounts = 0;
  for (const item of inv.items ?? []) {
    const l = calcLine(item);
    subtotal = round2(subtotal + l.total);
    lineDiscounts = round2(lineDiscounts + l.discount);
  }
  const fixed = Math.max(0, Number(inv.discountAmount) || 0);
  const discount = round2(Math.min(fixed, subtotal));
  const net = round2(subtotal - discount);
  const taxExempt = !inv.taxEnabled;
  const rate = Math.max(0, Number(inv.taxRate) || 0);
  const tax = taxExempt ? 0 : round2((net * rate) / 100);
  const shipping = round2(Math.max(0, Number(inv.shipping) || 0));
  const total = round2(net + tax + shipping);
  return { subtotal, discount, net, tax, shipping, total, taxExempt, lineDiscounts };
}

export function calcPaid(inv: Pick<Invoice, 'payments'>): number {
  return round2((inv.payments ?? []).reduce((s, p) => s + (Number(p.amount) || 0), 0));
}

export function calcRemaining(inv: Pick<Invoice, 'items' | 'discountAmount' | 'taxEnabled' | 'taxRate' | 'shipping' | 'payments'>): number {
  return round2(calcInvoiceTotals(inv).total - calcPaid(inv));
}

/** Whether an invoice type receives payments and affects receivables/payables. */
export function isSettlementType(type: InvoiceType): boolean {
  return type === 'sales' || type === 'service' || type === 'purchase';
}

export function isIssuedStatus(status: string): boolean {
  return status !== 'draft' && status !== 'cancelled';
}

/** Effective display status for an issued invoice. */
export function effectiveStatus(inv: Pick<Invoice, 'status' | 'items' | 'discountAmount' | 'taxEnabled' | 'taxRate' | 'shipping' | 'payments' | 'dueDate' | 'type'>, today: string): Invoice['status'] {
  if (inv.status === 'draft' || inv.status === 'cancelled') return inv.status;
  if (!isSettlementType(inv.type)) return 'issued';
  const remaining = calcRemaining(inv);
  if (remaining <= 0.005) return 'paid';
  if (inv.dueDate && inv.dueDate < today) return 'overdue';
  const paid = calcPaid(inv);
  if (paid > 0.005) return 'partially_paid';
  return 'issued';
}

/** Sales amount that counts toward revenue, with returns subtracted. */
export function revenueSign(type: InvoiceType): number {
  if (type === 'sales' || type === 'service') return 1;
  if (type === 'return_sales' || type === 'credit_note') return -1;
  return 0;
}

/** Purchase amount sign, with purchase returns subtracted. */
export function purchaseSign(type: InvoiceType): number {
  if (type === 'purchase') return 1;
  if (type === 'return_purchase') return -1;
  return 0;
}

export interface JournalLineInput {
  account: string;
  debit: number;
  credit: number;
  description?: string;
}

export interface JournalCheck {
  ok: boolean;
  errors: string[];
  totalDebit: number;
  totalCredit: number;
}

/** A journal entry must have balanced, non-negative lines with at least one debit and one credit. */
export function validateJournal(lines: JournalLineInput[]): JournalCheck {
  const errors: string[] = [];
  let totalDebit = 0;
  let totalCredit = 0;
  if (!lines || lines.length < 2) errors.push('سند حسابداری باید حداقل دو ردیف داشته باشد.');
  for (const [i, line] of (lines ?? []).entries()) {
    const d = Number(line.debit) || 0;
    const c = Number(line.credit) || 0;
    if (d < 0 || c < 0) errors.push(`ردیف ${i + 1}: مبلغ بدهکار یا بستانکار نمی‌تواند منفی باشد.`);
    if (d > 0 && c > 0) errors.push(`ردیف ${i + 1}: یک ردیف نمی‌تواند هم‌زمان بدهکار و بستانکار باشد.`);
    if (d === 0 && c === 0) errors.push(`ردیف ${i + 1}: مبلغ ردیف صفر است.`);
    if (!line.account) errors.push(`ردیف ${i + 1}: حساب انتخاب نشده است.`);
    totalDebit += d;
    totalCredit += c;
  }
  totalDebit = round2(totalDebit);
  totalCredit = round2(totalCredit);
  if (Math.abs(totalDebit - totalCredit) > 0.005) {
    errors.push('جمع بدهکار با جمع بستانکار برابر نیست.');
  }
  return { ok: errors.length === 0, errors, totalDebit, totalCredit };
}

/** COGS for a list of invoice items using each product's purchase price. */
export function calcCostOfGoods(items: Pick<InvoiceItem, 'productId' | 'qty'>[], costByProduct: Map<number, number>): number {
  let cost = 0;
  for (const it of items) {
    if (it.productId == null) continue;
    const c = costByProduct.get(it.productId);
    if (c == null) continue;
    cost = round2(cost + (Number(it.qty) || 0) * c);
  }
  return cost;
}

/** Profit of an invoice: net revenue minus cost of goods. */
export function calcInvoiceProfit(net: number, cost: number): number {
  return round2(net - cost);
}
