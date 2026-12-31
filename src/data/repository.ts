import type { F2Database } from '../lib/db';
import { defaultSettings, seedDatabase } from '../lib/db';
import {
  calcInvoiceTotals,
  calcLine,
  calcPaid,
  effectiveStatus,
  isIssuedStatus,
  isSettlementType,
  validateJournal,
  type JournalLineInput
} from '../lib/calc';
import { todayISO, uid, addDays } from '../lib/format';
import type {
  Activity,
  Check,
  CheckStatus,
  Contact,
  FinancialAccount,
  Invoice,
  InvoiceItem,
  InvoiceStatus,
  InvoiceType,
  JournalEntry,
  LedgerAccount,
  Payment,
  Product,
  ProductCategory,
  Settings,
  StockMovement,
  Transaction,
  TxCategory
} from '../lib/models';
import { paymentSchema, checkSchema, journalSchema } from '../lib/validation';

export interface ImportSummary {
  added: number;
  updated: number;
  skipped: number;
  errors: string[];
}

export interface BackupFile {
  app: 'f2-accounting';
  version: 1;
  exportedAt: string;
  data: {
    settings: Settings;
    contacts: Contact[];
    productCategories: ProductCategory[];
    products: Product[];
    stockMovements: StockMovement[];
    invoices: Invoice[];
    accounts: FinancialAccount[];
    txCategories: TxCategory[];
    transactions: Transaction[];
    checks: Check[];
    ledgerAccounts: LedgerAccount[];
    journalEntries: JournalEntry[];
    activities: Activity[];
  };
}

const INVOICE_TABLES = [
  'invoices',
  'stockMovements',
  'journalEntries',
  'products',
  'settings',
  'activities'
] as const;

export class Repository {
  constructor(private db: F2Database) {}

  get database(): F2Database {
    return this.db;
  }

  async init(): Promise<void> {
    await seedDatabase(this.db);
  }

  private async log(action: string, entity: string, entityId: number | string | null, description: string) {
    await this.db.activities.add({
      date: new Date().toISOString(),
      action,
      entity,
      entityId,
      description
    });
    // keep the activity log bounded
    const count = await this.db.activities.count();
    if (count > 400) {
      const old = await this.db.activities.orderBy('id').limit(count - 300).toArray();
      await this.db.activities.bulkDelete(old.map((a) => a.id!).filter(Boolean));
    }
  }

  // ================= Settings =================

  async getSettings(): Promise<Settings> {
    const existing = await this.db.settings.get('app');
    if (existing) return existing;
    const fresh = defaultSettings();
    await this.db.settings.put(fresh);
    return fresh;
  }

  async saveSettings(patch: Partial<Settings>): Promise<Settings> {
    const current = await this.getSettings();
    const next: Settings = { ...current, ...patch, id: 'app', updatedAt: todayISO() };
    await this.db.settings.put(next);
    return next;
  }

  // ================= Journal =================

  private async postJournal(input: {
    date: string;
    description: string;
    refType: string;
    refId: number | string | null;
    lines: JournalLineInput[];
  }): Promise<JournalEntry | null> {
    const lines = input.lines
      .map((l) => ({
        account: l.account,
        debit: Math.round((Number(l.debit) || 0) * 100) / 100,
        credit: Math.round((Number(l.credit) || 0) * 100) / 100,
        description: l.description ?? ''
      }))
      .filter((l) => l.debit !== 0 || l.credit !== 0);
    if (lines.length === 0) return null;
    if (lines.length === 1) {
      throw new Error('سند حسابداری باید حداقل دو ردیف داشته باشد.');
    }
    const check = validateJournal(lines);
    if (!check.ok) throw new Error(check.errors.join(' '));
    const last = await this.db.journalEntries.orderBy('number').last();
    const number = (last?.number ?? 0) + 1;
    const entry: JournalEntry = {
      number,
      date: input.date,
      description: input.description,
      refType: input.refType,
      refId: input.refId,
      lines,
      reversedBy: null,
      createdAt: new Date().toISOString()
    };
    const id = await this.db.journalEntries.add(entry);
    return { ...entry, id };
  }

  /** Reverse every open journal entry attached to a document. */
  private async reverseJournals(refType: string, refId: number | string, date: string, reason: string): Promise<number> {
    const entries = await this.db.journalEntries.where({ refType, refId }).toArray();
    let count = 0;
    for (const entry of entries) {
      if (entry.reversedBy != null) continue;
      const rev = await this.postJournal({
        date,
        description: `برگشت سند ${entry.number}: ${reason}`,
        refType: `${refType}_reversal`,
        refId,
        lines: entry.lines.map((l) => ({
          account: l.account,
          debit: l.credit,
          credit: l.debit,
          description: `برگشت: ${entry.description}`
        }))
      });
      if (rev?.number != null) {
        await this.db.journalEntries.update(entry.id!, { reversedBy: rev.number });
        count++;
      }
    }
    return count;
  }

  async addManualJournal(input: { date: string; description: string; lines: JournalLineInput[] }): Promise<number> {
    try {
      journalSchema.parse({ date: input.date, description: input.description, lines: input.lines });
    } catch {
      throw new Error('اطلاعات سند معتبر نیست. تاریخ، شرح و ردیف‌ها را بررسی کنید.');
    }
    const check = validateJournal(input.lines);
    if (!check.ok) throw new Error(check.errors.join(' '));
    return this.db.transaction('rw', this.db.journalEntries, this.db.activities, async () => {
      const entry = await this.postJournal({ ...input, refType: 'manual', refId: null });
      if (!entry?.id) throw new Error('ثبت سند ناموفق بود.');
      await this.log('ایجاد', 'سند حسابداری', entry.id, `سند دستی شماره ${entry.number}`);
      return entry.id;
    });
  }

  async reverseManualJournal(entryId: number): Promise<void> {
    await this.db.transaction('rw', this.db.journalEntries, this.db.activities, async () => {
      const entry = await this.db.journalEntries.get(entryId);
      if (!entry) throw new Error('سند یافت نشد.');
      if (entry.reversedBy != null) throw new Error('این سند قبلاً برگشت خورده است.');
      const rev = await this.postJournal({
        date: todayISO(),
        description: `برگشت سند دستی ${entry.number}`,
        refType: 'manual_reversal',
        refId: entry.id!,
        lines: entry.lines.map((l) => ({ account: l.account, debit: l.credit, credit: l.debit, description: 'برگشت سند' }))
      });
      await this.db.journalEntries.update(entryId, { reversedBy: rev?.number ?? null });
      await this.log('برگشت', 'سند حسابداری', entryId, `برگشت سند شماره ${entry.number}`);
    });
  }

  // ================= Ledger accounts =================

  async listLedgerAccounts(): Promise<LedgerAccount[]> {
    const all = await this.db.ledgerAccounts.toArray();
    return all.sort((a, b) => a.code.localeCompare(b.code));
  }

  // ================= Contacts =================

  async listContacts(type?: 'customer' | 'supplier'): Promise<Contact[]> {
    const all = type ? await this.db.contacts.where('type').equals(type).toArray() : await this.db.contacts.toArray();
    return all.sort((a, b) => a.name.localeCompare(b.name, 'fa'));
  }

  async getContact(id: number): Promise<Contact | undefined> {
    return this.db.contacts.get(id);
  }

  async nextContactCode(type: 'customer' | 'supplier'): Promise<string> {
    const prefix = type === 'customer' ? 'C' : 'S';
    const all = await this.listContacts(type);
    let max = 0;
    for (const c of all) {
      const m = /^[A-Za-z]+-(\d+)$/.exec(c.code);
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `${prefix}-${String(max + 1).padStart(4, '0')}`;
  }

  private openingBalanceLines(type: 'customer' | 'supplier', amount: number): JournalLineInput[] {
    if (Math.abs(amount) < 0.005) return [];
    const abs = Math.abs(amount);
    if (type === 'customer') {
      // positive = customer owes us (debit receivable)
      return amount > 0
        ? [{ account: '1101', debit: abs, credit: 0, description: 'مانده افتتاحیه مشتری' }, { account: '3001', debit: 0, credit: abs, description: 'مانده افتتاحیه' }]
        : [{ account: '3001', debit: abs, credit: 0, description: 'مانده افتتاحیه' }, { account: '1101', debit: 0, credit: abs, description: 'مانده افتتاحیه مشتری' }];
    }
    // supplier: positive = we owe supplier (credit payable)
    return amount > 0
      ? [{ account: '3001', debit: abs, credit: 0, description: 'مانده افتتاحیه' }, { account: '2001', debit: 0, credit: abs, description: 'مانده افتتاحیه تأمین‌کننده' }]
      : [{ account: '2001', debit: abs, credit: 0, description: 'مانده افتتاحیه تأمین‌کننده' }, { account: '3001', debit: 0, credit: abs, description: 'مانده افتتاحیه' }];
  }

  async saveContact(input: Omit<Contact, 'id' | 'createdAt' | 'updatedAt'> & { id?: number }): Promise<number> {
    const now = todayISO();
    return this.db.transaction('rw', [this.db.contacts, this.db.journalEntries, this.db.activities], async () => {
      if (input.id) {
        const prev = await this.db.contacts.get(input.id);
        if (!prev) throw new Error('مخاطب یافت نشد.');
        const updated: Contact = { ...prev, ...input, id: input.id, updatedAt: now };
        await this.db.contacts.put(updated);
        const delta = (Number(input.openingBalance) || 0) - (prev.openingBalance || 0);
        if (Math.abs(delta) > 0.005) {
          await this.postJournal({
            date: now,
            description: `اصلاح مانده افتتاحیه ${updated.name}`,
            refType: 'contact_opening',
            refId: updated.id!,
            lines: this.openingBalanceLines(updated.type, delta)
          });
        }
        await this.log('ویرایش', 'مخاطب', updated.id!, `${updated.type === 'customer' ? 'مشتری' : 'تأمین‌کننده'}: ${updated.name}`);
        return updated.id!;
      }
      const newId = await this.db.contacts.add({ ...input, code: input.code || (await this.nextContactCode(input.type)), createdAt: now, updatedAt: now } as Contact);
      if (Math.abs(input.openingBalance) > 0.005) {
        await this.postJournal({
          date: now,
          description: `مانده افتتاحیه ${input.name}`,
          refType: 'contact_opening',
          refId: newId,
          lines: this.openingBalanceLines(input.type, input.openingBalance)
        });
      }
      await this.log('ایجاد', 'مخاطب', newId, `${input.type === 'customer' ? 'مشتری' : 'تأمین‌کننده'}: ${input.name}`);
      return newId;
    });
  }

  async deleteContact(id: number): Promise<void> {
    await this.db.transaction('rw', [this.db.contacts, this.db.invoices, this.db.checks, this.db.journalEntries, this.db.activities], async () => {
      const contact = await this.db.contacts.get(id);
      if (!contact) return;
      const invCount = await this.db.invoices.where('contactId').equals(id).count();
      const chkCount = await this.db.checks.where('contactId').equals(id).count();
      if (invCount > 0 || chkCount > 0) {
        throw new Error('این مخاطب فاکتور یا چک دارد و قابل حذف نیست.');
      }
      if (Math.abs(contact.openingBalance) > 0.005) {
        await this.postJournal({
          date: todayISO(),
          description: `حذف مانده افتتاحیه ${contact.name}`,
          refType: 'contact_opening_delete',
          refId: id,
          lines: this.openingBalanceLines(contact.type, -contact.openingBalance)
        });
      }
      await this.db.contacts.delete(id);
      await this.log('حذف', 'مخاطب', id, `حذف ${contact.name}`);
    });
  }

  // ================= Products =================

  async listProducts(): Promise<Product[]> {
    const all = await this.db.products.toArray();
    return all.sort((a, b) => a.name.localeCompare(b.name, 'fa'));
  }

  async getProduct(id: number): Promise<Product | undefined> {
    return this.db.products.get(id);
  }

  async listProductCategories(): Promise<ProductCategory[]> {
    return this.db.productCategories.toArray();
  }

  async saveProductCategory(input: { id?: number; name: string }): Promise<number> {
    const name = input.name.trim();
    if (!name) throw new Error('نام دسته‌بندی را وارد کنید.');
    const dup = (await this.db.productCategories.toArray()).find((c) => c.name === name && c.id !== input.id);
    if (dup) throw new Error('این دسته‌بندی قبلاً ثبت شده است.');
    if (input.id) {
      await this.db.productCategories.update(input.id, { name });
      return input.id;
    }
    return this.db.productCategories.add({ name } as ProductCategory);
  }

  async deleteProductCategory(id: number): Promise<void> {
    const used = await this.db.products.where('categoryId').equals(id).count();
    if (used > 0) throw new Error('این دسته‌بندی در کالاها استفاده شده و قابل حذف نیست.');
    await this.db.productCategories.delete(id);
  }

  async nextProductCode(): Promise<string> {
    const all = await this.db.products.toArray();
    let max = 0;
    for (const p of all) {
      const m = /^K-(\d+)$/.exec(p.code);
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `K-${String(max + 1).padStart(4, '0')}`;
  }

  async saveProduct(input: Omit<Product, 'id' | 'createdAt' | 'updatedAt'> & { id?: number }): Promise<number> {
    const now = todayISO();
    return this.db.transaction('rw', [this.db.products, this.db.stockMovements, this.db.journalEntries, this.db.activities], async () => {
      if (input.id) {
        const prev = await this.db.products.get(input.id);
        if (!prev) throw new Error('کالا یافت نشد.');
        const updated: Product = { ...prev, ...input, id: input.id, updatedAt: now };
        await this.db.products.put(updated);
        const delta = (Number(input.stock) || 0) - (prev.stock || 0);
        if (Math.abs(delta) > 0.0001) {
          // manual stock correction from product form
          if (delta < 0 && !(await this.getSettings()).allowNegativeStock && updated.stock < 0) {
            throw new Error('موجودی کالا نمی‌تواند منفی باشد.');
          }
          await this.db.stockMovements.add({
            productId: updated.id!,
            date: now,
            type: 'adjust',
            qtyChange: delta,
            unitCost: updated.purchasePrice,
            refType: 'manual',
            refId: null,
            note: 'اصلاح موجودی از فرم کالا',
            createdAt: now
          } as StockMovement);
        }
        await this.log('ویرایش', 'کالا', updated.id!, `ویرایش کالا: ${updated.name}`);
        return updated.id!;
      }
      const code = input.code || (await this.nextProductCode());
      const newId = await this.db.products.add({ ...input, code, createdAt: now, updatedAt: now } as Product);
      if (Math.abs(input.stock) > 0.0001) {
        await this.db.stockMovements.add({
          productId: newId,
          date: now,
          type: 'in',
          qtyChange: input.stock,
          unitCost: input.purchasePrice,
          refType: 'opening',
          refId: null,
          note: 'موجودی اولیه',
          createdAt: now
        } as StockMovement);
      }
      await this.log('ایجاد', 'کالا', newId, `کالای جدید: ${input.name}`);
      return newId;
    });
  }

  async deleteProduct(id: number): Promise<void> {
    await this.db.transaction('rw', [this.db.products, this.db.invoices, this.db.stockMovements, this.db.activities], async () => {
      const product = await this.db.products.get(id);
      if (!product) return;
      const invoices = await this.db.invoices.toArray();
      const used = invoices.some((inv) => inv.items.some((it) => it.productId === id));
      if (used) throw new Error('این کالا در فاکتورها استفاده شده و قابل حذف نیست. می‌توانید آن را غیرفعال یا موجودی آن را صفر کنید.');
      await this.db.stockMovements.where('productId').equals(id).delete();
      await this.db.products.delete(id);
      await this.log('حذف', 'کالا', id, `حذف کالا: ${product.name}`);
    });
  }

  /** Apply a stock change and record a movement. Returns the new stock. */
  async applyStockChange(input: {
    productId: number;
    qtyChange: number;
    unitCost: number;
    date: string;
    type: StockMovement['type'];
    refType: string;
    refId: number | string | null;
    note: string;
  }): Promise<number> {
    const product = await this.db.products.get(input.productId);
    if (!product) throw new Error('کالای انتخاب‌شده یافت نشد.');
    if (!product.trackStock) return product.stock;
    const newStock = Math.round(((product.stock || 0) + input.qtyChange) * 10000) / 10000;
    if (newStock < 0) {
      const settings = await this.getSettings();
      if (!settings.allowNegativeStock) {
        throw new Error(`موجودی کالای «${product.name}» کافی نیست. موجودی فعلی: ${product.stock}`);
      }
    }
    await this.db.products.update(product.id!, { stock: newStock, updatedAt: input.date });
    await this.db.stockMovements.add({
      productId: product.id!,
      date: input.date,
      type: input.type,
      qtyChange: input.qtyChange,
      unitCost: input.unitCost,
      refType: input.refType,
      refId: input.refId,
      note: input.note,
      createdAt: new Date().toISOString()
    } as StockMovement);
    return newStock;
  }

  async adjustStock(input: { productId: number; newStock: number; date: string; note: string }): Promise<void> {
    await this.db.transaction('rw', [this.db.products, this.db.stockMovements, this.db.activities, this.db.settings], async () => {
      const product = await this.db.products.get(input.productId);
      if (!product) throw new Error('کالا یافت نشد.');
      const delta = Math.round((input.newStock - product.stock) * 10000) / 10000;
      if (Math.abs(delta) < 0.00001) return;
      await this.applyStockChange({
        productId: input.productId,
        qtyChange: delta,
        unitCost: product.purchasePrice,
        date: input.date,
        type: 'adjust',
        refType: 'manual_adjust',
        refId: null,
        note: input.note || 'اصلاح شمارش موجودی'
      });
      await this.log('اصلاح', 'موجودی', input.productId, `اصلاح موجودی ${product.name} به ${input.newStock}`);
    });
  }

  async listStockMovements(productId?: number): Promise<StockMovement[]> {
    const rows = productId
      ? await this.db.stockMovements.where('productId').equals(productId).toArray()
      : await this.db.stockMovements.toArray();
    return rows.sort((a, b) => (b.id ?? 0) - (a.id ?? 0));
  }

  // ================= Invoices =================

  async listInvoices(): Promise<Invoice[]> {
    const all = await this.db.invoices.toArray();
    return all.sort((a, b) => (b.date.localeCompare(a.date) || (b.id ?? 0) - (a.id ?? 0)));
  }

  async getInvoice(id: number): Promise<Invoice | undefined> {
    return this.db.invoices.get(id);
  }

  async nextInvoiceNumber(type: InvoiceType, settings?: Settings): Promise<string> {
    const s = settings ?? (await this.getSettings());
    const prefix = s.invoicePrefixes[type] || 'INV';
    const start = (s.invoiceCounters?.[type] ?? 0) + 1;
    const existing = new Set((await this.db.invoices.toArray()).map((i) => i.number));
    let n = start;
    let candidate = '';
    do {
      candidate = `${prefix}-${String(n).padStart(4, '0')}`;
      n++;
    } while (existing.has(candidate));
    return candidate;
  }

  private async assertNumberUnique(number: string, exceptId?: number): Promise<void> {
    const dup = (await this.db.invoices.toArray()).find((i) => i.number === number && i.id !== exceptId);
    if (dup) throw new Error(`شماره فاکتور «${number}» قبلاً استفاده شده است.`);
  }

  private async bumpCounter(type: InvoiceType, number: string): Promise<void> {
    const s = await this.getSettings();
    const prefix = s.invoicePrefixes[type] || 'INV';
    const m = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)$`).exec(number);
    if (!m) return;
    const num = Number(m[1]);
    if (num > (s.invoiceCounters?.[type] ?? 0)) {
      await this.db.settings.put({ ...s, invoiceCounters: { ...s.invoiceCounters, [type]: num } });
    }
  }

  private async stockRowsForInvoice(inv: Invoice): Promise<{ item: InvoiceItem; product: Product; qty: number }[]> {
    const rows: { item: InvoiceItem; product: Product; qty: number }[] = [];
    for (const item of inv.items) {
      if (item.productId == null) continue;
      const product = await this.db.products.get(item.productId);
      if (!product || !product.trackStock) continue;
      rows.push({ item, product, qty: Math.abs(Number(item.qty) || 0) });
    }
    return rows;
  }

  /** Stock direction for a given invoice type (+ adds stock, − removes stock). */
  private stockSign(type: InvoiceType): number {
    if (type === 'sales' || type === 'service') return -1;
    if (type === 'return_sales') return 1;
    if (type === 'purchase') return 1;
    if (type === 'return_purchase') return -1;
    return 0;
  }

  private async applyInvoiceStock(inv: Invoice, sign: 1 | -1, refType: string, note: string): Promise<void> {
    const dir = this.stockSign(inv.type);
    if (dir === 0) return;
    const rows = await this.stockRowsForInvoice(inv);
    for (const { item, product, qty } of rows) {
      // average cost for inbound movements, current purchase price for outbound valuation
      const unitCost = product.purchasePrice;
      await this.applyStockChange({
        productId: product.id!,
        qtyChange: dir * sign * qty,
        unitCost,
        date: inv.date,
        type: dir * sign > 0 ? 'in' : 'out',
        refType,
        refId: inv.id!,
        note
      });
    }
    if (inv.type === 'purchase' && sign === 1) {
      await this.updateAverageCosts(inv);
    }
  }

  /** Recalculate weighted average purchase cost after a purchase invoice is issued. */
  private async updateAverageCosts(inv: Invoice): Promise<void> {
    for (const item of inv.items) {
      if (item.productId == null) continue;
      const product = await this.db.products.get(item.productId);
      if (!product || !product.trackStock) continue;
      const line = calcLine(item);
      const unitCost = item.qty > 0 ? line.total / item.qty : product.purchasePrice;
      if (unitCost <= 0) continue;
      const prevStock = product.stock - item.qty; // stock before this purchase
      const prevCost = product.purchasePrice || 0;
      let nextCost = unitCost;
      if (prevStock > 0) {
        nextCost = (prevStock * prevCost + item.qty * unitCost) / (prevStock + item.qty);
      }
      await this.db.products.update(product.id!, { purchasePrice: Math.round(nextCost * 100) / 100 });
    }
  }

  private async cogsForInvoice(inv: Invoice): Promise<number> {
    let cost = 0;
    for (const item of inv.items) {
      if (item.productId == null) continue;
      const product = await this.db.products.get(item.productId);
      if (!product || !product.trackStock) continue;
      cost += Math.abs(Number(item.qty) || 0) * (product.purchasePrice || 0);
    }
    return Math.round(cost * 100) / 100;
  }

  /** Build the journal lines for issuing an invoice. */
  private async invoiceJournalLines(inv: Invoice): Promise<JournalLineInput[]> {
    const totals = calcInvoiceTotals(inv);
    const lines: JournalLineInput[] = [];
    const revenue = totals.net + totals.shipping;
    if (totals.total === 0) return lines;

    if (inv.type === 'sales' || inv.type === 'service') {
      lines.push({ account: '1101', debit: totals.total, credit: 0, description: `دریافتنی فاکتور ${inv.number}` });
      lines.push({ account: '4001', debit: 0, credit: revenue, description: `درآمد فاکتور ${inv.number}` });
      if (totals.tax > 0) lines.push({ account: '1301', debit: 0, credit: totals.tax, description: `مالیات فاکتور ${inv.number}` });
      const cogs = await this.cogsForInvoice(inv);
      if (cogs > 0) {
        lines.push({ account: '5001', debit: cogs, credit: 0, description: `بهای تمام‌شده فاکتور ${inv.number}` });
        lines.push({ account: '1201', debit: 0, credit: cogs, description: `خروج موجودی فاکتور ${inv.number}` });
      }
    } else if (inv.type === 'return_sales' || inv.type === 'credit_note') {
      lines.push({ account: '4001', debit: revenue, credit: 0, description: `برگشت/اصلاح فاکتور ${inv.number}` });
      if (totals.tax > 0) lines.push({ account: '1301', debit: totals.tax, credit: 0, description: `برگشت مالیات ${inv.number}` });
      lines.push({ account: '1101', debit: 0, credit: totals.total, description: `کاهش دریافتنی ${inv.number}` });
      if (inv.type === 'return_sales') {
        const cogs = await this.cogsForInvoice(inv);
        if (cogs > 0) {
          lines.push({ account: '1201', debit: cogs, credit: 0, description: `بازگشت موجودی ${inv.number}` });
          lines.push({ account: '5001', debit: 0, credit: cogs, description: `برگشت بهای تمام‌شده ${inv.number}` });
        }
      }
    } else if (inv.type === 'purchase') {
      let inventoryPart = 0;
      for (const item of inv.items) {
        if (item.productId == null) continue;
        const p = await this.db.products.get(item.productId);
        if (p?.trackStock) inventoryPart += calcLine(item).total;
      }
      inventoryPart = Math.round((inventoryPart + totals.shipping) * 100) / 100;
      const otherPart = Math.round((totals.net - (inventoryPart - totals.shipping)) * 100) / 100;
      if (inventoryPart > 0) lines.push({ account: '1201', debit: inventoryPart, credit: 0, description: `افزایش موجودی فاکتور ${inv.number}` });
      if (otherPart > 0) lines.push({ account: '5090', debit: otherPart, credit: 0, description: `هزینه خرید فاکتور ${inv.number}` });
      if (totals.tax > 0) lines.push({ account: '1301', debit: totals.tax, credit: 0, description: `مالیات خرید ${inv.number}` });
      lines.push({ account: '2001', debit: 0, credit: totals.total, description: `پرداختنی فاکتور ${inv.number}` });
    } else if (inv.type === 'return_purchase') {
      let inventoryPart = 0;
      for (const item of inv.items) {
        if (item.productId == null) continue;
        const p = await this.db.products.get(item.productId);
        if (p?.trackStock) inventoryPart += calcLine(item).total;
      }
      inventoryPart = Math.round((inventoryPart + totals.shipping) * 100) / 100;
      const otherPart = Math.round((totals.net - (inventoryPart - totals.shipping)) * 100) / 100;
      lines.push({ account: '2001', debit: totals.total, credit: 0, description: `کاهش پرداختنی ${inv.number}` });
      if (inventoryPart > 0) lines.push({ account: '1201', debit: 0, credit: inventoryPart, description: `کاهش موجودی ${inv.number}` });
      if (otherPart > 0) lines.push({ account: '5090', debit: 0, credit: otherPart, description: `برگشت هزینه ${inv.number}` });
      if (totals.tax > 0) lines.push({ account: '1301', debit: 0, credit: totals.tax, description: `برگشت مالیات خرید ${inv.number}` });
    }
    return lines;
  }

  async createInvoice(input: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt' | 'payments' | 'status' | 'archived'>, options?: { issueNow?: boolean }): Promise<number> {
    return this.db.transaction('rw', this.db.tables, async () => {
      await this.assertNumberUnique(input.number);
      const now = new Date().toISOString();
      const inv: Invoice = {
        ...input,
        dueDate: input.dueDate || null,
        payments: [],
        status: 'draft',
        archived: false,
        createdAt: now,
        updatedAt: now
      };
      const id = await this.db.invoices.add(inv);
      inv.id = id;
      await this.bumpCounter(inv.type, inv.number);
      await this.log('ایجاد', 'فاکتور', id, `فاکتور ${inv.number}`);
      if (options?.issueNow) {
        await this.issueInvoice(id);
      }
      return id;
    });
  }

  async updateInvoice(id: number, patch: Partial<Omit<Invoice, 'id' | 'payments' | 'createdAt'>>): Promise<void> {
    await this.db.transaction('rw', this.db.tables, async () => {
      const prev = await this.db.invoices.get(id);
      if (!prev) throw new Error('فاکتور یافت نشد.');
      if (prev.status !== 'draft') throw new Error('فقط پیش‌نویس فاکتور قابل ویرایش است. برای تغییر فاکتور صادرشده، آن را برگشت یا فاکتور اصلاحی صادر کنید.');
      if (patch.number && patch.number !== prev.number) await this.assertNumberUnique(patch.number, id);
      const next: Invoice = { ...prev, ...patch, id, updatedAt: new Date().toISOString() };
      await this.db.invoices.put(next);
      await this.bumpCounter(next.type, next.number);
      await this.log('ویرایش', 'فاکتور', id, `ویرایش پیش‌نویس ${next.number}`);
    });
  }

  async issueInvoice(id: number): Promise<void> {
    await this.db.transaction('rw', this.db.tables, async () => {
      const inv = await this.db.invoices.get(id);
      if (!inv) throw new Error('فاکتور یافت نشد.');
      if (inv.status !== 'draft') throw new Error('این فاکتور قبلاً صادر یا لغو شده است.');
      if (!inv.items.length) throw new Error('فاکتور بدون ردیف قابل صدور نیست.');
      const totals = calcInvoiceTotals(inv);
      if (inv.type !== 'proforma' && totals.total <= 0) throw new Error('مبلغ فاکتور باید بزرگ‌تر از صفر باشد.');
      if ((inv.type === 'sales' || inv.type === 'purchase' || inv.type === 'service') && inv.contactId == null) {
        throw new Error(inv.type === 'purchase' ? 'برای فاکتور خرید تأمین‌کننده را انتخاب کنید.' : 'برای صدور فاکتور مشتری را انتخاب کنید.');
      }
      // Validate items reference real products
      for (const it of inv.items) {
        if (it.productId != null) {
          const p = await this.db.products.get(it.productId);
          if (!p) throw new Error(`کالای ردیف «${it.description}» یافت نشد.`);
        }
        if (!it.description?.trim() && it.productId == null) throw new Error('شرح ردیف الزامی است.');
      }
      // stock first (may throw on insufficient stock)
      if (inv.type !== 'proforma') {
        await this.applyInvoiceStock(inv, 1, 'invoice', `صدور فاکتور ${inv.number}`);
        const lines = await this.invoiceJournalLines(inv);
        await this.postJournal({
          date: inv.date,
          description: `${inv.number} - ${inv.notes || 'صدور فاکتور'}`,
          refType: 'invoice',
          refId: id,
          lines
        });
      }
      const nextStatus: InvoiceStatus = inv.type === 'proforma' || inv.type === 'return_sales' || inv.type === 'return_purchase' || inv.type === 'credit_note' ? 'issued' : 'issued';
      await this.db.invoices.update(id, { status: nextStatus, updatedAt: new Date().toISOString() });
      await this.log('صدور', 'فاکتور', id, `صدور فاکتور ${inv.number}`);
    });
  }

  async addPayment(invoiceId: number, input: Omit<Payment, 'id'>): Promise<void> {
    paymentSchema.parse(input);
    await this.db.transaction('rw', this.db.tables, async () => {
      const inv = await this.db.invoices.get(invoiceId);
      if (!inv) throw new Error('فاکتور یافت نشد.');
      if (!isIssuedStatus(inv.status)) throw new Error('ابتدا فاکتور را صادر کنید.');
      if (!isSettlementType(inv.type)) throw new Error('این نوع سند پرداخت نمی‌پذیرد.');
      if (input.accountId == null) throw new Error('حساب دریافت/پرداخت را انتخاب کنید.');
      const account = await this.db.accounts.get(input.accountId);
      if (!account) throw new Error('حساب مالی یافت نشد.');
      const totals = calcInvoiceTotals(inv);
      const remaining = Math.round((totals.total - calcPaid(inv)) * 100) / 100;
      if (input.amount > remaining + 0.005) {
        throw new Error(`مبلغ پرداخت از مانده فاکتور بیشتر است. مانده: ${remaining}`);
      }
      const payment: Payment = { ...input, id: uid() };
      const nextInv: Invoice = { ...inv, payments: [...inv.payments, payment], updatedAt: new Date().toISOString() };
      const isSale = inv.type === 'sales' || inv.type === 'service';
      await this.postJournal({
        date: input.date,
        description: `${isSale ? 'دریافت' : 'پرداخت'} وجه فاکتور ${inv.number}`,
        refType: 'invoice_payment',
        refId: invoiceId,
        lines: isSale
          ? [{ account: account.ledgerCode, debit: input.amount, credit: 0, description: `دریافت ${inv.number}` }, { account: '1101', debit: 0, credit: input.amount, description: `تسویه ${inv.number}` }]
          : [{ account: '2001', debit: input.amount, credit: 0, description: `پرداخت ${inv.number}` }, { account: account.ledgerCode, debit: 0, credit: input.amount, description: `پرداخت ${inv.number}` }]
      });
      const newRemaining = Math.round((remaining - input.amount) * 100) / 100;
      nextInv.status = newRemaining <= 0.005 ? 'paid' : 'partially_paid';
      await this.db.invoices.put(nextInv);
      await this.log('پرداخت', 'فاکتور', invoiceId, `ثبت پرداخت برای فاکتور ${inv.number}`);
    });
  }

  async cancelInvoice(id: number): Promise<void> {
    await this.db.transaction('rw', this.db.tables, async () => {
      const inv = await this.db.invoices.get(id);
      if (!inv) throw new Error('فاکتور یافت نشد.');
      if (inv.status === 'cancelled') throw new Error('این فاکتور قبلاً لغو شده است.');
      if (inv.payments.length > 0) {
        throw new Error('فاکتور دارای پرداخت ثبت‌شده است و قابل لغو نیست. ابتدا با ثبت فاکتور برگشتی یا اصلاحی آن را تعدیل کنید.');
      }
      const now = todayISO();
      if (inv.status !== 'draft' && inv.type !== 'proforma') {
        await this.applyInvoiceStock(inv, -1, 'invoice_cancel', `لغو فاکتور ${inv.number}`);
        await this.reverseJournals('invoice', id, now, `لغو فاکتور ${inv.number}`);
      }
      await this.db.invoices.update(id, { status: 'cancelled', updatedAt: new Date().toISOString() });
      await this.log('لغو', 'فاکتور', id, `لغو فاکتور ${inv.number}`);
    });
  }

  async duplicateInvoice(id: number): Promise<number> {
    const inv = await this.db.invoices.get(id);
    if (!inv) throw new Error('فاکتور یافت نشد.');
    const settings = await this.getSettings();
    const number = await this.nextInvoiceNumber(inv.type, settings);
    const now = new Date().toISOString();
    const copy: Invoice = {
      ...inv,
      id: undefined,
      number,
      date: todayISO(),
      dueDate: inv.dueDate ? addDays(todayISO(), 7) : null,
      status: 'draft',
      payments: [],
      archived: false,
      createdAt: now,
      updatedAt: now
    };
    return this.createInvoice(copy);
  }

  async setInvoiceArchived(id: number, archived: boolean): Promise<void> {
    await this.db.invoices.update(id, { archived, updatedAt: new Date().toISOString() });
  }

  async deleteDraftInvoice(id: number): Promise<void> {
    const inv = await this.db.invoices.get(id);
    if (!inv) return;
    if (inv.status !== 'draft') throw new Error('فقط پیش‌نویس قابل حذف است. فاکتور صادرشده را لغو کنید.');
    await this.db.invoices.delete(id);
    await this.log('حذف', 'فاکتور', id, `حذف پیش‌نویس ${inv.number}`);
  }

  // ================= Financial accounts & transactions =================

  async listAccounts(): Promise<FinancialAccount[]> {
    return this.db.accounts.toArray();
  }

  async nextLedgerCode(type: FinancialAccount['type']): Promise<string> {
    const used = new Set((await this.db.ledgerAccounts.toArray()).map((a) => a.code));
    const preferred = type === 'cash' ? '1001' : type === 'bank' ? '1002' : type === 'petty' ? '1003' : '';
    if (preferred && !used.has(preferred)) return preferred;
    let n = 1010;
    while (used.has(String(n))) n++;
    return String(n);
  }

  async saveAccount(input: Omit<FinancialAccount, 'id' | 'ledgerCode' | 'createdAt'> & { id?: number }): Promise<number> {
    return this.db.transaction('rw', [this.db.accounts, this.db.ledgerAccounts, this.db.journalEntries, this.db.activities], async () => {
      if (input.id) {
        const prev = await this.db.accounts.get(input.id);
        if (!prev) throw new Error('حساب یافت نشد.');
        const updated: FinancialAccount = { ...prev, ...input, id: input.id };
        await this.db.accounts.put(updated);
        const delta = (Number(input.openingBalance) || 0) - (prev.openingBalance || 0);
        if (Math.abs(delta) > 0.005) {
          await this.postJournal({
            date: todayISO(),
            description: `اصلاح مانده افتتاحیه حساب ${updated.name}`,
            refType: 'account_opening',
            refId: updated.id!,
            lines: delta > 0
              ? [{ account: updated.ledgerCode, debit: delta, credit: 0, description: 'مانده افتتاحیه' }, { account: '3001', debit: 0, credit: delta, description: 'مانده افتتاحیه' }]
              : [{ account: '3001', debit: -delta, credit: 0, description: 'مانده افتتاحیه' }, { account: updated.ledgerCode, debit: 0, credit: -delta, description: 'مانده افتتاحیه' }]
          });
        }
        await this.log('ویرایش', 'حساب مالی', updated.id!, `ویرایش حساب ${updated.name}`);
        return updated.id!;
      }
      const ledgerCode = await this.nextLedgerCode(input.type);
      const newId = await this.db.accounts.add({ ...input, ledgerCode, createdAt: todayISO() } as FinancialAccount);
      const typeName = input.type === 'cash' ? 'صندوق نقدی' : input.type === 'bank' ? 'حساب بانکی' : input.type === 'petty' ? 'تنخواه' : 'حساب دلخواه';
      await this.db.ledgerAccounts.put({ code: ledgerCode, name: `${typeName}: ${input.name}`, type: 'asset' });
      if (Math.abs(input.openingBalance) > 0.005) {
        const amt = input.openingBalance;
        await this.postJournal({
          date: todayISO(),
          description: `مانده افتتاحیه حساب ${input.name}`,
          refType: 'account_opening',
          refId: newId,
          lines: amt > 0
            ? [{ account: ledgerCode, debit: amt, credit: 0, description: 'مانده افتتاحیه' }, { account: '3001', debit: 0, credit: amt, description: 'مانده افتتاحیه' }]
            : [{ account: '3001', debit: -amt, credit: 0, description: 'مانده افتتاحیه' }, { account: ledgerCode, debit: 0, credit: -amt, description: 'مانده افتتاحیه' }]
        });
      }
      await this.log('ایجاد', 'حساب مالی', newId, `حساب جدید ${input.name}`);
      return newId;
    });
  }

  async deleteAccount(id: number): Promise<void> {
    await this.db.transaction('rw', [this.db.accounts, this.db.transactions, this.db.invoices, this.db.checks, this.db.activities], async () => {
      const acc = await this.db.accounts.get(id);
      if (!acc) return;
      const txCount = (await this.db.transactions.where('accountId').equals(id).count());
      const invoices = await this.db.invoices.toArray();
      const usedInInvoice = invoices.some((i) => i.payments.some((p) => p.accountId === id));
      const checks = await this.db.checks.where('accountId').equals(id).count();
      if (txCount > 0 || usedInInvoice || checks > 0 || Math.abs(acc.openingBalance) > 0.005) {
        throw new Error('این حساب گردش مالی دارد و قابل حذف نیست.');
      }
      await this.db.accounts.delete(id);
      await this.log('حذف', 'حساب مالی', id, `حذف حساب ${acc.name}`);
    });
  }

  async listTxCategories(kind?: 'income' | 'expense'): Promise<TxCategory[]> {
    return kind ? this.db.txCategories.where('kind').equals(kind).toArray() : this.db.txCategories.toArray();
  }

  async saveTxCategory(input: { id?: number; name: string; kind: 'income' | 'expense' }): Promise<number> {
    const name = input.name.trim();
    if (!name) throw new Error('نام دسته‌بندی را وارد کنید.');
    const dup = (await this.db.txCategories.toArray()).find((c) => c.name === name && c.kind === input.kind && c.id !== input.id);
    if (dup) throw new Error('این دسته‌بندی قبلاً ثبت شده است.');
    if (input.id) {
      await this.db.txCategories.update(input.id, { name });
      return input.id;
    }
    return this.db.txCategories.add({ name, kind: input.kind } as TxCategory);
  }

  async deleteTxCategory(id: number): Promise<void> {
    const used = await this.db.transactions.where('categoryId').equals(id).count();
    if (used > 0) throw new Error('این دسته‌بندی در تراکنش‌ها استفاده شده و قابل حذف نیست.');
    await this.db.txCategories.delete(id);
  }

  async listTransactions(): Promise<Transaction[]> {
    const all = await this.db.transactions.toArray();
    return all.sort((a, b) => b.date.localeCompare(a.date) || (b.id ?? 0) - (a.id ?? 0));
  }

  async saveTransaction(input: Omit<Transaction, 'id' | 'createdAt' | 'refType' | 'refId'> & { id?: number }): Promise<number> {
    return this.db.transaction('rw', this.db.tables, async () => {
      const from = await this.db.accounts.get(input.accountId);
      if (!from) throw new Error('حساب مالی یافت نشد.');
      if (input.kind === 'transfer') {
        if (input.toAccountId == null) throw new Error('حساب مقصد را انتخاب کنید.');
        if (input.toAccountId === input.accountId) throw new Error('حساب مبدأ و مقصد نباید یکی باشند.');
        const to = await this.db.accounts.get(input.toAccountId);
        if (!to) throw new Error('حساب مقصد یافت نشد.');
      }
      const tx: Transaction = {
        ...input,
        toAccountId: input.kind === 'transfer' ? input.toAccountId : null,
        categoryId: input.kind === 'transfer' ? null : input.categoryId,
        refType: 'manual',
        refId: null,
        createdAt: new Date().toISOString()
      };
      const newId = await this.db.transactions.add(tx);
      tx.id = newId;
      await this.postJournalForTx(tx, 1);
      await this.log('ایجاد', 'تراکنش', newId, `${input.kind === 'income' ? 'درآمد' : input.kind === 'expense' ? 'هزینه' : 'انتقال'} به مبلغ ${input.amount}`);
      return newId;
    });
  }

  private async postJournalForTx(tx: Transaction, sign: 1 | -1): Promise<void> {
    const from = await this.db.accounts.get(tx.accountId);
    if (!from) return;
    const amount = tx.amount;
    let lines: JournalLineInput[] = [];
    if (tx.kind === 'income') {
      lines = [
        { account: from.ledgerCode, debit: amount, credit: 0, description: tx.description || 'درآمد' },
        { account: '4090', debit: 0, credit: amount, description: tx.description || 'درآمد' }
      ];
    } else if (tx.kind === 'expense') {
      lines = [
        { account: '5090', debit: amount, credit: 0, description: tx.description || 'هزینه' },
        { account: from.ledgerCode, debit: 0, credit: amount, description: tx.description || 'هزینه' }
      ];
    } else if (tx.kind === 'transfer' && tx.toAccountId != null) {
      const to = await this.db.accounts.get(tx.toAccountId);
      if (!to) return;
      lines = [
        { account: to.ledgerCode, debit: amount, credit: 0, description: `انتقال از ${from.name}` },
        { account: from.ledgerCode, debit: 0, credit: amount, description: `انتقال به ${to.name}` }
      ];
    }
    if (sign === -1) lines = lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit }));
    await this.postJournal({
      date: tx.date,
      description: `${tx.kind === 'transfer' ? 'انتقال' : tx.kind === 'income' ? 'درآمد' : 'هزینه'}: ${tx.description || ''}`.trim(),
      refType: 'transaction',
      refId: tx.id!,
      lines
    });
  }

  async deleteTransaction(id: number): Promise<void> {
    await this.db.transaction('rw', this.db.tables, async () => {
      const tx = await this.db.transactions.get(id);
      if (!tx) return;
      if (tx.refType !== 'manual') throw new Error('این تراکنش به سند دیگری متصل است و از این بخش قابل حذف نیست.');
      await this.postJournalForTx(tx, -1);
      await this.db.transactions.delete(id);
      await this.log('حذف', 'تراکنش', id, `حذف تراکنش ${tx.description || tx.kind}`);
    });
  }

  // ================= Checks =================

  async listChecks(): Promise<Check[]> {
    const all = await this.db.checks.toArray();
    return all.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }

  async saveCheck(input: Omit<Check, 'id' | 'status' | 'history' | 'createdAt' | 'updatedAt' | 'accountId'> & { id?: number }): Promise<number> {
    const parsed = checkSchema.parse({ ...input, direction: input.direction, bankName: input.bankName ?? '', note: input.note ?? '' });
    if (parsed.dueDate < parsed.issueDate) throw new Error('تاریخ سررسید نمی‌تواند قبل از تاریخ صدور باشد.');
    return this.db.transaction('rw', [this.db.checks, this.db.activities], async () => {
      const now = new Date().toISOString();
      if (input.id) {
        const prev = await this.db.checks.get(input.id);
        if (!prev) throw new Error('چک یافت نشد.');
        if (prev.status !== 'pending') throw new Error('فقط چک در انتظار قابل ویرایش است.');
        const updated: Check = { ...prev, ...input, status: 'pending', accountId: null, updatedAt: now };
        await this.db.checks.put(updated);
        await this.log('ویرایش', 'چک', input.id, `ویرایش چک ${input.number}`);
        return input.id;
      }
      const id = await this.db.checks.add({
        ...input,
        bankName: parsed.bankName,
        note: parsed.note,
        status: 'pending',
        accountId: null,
        history: [{ date: todayISO(), action: 'ثبت چک' }],
        createdAt: now,
        updatedAt: now
      } as Check);
      await this.log('ایجاد', 'چک', id, `ثبت ${input.direction === 'received' ? 'چک دریافتی' : 'چک صادره'} شماره ${input.number}`);
      return id;
    });
  }

  async changeCheckStatus(id: number, status: CheckStatus, accountId: number | null, date = todayISO()): Promise<void> {
    await this.db.transaction('rw', this.db.tables, async () => {
      const chk = await this.db.checks.get(id);
      if (!chk) throw new Error('چک یافت نشد.');
      if (chk.status !== 'pending') throw new Error('وضعیت این چک قبلاً نهایی شده است.');
      const label = status === 'cashed' ? 'وصول چک' : status === 'returned' ? 'برگشت چک' : 'لغو چک';
      const updated: Check = {
        ...chk,
        status,
        accountId: status === 'cashed' ? accountId : null,
        history: [...chk.history, { date, action: label }],
        updatedAt: new Date().toISOString()
      };
      if (status === 'cashed') {
        if (accountId == null) throw new Error('برای وصول چک، حساب مالی را انتخاب کنید.');
        const account = await this.db.accounts.get(accountId);
        if (!account) throw new Error('حساب مالی یافت نشد.');
        if (chk.direction === 'received') {
          // Dr account / Cr check receivable (or receivable from customer)
          const credit = '1101';
          await this.postJournal({
            date,
            description: `وصول چک دریافتنی شماره ${chk.number}`,
            refType: 'check',
            refId: id,
            lines: [
              { account: account.ledgerCode, debit: chk.amount, credit: 0, description: `وصول چک ${chk.number}` },
              { account: credit, debit: 0, credit: chk.amount, description: `وصول چک ${chk.number}` }
            ]
          });
          await this.db.transactions.add({
            kind: 'income',
            accountId,
            toAccountId: null,
            categoryId: null,
            amount: chk.amount,
            date,
            description: `وصول چک دریافتنی شماره ${chk.number}`,
            refType: 'check',
            refId: id,
            createdAt: new Date().toISOString()
          } as Transaction);
        } else {
          await this.postJournal({
            date,
            description: `پرداخت چک صادره شماره ${chk.number}`,
            refType: 'check',
            refId: id,
            lines: [
              { account: '2001', debit: chk.amount, credit: 0, description: `پرداخت چک ${chk.number}` },
              { account: account.ledgerCode, debit: 0, credit: chk.amount, description: `پرداخت چک ${chk.number}` }
            ]
          });
          await this.db.transactions.add({
            kind: 'expense',
            accountId,
            toAccountId: null,
            categoryId: null,
            amount: chk.amount,
            date,
            description: `پرداخت چک صادره شماره ${chk.number}`,
            refType: 'check',
            refId: id,
            createdAt: new Date().toISOString()
          } as Transaction);
        }
      }
      await this.db.checks.put(updated);
      await this.log('تغییر وضعیت', 'چک', id, `${label} شماره ${chk.number}`);
    });
  }

  async deleteCheck(id: number): Promise<void> {
    await this.db.transaction('rw', [this.db.checks, this.db.activities], async () => {
      const chk = await this.db.checks.get(id);
      if (!chk) return;
      if (chk.status !== 'pending') throw new Error('فقط چک در انتظار قابل حذف است.');
      await this.db.checks.delete(id);
      await this.log('حذف', 'چک', id, `حذف چک شماره ${chk.number}`);
    });
  }

  // ================= Activity & search =================

  async listActivities(limit = 30): Promise<Activity[]> {
    const all = await this.db.activities.orderBy('id').reverse().limit(limit).toArray();
    return all;
  }

  // ================= Backup / restore =================

  async exportBackup(): Promise<BackupFile> {
    const data = {
      settings: await this.getSettings(),
      contacts: await this.db.contacts.toArray(),
      productCategories: await this.db.productCategories.toArray(),
      products: await this.db.products.toArray(),
      stockMovements: await this.db.stockMovements.toArray(),
      invoices: await this.db.invoices.toArray(),
      accounts: await this.db.accounts.toArray(),
      txCategories: await this.db.txCategories.toArray(),
      transactions: await this.db.transactions.toArray(),
      checks: await this.db.checks.toArray(),
      ledgerAccounts: await this.db.ledgerAccounts.toArray(),
      journalEntries: await this.db.journalEntries.toArray(),
      activities: await this.db.activities.toArray()
    };
    return { app: 'f2-accounting', version: 1, exportedAt: new Date().toISOString(), data };
  }

  /** Replace the whole database with the backup content. The caller must confirm first. */
  async restoreBackup(raw: unknown): Promise<void> {
    const backup = validateBackup(raw);
    await this.db.transaction('rw', this.db.tables, async () => {
      for (const table of this.db.tables) {
        await (table as unknown as { clear: () => Promise<void> }).clear();
      }
      const d = backup.data;
      await this.db.settings.put({ ...defaultSettings(), ...d.settings, id: 'app' });
      await this.db.contacts.bulkPut(d.contacts);
      await this.db.productCategories.bulkPut(d.productCategories);
      await this.db.products.bulkPut(d.products);
      await this.db.stockMovements.bulkPut(d.stockMovements);
      await this.db.invoices.bulkPut(d.invoices);
      await this.db.accounts.bulkPut(d.accounts);
      await this.db.txCategories.bulkPut(d.txCategories);
      await this.db.transactions.bulkPut(d.transactions);
      await this.db.checks.bulkPut(d.checks);
      await this.db.ledgerAccounts.bulkPut(d.ledgerAccounts);
      await this.db.journalEntries.bulkPut(d.journalEntries);
      await this.db.activities.bulkPut(d.activities);
    });
    await seedDatabase(this.db);
    await this.log('بازیابی', 'پشتیبان', null, 'بازیابی کامل اطلاعات از فایل پشتیبان');
  }

  async resetAllData(): Promise<void> {
    await this.db.transaction('rw', this.db.tables, async () => {
      for (const table of this.db.tables) {
        await (table as unknown as { clear: () => Promise<void> }).clear();
      }
    });
    await seedDatabase(this.db);
  }

  // ================= Filtered statement helpers =================

  /** All journal entries whose ref belongs to a contact's documents. */
  async contactStatement(contactId: number) {
    const contact = await this.db.contacts.get(contactId);
    if (!contact) return null;
    const invoices = (await this.listInvoices()).filter((i) => i.contactId === contactId);
    return { contact, invoices };
  }
}

/** Validate the structure of an uploaded backup file. */
export function validateBackup(raw: unknown): BackupFile {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') throw new Error('فایل پشتیبان معتبر نیست.');
  const obj = raw as Partial<BackupFile>;
  if (obj.app !== 'f2-accounting') errors.push('این فایل، پشتیبان F2 حسابداری نیست.');
  if (obj.version !== 1) errors.push('نسخه فایل پشتیبان پشتیبانی نمی‌شود.');
  const data = obj.data as BackupFile['data'] | undefined;
  const required: (keyof BackupFile['data'])[] = [
    'settings', 'contacts', 'productCategories', 'products', 'stockMovements', 'invoices',
    'accounts', 'txCategories', 'transactions', 'checks', 'ledgerAccounts', 'journalEntries', 'activities'
  ];
  if (!data || typeof data !== 'object') {
    errors.push('بخش داده‌های پشتیبان ناقص است.');
  } else {
    for (const key of required) {
      if (key === 'settings') {
        if (!data[key] || typeof data[key] !== 'object') errors.push('اطلاعات تنظیمات در پشتیبان وجود ندارد.');
      } else if (!Array.isArray(data[key])) {
        errors.push(`جدول «${key}» در فایل پشتیبان وجود ندارد.`);
      }
    }
  }
  if (errors.length) throw new Error(errors.join(' '));
  return obj as BackupFile;
}

