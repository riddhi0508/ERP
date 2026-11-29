import type { BomItem, MaterialRate } from '@/models';

export const MOC_OPTIONS = ['SS 316', 'SS 304', 'IS 2062'] as const;
export const MATERIAL_TYPE_OPTIONS = ['PLATE', 'PATTA', 'CIRCLE', 'PIPE SEAMLESS', 'PIPE ERW', 'ROD', 'CASTING', 'PIPE'] as const;

const CAPACITY_VOLUMES_LTR: Record<string, { working: number; cake: number }> = {
  '1KL': { working: 1000, cake: 400 },
  '1.5KL': { working: 1500, cake: 600 },
  '2KL': { working: 2000, cake: 800 },
  '3KL': { working: 3000, cake: 1200 },
  '5KL': { working: 5000, cake: 1900 },
  '6KL': { working: 6000, cake: 2550 },
  '7KL': { working: 7000, cake: 3150 },
  '10KL': { working: 10000, cake: 4300 },
};

export function capacityVolumes(capacity?: string): { working: number; cake: number } | null {
  if (!capacity) return null;
  return CAPACITY_VOLUMES_LTR[capacity.replace(/\s/g, '').toUpperCase()] ?? null;
}

// Same alias table as DESCRIPTION_ALIASES in api/upload_anfd_capacity.php —
// KEEP THESE TWO IN SYNC. The upload script matches an uploaded sheet's
// description against the anfd_3kl reference using these aliases, but then
// inserts the SHEET'S OWN original spelling into the database (by design —
// see that file's comments), not the reference's canonical spelling. That
// means a fetched BOM row can legitimately read "BOTTOM SHELL LINING"
// (correct spelling, from the sheet) even though the weight-formula lookup
// below was written against "BOTTOM SHELL LINNING" (the reference table's
// typo). Without normalizing the same way here, every such row silently
// fell through to a 0 weight (and therefore a 0 price) — normalizing with
// the identical alias table + paren-stripping fixes that for every
// capacity, not just whichever one happens to spell things the same as the
// 3KL reference.
const DESCRIPTION_ALIASES: Record<string, string> = {
  'CLOTH FIXING PATTA': 'CLOTH FIXING PATTI',
  'BOTTOM HEADER VERTIVAL PIPE': 'BOTTOM HEADER VERTICAL PIPE',
  'BOTTOM SHELL LINING': 'BOTTOM SHELL LINNING',
};

/**
 * Normalizes a description for WEIGHT-FORMULA LOOKUP purposes only (never
 * used for display — the item's own `description` is left untouched).
 * Mirrors normalizeForMatch() in api/upload_anfd_capacity.php: collapses
 * whitespace, uppercases, strips a trailing "(...)" block (so a capacity's
 * own ID/OD in parentheses — e.g. "(2750 ID)" on a 5 KL sheet vs the
 * reference's "(2250 ID)" — doesn't block the match), then applies the
 * alias table above.
 */
export function normalizeDescriptionForWeightLookup(description: string): string {
  let s = description.replace(/\s+/g, ' ').trim().toUpperCase();
  // Strip one or more trailing "(...)" blocks, e.g. "FOO (2250 ID)" -> "FOO"
  while (/\s*\([^)]*\)\s*$/.test(s)) {
    s = s.replace(/\s*\([^)]*\)\s*$/, '').trim();
  }
  return DESCRIPTION_ALIASES[s] ?? s;
}

export function isLimpetItem(item: Pick<BomItem, 'description' | 'category'>): boolean {
  return item.category?.trim().toUpperCase() === 'LIMPET'
    || item.description.trim().toUpperCase().includes('LIMPET');
}

function isShaftItem(item: Pick<BomItem, 'description'>): boolean {
  return item.description.trim().toUpperCase() === 'SHAFT';
}

export function iBeamWeight(capacity?: string): number | null {
  switch (capacity?.trim()) {
    case '3 KL': return 245;
    case '5 KL': return 735;
    default: return null;
  }
}

export interface AssemblyItem {
  id: string;
  description: string;
  material: string;
  materialType: string;
  weight: number;
  qty: number;
}

export const MANHOLE_IDS = ['400', '450', '500'] as const;
export type ManholeId = typeof MANHOLE_IDS[number];

// quotation_anf.dart's manhole component set — Manhole Shell, Shell Flange,
// Cover Dish, and RF Pad — varies by manhole bore ID (400/450/500 ID), each
// with its own weight. All rows are SS 316 / PLATE.
const MANHOLE_ITEM_WEIGHTS: Record<ManholeId, [string, number][]> = {
  '400': [
    ['MANHOLE SHELL', 17], ['MANHOLE SHELL FLANGE', 50],
    ['MANHOLE COVER DISH', 14], ['MANHOLE RF PAD', 9],
  ],
  '450': [
    ['MANHOLE SHELL', 19], ['MANHOLE SHELL FLANGE', 55],
    ['MANHOLE COVER DISH', 16], ['MANHOLE RF PAD', 10],
  ],
  '500': [
    ['MANHOLE SHELL', 21], ['MANHOLE SHELL FLANGE', 60],
    ['MANHOLE COVER DISH', 18], ['MANHOLE RF PAD', 9],
  ],
};

// quotation_anf.dart's getManHoleId() — capacity -> default manhole bore ID.
export function defaultManholeId(capacity?: string): ManholeId {
  switch (capacity?.trim()) {
    case '1 KL':
    case '1.5 KL':
    case '2 KL': return '400';
    case '3 KL': return '450';
    case '5 KL':
    case '6 KL':
    case '7 KL':
    case '10 KL': return '500';
    default: return '400';
  }
}

export const manholeItems = (id: ManholeId = '400'): AssemblyItem[] =>
  MANHOLE_ITEM_WEIGHTS[id].map(([name, weight], index) => ({
    id: `mh-${id}-${index}`,
    description: `${id} ID ${name}`,
    material: 'SS 316',
    materialType: 'PLATE',
    weight,
    qty: 1,
  }));

// "I Bolt For Manhole" is priced differently from every other manhole
// component: no weight/rate — just Length × Qty = amount, both directly
// editable, defaulting per manhole bore ID.
export interface ManholeBoltSpec {
  length: number;
  qty: number;
}

export interface DischargeValveAccessorySpecs {
  bolt: ManholeBoltSpec;
  hosePipe: ManholeBoltSpec;
}

export function defaultDischargeValveAccessorySpecs(): DischargeValveAccessorySpecs {
  return {
    bolt: { length: 700, qty: 6 },
    hosePipe: { length: 1500, qty: 2 },
  };
}

// No stated default for 400 ID yet — starts at 0/0 (editable) until provided.
const MANHOLE_BOLT_DEFAULTS: Record<ManholeId, ManholeBoltSpec> = {
  '400': { length: 500, qty: 4 },
  '450': { length: 650, qty: 8 },
  '500': { length: 800, qty: 12 },
};

export function defaultManholeBolt(id: ManholeId): ManholeBoltSpec {
  return MANHOLE_BOLT_DEFAULTS[id];
}

// Discharge valve component set, structured the same way as the manhole set
// above: it varies by bore ID (400/450/500). Only the 400 ID data has been
// supplied so far — '450' and '500' are empty until those weights are given,
// so dischargeValveItems() for those IDs returns no rows rather than
// guessing at values.
const DISCHARGE_VALVE_ITEM_WEIGHTS: Record<ManholeId, [string, string, string, number][]> = {
  '400': [
    ['D.V.RING', 'SS 316', 'CASTING', 58],
    ['D.V.SHELL', 'SS 316', 'PLATE', 24],
    ['D.V.SHELL FLANGE & PLUG', 'SS 316', 'CIRCLE', 55],
    ['D.V.COVER', 'SS 316', 'CIRCLE', 44],
    ['D.V.PLUG BACK PLATE', 'SS 316', 'CIRCLE', 16],
    ['D.V.PLUG SHELL PLATE', 'SS 316', 'PLATE', 16],
    ['HAND HOLE PIPE', 'SS 316', 'PIPE', 5],
    ['HAND HOLE COVER', 'SS 316', 'CIRCLE', 4],
    ['GUIDE ROD', 'SS 316', 'ROD', 1],
    ['DV CHUITE PLATE', 'SS 316', 'PLATE', 5],
    ['DV CHUITE FLANGE', 'SS 316', 'CIRCLE', 5],
    ['D.V. HINGE', 'SS 304', 'PLATE', 12],
    ['D.V. COVER', 'SS 304', 'CIRCLE', 10],
  ],
  '450': [],
  '500': [],
};

// Discharge valve bore ID follows the same capacity mapping as the manhole,
// since both are keyed off the same 400/450/500 bore sizing.
export const defaultDischargeValveId = defaultManholeId;

export const dischargeValveItems = (id: ManholeId = '400'): AssemblyItem[] =>
  DISCHARGE_VALVE_ITEM_WEIGHTS[id].map(([description, material, materialType, weight], index) => ({
    id: `dv-${id}-${index}`,
    description,
    material,
    materialType,
    weight,
    qty: 1,
  }));

// Blade hub is keyed by tank capacity (not bore ID) — one casting item whose
// weight changes with capacity. Only 3 KL and 5 KL weights have been
// supplied so far; other capacities return no item until given.
const BLADE_HUB_WEIGHT_BY_CAPACITY: Partial<Record<string, number>> = {
  '3 KL': 28,
  '5 KL': 35,
};

export function bladeHubItems(capacity?: string): AssemblyItem[] {
  const weight = capacity ? BLADE_HUB_WEIGHT_BY_CAPACITY[capacity] : undefined;
  if (weight === undefined) return [];
  return [{
    id: 'blade-hub',
    description: 'BLADE HUB',
    material: 'SS 316',
    materialType: 'CASTING',
    weight,
    qty: 1,
  }]; 
}

// Filter bag is priced as a flat amount per capacity (no weight × rate
// calculation) — description and amount are both fixed, not derived.
// Only the 3 KL spec has been supplied so far.
export interface FlatPriceItem {
  id: string;
  description: string;
  qty: number;
  amount: number;
}

const FILTER_BAG_SPEC_BY_CAPACITY: Partial<Record<string, { description: string; amount: number }>> = {
  '3 KL': { description: 'FILTER BAG [ 155 ID x 700 LG. (5 MICRON) ]', amount: 750 },
  '5 KL': { description: 'FILTER BAG [ 190 ID x 900 LG. (5 MICRON) ]', amount: 1500 },
  // '5 KL': not provided yet
};

export function filterBagItem(capacity?: string): FlatPriceItem | null {
  const spec = capacity ? FILTER_BAG_SPEC_BY_CAPACITY[capacity] : undefined;
  if (!spec) return null;
  return { id: 'filter-bag', description: spec.description, qty: 1, amount: spec.amount };
}

export function flatPriceItemAmount(item: FlatPriceItem): number {
  return Number((item.amount).toFixed(2));
}

export function normalizeMoc(value: string): string {
  const compact = value.replace(/\s/g, '').toUpperCase();
  if (compact === 'SS316') return 'SS 316';
  if (compact === 'SS304') return 'SS 304';
  if (compact === 'IS2062') return 'IS 2062';
  return value.trim();
}

// Some BOM sheets use alternate words for the same material type the app
// already knows how to price — e.g. a flat panel called "Sheet" instead of
// "Plate", a "Flange" (which is cut from plate stock, priced the same as
// plate), or round stock called "Bar" instead of "Rod". Without mapping
// these to the canonical MATERIAL_TYPE_OPTIONS name, rateFor() below still
// finds a price (it falls back to the bare MOC rate), but silently misses
// any type-specific rate override in the material rate master list (e.g.
// an explicit "ROD SS 304" row priced differently from plain "SS 304"),
// and the category shown in the UI doesn't match the dropdown's own
// options. Add more pairs here as more sheet-specific wording turns up.
const MATERIAL_TYPE_ALIASES: Record<string, string> = {
  SHEET: 'PLATE',
  FLANGE: 'PLATE',
  BAR: 'ROD',
};

export function normalizeMaterialType(value: string | undefined): string {
  const upper = (value ?? '').trim().toUpperCase();
  return MATERIAL_TYPE_ALIASES[upper] ?? (value ?? '').trim();
}

export function densityForMoc(moc: string): number {
  switch (normalizeMoc(moc)) {
    case 'SS 316':
    case 'SS 304': return 8.15;
    case 'IS 2062': return 7.8;
    default: return 8.2;
  }
}

export function baseDiameter(capacity?: string): number {
  switch (capacity) {
    case '1 KL': return 1250;
    case '1.5 KL': return 1500;
    case '2 KL': return 1600;
    case '3 KL': return 2000;
    case '5 KL': return 2500;
    case '6 KL': return 2700;
    case '7 KL': return 3000;
    case '10 KL': return 3500;
    default: return 1250;
  }
}

export function dishType(capacity?: string): 'Ellipsoidal' | 'Torispherical' {
  return capacity === '5 KL' ? 'Ellipsoidal' : 'Torispherical';
}

export function shellThickness(capacity?: string): number {
  return capacity === '5 KL' ? 8 : 6;
}

function pipeFactor(size = '', schedule = ''): number {
  const factors: Record<string, Record<string, number>> = {
    'SCH-40': { '25NB': 3, '40NB': 4.5, '50NB': 6, '80NB': 12, '100NB': 16 },
    'SCH-10': { '150NB': 26, '200NB': 34, '250NB': 42, '300NB': 50 },
  };
  return factors[schedule]?.[size] ?? 0;
}

const samplerDescriptions = new Set([
  'THERMOWELL & MATERIAL SAMPLER', 'SPRAY PIPE FLANGE', 'P.C. TOP COVER', 'P.C. FLANGE',
  'P.C. INSIDE RING', 'SHAFT FLANGE', 'BOTTOM PLATE','PAD PLATE','SEAL PLATE',
].map(normalizeDescriptionForWeightLookup));
const limpetDescriptions = new Set([
  'LIMPET', 'BOTTOM LIMPET', 'BOTTOM SKIRT SHELL CLADDING', 'BOTTOM SHELL LINNING',
  'CLOTH FIXING PATTI', 'PERFORATED PLATE', 'INSULATION SHELL PLATE(2250 ID)',
  'INSULATION CLOSING PLATE', 'LEG BASE BOLTING PLATE', 'LEG BASE PLATE', 'BLADE PLATE',
  'P.C. JKT CLOSURE', 'P.C. PERFORATED PIPE','PAD PLATE INNER LINER', 'PAD PLATE OUTER SUPPORT PLATE','STOOL COVER PLATE',
].map(normalizeDescriptionForWeightLookup));
const pipeDescriptions = new Set([
  'BOTTOM HEADER VERTICAL PIPE', 'BOTTOM HEADER HORIZONTAL PIPE', 'SPRAY PIPE', 'LEG PIPE',
  'SHAFT INSIDE PIPE', 'PIPE FOR BLADE', 'P.C. MAIN SHELL (220 OD)', 'P.C. JACKET SHELL (273 OD)',
].map(normalizeDescriptionForWeightLookup));

/** Exact calculation rules ported from quotation_anf.dart. Dimensions are mm, density is g/cm³, output is kg. */
export function hasCalculatedDishAndShell(product?: string): boolean {
  return product === 'ANF' || product === 'ANFD';
}

export function calculatedWeight(item: BomItem, capacity?: string, product?: string): number {
  const description = normalizeDescriptionForWeightLookup(item.description);
  const usesDishAndShellFormula = hasCalculatedDishAndShell(product);
  const isDishOrShell = description === 'DISH' || description === 'SHELL';

  // Prefer a real, GIVEN weight over any guessed dimensional formula below.
  // upload_anfd_capacity.php now captures each row's actual weight straight
  // from the uploaded sheet's SS316/SS304/IS2062 "WT (Kg)" column (matched
  // to that row's own MOC) — the estimator has already worked out the
  // correct weight for that specific item at that specific capacity, which
  // is inherently more reliable than a reverse-engineered formula. ANF and
  // ANFD use a live geometry formula for their synthetic DISH/SHELL rows;
  // other products use the weight supplied in their uploaded sheet.
  if ((!isDishOrShell || !usesDishAndShellFormula) && item.weight && item.weight > 0) {
    return item.weight;
  }

  const thickness = item.thickness ?? 0;
  const width = item.widthHeight ?? 0;
  const length = item.lengthCf ?? 0;
  const qty = item.qty ?? 1;
  const density = densityForMoc(item.material);
  const id = baseDiameter(capacity);
  let weight: number | null = null;

  if (usesDishAndShellFormula && description === 'DISH') {
    const developedDiameter = id * (capacity === '5 KL' ? 1.17 : 1.11) + 100;
    weight = (3.142 * (developedDiameter / 2) ** 2 * thickness * density) / 1_000_000;
  } else if (usesDishAndShellFormula && description === 'SHELL') {
    const shellHeight = capacity === '5 KL' ? 900 : 1100;
    weight = ((id + thickness) * 3.142 * thickness * shellHeight * density * qty) / 1_000_000;
  } else if (description === 'BAR FOR CLOTH FIXING' || description === 'SHAFT') {
    weight = (0.7854 * thickness ** 2 * density * length * qty) / 1_000_000;
  } else if (samplerDescriptions.has(description)) {
    weight = (0.7854 * thickness * length ** 2 * density * qty) / 1_000_000;
  } else if (limpetDescriptions.has(description)) {
    weight = (width * length * thickness * density * qty) / 1_000_000;
  } else if (pipeDescriptions.has(description)) {
    weight = (length * qty * pipeFactor(item.size, item.schedule)) / 1000;
  }
  return Number((weight ?? item.weight ?? 0).toFixed(3));
}

/** Human-readable audit text for the calculation displayed in the quotation. */
export function weightCalculationSource(item: BomItem, capacity?: string, product?: string): string {
  const description = normalizeDescriptionForWeightLookup(item.description);
  const qty = item.qty ?? 1;
  const isDishOrShell = description === 'DISH' || description === 'SHELL';
  const usesDishAndShellFormula = hasCalculatedDishAndShell(product);
  if ((!isDishOrShell || !usesDishAndShellFormula) && item.weight && item.weight > 0) {
    return `Given weight from uploaded sheet (${item.material} WT column)`;
  }
  if (usesDishAndShellFormula && description === 'DISH') return `Calculated from ${baseDiameter(capacity)} mm diameter and ${item.thickness ?? 0} mm thickness`;
  if (usesDishAndShellFormula && description === 'SHELL') return `Calculated from ${baseDiameter(capacity)} mm diameter, ${item.thickness ?? 0} mm thickness and quantity ${qty}`;
  if (description === 'BAR FOR CLOTH FIXING' || description === 'SHAFT') return `Calculated from round-bar formula and quantity ${qty}`;
  if (samplerDescriptions.has(description)) return `Calculated from component dimensions and quantity ${qty}`;
  if (limpetDescriptions.has(description)) return `Calculated from width × length × thickness × quantity ${qty}`;
  if (pipeDescriptions.has(description)) return `Calculated from pipe factor and quantity ${qty}`;
  return 'Manual/template weight (counted once; quantity is already included when entered)';
}

function normal(value: string): string { return value.replace(/[ _-]/g, '').toUpperCase(); }

// price_details_page.dart's _refreshPrices() derives every material-type's
// rate from the base MOC price plus a fixed ₹/kg offset (e.g. patta =
// ss/is price + 10, circle = +50, seamless pipe = +150). ROD and PLATE have
// no offset — they ARE the base MOC price. Ported verbatim here so changing
// a BOM line's Material Type actually changes its rate, the same as the
// Flutter app, instead of silently falling back to the bare MOC price.
const MATERIAL_TYPE_OFFSETS: Record<string, number> = {
  PLATE: 0,
  ROD: 0,
  PATTA: 10,
  CIRCLE: 30,
  'PIPE ERW': 50,
  'PIPE SEAMLESS': 150, 
  CASTING: 100,
  // Discharge valve's "HAND HOLE PIPE" is specced as a bare "PIPE" type
  // (not ERW or SEAMLESS) — offset unconfirmed, defaulting to 0 until given.
  PIPE: 0,
};

const MOC_VALUES = ['SS 316', 'SS 304', 'IS 2062'] as const;
export type MocRateOverrides = Partial<Record<(typeof MOC_VALUES)[number], number>>;

/** Applies quotation-only base-MOC changes while preserving type-specific master-rate differences. */
export function applyMocRateOverrides(rates: MaterialRate[], overrides: MocRateOverrides): MaterialRate[] {
  const materialTypes = [...MATERIAL_TYPE_OPTIONS, ...Object.keys(MATERIAL_TYPE_ALIASES)];
  const adjustedRates = rates.map((rate) => {
    const materialName = normal(rate.material);
    const moc = MOC_VALUES.find((candidate) => (
      materialName === normal(candidate)
      || materialTypes.some((type) => {
        const canonicalType = normalizeMaterialType(type);
        return materialName === normal(`${canonicalType} ${candidate}`)
          || materialName === normal(`${candidate} ${canonicalType}`);
      })
    ));
    const override = moc ? overrides[moc] : undefined;
    if (moc === undefined || override === undefined) return rate;

    const baseRate = Number(rates.find((entry) => normal(entry.material) === normal(moc))?.price) || 0;
    const isBaseRate = materialName === normal(moc);
    return {
      ...rate,
      price: isBaseRate ? override : (Number(rate.price) || 0) + override - baseRate,
    };
  });

  for (const moc of MOC_VALUES) {
    if (overrides[moc] !== undefined && !rates.some((rate) => normal(rate.material) === normal(moc))) {
      adjustedRates.push({ id: 0, material: moc, price: overrides[moc] });
    }
  }
  return adjustedRates;
}

/**
 * Uses the material master for an explicit type + MOC rate when present
 * (e.g. a row literally named "PATTA SS 316"), so the master list can still
 * override anything. Otherwise falls back to base MOC price + the
 * type's fixed offset — ported from price_details_page.dart — instead of
 * ignoring the material type entirely.
 */
export function rateFor(materialType: string | undefined, moc: string, rates: MaterialRate[]): number {
  const canonicalMoc = normalizeMoc(moc);
  const type = normalizeMaterialType(materialType).toUpperCase() || 'PLATE';
  if (type === 'LIMPET') {
    const baseMatch = rates.find((rate) => normal(rate.material) === normal(canonicalMoc));
    return baseMatch ? Number(baseMatch.price) || 0 : 0;
  }

  const explicitCandidates = [
    `${type} ${canonicalMoc}`, `${canonicalMoc} ${type}`,
  ].map(normal);
  for (const candidate of explicitCandidates) {
    const match = rates.find((rate) => normal(rate.material) === candidate);
    if (match) return Number(match.price) || 0;
  }

  const baseMatch = rates.find((rate) => normal(rate.material) === normal(canonicalMoc));
  const base = baseMatch ? Number(baseMatch.price) || 0 : 0;
  const offset = MATERIAL_TYPE_OFFSETS[type] ?? 0;
  return base + offset;
}

export function calculatedAmount(item: BomItem, capacity: string | undefined, rates: MaterialRate[], product?: string): number {
  const weight = calculatedWeight(item, capacity, product);
  const pricingType = isShaftItem(item)
    ? 'SHAFT'
    : isLimpetItem(item)
      ? 'LIMPET'
      : item.category;
  const rate = item.description.trim().toUpperCase() === 'P.C. PERFORATED PIPE'
    ? rateFor('PIPE SEAMLESS', 'SS 316', rates)
    : rateFor(pricingType, item.material, rates);
  return Number((weight * rate).toFixed(2));
}

export function recalculateItem(item: BomItem, capacity: string | undefined, rates: MaterialRate[], product?: string): BomItem {
  const weight = calculatedWeight(item, capacity, product);
  const pricingType = isShaftItem(item)
    ? 'SHAFT'
    : isLimpetItem(item)
      ? 'LIMPET'
      : item.category;
  const rate = item.description.trim().toUpperCase() === 'P.C. PERFORATED PIPE'
    ? rateFor('PIPE SEAMLESS', 'SS 316', rates)
    : rateFor(pricingType, item.material, rates);
  return {
    ...item,
    material: normalizeMoc(item.material),
    category: item.category ? normalizeMaterialType(item.category) : item.category,
    weight,
    rate,
    amount: calculatedAmount({ ...item, weight, rate }, capacity, rates, product),
  };
}

export function assemblyAmount(item: AssemblyItem, rates: MaterialRate[]): number {
  return Number((item.weight *  rateFor(item.materialType, item.material, rates)).toFixed(2));
}

export function labourRate(moc: string): number {
  switch (normalizeMoc(moc)) { case 'SS 316': return 75; case 'SS 304': return 65; case 'IS 2062': return 30; default: return 0; }
}

// Debug helper — prints the total weight for each MOC as its own console
// statement, e.g.:
//   SS 316: 412.5 kg
//   SS 304: 38 kg
//   IS 2062: 0 kg
// Works on any list of items that already carry a material + weight —
// AssemblyItem rows as-is, or BomItem rows after calculatedWeight/
// recalculateItem has filled in `weight`.
export function logWeightByMoc(items: { material: string; weight: number }[]): void {
  for (const moc of MOC_OPTIONS) {
    const total = items
      .filter((item) => normalizeMoc(item.material) === moc)
      .reduce((sum, item) => sum + item.weight, 0);
    console.log(`${moc}: ${total} kg`);
  }
}
