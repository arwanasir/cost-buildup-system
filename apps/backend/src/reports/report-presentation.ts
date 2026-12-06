/**
 * Presentation helpers so report output is readable by non-technical users:
 * friendly column headings, no internal IDs, and no raw JSON in cells.
 */

const ACRONYMS: Record<string, string> = {
  etb: 'ETB',
  ci: 'CI',
  lc: 'LC',
  hs: 'HS',
  vat: 'VAT',
  bl: 'B/L',
  eta: 'ETA',
  po: 'PO',
  grn: 'GRN',
  erp: 'ERP',
  kg: 'kg',
  cbm: 'CBM',
  qty: 'Qty',
  pct: '%',
  percent: '%',
};

/** Prefixes that only group columns and add nothing for the reader. */
const GROUPING_PREFIXES = new Set([
  'categoryTotals',
  'percentages',
  'categories',
  'perUnitBreakdown',
  'allocations',
]);

function words(text: string): string {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => {
      const lower = w.toLowerCase();
      if (ACRONYMS[lower]) return ACRONYMS[lower];
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ');
}

/** "customsDutyPct" -> "Customs Duty %", "categoryTotals.Customs Duty" -> "Customs Duty". */
export function columnLabel(key: string): string {
  const dot = key.indexOf('.');
  if (dot > -1) {
    const prefix = key.slice(0, dot);
    const rest = key.slice(dot + 1);
    // Category names are already human text; keep them untouched.
    if (prefix === 'categoryTotals') return rest;
    if (GROUPING_PREFIXES.has(prefix)) return columnLabel(rest);
    return `${words(prefix)} – ${columnLabel(rest)}`;
  }
  return words(key).replace(/\s+%/g, ' %');
}

export function sectionLabel(section: string): string {
  return words(section);
}

/** Internal identifiers are noise in a report. */
export function isInternalIdColumn(key: string): boolean {
  const last = key.split('.').pop() as string;
  return last === 'id' || /Id$/.test(last) || /_id$/.test(last);
}

const ARRAY_LABEL_KEYS = [
  'poNumber',
  'shipmentNumber',
  'lcNumber',
  'itemName',
  'name',
];

/**
 * A list of records becomes a readable comma-separated summary (for example the
 * PO numbers on an LC). Lists with nothing human-readable to show become
 * undefined so the column is dropped instead of dumping JSON.
 */
export function summariseArray(values: unknown[]): string | undefined {
  const labels: string[] = [];
  for (const item of values) {
    if (item === null || item === undefined) continue;
    if (typeof item !== 'object') {
      labels.push(String(item));
      continue;
    }
    const key = ARRAY_LABEL_KEYS.find(
      (k) => typeof (item as any)[k] === 'string' && (item as any)[k],
    );
    if (key) labels.push((item as any)[key]);
  }
  return labels.length ? labels.join(', ') : undefined;
}
