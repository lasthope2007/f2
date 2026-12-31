import { describe, expect, it } from 'vitest';
import {
  calcInvoiceTotals,
  calcLine,
  calcPaid,
  calcRemaining,
  effectiveStatus,
  revenueSign,
  validateJournal
} from './calc';
import type { Invoice } from './models';

const item = (qty: number, unitPrice: number, discountPercent = 0) => ({
  id: 'x',
  productId: null,
  description: 'test',
  qty,
  unitPrice,
  discountPercent
});

const baseInvoice = (over: Partial<Invoice> = {}): Invoice => ({
  id: 1,
  number: 'F-0001',
  type: 'sales',
  contactId: 1,
  date: '2026-01-01',
  dueDate: '2026-01-10',
  status: 'issued',
  items: [item(2, 1000)],
  discountAmount: 0,
  taxEnabled: false,
  taxRate: 10,
  shipping: 0,
  notes: '',
  terms: '',
  payments: [],
  archived: false,
  createdAt: '',
  updatedAt: '',
  ...over
});

describe('calcLine', () => {
  it('multiplies quantity by unit price', () => {
    expect(calcLine(item(3, 250))).toEqual({ gross: 750, discount: 0, total: 750 });
  });
  it('applies percentage discount', () => {
    const l = calcLine(item(2, 1000, 10));
    expect(l.gross).toBe(2000);
    expect(l.discount).toBe(200);
    expect(l.total).toBe(1800);
  });
  it('handles fractional quantities and rounding', () => {
    expect(calcLine(item(1.5, 333.32)).total).toBe(499.98);
    expect(calcLine(item(1.5, 333.33)).total).toBe(500);
  });
  it('clamps percentage to 0..100', () => {
    expect(calcLine(item(1, 100, 150)).total).toBe(0);
    expect(calcLine(item(1, 100, -5)).total).toBe(100);
  });
});

describe('calcInvoiceTotals', () => {
  it('computes totals without tax', () => {
    const t = calcInvoiceTotals({ items: [item(2, 1000), item(1, 500, 20)], discountAmount: 100, taxEnabled: false, taxRate: 10, shipping: 50 });
    // subtotal = 2000 + 400 = 2400, fixed discount 100 => net 2300, total 2350
    expect(t.subtotal).toBe(2400);
    expect(t.lineDiscounts).toBe(100);
    expect(t.discount).toBe(100);
    expect(t.net).toBe(2300);
    expect(t.tax).toBe(0);
    expect(t.total).toBe(2350);
    expect(t.taxExempt).toBe(true);
  });
  it('computes tax on amount after discount and adds shipping after tax', () => {
    const t = calcInvoiceTotals({ items: [item(1, 1000)], discountAmount: 100, taxEnabled: true, taxRate: 10, shipping: 50 });
    // net 900, tax 90, total 1040
    expect(t.net).toBe(900);
    expect(t.tax).toBe(90);
    expect(t.total).toBe(1040);
  });
  it('never lets fixed discount exceed subtotal', () => {
    const t = calcInvoiceTotals({ items: [item(1, 100)], discountAmount: 500, taxEnabled: true, taxRate: 10, shipping: 0 });
    expect(t.discount).toBe(100);
    expect(t.net).toBe(0);
    expect(t.total).toBe(0);
  });
  it('treats empty items as zero', () => {
    const t = calcInvoiceTotals({ items: [], discountAmount: 0, taxEnabled: true, taxRate: 10, shipping: 0 });
    expect(t.total).toBe(0);
  });
});

describe('payments and remaining balance', () => {
  it('sums partial payments and computes remaining', () => {
    const inv = baseInvoice({
      items: [item(1, 1000)],
      taxEnabled: true,
      taxRate: 10,
      payments: [
        { id: 'p1', date: '2026-01-02', amount: 400, accountId: 1, method: 'نقدی', note: '' },
        { id: 'p2', date: '2026-01-03', amount: 300, accountId: 1, method: 'کارت', note: '' }
      ]
    });
    expect(calcPaid(inv)).toBe(700);
    expect(calcRemaining(inv)).toBe(400);
  });
});

describe('effectiveStatus', () => {
  const today = '2026-01-15';
  it('keeps draft and cancelled', () => {
    expect(effectiveStatus(baseInvoice({ status: 'draft' }), today)).toBe('draft');
    expect(effectiveStatus(baseInvoice({ status: 'cancelled' }), today)).toBe('cancelled');
  });
  it('marks paid when fully settled', () => {
    const inv = baseInvoice({ payments: [{ id: 'p', date: '2026-01-02', amount: 2000, accountId: 1, method: 'نقدی', note: '' }] });
    expect(effectiveStatus(inv, today)).toBe('paid');
  });
  it('marks overdue when due date passed with remaining balance', () => {
    expect(effectiveStatus(baseInvoice({ dueDate: '2026-01-10' }), today)).toBe('overdue');
  });
  it('marks partially paid', () => {
    const inv = baseInvoice({ dueDate: '2026-02-10', payments: [{ id: 'p', date: '2026-01-02', amount: 500, accountId: 1, method: 'نقدی', note: '' }] });
    expect(effectiveStatus(inv, today)).toBe('partially_paid');
  });
  it('marks issued when not due and unpaid', () => {
    expect(effectiveStatus(baseInvoice({ dueDate: '2026-02-10' }), today)).toBe('issued');
  });
  it('does not apply payment status to proforma', () => {
    expect(effectiveStatus(baseInvoice({ type: 'proforma', dueDate: '2026-01-01' }), today)).toBe('issued');
  });
});

describe('revenueSign', () => {
  it('sale positive, returns negative, purchase zero', () => {
    expect(revenueSign('sales')).toBe(1);
    expect(revenueSign('service')).toBe(1);
    expect(revenueSign('return_sales')).toBe(-1);
    expect(revenueSign('credit_note')).toBe(-1);
    expect(revenueSign('purchase')).toBe(0);
  });
});

describe('validateJournal', () => {
  it('accepts a balanced entry', () => {
    const res = validateJournal([
      { account: '1101', debit: 1000, credit: 0 },
      { account: '4001', debit: 0, credit: 1000 }
    ]);
    expect(res.ok).toBe(true);
    expect(res.totalDebit).toBe(1000);
    expect(res.totalCredit).toBe(1000);
  });
  it('rejects an unbalanced entry', () => {
    const res = validateJournal([
      { account: '1101', debit: 1000, credit: 0 },
      { account: '4001', debit: 0, credit: 900 }
    ]);
    expect(res.ok).toBe(false);
    expect(res.errors.join(' ')).toContain('برابر نیست');
  });
  it('rejects negative, zero, dual-sided lines and single-line entries', () => {
    expect(validateJournal([{ account: '1101', debit: -5, credit: 0 }]).ok).toBe(false);
    expect(validateJournal([{ account: '1101', debit: 5, credit: 5 }, { account: '4001', debit: 0, credit: 0 }]).ok).toBe(false);
    expect(validateJournal([{ account: '1101', debit: 5, credit: 0 }, { account: '4001', debit: 0, credit: 5 }]).ok).toBe(true);
    expect(validateJournal([{ account: '', debit: 5, credit: 0 }, { account: '4001', debit: 0, credit: 5 }]).ok).toBe(false);
  });
});
