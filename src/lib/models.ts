export type ContactType = 'customer' | 'supplier';

export interface Contact {
  id?: number;
  type: ContactType;
  name: string;
  code: string;
  phone: string;
  email: string;
  address: string;
  description: string;
  openingBalance: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProductCategory {
  id?: number;
  name: string;
}

export interface Product {
  id?: number;
  name: string;
  code: string;
  barcode: string;
  unit: string;
  categoryId: number | null;
  purchasePrice: number;
  salePrice: number;
  wholesalePrice: number;
  minStock: number;
  stock: number;
  trackStock: boolean;
  createdAt: string;
  updatedAt: string;
}

export type StockMovementType = 'in' | 'out' | 'adjust';

export interface StockMovement {
  id?: number;
  productId: number;
  date: string;
  type: StockMovementType;
  /** Signed quantity: positive adds stock, negative removes it. */
  qtyChange: number;
  unitCost: number;
  refType: string;
  refId: number | string | null;
  note: string;
  createdAt: string;
}

export type InvoiceType =
  | 'sales'
  | 'purchase'
  | 'proforma'
  | 'service'
  | 'return_sales'
  | 'return_purchase'
  | 'credit_note';

export type InvoiceStatus = 'draft' | 'issued' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled';

export interface InvoiceItem {
  id: string;
  productId: number | null;
  description: string;
  qty: number;
  unitPrice: number;
  discountPercent: number;
}

export interface Payment {
  id: string;
  date: string;
  amount: number;
  accountId: number | null;
  method: string;
  note: string;
}

export interface Invoice {
  id?: number;
  number: string;
  type: InvoiceType;
  contactId: number | null;
  date: string;
  dueDate: string | null;
  status: InvoiceStatus;
  items: InvoiceItem[];
  discountAmount: number;
  taxEnabled: boolean;
  taxRate: number;
  shipping: number;
  notes: string;
  terms: string;
  payments: Payment[];
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type FinancialAccountType = 'cash' | 'bank' | 'petty' | 'custom';

export interface FinancialAccount {
  id?: number;
  name: string;
  type: FinancialAccountType;
  openingBalance: number;
  bankName: string;
  accountNumber: string;
  ledgerCode: string;
  createdAt: string;
}

export type TxKind = 'income' | 'expense' | 'transfer';

export interface TxCategory {
  id?: number;
  name: string;
  kind: 'income' | 'expense';
}

export interface Transaction {
  id?: number;
  kind: TxKind;
  accountId: number;
  toAccountId: number | null;
  categoryId: number | null;
  amount: number;
  date: string;
  description: string;
  refType: string;
  refId: number | string | null;
  createdAt: string;
}

export type CheckDirection = 'received' | 'issued';
export type CheckStatus = 'pending' | 'cashed' | 'returned' | 'cancelled';

export interface CheckHistoryItem {
  date: string;
  action: string;
}

export interface Check {
  id?: number;
  direction: CheckDirection;
  number: string;
  bankName: string;
  amount: number;
  issueDate: string;
  dueDate: string;
  contactId: number | null;
  status: CheckStatus;
  accountId: number | null;
  note: string;
  history: CheckHistoryItem[];
  createdAt: string;
  updatedAt: string;
}

export type LedgerAccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';

export interface LedgerAccount {
  code: string;
  name: string;
  type: LedgerAccountType;
}

export interface JournalLine {
  account: string;
  debit: number;
  credit: number;
  description: string;
}

export interface JournalEntry {
  id?: number;
  number: number;
  date: string;
  description: string;
  refType: string;
  refId: number | string | null;
  lines: JournalLine[];
  reversedBy: number | null;
  createdAt: string;
}

export interface Activity {
  id?: number;
  date: string;
  action: string;
  entity: string;
  entityId: number | string | null;
  description: string;
}

export type TemplateId = 'classic' | 'modern' | 'minimal';

export interface InvoicePrefixes {
  sales: string;
  purchase: string;
  proforma: string;
  service: string;
  return_sales: string;
  return_purchase: string;
  credit_note: string;
}

export interface Settings {
  id: 'app';
  businessName: string;
  logoDataUrl: string;
  address: string;
  phone: string;
  email: string;
  nationalId: string;
  economicCode: string;
  bankInfo: string;
  signatureText: string;
  footerText: string;
  currency: 'toman' | 'rial';
  numberFormat: 'fa' | 'en';
  dateFormat: 'jalali' | 'gregorian';
  taxRate: number;
  taxEnabledDefault: boolean;
  defaultDiscountPercent: number;
  invoicePrefixes: InvoicePrefixes;
  invoiceCounters: Record<string, number>;
  invoiceTemplate: TemplateId;
  allowNegativeStock: boolean;
  lowStockDefault: number;
  paymentMethods: string[];
  theme: 'light' | 'dark';
  updatedAt: string;
}

export const INVOICE_TYPE_LABELS: Record<InvoiceType, string> = {
  sales: 'فاکتور فروش',
  purchase: 'فاکتور خرید',
  proforma: 'پیش‌فاکتور',
  service: 'فاکتور خدمات',
  return_sales: 'برگشت از فروش',
  return_purchase: 'برگشت از خرید',
  credit_note: 'اعتبارنامه (اصلاح فاکتور)'
};

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  draft: 'پیش‌نویس',
  issued: 'صادرشده',
  partially_paid: 'پرداخت جزئی',
  paid: 'تسویه‌شده',
  overdue: 'سرررسید گذشته',
  cancelled: 'لغوشده'
};

export const ACCOUNT_TYPE_LABELS: Record<FinancialAccountType, string> = {
  cash: 'صندوق نقدی',
  bank: 'حساب بانکی',
  petty: 'تنخواه',
  custom: 'حساب دلخواه'
};

export const CHECK_STATUS_LABELS: Record<CheckStatus, string> = {
  pending: 'در انتظار',
  cashed: 'وصول‌شده',
  returned: 'برگشتی',
  cancelled: 'لغوشده'
};

export const LEDGER_TYPE_LABELS: Record<LedgerAccountType, string> = {
  asset: 'دارایی',
  liability: 'بدهی',
  equity: 'سرمایه',
  income: 'درآمد',
  expense: 'هزینه'
};

export const TX_KIND_LABELS: Record<TxKind, string> = {
  income: 'درآمد',
  expense: 'هزینه',
  transfer: 'انتقال بین حساب‌ها'
};

export const TEMPLATE_LABELS: Record<TemplateId, string> = {
  classic: 'کلاسیک',
  modern: 'مدرن',
  minimal: 'مینیمال'
};

/** Base chart of accounts. Financial accounts get their own asset ledger codes. */
export const CHART_OF_ACCOUNTS: LedgerAccount[] = [
  { code: '1001', name: 'صندوق (نقد)', type: 'asset' },
  { code: '1002', name: 'بانک', type: 'asset' },
  { code: '1003', name: 'تنخواه‌گردان', type: 'asset' },
  { code: '1101', name: 'حساب‌های دریافتنی (بدهکاران)', type: 'asset' },
  { code: '1102', name: 'چک‌های دریافتنی', type: 'asset' },
  { code: '1201', name: 'موجودی کالا', type: 'asset' },
  { code: '1301', name: 'مالیات پرداختنی (ورودی/خروجی)', type: 'asset' },
  { code: '2001', name: 'حساب‌های پرداختنی (بستانکاران)', type: 'liability' },
  { code: '2101', name: 'چک‌های پرداختنی', type: 'liability' },
  { code: '3001', name: 'سرمایه و مانده افتتاحیه', type: 'equity' },
  { code: '4001', name: 'درآمد فروش کالا و خدمات', type: 'income' },
  { code: '4090', name: 'سایر درآمدها', type: 'income' },
  { code: '5001', name: 'بهای تمام‌شده کالای فروش‌رفته', type: 'expense' },
  { code: '5090', name: 'هزینه‌های عمومی و اداری', type: 'expense' }
];
