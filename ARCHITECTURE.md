# Architecture

## Overview

F2 Accounting is a single-page application built with React + TypeScript + Vite. All business logic is separated from UI and from storage so the storage backend can be replaced later.

```
src/
├── lib/                 Pure domain layer (no React, no Dexie)
│   ├── models.ts        Data model types, labels, chart of accounts
│   ├── calc.ts          Invoice calculations, status rules, journal validation
│   ├── reports.ts       Dashboard, charts, financial reports, statements
│   ├── format.ts        Persian digits, money/date formatting, Jalali conversion
│   ├── validation.ts    Zod schemas with Persian messages
│   ├── exports.ts       XLSX / CSV export, spreadsheet import
│   └── db.ts            Dexie schema, default settings, seed data
├── data/                Data-access layer
│   ├── repository.ts    Repository class: all reads/writes + business operations + journal posting
│   ├── index.ts         App-wide repository singleton
│   └── dataset.ts       Loads a full snapshot for dashboards/reports
├── store/appStore.ts    Zustand store: settings, theme, toasts, db version, sidebar
├── hooks/               useData (live queries re-run on db version), useAction, useFormat
├── components/          Layout, GlobalSearch, reusable UI kit (ui.tsx)
├── pages/               Route-level screens (lazy-loaded)
└── test/                Vitest setup
```

### Layers and rules

1. **Domain (`lib/`)** — pure functions and types. No browser or database access. Fully unit-tested.
2. **Data access (`data/repository.ts`)** — the only place that touches IndexedDB. It enforces business rules inside Dexie transactions: unique invoice numbers, stock updates, double-entry posting, reversal entries, backup/restore. UI never writes to tables directly.
3. **State (`store/`)** — settings, theme, toast notifications and a global `version` counter. Every mutation calls `bump()`; `useData` re-runs queries when `version` changes (live updates).
4. **UI (`components/`, `pages/`)** — presentation only. It calls repository methods, shows Persian messages and formats values from settings.

### Future remote backend

The UI depends only on the repository API and the `Dataset` shape. To add a backend:

- Implement the same repository interface against an HTTP API (Cloudflare Workers + D1 are a natural fit). Keep `Repository` as the reference behaviour and contract tests.
- Keep `lib/calc.ts`, `lib/reports.ts` and `lib/validation.ts` shared between client and Worker (they are pure TypeScript).
- Replace the Dexie implementation (or add a sync engine that writes to Dexie for offline use and pushes changes to the Worker).
- Add authentication and role-based access in the Worker. Never place database credentials or private keys in frontend code; the browser should only hold a short-lived session token issued by a secure auth flow.

The current static build has **no** authentication. A client-side PIN would not be real security and is intentionally not presented as such.

## Accounting engine

Chart of accounts (`CHART_OF_ACCOUNTS`):

| Code | Name | Type |
|------|------|------|
| 1001..1010 | صندوق / بانک / تنخواه / حساب‌های مالی دلخواه | asset |
| 1101 | حساب‌های دریافتنی (بدهکاران) | asset |
| 1201 | موجودی کالا | asset |
| 1301 | مالیات پرداختنی/دریافتنی | asset |
| 2001 | حساب‌های پرداختنی (بستانکاران) | liability |
| 3001 | سرمایه و مانده افتتاحیه | equity |
| 4001 | درآمد فروش کالا و خدمات | income |
| 4090 | سایر درآمدها | income |
| 5001 | بهای تمام‌شده کالای فروش‌رفته | expense |
| 5090 | هزینه‌های عمومی و اداری | expense |

Automatic postings:

- **Sales / service invoice (on issue):** Dr 1101 (total), Cr 4001 (net + shipping), Cr 1301 (tax); Dr 5001 / Cr 1201 for cost of tracked goods. Stock decreases.
- **Return from sales / credit note:** reverse of the above (stock returns for `return_sales` only).
- **Purchase invoice:** Dr 1201 (tracked goods + shipping) / Dr 5090 (non-stock part), Dr 1301 (tax), Cr 2001 (total). Stock increases and weighted-average purchase cost is updated.
- **Return from purchase:** reverse of the purchase.
- **Invoice payment:** sales — Dr account / Cr 1101; purchase — Dr 2001 / Cr account. Overpayment and payment on non-settlement documents are rejected.
- **Cancellation:** only allowed when no payment exists. Stock movements are reversed and every open journal entry gets a reversal entry (`reversedBy`). Historical records are never edited or deleted.
- **Opening balances:** contacts and accounts post against 3001.
- **Income/expense transactions:** Dr/Cr account against 4090/5090. Deleting a manual transaction posts its reversal.
- **Check cashing:** received — Dr account / Cr 1101 plus an income transaction linked to the check; issued — Dr 2001 / Cr account plus an expense transaction.
- **Manual journal entries:** must balance (`validateJournal`); reversal only, no deletion.

Validation guarantees: every journal entry is checked by `validateJournal` (≥2 lines, non-negative, one-sided lines, debit = credit) before saving. `invoiceSchema`, `paymentSchema`, `checkSchema`, `transactionSchema`, `contactSchema`, `productSchema` and `accountSchema` reject invalid input with Persian messages.

Operational cash/bank balances (dashboard) are computed from account opening balances, transactions and invoice payments. Formal statements (trial balance, ledger, P&L) are computed from journal entries. The app states this distinction in the UI.

## Frontend

- **Routing:** React Router with `basename="/f2"`. Pages are code-split with `React.lazy`.
- **RTL & typography:** `<html dir="rtl" lang="fa">`, Vazirmatn via `@fontsource/vazirmatn`.
- **Responsive design:** sidebar becomes a drawer below `lg`; tables switch to stacked cards below `md`; forms use single-column grids on small screens; dialogs become bottom sheets on mobile. Breakpoints verified at 320–1920px.
- **Theming:** Tailwind `dark` class toggled by the store; preference saved in settings.
- **Accessibility:** semantic landmarks, labelled inputs, `aria-label` on icon buttons, focus-visible rings, focus trap and Escape handling in modals, `aria-live` toasts, 40px+ touch targets.
- **Print:** invoice print route (`/print/invoice/:id`) renders an A4 sheet only; `@media print` hides toolbars and app chrome.
- **PWA:** `vite-plugin-pwa` precaches the app shell and static assets (fonts, icons, JS, CSS). User data stays in IndexedDB and is never cached by the service worker. An offline indicator and update banner are shown in the layout.
