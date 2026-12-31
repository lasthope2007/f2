# Database & Storage

## Storage engine

IndexedDB via **Dexie.js** (`src/lib/db.ts`). Database name: `f2-accounting`, schema version 1. All data stays in the user's browser on the current device.

## Tables

| Table | Key | Purpose |
|-------|-----|---------|
| `settings` | `id` (`'app'`) | Business profile, currency, tax defaults, invoice prefixes/counters, template, payment methods, theme |
| `contacts` | `++id` | Customers and suppliers, opening balances |
| `productCategories` | `++id` | Product/service categories |
| `products` | `++id` | Products and services, prices, stock, minimum stock |
| `stockMovements` | `++id` | Every stock change (in/out/adjust) with reference and cost |
| `invoices` | `++id` | All invoice types, items, totals inputs, payments, status, archive flag |
| `accounts` | `++id` | Cash, bank, petty, custom financial accounts + ledger code |
| `txCategories` | `++id` | Income/expense categories |
| `transactions` | `++id` | Income, expense and transfer records |
| `checks` | `++id` | Received/issued checks with history |
| `ledgerAccounts` | `code` | Chart of accounts |
| `journalEntries` | `++id` | Balanced double-entry journals with `reversedBy` link |
| `activities` | `++id` | Audit/activity log (bounded to ~300 entries) |

Indexes are defined in `src/lib/db.ts`. All monetary values are stored as numbers in the configured currency unit (rounded to 2 decimals where computed). Dates are ISO `YYYY-MM-DD` strings (Gregorian) and are displayed in Jalali by default.

## Migrations

Dexie schema versions are declared with `this.version(n).stores({...})`. To change the schema:

1. Add a new `this.version(n+1).stores(...)` block (never edit an old version).
2. Add `.upgrade(tx => ...)` if data transformation is needed.
3. Keep the repository API stable or migrate consumers.

Version 1 is the initial schema.

## Integrity rules enforced in `Repository`

- Invoice numbers are unique (checked before insert/update); counters advance automatically.
- Issued invoices cannot be edited or deleted — only cancelled via reversal entries or adjusted with return/credit notes.
- Stock cannot go negative unless `settings.allowNegativeStock` is true.
- Products/contacts/accounts referenced by documents cannot be deleted.
- Payments cannot exceed the remaining balance; payments require an issued settlement invoice.
- Journal entries must balance; posted entries are never edited or deleted (reversal only).
- Opening balances post balanced journal entries.
- Selection/delete operations run inside Dexie `rw` transactions.

## Backup & restore

- **Export:** `Repository.exportBackup()` returns JSON `{ app: 'f2-accounting', version: 1, exportedAt, data: { all tables } }`.
- **Restore:** `Repository.restoreBackup(raw)` validates structure (`validateBackup`), then clears and bulk-loads all tables in a single transaction, re-seeds missing reference data, and logs the restore. Invalid files throw before any data is touched. The UI requires explicit confirmation.
- **CSV/XLSX import:** Products can be imported from XLSX/CSV (`readSpreadsheet`); duplicate codes and empty names are skipped with a Persian log.

## Known limitations

- IndexedDB storage is device/browser specific and can be cleared by the user or the browser. Regular JSON backups are essential.
- No encryption at rest beyond browser storage protections.
- No multi-user access, roles or remote sync in this static build.
