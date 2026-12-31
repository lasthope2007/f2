import { repo } from './index';
import type { Dataset } from '../lib/reports';

/** Load every table that reports and dashboards need. */
export async function loadDataset(): Promise<Dataset> {
  const [invoices, transactions, products, contacts, accounts, journalEntries, ledgerAccounts, txCategories, settings] = await Promise.all([
    repo.listInvoices(),
    repo.listTransactions(),
    repo.listProducts(),
    repo.listContacts(),
    repo.listAccounts(),
    repo.database.journalEntries.toArray(),
    repo.listLedgerAccounts(),
    repo.listTxCategories(),
    repo.getSettings()
  ]);
  return { invoices, transactions, products, contacts, accounts, journalEntries, ledgerAccounts, txCategories, settings };
}
