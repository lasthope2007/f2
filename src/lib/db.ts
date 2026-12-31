import Dexie, { type Table } from 'dexie';
import {
  CHART_OF_ACCOUNTS,
  type Activity,
  type Check,
  type Contact,
  type FinancialAccount,
  type Invoice,
  type JournalEntry,
  type LedgerAccount,
  type Product,
  type ProductCategory,
  type Settings,
  type StockMovement,
  type Transaction,
  type TxCategory
} from './models';
import { todayISO } from './format';

export class F2Database extends Dexie {
  settings!: Table<Settings, string>;
  contacts!: Table<Contact, number>;
  productCategories!: Table<ProductCategory, number>;
  products!: Table<Product, number>;
  stockMovements!: Table<StockMovement, number>;
  invoices!: Table<Invoice, number>;
  accounts!: Table<FinancialAccount, number>;
  txCategories!: Table<TxCategory, number>;
  transactions!: Table<Transaction, number>;
  checks!: Table<Check, number>;
  ledgerAccounts!: Table<LedgerAccount, string>;
  journalEntries!: Table<JournalEntry, number>;
  activities!: Table<Activity, number>;

  constructor(name = 'f2-accounting') {
    super(name);
    this.version(1).stores({
      settings: 'id',
      contacts: '++id, type, name, code',
      productCategories: '++id, name',
      products: '++id, name, code, barcode, categoryId',
      stockMovements: '++id, productId, refType, refId, date',
      invoices: '++id, number, type, contactId, date, dueDate, status, archived',
      accounts: '++id, type, name',
      txCategories: '++id, kind, name',
      transactions: '++id, kind, accountId, categoryId, date, refType, refId',
      checks: '++id, direction, number, contactId, dueDate, status',
      ledgerAccounts: 'code',
      journalEntries: '++id, number, date, refType, refId',
      activities: '++id, date, entity'
    });
    this.on('populate', () => seedDatabase(this));
  }
}

export function defaultSettings(): Settings {
  return {
    id: 'app',
    businessName: 'کسب‌وکار من',
    logoDataUrl: '',
    address: '',
    phone: '',
    email: '',
    nationalId: '',
    economicCode: '',
    bankInfo: '',
    signatureText: 'مهر و امضا',
    footerText: 'از اعتماد و خرید شما سپاسگزاریم.',
    currency: 'toman',
    numberFormat: 'fa',
    dateFormat: 'jalali',
    taxRate: 10,
    taxEnabledDefault: false,
    defaultDiscountPercent: 0,
    invoicePrefixes: {
      sales: 'F',
      purchase: 'P',
      proforma: 'PF',
      service: 'S',
      return_sales: 'RS',
      return_purchase: 'RP',
      credit_note: 'CN'
    },
    invoiceCounters: {},
    invoiceTemplate: 'classic',
    allowNegativeStock: false,
    lowStockDefault: 5,
    paymentMethods: ['نقدی', 'کارت بانکی', 'کارت به کارت', 'چک', 'واریز به حساب'],
    theme: 'light',
    updatedAt: todayISO()
  };
}

/** Seed reference data for a brand new database. */
export async function seedDatabase(db: F2Database): Promise<void> {
  const settingsCount = await db.settings.count();
  if (settingsCount === 0) await db.settings.put(defaultSettings());

  const ledgerCount = await db.ledgerAccounts.count();
  if (ledgerCount === 0) await db.ledgerAccounts.bulkPut(CHART_OF_ACCOUNTS);

  const accountCount = await db.accounts.count();
  if (accountCount === 0) {
    await db.accounts.bulkAdd([
      {
        name: 'صندوق',
        type: 'cash',
        openingBalance: 0,
        bankName: '',
        accountNumber: '',
        ledgerCode: '1001',
        createdAt: todayISO()
      },
      {
        name: 'حساب بانکی اصلی',
        type: 'bank',
        openingBalance: 0,
        bankName: '',
        accountNumber: '',
        ledgerCode: '1002',
        createdAt: todayISO()
      }
    ] as FinancialAccount[]);
  }

  const txCatCount = await db.txCategories.count();
  if (txCatCount === 0) {
    await db.txCategories.bulkAdd([
      { name: 'فروش و درآمد', kind: 'income' },
      { name: 'درآمد خدمات', kind: 'income' },
      { name: 'اجاره', kind: 'expense' },
      { name: 'حقوق و دستمزد', kind: 'expense' },
      { name: 'حمل و نقل', kind: 'expense' },
      { name: 'قبوض و آب و برق', kind: 'expense' },
      { name: 'خرید ملزومات', kind: 'expense' },
      { name: 'هزینه‌های متفرقه', kind: 'expense' }
    ] as TxCategory[]);
  }

  const prodCatCount = await db.productCategories.count();
  if (prodCatCount === 0) {
    await db.productCategories.bulkAdd([
      { name: 'عمومی' },
      { name: 'کالاهای مصرفی' },
      { name: 'خدمات' }
    ] as ProductCategory[]);
  }
}

let singleton: F2Database | null = null;

export function getDB(): F2Database {
  if (!singleton) singleton = new F2Database();
  return singleton;
}

/** For tests: use a fresh in-memory-backed database. */
export function createTestDB(name: string): F2Database {
  return new F2Database(name);
}
