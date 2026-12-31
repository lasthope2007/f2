import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDB, type F2Database } from '../lib/db';
import { Repository, validateBackup } from './repository';
import { accountBalance, contactBalance, dashboardSummary, profitAndLoss, trialBalance, monthlySales, topProducts } from '../lib/reports';
import { calcInvoiceTotals, calcPaid, calcRemaining, validateJournal } from '../lib/calc';
import type { Invoice } from '../lib/models';
import { getDB } from '../lib/db';
import { loadDataset } from './dataset';

let db: F2Database;
let repo: Repository;
let dbSeq = 0;

async function freshRepo() {
  db = createTestDB(`f2-test-${++dbSeq}-${Date.now()}`);
  repo = new Repository(db);
  await repo.init();
  return repo;
}

beforeEach(async () => {
  await freshRepo();
});

async function seedCustomerSupplierProduct() {
  const customerId = await repo.saveContact({
    type: 'customer', name: 'مشتری آزمایشی', code: '', phone: '09120000000', email: '', address: 'تهران', description: '', openingBalance: 0
  });
  const supplierId = await repo.saveContact({
    type: 'supplier', name: 'تأمین‌کننده آزمایشی', code: '', phone: '', email: '', address: '', description: '', openingBalance: 0
  });
  const productId = await repo.saveProduct({
    name: 'کالای آزمایشی', code: '', barcode: '', unit: 'عدد', categoryId: null,
    purchasePrice: 600, salePrice: 1000, wholesalePrice: 900, minStock: 5, stock: 10, trackStock: true
  });
  return { customerId, supplierId, productId };
}

function saleInput(over: Partial<Invoice> = {}): Omit<Invoice, 'id' | 'createdAt' | 'updatedAt' | 'payments' | 'status' | 'archived'> {
  return {
    number: 'F-0001',
    type: 'sales',
    contactId: 1,
    date: '2026-01-05',
    dueDate: '2026-01-15',
    items: [{ id: 'i1', productId: 1, description: 'کالای آزمایشی', qty: 3, unitPrice: 1000, discountPercent: 10 }],
    discountAmount: 100,
    taxEnabled: true,
    taxRate: 10,
    shipping: 50,
    notes: '',
    terms: '',
    ...over
  };
}

describe('repository: invoice lifecycle and accounting', () => {
  it('creates, issues a sales invoice and updates stock and journal', async () => {
    const { customerId, productId } = await seedCustomerSupplierProduct();
    const id = await repo.createInvoice(saleInput({ contactId: customerId, items: [{ id: 'i1', productId, description: 'کالای آزمایشی', qty: 3, unitPrice: 1000, discountPercent: 10 }] }));
    const draft = (await repo.getInvoice(id))!;
    expect(draft.status).toBe('draft');
    expect((await repo.getProduct(productId))!.stock).toBe(10);

    await repo.issueInvoice(id);
    const inv = (await repo.getInvoice(id))!;
    expect(inv.status).toBe('issued');
    // stock 10 - 3 = 7
    expect((await repo.getProduct(productId))!.stock).toBe(7);
    // totals: line 2700, fixed discount 100 => net 2600, tax 260, total 2910
    const totals = calcInvoiceTotals(inv);
    expect(totals.total).toBe(2910);
    expect(calcRemaining(inv)).toBe(2910);

    const entries = await db.journalEntries.toArray();
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) expect(validateJournal(e.lines).ok).toBe(true);
    const trial = trialBalance(entries, await repo.listLedgerAccounts());
    const td = trial.reduce((s, r) => s + r.debit, 0);
    const tc = trial.reduce((s, r) => s + r.credit, 0);
    expect(Math.round(td * 100) / 100).toBe(Math.round(tc * 100) / 100);
    // COGS = 3 * 600 = 1800 recorded
    expect(trial.find((r) => r.code === '5001')?.debit).toBe(1800);
    expect(trial.find((r) => r.code === '1101')?.debit).toBe(2910);
  });

  it('rejects duplicate invoice numbers and edits to issued invoices', async () => {
    const { customerId } = await seedCustomerSupplierProduct();
    await repo.createInvoice(saleInput({ contactId: customerId }));
    await expect(repo.createInvoice(saleInput({ contactId: customerId }))).rejects.toThrow('قبلاً استفاده شده');
    const id2 = await repo.createInvoice(saleInput({ contactId: customerId, number: 'F-0002' }));
    await repo.issueInvoice(id2);
    await expect(repo.updateInvoice(id2, { notes: 'تغییر' })).rejects.toThrow('فقط پیش‌نویس');
  });

  it('prevents negative stock unless allowed', async () => {
    const { customerId, productId } = await seedCustomerSupplierProduct();
    const id = await repo.createInvoice(saleInput({ contactId: customerId, items: [{ id: 'i1', productId, description: 'کالای آزمایشی', qty: 11, unitPrice: 1000, discountPercent: 0 }] }));
    await expect(repo.issueInvoice(id)).rejects.toThrow('کافی نیست');
    expect((await repo.getInvoice(id))!.status).toBe('draft');
    expect((await repo.getProduct(productId))!.stock).toBe(10);

    await repo.saveSettings({ allowNegativeStock: true });
    await repo.issueInvoice(id);
    expect((await repo.getProduct(productId))!.stock).toBe(-1);
  });

  it('records partial payments, updates balances and blocks overpayment and cancellation', async () => {
    const { customerId, productId } = await seedCustomerSupplierProduct();
    const id = await repo.createInvoice(saleInput({ contactId: customerId, contactId2: undefined } as never));
    void productId;
    await repo.issueInvoice(id);
    const inv = (await repo.getInvoice(id))!;
    const total = calcInvoiceTotals(inv).total;
    const accounts = await repo.listAccounts();
    const cash = accounts.find((a) => a.type === 'cash')!;

    await expect(repo.addPayment(id, { date: '2026-01-06', amount: total + 10, accountId: cash.id!, method: 'نقدی', note: '' })).rejects.toThrow('بیشتر');
    await repo.addPayment(id, { date: '2026-01-06', amount: 1000, accountId: cash.id!, method: 'نقدی', note: '' });
    let after = (await repo.getInvoice(id))!;
    expect(after.status).toBe('partially_paid');
    expect(calcPaid(after)).toBe(1000);
    expect(calcRemaining(after)).toBe(total - 1000);

    await expect(repo.cancelInvoice(id)).rejects.toThrow('پرداخت');
    await repo.addPayment(id, { date: '2026-01-07', amount: total - 1000, accountId: cash.id!, method: 'کارت بانکی', note: '' });
    after = (await repo.getInvoice(id))!;
    expect(after.status).toBe('paid');
    expect(calcRemaining(after)).toBe(0);

    const txs = await repo.listTransactions();
    const contact = (await repo.getContact(customerId))!;
    expect(contactBalance(contact, [after])).toBe(0);
    expect(accountBalance(cash, txs, [after])).toBe(total);
  });

  it('cancels an issued invoice with reversal entry and stock restoration', async () => {
    const { customerId, productId } = await seedCustomerSupplierProduct();
    const id = await repo.createInvoice(saleInput({ contactId: customerId, items: [{ id: 'i1', productId, description: 'کالای آزمایشی', qty: 2, unitPrice: 1000, discountPercent: 0 }] }));
    await repo.issueInvoice(id);
    expect((await repo.getProduct(productId))!.stock).toBe(8);
    await repo.cancelInvoice(id);
    const inv = (await repo.getInvoice(id))!;
    expect(inv.status).toBe('cancelled');
    expect((await repo.getProduct(productId))!.stock).toBe(10);
    const entries = await db.journalEntries.toArray();
    // all original entries reversed
    expect(entries.filter((e) => e.refType === 'invoice').every((e) => e.reversedBy != null)).toBe(true);
    const trial = trialBalance(entries, await repo.listLedgerAccounts());
    const netAR = trial.find((r) => r.code === '1101')?.balance ?? 0;
    expect(netAR).toBe(0);
  });

  it('purchase invoice increases stock, updates average cost and payable', async () => {
    const { supplierId, productId } = await seedCustomerSupplierProduct();
    const id = await repo.createInvoice({
      number: 'P-0001', type: 'purchase', contactId: supplierId, date: '2026-01-08', dueDate: '2026-01-20',
      items: [{ id: 'i1', productId, description: 'خرید', qty: 10, unitPrice: 800, discountPercent: 0 }],
      discountAmount: 0, taxEnabled: false, taxRate: 10, shipping: 0, notes: '', terms: ''
    });
    await repo.issueInvoice(id);
    const p = (await repo.getProduct(productId))!;
    expect(p.stock).toBe(20);
    // average: (10*600 + 10*800)/20 = 700
    expect(p.purchasePrice).toBe(700);
    const supplier = (await repo.getContact(supplierId))!;
    const inv = (await repo.getInvoice(id))!;
    expect(contactBalance(supplier, [inv])).toBe(8000);
    const trial = trialBalance(await db.journalEntries.toArray(), await repo.listLedgerAccounts());
    expect(trial.find((r) => r.code === '2001')?.balance).toBe(-8000);
  });

  it('respects opening balances in journal', async () => {
    const customerId = await repo.saveContact({
      type: 'customer', name: 'بدهکار قبلی', code: '', phone: '', email: '', address: '', description: '', openingBalance: 5000
    });
    const c = (await repo.getContact(customerId))!;
    expect(contactBalance(c, [])).toBe(5000);
    const trial = trialBalance(await db.journalEntries.toArray(), await repo.listLedgerAccounts());
    expect(trial.find((r) => r.code === '1101')?.balance).toBe(5000);
    expect(trial.find((r) => r.code === '3001')?.balance).toBe(-5000);
  });

  it('posts transactions, transfers and reversals correctly', async () => {
    const accounts = await repo.listAccounts();
    const cash = accounts.find((a) => a.type === 'cash')!;
    const bank = accounts.find((a) => a.type === 'bank')!;
    await repo.saveAccount({ ...cash, openingBalance: 1000 });
    await repo.saveTransaction({ kind: 'income', accountId: cash.id!, toAccountId: null, categoryId: null, amount: 500, date: '2026-01-10', description: 'درآمد' });
    await repo.saveTransaction({ kind: 'expense', accountId: bank.id!, toAccountId: null, categoryId: null, amount: 200, date: '2026-01-11', description: 'هزینه' });
    const trId = await repo.saveTransaction({ kind: 'transfer', accountId: bank.id!, toAccountId: cash.id!, categoryId: null, amount: 300, date: '2026-01-12', description: 'انتقال' });
    const txs = await repo.listTransactions();
    expect(accountBalance((await repo.listAccounts()).find((a) => a.id === cash.id)!, txs, [])).toBe(1000 + 500 + 300);
    expect(accountBalance((await repo.listAccounts()).find((a) => a.id === bank.id)!, txs, [])).toBe(-200 - 300);
    // balanced
    const trial = trialBalance(await db.journalEntries.toArray(), await repo.listLedgerAccounts());
    const td = trial.reduce((s, r) => s + r.debit, 0);
    const tc = trial.reduce((s, r) => s + r.credit, 0);
    expect(Math.round(td * 100) / 100).toBe(Math.round(tc * 100) / 100);

    await repo.deleteTransaction(trId);
    const txs2 = await repo.listTransactions();
    expect(accountBalance((await repo.listAccounts()).find((a) => a.id === cash.id)!, txs2, [])).toBe(1500);
    const trial2 = trialBalance(await db.journalEntries.toArray(), await repo.listLedgerAccounts());
    const td2 = trial2.reduce((s, r) => s + r.debit, 0);
    const tc2 = trial2.reduce((s, r) => s + r.credit, 0);
    expect(Math.round(td2 * 100) / 100).toBe(Math.round(tc2 * 100) / 100);
  });

  it('check cashing creates journal entry and affects account balance', async () => {
    const accounts = await repo.listAccounts();
    const bank = accounts.find((a) => a.type === 'bank')!;
    const checkId = await repo.saveCheck({
      direction: 'received', number: '123456', bankName: 'ملت', amount: 2500, issueDate: '2026-01-01', dueDate: '2026-02-01', contactId: null, note: ''
    });
    await repo.changeCheckStatus(checkId, 'cashed', bank.id!, '2026-02-01');
    const chk = (await repo.listChecks()).find((c) => c.id === checkId)!;
    expect(chk.status).toBe('cashed');
    expect(chk.history.length).toBe(2);
    expect(accountBalance((await repo.listAccounts()).find((a) => a.id === bank.id)!, await repo.listTransactions(), [])).toBe(2500);
    await expect(repo.changeCheckStatus(checkId, 'returned', null)).rejects.toThrow();
  });

  it('manual journal entry requires balance and can be reversed', async () => {
    await expect(repo.addManualJournal({ date: '2026-01-01', description: 'ناتراز', lines: [{ account: '1001', debit: 100, credit: 0 }, { account: '4090', debit: 0, credit: 90 }] })).rejects.toThrow('برابر نیست');
    const id = await repo.addManualJournal({
      date: '2026-01-01', description: 'اصلاح دستی',
      lines: [{ account: '1001', debit: 100, credit: 0, description: 'x' }, { account: '3001', debit: 0, credit: 100, description: 'y' }]
    });
    await repo.reverseManualJournal(id);
    const entries = (await db.journalEntries.toArray()).filter((e) => e.refType === 'manual');
    expect(entries[0].reversedBy).not.toBeNull();
    const trial = trialBalance(await db.journalEntries.toArray(), await repo.listLedgerAccounts());
    expect(trial.find((r) => r.code === '1001')?.balance ?? 0).toBe(0);
  });

  it('backup export and restore round-trips and rejects invalid files', async () => {
    const { customerId } = await seedCustomerSupplierProduct();
    const id = await repo.createInvoice(saleInput({ contactId: customerId }));
    await repo.issueInvoice(id);
    const backup = await repo.exportBackup();
    const json = JSON.parse(JSON.stringify(backup));

    await repo.resetAllData();
    expect((await repo.listInvoices()).length).toBe(0);

    await repo.restoreBackup(json);
    const restored = await repo.listInvoices();
    expect(restored.length).toBe(1);
    expect(restored[0].number).toBe('F-0001');
    expect((await repo.listContacts()).length).toBe(2);
    const trial = trialBalance(await db.journalEntries.toArray(), await repo.listLedgerAccounts());
    expect(trial.length).toBeGreaterThan(0);

    expect(() => validateBackup({ app: 'other' })).toThrow();
    expect(() => validateBackup({ app: 'f2-accounting', version: 1, data: { settings: {} } })).toThrow();
    await expect(repo.restoreBackup({ app: 'f2-accounting', version: 1, data: {} })).rejects.toThrow();
  });
});

describe('reports', () => {
  it('computes dashboard, profit and loss, and sales series from real records', async () => {
    const { customerId, supplierId, productId } = await seedCustomerSupplierProduct();
    const saleId = await repo.createInvoice(saleInput({
      contactId: customerId, date: '2026-01-05',
      items: [{ id: 'i1', productId, description: 'کالای آزمایشی', qty: 3, unitPrice: 1000, discountPercent: 10 }]
    }));
    await repo.issueInvoice(saleId);
    const accounts = await repo.listAccounts();
    const cash = accounts.find((a) => a.type === 'cash')!;
    await repo.addPayment(saleId, { date: '2026-01-06', amount: 1000, accountId: cash.id!, method: 'نقدی', note: '' });
    await repo.saveTransaction({ kind: 'expense', accountId: cash.id!, toAccountId: null, categoryId: null, amount: 200, date: '2026-01-07', description: 'اجاره' });

    const purchaseId = await repo.createInvoice({
      number: 'P-0001', type: 'purchase', contactId: supplierId, date: '2026-01-08', dueDate: null,
      items: [{ id: 'i1', productId, description: 'خرید', qty: 5, unitPrice: 600, discountPercent: 0 }],
      discountAmount: 0, taxEnabled: false, taxRate: 10, shipping: 0, notes: '', terms: ''
    });
    await repo.issueInvoice(purchaseId);

    const data = {
      invoices: await repo.listInvoices(),
      transactions: await repo.listTransactions(),
      products: await repo.listProducts(),
      contacts: await repo.listContacts(),
      accounts: await repo.listAccounts(),
      journalEntries: await db.journalEntries.toArray(),
      ledgerAccounts: await repo.listLedgerAccounts(),
      txCategories: await repo.listTxCategories(),
      settings: await repo.getSettings()
    };

    const s = dashboardSummary(data, '2026-01-20');
    // revenue = 2600 + 50 shipping = 2650; cogs = 3*600 = 1800 (purchase updated avg: (7*600+5*600)/12=600)
    expect(s.totalSales).toBe(2650);
    expect(s.cogs).toBe(1800);
    expect(s.grossProfit).toBe(850);
    expect(s.otherExpenses).toBe(200);
    expect(s.netProfit).toBe(650);
    expect(s.receivables).toBeCloseTo(2910 - 1000, 2);
    expect(s.payables).toBe(3000);
    expect(s.cashBalance).toBeCloseTo(1000 - 200 + 0, 2);
    expect(s.unpaidInvoices).toBe(1);
    expect(s.inventoryValue).toBe((await repo.getProduct(productId))!.stock * (await repo.getProduct(productId))!.purchasePrice);

    const pl = profitAndLoss(data, '2026-01-01', '2026-01-31');
    expect(pl.netSales).toBe(2650);
    expect(pl.netProfit).toBe(650);
    expect(pl.outputTax).toBe(260);

    const series = monthlySales(data, 12, '2026-01-20');
    const last = series[series.length - 1];
    // 2026-01-20 is Dey 1404; invoice date 2026-01-05 is also Dey 1404
    expect(last.label).toBe('دی');
    expect(last.value).toBeGreaterThanOrEqual(2650);

    const top = topProducts(data, 5);
    expect(top.length).toBeGreaterThan(0);
    expect(top[0].label).toBe('کالای آزمایشی');
  });

  it('loads dataset from the singleton database used by the app', async () => {
    // ensure the app singleton can be initialised and read
    const appDb = getDB();
    await new Repository(appDb).init().catch(() => undefined);
    const ds = await loadDataset();
    expect(ds).toHaveProperty('invoices');
    expect(Array.isArray(ds.settings.paymentMethods)).toBe(true);
  });
});
