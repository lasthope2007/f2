# Testing

## Strategy

| Level | Tool | Location | Scope |
|-------|------|----------|-------|
| Unit | Vitest | `src/lib/*.test.ts` | Calculations, formatting, Jalali dates, journal validation, status rules |
| Integration | Vitest + fake-indexeddb | `src/data/repository.test.ts` | Repository workflows against a real Dexie database: stock, invoices, payments, cancellation, purchases, opening balances, transfers, checks, manual journals, backup/restore, reports |
| End-to-end | Playwright (Chromium) | `e2e/workflows.spec.ts` | Real browser flows against the production build: dashboard, Persian/RTL, customer/product/invoice/payment workflow, persistence, reports, print layout, backup/reset/restore, invalid backup, theme, global search, responsive widths 320–1920 |

## Commands

```bash
npm test              # Vitest (unit + integration)
npm run test:e2e      # Playwright; needs `npx playwright install chromium` once
```

`npm run build` also runs the TypeScript project build (`tsc -b`) before Vite.

## What is covered

**Financial calculations** (`calc.test.ts`): quantity × price, percentage and fixed discounts, tax on post-discount amount, shipping, partial payments, remaining balance, effective status (draft/issued/partially paid/paid/overdue), revenue sign for returns, balanced/unbalanced journal validation.

**Formatting & dates** (`format.test.ts`): Persian digit conversion, Persian number parsing, currency formatting (تومان/ریال), Jalali↔Gregorian conversion (including leap-year boundary), Jalali/Gregorian date input parsing, Persian text normalization.

**Workflows & integrity** (`repository.test.ts`):
- Create customer, supplier, product; issue sales invoice → stock decreases, journal posted, trial balance is balanced, COGS recorded.
- Duplicate invoice numbers rejected; issued invoices cannot be edited.
- Negative stock blocked unless enabled in settings.
- Partial payments update status and balances; overpayment rejected; invoice with payments cannot be cancelled.
- Cancellation posts reversal entries and restores stock.
- Purchase invoice increases stock, updates weighted-average cost, creates payable.
- Opening balances post to the ledger.
- Income/expense/transfer transactions and their deletion (with reversal) keep the trial balance balanced.
- Check cashing creates journal + account movement; final checks cannot change status.
- Manual journal balance enforcement and reversal.
- Backup export → reset → restore round trip; invalid backups rejected without data loss.
- Dashboard summary, profit & loss, monthly sales series and top products computed from actual records.

**Browser flows** (`e2e/workflows.spec.ts`): see the file. Tests use realistic but fictional data (no real customer information).

## Notes

- Unit/integration tests use separate database names per test, so they do not touch application data.
- Playwright runs against `vite preview` serving the production build at `http://127.0.0.1:4173/f2/`.
