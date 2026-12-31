import { z } from 'zod';

const nonEmpty = (label: string) => z.string().trim().min(1, `${label} را وارد کنید.`);
const money = z.number().finite().min(0, 'مبلغ نمی‌تواند منفی باشد.');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاریخ معتبر نیست.');

export const contactSchema = z.object({
  type: z.enum(['customer', 'supplier']),
  name: nonEmpty('نام'),
  code: z.string().trim().optional().default(''),
  phone: z.string().trim().optional().default(''),
  email: z.union([z.literal(''), z.string().trim().email('ایمیل معتبر نیست.')]).optional().default(''),
  address: z.string().trim().optional().default(''),
  description: z.string().trim().optional().default(''),
  openingBalance: z.number().finite().optional().default(0)
});

export const productSchema = z.object({
  name: nonEmpty('نام کالا یا خدمت'),
  code: z.string().trim().optional().default(''),
  barcode: z.string().trim().optional().default(''),
  unit: nonEmpty('واحد'),
  categoryId: z.number().nullable().optional().default(null),
  purchasePrice: money,
  salePrice: money,
  wholesalePrice: money,
  minStock: money,
  stock: z.number().finite(),
  trackStock: z.boolean()
});

export const invoiceItemSchema = z.object({
  id: z.string(),
  productId: z.number().nullable(),
  description: z.string(),
  qty: z.number().finite(),
  unitPrice: money,
  discountPercent: z.number().finite().min(0, 'درصد تخفیف نامعتبر است.').max(100, 'درصد تخفیف حداکثر ۱۰۰ است.')
});

export const invoiceSchema = z.object({
  number: nonEmpty('شماره فاکتور'),
  type: z.enum(['sales', 'purchase', 'proforma', 'service', 'return_sales', 'return_purchase', 'credit_note']),
  contactId: z.number().nullable(),
  date: isoDate,
  dueDate: z.union([isoDate, z.literal(''), z.null()]).optional(),
  items: z.array(invoiceItemSchema).min(1, 'حداقل یک ردیف به فاکتور اضافه کنید.'),
  discountAmount: money,
  taxEnabled: z.boolean(),
  taxRate: z.number().finite().min(0, 'نرخ مالیات نامعتبر است.').max(100),
  shipping: money,
  notes: z.string(),
  terms: z.string()
}).superRefine((val, ctx) => {
  for (const [i, it] of val.items.entries()) {
    if (it.qty <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `ردیف ${i + 1}: مقدار باید بزرگ‌تر از صفر باشد.`, path: ['items', i, 'qty'] });
    }
  }
});

export const paymentSchema = z.object({
  date: isoDate,
  amount: z.number().finite().positive('مبلغ پرداخت باید بزرگ‌تر از صفر باشد.'),
  accountId: z.number().nullable(),
  method: z.string(),
  note: z.string()
});

export const transactionSchema = z.object({
  kind: z.enum(['income', 'expense', 'transfer']),
  accountId: z.number({ required_error: 'حساب را انتخاب کنید.' }),
  toAccountId: z.number().nullable(),
  categoryId: z.number().nullable(),
  amount: z.number().finite().positive('مبلغ باید بزرگ‌تر از صفر باشد.'),
  date: isoDate,
  description: z.string()
}).superRefine((val, ctx) => {
  if (val.kind === 'transfer') {
    if (val.toAccountId == null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'حساب مقصد را انتخاب کنید.', path: ['toAccountId'] });
    } else if (val.toAccountId === val.accountId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'حساب مبدأ و مقصد نباید یکی باشد.', path: ['toAccountId'] });
    }
  }
});

export const accountSchema = z.object({
  name: nonEmpty('نام حساب'),
  type: z.enum(['cash', 'bank', 'petty', 'custom']),
  openingBalance: z.number().finite(),
  bankName: z.string(),
  accountNumber: z.string()
});

export const checkSchema = z.object({
  direction: z.enum(['received', 'issued']),
  number: nonEmpty('شماره چک'),
  bankName: z.string(),
  amount: z.number().finite().positive('مبلغ چک باید بزرگ‌تر از صفر باشد.'),
  issueDate: isoDate,
  dueDate: isoDate,
  contactId: z.number().nullable(),
  note: z.string()
});

export const journalSchema = z.object({
  date: isoDate,
  description: nonEmpty('شرح سند'),
  lines: z.array(z.object({
    account: nonEmpty('حساب'),
    debit: z.number().finite().min(0),
    credit: z.number().finite().min(0),
    description: z.string().optional().default('')
  })).min(2, 'سند باید حداقل دو ردیف داشته باشد.')
});

export const settingsSchema = z.object({
  businessName: z.string(),
  currency: z.enum(['toman', 'rial']),
  taxRate: z.number().min(0).max(100),
  dateFormat: z.enum(['jalali', 'gregorian']),
  numberFormat: z.enum(['fa', 'en']),
  invoiceTemplate: z.enum(['classic', 'modern', 'minimal'])
});

/** Collect Persian error messages from a ZodError. */
export function zodMessages(error: z.ZodError): string[] {
  return error.issues.map((i) => i.message);
}
