# F2 Accounting — F2 حسابداری

A Persian-first (RTL) accounting, invoicing and financial management web application for Iranian small businesses, shops, service providers and independent professionals.

**Live app:** https://lasthope2007.github.io/f2/

## Features

- **Dashboard** — sales, purchases, income, expenses, gross/net profit, cash and bank balances, receivables, payables, invoice status, inventory valuation; live charts (daily/monthly/annual sales, income vs. expense, profit trend, payment methods, top products); recent invoices, transactions, debtors, low stock, upcoming payments and activity log.
- **Invoices** — sales, purchase, proforma, service, return-from-sales, return-from-purchase and credit note documents. Auto/custom numbering, line discounts, invoice discount, configurable tax (or exemption), shipping, multiple partial payments, statuses (draft/issued/partially paid/paid/overdue/cancelled), duplicate, archive, print/PDF with three A4 RTL templates.
- **Customers & suppliers** — profiles, opening balances, account statements with date filter, invoice history, export to XLSX/CSV.
- **Products & inventory** — categories, codes, barcodes, units, purchase/sale/wholesale prices, minimum stock, weighted-average purchase cost, stock movements, manual adjustments, low-stock alerts, XLSX/CSV import and export.
- **Accounting** — cash, bank, petty-cash and custom accounts; income/expense categories; transfers; double-entry journal with chart of accounts, automatic postings, manual balanced entries, reversal entries, journal book, trial balance and general ledger.
- **Checks** — received/issued checks, statuses, due-date tracking, automatic journal on cashing.
- **Reports** — profit & loss, sales, purchases, income, expenses, cash flow, inventory, customer/supplier balances, receivables/payables, trial balance, general ledger, tax summary, daily/monthly/yearly summaries; filters and XLSX/CSV/PDF export.
- **Settings** — business profile, logo, currency (تومان/ریال), number format, Jalali/Gregorian calendar, tax defaults, invoice prefixes and templates, payment methods, theme, JSON backup/restore, full reset.
- **PWA** — installable, offline shell, offline indicator, update notification.
- **Persian throughout** — RTL layout, Vazirmatn font, Persian digits, Jalali calendar, Persian validation messages.

## Tech stack

React 18, TypeScript, Vite 6, Tailwind CSS 3, React Router 6, Zustand, Dexie.js (IndexedDB), Zod, jalaali-js, Recharts, SheetJS (xlsx), lucide-react, vite-plugin-pwa, Vitest, Playwright.

## Quick start

```bash
npm install
npm run dev       # local development
npm test          # unit + integration tests (Vitest)
npm run build     # typecheck + production build (+ 404.html for Pages)
npm run preview   # preview the production build
npm run test:e2e  # Playwright browser tests (after installing browsers)
```

## Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — architecture, layers and extension points
- [DATABASE.md](./DATABASE.md) — data model, storage, backup/restore, migrations
- [TESTING.md](./TESTING.md) — test strategy and how to run tests
- [DEPLOYMENT.md](./DEPLOYMENT.md) — GitHub Pages deployment
- [USER_GUIDE_FA.md](./USER_GUIDE_FA.md) — راهنمای کاربر (فارسی)

## Data & security note

This version stores all data locally in the browser (IndexedDB). It has no server, no central database and no automatic cloud sync or backup. Clearing browser storage or changing devices can cause data loss unless you have a JSON backup. The app never contains API keys, passwords or tokens. Authentication, multi-user access and cloud sync require a backend (see ARCHITECTURE.md).
