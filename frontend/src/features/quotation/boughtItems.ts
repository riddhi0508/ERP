import type { BomTemplateRow } from '@/models';

/**
 * Bought-out items (the "Bought Item List" group of the cost sheet).
 *
 * They now come from the uploaded Excel sheet, per equipment configuration:
 * upload_anfd_capacity.php saves each one into that configuration's BOM
 * table with its BOUGHT PRICE in the `bought_price` column (NULL for every
 * fabricated row), its full long name in `description`, and its `qty`.
 *
 * Gear box, main motor, hydraulic motor, stool and double mechanical seal are
 * NOT in here — they are priced from their own capacity tables and listed in
 * the group separately. The I-bolt for manhole is counted inside Manhole.
 */
export interface BoughtItem {
  description: string;
  /** Line price for this item as given in the sheet's BOUGHT PRICE / TOTAL PRICE column. */
  amount: number;
  qty?: number;
}

/**
 * The line amount of a bought-out item.
 *
 * The sheet column is "BOUGHT PRICE / TOTAL PRICE", so the value is taken as the
 * price of the whole line (quantity already included) and qty is shown beside it.
 * If your sheet ever holds a PER-UNIT price instead, change this to
 * `item.amount * (item.qty ?? 1)` (and see the matching note in QuotationPage's
 * `fixedItemsTotal`) — it is the only place that decides it.
 */
export function boughtLineAmount(item: BoughtItem): number {
  return item.amount;
}

/** True for a BOM template row that is a bought-out item (bought_price is only ever set on those). */
export function isBoughtRow(row: BomTemplateRow): boolean {
  const price = row.bought_price;
  return price !== undefined && price !== null && String(price).trim() !== '';
}

export function splitTemplateRows(rows: BomTemplateRow[]): { fabricated: BomTemplateRow[]; bought: BomTemplateRow[] } {
  const fabricated: BomTemplateRow[] = [];
  const bought: BomTemplateRow[] = [];
  for (const row of rows) (isBoughtRow(row) ? bought : fabricated).push(row);
  return { fabricated, bought };
}

/** Maps saved bought-out rows to cost-sheet items, keeping names unique (items are keyed by name). */
export function boughtItemsFromRows(rows: BomTemplateRow[]): BoughtItem[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const base = String(row.description ?? '').trim() || 'Bought-out item';
    const count = (seen.get(base.toUpperCase()) ?? 0) + 1;
    seen.set(base.toUpperCase(), count);
    return {
      description: count === 1 ? base : `${base} (${count})`,
      amount: Number(row.bought_price) || 0,
      qty: Math.max(1, Number(row.qty) || 1),
    };
  });
}

/**
 * The list that used to be hard-coded for every equipment. It is only used as
 * a fallback while a configuration has no bought-out items uploaded yet, so
 * existing capacities keep quoting exactly as before until their sheet is
 * re-uploaded. "Sankar" has no historical default — ₹0, editable.
 */
export const LEGACY_BOUGHT_ITEMS: BoughtItem[] = [
  { description: 'PowerPack [2 LEVER TYPE WITHOUT MOTOR & WITHOUT OIL] ', amount: 55000 },
  { description: 'Agi. Cylinder x2 (35 * 63 * 450 (HYDROMATIC MAKE)]', amount: 24000 },
  { description: 'Discharge Valve Cylinder [56 * 100 * 300 (HYDROMATIC MAKE)]', amount: 44000 },
  { description: 'Rotary Union [TECHNO SELA MAKE (1" SYPHON PIPE) IS2062)]', amount: 20000 },
  { description: 'Electric Panel', amount: 55000 },
  { description: 'Hydraulic Powerpack Oil [30 LTR approx.]', amount: 7500 },
  { description: 'Teflon Bush', amount: 2500 },
  { description: 'Nozzle', amount: 30000 },
  { description: 'Buffing', amount: 50000 },
  { description: 'Filter Cloth [10 MICRON P.P. WOVEN]', amount: 3500 },
  { description: 'Shaft Machining', amount: 10000 },
  { description: 'Blade Hub & DV ring M/C Charge', amount: 10000 },
  { description: 'Perforated Plate Drilling', amount: 18000 },
  { description: 'Insulation LRB Rockwool', amount: 5000 },
  { description: 'Accesserories', amount: 50000 },
  { description: 'Contractor', amount: 125000 },
];
