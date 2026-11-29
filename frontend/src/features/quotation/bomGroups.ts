import type { BomItem } from '@/models';
import { isLimpetItem, normalizeDescriptionForWeightLookup } from './anfdCalculations';

/**
 * The collapsible rows of the quotation cost sheet (replaces the old single
 * "Vessel" row). Each BOM line is filed under a group by its DESCRIPTION.
 *
 * Manhole, Discharge Valve and the Bought Item List are not listed here —
 * they are built from their own data (see QuotationPage), not from BOM rows.
 *
 * To move an item between groups, or add a new one, edit `members` below:
 * names are matched ignoring case, spaces, punctuation, a trailing "(...)"
 * size/ID, and the known spelling variants (PATTA/PATTI, LINING/LINNING,
 * VERTIVAL/VERTICAL) — so "I-BEAM", "I BEAM" and "IBEAM" are the same item.
 */
export interface BomGroupDef {
  key: string;
  label: string;
  members: string[];
  /**
   * When true and the group holds exactly ONE row, the cost sheet shows that row
   * directly on the main list (no expand arrow / sub-list). With 2+ rows it
   * behaves like any other collapsible group.
   */
  flat?: boolean;
}

export const BOM_GROUPS: BomGroupDef[] = [
  { key: 'dish', label: 'Dish', members: ['DISH'], flat: true },
  { key: 'shell', label: 'Shell', members: ['SHELL'], flat: true },
  // Also catches any other *LIMPET* row not claimed by a group below — see bomGroupKey().
  { key: 'limpet', label: 'Limpet', members: ['LIMPET'], flat: true },
  {
    key: 'bottom',
    label: 'Bottom',
    members: [
      'BOTTOM LIMPET', 'BOTTOM PLATE', 'PERFORATED PLATE', 'BOTTOM SKIRT SHELL CLADDING',
      'BOTTOM SHELL LINNING', 'BOTTOM SHELL LINING', 'I BEAM',
      'BOTTOM HEADER VERTICAL PIPE', 'BOTTOM HEADER HORIZONTAL PIPE',
      'CLOTH FIXING PATTA', 'CLOTH FIXING PATTI', 'BAR FOR CLOTH FIXING',
    ],
  },
  { key: 'spray-pipe', label: 'Spray Pipe', members: ['SPRAY PIPE', 'SPRAY PIPE FLANGE'] },
  {
    key: 'legs',
    label: 'Legs',
    members: ['LEG PIPE', 'LEG BASE BOLTING PLATE', 'LEG BASE PLATE'],
  },
  {
    key: 'thermowell',
    label: 'Thermowell & Material Sampler',
    members: ['THERMOWELL & MATERIAL SAMPLER'],
    flat: true,
  },
  {
    key: 'insulation',
    label: 'Insulation',
    members: ['INSULATION SHELL PLATE', 'INSULATION CLOSING PLATE'],
  },
  {
    key: 'shaft-blade',
    label: 'Shaft & Blade Assembly',
    members: ['SHAFT', 'SHAFT FLANGE', 'SHAFT INSIDE PIPE', 'BLADE HUB', 'BLADE PLATE', 'PIPE FOR BLADE'],
  },
  {
    key: 'stool-assembly',
    label: 'Stool Assembly',
    members: [
      'PAD PLATE', 'PAD PLATE INNER LINER', 'PAD PLATE OUTER SUPPORT PLATE',
      'SEAL PLATE', 'STOOL COVER PLATE',
    ],
  },
  // Every BOM row whose description starts with "P.C." lands here — matched by
  // that prefix in bomGroupKey(), so `members` stays empty.
  { key: 'product-collector', label: 'Product Collector', members: [] },
];

/** Descriptions beginning "P.C." (any spacing/case, e.g. "P.C. PIPE", "p. c. flange"). */
const PRODUCT_COLLECTOR_PREFIX = /^\s*P\s*\.\s*C\s*\./i;

/** Anything the groups above don't recognise (other equipment, custom rows) — shown only when non-empty. */
export const OTHER_BOM_GROUP: BomGroupDef = { key: 'other', label: 'Other Components', members: [] };

function matchKey(description: string): string {
  return normalizeDescriptionForWeightLookup(description).replace(/[^A-Z0-9]/g, '');
}

const GROUP_BY_MEMBER = new Map<string, string>();
for (const group of BOM_GROUPS) {
  for (const member of group.members) GROUP_BY_MEMBER.set(matchKey(member), group.key);
}

export function bomGroupKey(item: Pick<BomItem, 'description' | 'category'>): string {
  if (PRODUCT_COLLECTOR_PREFIX.test(item.description)) return 'product-collector';
  const explicit = GROUP_BY_MEMBER.get(matchKey(item.description));
  if (explicit) return explicit;
  // e.g. a limpet row with a size in its name that isn't listed above
  if (isLimpetItem(item)) return 'limpet';
  return OTHER_BOM_GROUP.key;
}

export interface BomGroupView {
  def: BomGroupDef;
  items: BomItem[];
  total: number;
}

/** Splits the flat BOM into the groups above, in display order, skipping empty ones. */
export function groupBomItems(items: BomItem[]): BomGroupView[] {
  const buckets = new Map<string, BomItem[]>();
  for (const item of items) {
    const key = bomGroupKey(item);
    const list = buckets.get(key);
    if (list) list.push(item);
    else buckets.set(key, [item]);
  }
  return [...BOM_GROUPS, OTHER_BOM_GROUP]
    .map((def) => {
      const groupItems = buckets.get(def.key) ?? [];
      return { def, items: groupItems, total: groupItems.reduce((sum, item) => sum + item.amount, 0) };
    })
    .filter((group) => group.items.length > 0);
}
