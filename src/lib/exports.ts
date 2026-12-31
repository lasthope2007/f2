import * as XLSX from 'xlsx';

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type Row = Record<string, string | number | null | undefined>;

/** Export rows to a real .xlsx workbook. */
export function exportXlsx(sheets: { name: string; rows: Row[] }[], filename: string): void {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const ws = rowsToSheet(sheet.rows);
    ws['!cols'] = Object.keys(sheet.rows[0] ?? {}).map((k) => ({ wch: Math.max(12, k.length + 4) }));
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31) || 'Sheet1');
  }
  const data = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  downloadBlob(new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), ensureExt(filename, '.xlsx'));
}

function rowsToSheet(rows: Row[]): XLSX.WorkSheet {
  const keys = Object.keys(rows[0] ?? {});
  const aoa: (string | number)[][] = [keys, ...rows.map((r) => keys.map((k) => (r[k] ?? '') as string | number))];
  return XLSX.utils.aoa_to_sheet(aoa);
}

/** Export rows to CSV (UTF-8 BOM so Excel shows Persian text correctly). */
export function exportCsv(rows: Row[], filename: string): void {
  const keys = Object.keys(rows[0] ?? {});
  const escape = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [keys.map(escape).join(','), ...rows.map((r) => keys.map((k) => escape(r[k])).join(','))];
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  downloadBlob(blob, ensureExt(filename, '.csv'));
}

export function ensureExt(filename: string, ext: string): string {
  return filename.toLowerCase().endsWith(ext) ? filename : `${filename}${ext}`;
}

export interface ParsedSheet {
  headers: string[];
  rows: Record<string, string>[];
}

/** Read the first sheet of a CSV/XLSX file into plain string rows. */
export async function readSpreadsheet(file: File): Promise<ParsedSheet> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const first = wb.SheetNames[0];
  if (!first) return { headers: [], rows: [] };
  const ws = wb.Sheets[first];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: '' });
  if (!aoa.length) return { headers: [], rows: [] };
  const headers = (aoa[0] as unknown[]).map((h) => String(h ?? '').trim());
  const rows = aoa.slice(1).filter((r) => (r as unknown[]).some((c) => String(c ?? '').trim() !== '')).map((r) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = String((r as unknown[])[i] ?? '').trim();
    });
    return obj;
  });
  return { headers, rows };
}
