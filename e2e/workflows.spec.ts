import { test, expect, type Page } from '@playwright/test';

const BASE = '/f2';

async function gotoApp(page: Page, path = '/') {
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState('networkidle');
}

test.describe('F2 Accounting end-to-end workflows', () => {
  test('dashboard loads in Persian, RTL, with no console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e)));
    await gotoApp(page);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fa');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('داشبورد');
    await expect(page.getByText('فروش کل').first()).toBeVisible();
    await expect(page.getByText('موجودی صندوق').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('complete workflow: customer, product, invoice, payment, persistence, report', async ({ page }) => {
    await gotoApp(page, '/customers');

    // ---- create customer ----
    await page.getByRole('button', { name: 'مشتری جدید' }).first().click();
    await page.getByLabel('نام').fill('آقای رضایی');
    await page.getByLabel('تلفن').fill('09121234567');
    await page.getByLabel('مانده افتتاحیه').fill('0');
    await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
    await expect(page.getByRole('link', { name: 'آقای رضایی' }).first()).toBeVisible();

    // ---- create product ----
    await gotoApp(page, '/products');
    await page.getByRole('button', { name: 'کالای جدید' }).first().click();
    await page.getByLabel('نام کالا یا خدمت').fill('ماگ سرامیکی');
    await page.getByLabel('قیمت خرید').fill('60000');
    await page.getByLabel('قیمت فروش').fill('100000');
    await page.getByLabel('حداقل موجودی (هشدار کمبود)').fill('3');
    await page.getByLabel('موجودی اولیه').fill('10');
    await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
    await expect(page.getByText('ماگ سرامیکی').first()).toBeVisible();

    // ---- create invoice and issue ----
    await gotoApp(page, '/invoices/new');
    await expect(page.getByText('فاکتور جدید').first()).toBeVisible();
    await page.getByLabel('مشتری').selectOption({ label: 'آقای رضایی' });
    await page.getByLabel('انتخاب کالا').first().selectOption({ label: 'ماگ سرامیکی (موجودی: 10)' });
    // qty = 2, price auto-filled 100000, discount 10%
    const qtyInput = page.locator('input[aria-label]').first();
    void qtyInput;
    const line = page.locator('div', { hasText: 'ردیف ۱' }).last();
    void line;
    // set discount percent field (third NumberInput in the row area)
    const discountFields = page.locator('input[inputmode="decimal"]');
    // inputs in order: qty, unitPrice, discountPercent
    await discountFields.nth(0).fill('2');
    await discountFields.nth(2).fill('10');
    // enable tax
    await page.getByLabel('اعمال مالیات').check();
    await expect(page.getByText('مبلغ قابل پرداخت')).toBeVisible();
    await page.getByRole('button', { name: 'ذخیره و صدور فاکتور' }).click();
    await page.getByRole('button', { name: 'بله، صادر کن' }).click();
    await expect(page.getByText('فاکتور با موفقیت صادر شد.')).toBeVisible();
    await page.waitForURL(/\/invoices\/\d+$/);
    await expect(page.getByText('صادرشده').first()).toBeVisible();

    // totals: line = 2 * 100000 * 0.9 = 180000; tax 10% = 18000; total = 198000
    await expect(page.getByText(/۱۹۸٬۰۰۰ تومان/).first()).toBeVisible();

    // ---- record partial payment ----
    await page.getByRole('button', { name: 'ثبت پرداخت' }).first().click();
    const payAmount = page.locator('input[inputmode="decimal"]').first();
    await payAmount.fill('98000');
    await page.getByRole('button', { name: 'ثبت پرداخت', exact: true }).last().click();
    await expect(page.getByText('پرداخت با موفقیت ثبت شد.')).toBeVisible();
    await expect(page.getByText('پرداخت جزئی').first()).toBeVisible();

    // ---- stock updated (10 - 2 = 8) ----
    await gotoApp(page, '/inventory');
    await expect(page.getByText('ماگ سرامیکی').first()).toBeVisible();
    await expect(page.getByText('۸ عدد').first()).toBeVisible();

    // ---- reload persistence ----
    await page.reload();
    await page.waitForLoadState('networkidle');
    await gotoApp(page, '/invoices');
    await expect(page.getByText(/F-0001/).first()).toBeVisible();

    // ---- report: profit and loss ----
    await gotoApp(page, '/reports');
    await expect(page.getByRole('heading', { name: 'صورت سود و زیان', level: 3 })).toBeVisible();
    await expect(page.getByText('سود ناخالص').first()).toBeVisible();
    // gross profit = 180000 - 2*60000 = 60000
    await expect(page.getByText(/۶۰٬۰۰۰ تومان/).first()).toBeVisible();

    // ---- print layout ----
    await gotoApp(page, '/invoices');
    await page.getByRole('link', { name: /F-0001/ }).first().click();
    await page.getByRole('button', { name: 'چاپ فاکتور' }).click();
    await page.waitForURL(/\/print\/invoice\/\d+$/);
    await expect(page.getByText('ماگ سرامیکی').first()).toBeVisible();
    await expect(page.getByText('آقای رضایی').first()).toBeVisible();
    // navigation should not exist on print page
    await expect(page.getByRole('navigation', { name: 'منوی اصلی' })).toHaveCount(0);
    // A4 sheet in RTL
    const sheet = page.locator('.print-sheet');
    await expect(sheet).toBeVisible();
    const dir = await page.locator('html').getAttribute('dir');
    expect(dir).toBe('rtl');
  });

  test('backup export, reset and restore', async ({ page }) => {
    // seed one customer first
    await gotoApp(page, '/customers');
    await page.getByRole('button', { name: 'مشتری جدید' }).first().click();
    await page.getByLabel('نام').fill('مشتری پشتیبان');
    await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
    await expect(page.getByRole('link', { name: 'مشتری پشتیبان' }).first()).toBeVisible();

    // export backup
    await gotoApp(page, '/settings');
    await page.getByRole('tab', { name: 'مدیریت داده‌ها' }).click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'دانلود فایل پشتیبان' }).click();
    const download = await downloadPromise;
    const backupPath = await download.path();
    expect(backupPath).toBeTruthy();

    // reset all data
    await page.getByRole('button', { name: 'پاک کردن همه اطلاعات' }).click();
    await page.getByRole('button', { name: 'بله، همه را پاک کن' }).click();
    await expect(page.getByText('همه اطلاعات پاک و سامانه بازنشانی شد.')).toBeVisible();
    await gotoApp(page, '/customers');
    await expect(page.getByText('هنوز مشتری ثبت نشده است')).toBeVisible();

    // restore backup
    await gotoApp(page, '/settings');
    await page.getByRole('tab', { name: 'مدیریت داده‌ها' }).click();
    await page.locator('input[type="file"][accept*="json"]').setInputFiles(backupPath!);
    await page.getByRole('button', { name: 'بازیابی کن' }).click();
    await expect(page.getByText('اطلاعات با موفقیت از فایل پشتیبان بازیابی شد.')).toBeVisible();
    await gotoApp(page, '/customers');
    await expect(page.getByRole('link', { name: 'مشتری پشتیبان' }).first()).toBeVisible();
  });

  test('invalid backup file is rejected safely', async ({ page }) => {
    await gotoApp(page, '/settings');
    await page.getByRole('tab', { name: 'مدیریت داده‌ها' }).click();
    await page.locator('input[type="file"][accept*="json"]').setInputFiles({
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ app: 'f2-accounting', version: 1, data: {} }))
    });
    await page.getByRole('button', { name: 'بازیابی کن' }).click();
    await expect(page.getByText(/وجود ندارد|ناقص/).first()).toBeVisible();
  });

  test('theme toggle and global search', async ({ page }) => {
    await gotoApp(page);
    await page.getByRole('button', { name: /حالت تاریک|حالت روشن/ }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.getByLabel('جستجوی سراسری').fill('پ');
    await page.getByLabel('جستجوی سراسری').fill('');
    // keyboard shortcut focuses search
    await page.keyboard.press('Control+k');
    await expect(page.getByLabel('جستجوی سراسری')).toBeFocused();
  });

  test('responsive layouts: mobile drawer, tables become cards, no horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoApp(page);
    await expect(page.getByRole('button', { name: 'باز کردن منو' })).toBeVisible();
    await page.getByRole('button', { name: 'باز کردن منو' }).click();
    await expect(page.getByRole('dialog', { name: 'منوی ناوبری' })).toBeVisible();
    await page.getByRole('dialog', { name: 'منوی ناوبری' }).getByRole('link', { name: 'فاکتورها', exact: true }).click();
    await expect(page).toHaveURL(/\/invoices$/);
    await expect(page.getByRole('heading', { name: 'فاکتورها' })).toBeVisible();
    for (const width of [320, 375, 430, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(150);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(1);
    }
  });

  test('dark mode login-free app shows every primary route without crashing', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    for (const route of ['/', '/invoices', '/customers', '/suppliers', '/products', '/inventory', '/transactions', '/accounts', '/checks', '/accounting', '/reports', '/settings', '/help']) {
      await gotoApp(page, route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    }
    expect(errors).toEqual([]);
  });
});
