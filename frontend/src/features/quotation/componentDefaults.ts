import type { MotorPrice, GearboxPrice, StoolPrice, SealPrice } from '@/models';

/**
 * Capacity -> default component rules, ported exactly from the Flutter app:
 * motor.dart (_getDefaultMotor), gearbox.dart (_defaultGearbox),
 * stool.dart (_defaultStool), mechanical_seal.dart (_defaultSeal).
 *
 * Each Dart page picked a sensible default for the given vessel capacity,
 * pre-selecting a row in its price table while still letting the user
 * override it manually. Same behaviour here: these defaults are only used
 * to pick which master-list entry to preselect — the dropdowns remain
 * fully editable afterwards.
 */

/** motor.dart _getDefaultMotor — returns the HP rating to look for, e.g. "7.5". */
export function defaultMotorHp(capacity?: string): string {
  switch (capacity?.trim()) {
    case '1 KL': return '5';
    case '1.5 KL': return '7.5';
    case '2 KL':
    case '3 KL': return '10';
    case '3.5 KL':
    case '5 KL': return '15';
    case '6 KL':
    case '7 KL': return '20';
    case '10 KL': return '25';
    default: return '5';
  }
}

/** gearbox.dart _defaultGearbox — returns the Bonfiglioli model key, e.g. "VF86". */
export function defaultGearboxModel(capacity?: string): string {
  switch (capacity?.trim()) {
    case '1 KL':
    case '1.5 KL': return 'VF49';
    case '2 KL':
    case '2.5 KL':
    case '3 KL':
    case '3.5 KL': return 'VF86';
    case '4 KL':
    case '5 KL':
    case '6 KL':
    case '7 KL': return 'W63';
    case '8 KL':
    case '10 KL': return 'W75';
    default: return 'VF49';
  }
}

/** stool.dart _defaultStool — returns the stool master's `capacity` grouping key. */
export function defaultStoolKey(capacity?: string): string {
  switch (capacity?.trim()) {
    case '1 KL':
    case '1.5 KL': return '1 KL/1.5 KL';
    case '2 KL':
    case '3 KL': return '2 KL/3 KL';
    case '5 KL':
    case '6 KL':
    case '7 KL': return '5 KL/6 KL/7 KL';
    case '10 KL': return '10 KL';
    default: return '1 KL/1.5 KL';
  }
}

/**
 * Double mechanical seal price tiers, by vessel capacity. `key` is the
 * `capacity` value of the matching seal_prices row (grouped like stool_prices),
 * `price` is only the offline fallback used when the seal master list can't be
 * loaded — the real, editable prices live in seal_prices (Update Prices page).
 *
 *   2 KL → 160000 · 3 KL → 170000 · 5/6/7 KL → 210000 · 8/9/10 KL → 240000
 *
 * A capacity is matched to the first tier whose `maxKl` covers it, so 1 KL and
 * 1.5 KL fall in the 2 KL tier (they were already 160000 before this table
 * existed) and in-between sizes such as 2.5 KL or 4.5 KL (RCVD) take the next
 * tier up rather than being under-priced.
 */
const SEAL_TIERS: { key: string; price: number; maxKl: number }[] = [
  { key: '2 KL', price: 160000, maxKl: 2 },
  { key: '3 KL', price: 170000, maxKl: 3 },
  { key: '5 KL/6 KL/7 KL', price: 210000, maxKl: 7 },
  { key: '8 KL/9 KL/10 KL', price: 240000, maxKl: Infinity },
];

function sealTierFor(capacity?: string) {
  const kl = parseFloat(capacity ?? '');
  if (!Number.isFinite(kl)) return SEAL_TIERS[0];
  return SEAL_TIERS.find((tier) => kl <= tier.maxKl) ?? SEAL_TIERS[SEAL_TIERS.length - 1];
}

/** The seal master row's `capacity` grouping key for a vessel capacity, e.g. "5 KL" -> "5 KL/6 KL/7 KL". */
export function defaultSealKey(capacity?: string): string {
  return sealTierFor(capacity).key;
}

/** Offline fallback only — see SEAL_TIERS. */
export function defaultSealPrice(capacity?: string): number {
  return sealTierFor(capacity).price;
}

function normalizeKey(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}

/**
 * Finds the motor master-list entry matching an HP rating (e.g. "7.5" -> a
 * name containing "7.5 HP" and "1440"). Same tolerant matching approach as
 * the existing findHydraulicMotor helper, since master-list naming can vary
 * in spacing/casing (e.g. "7.5 HP X 1440 RPM" vs "7.5HP x 1440rpm").
 */
export function findMotorByHp(list: MotorPrice[], hp: string): MotorPrice | null {
  const escapedHp = hp.replace('.', '\\.');
  const hpPattern = new RegExp(`\\b${escapedHp}\\s?HP\\b`, 'i');
  return list.find((m) => hpPattern.test(m.motor_name) && /1440/.test(m.motor_name)) ?? null;
}

/** Finds the gearbox master-list entry matching a Bonfiglioli model key (e.g. "VF86"). */
export function findGearboxByModel(list: GearboxPrice[], model: string): GearboxPrice | null {
  const wanted = normalizeKey(model);
  return list.find((g) => normalizeKey(g.gearbox) === wanted) ?? null;
}

/** Finds the stool master-list entry matching a capacity grouping key (e.g. "2 KL/3 KL"). */
export function findStoolByKey(list: StoolPrice[], key: string): StoolPrice | null {
  const wanted = normalizeKey(key);
  return list.find((s) => normalizeKey(s.capacity) === wanted) ?? null;
}

/** Finds the seal master-list entry matching a capacity grouping key (e.g. "5 KL/6 KL/7 KL"). */
export function findSealByKey(list: SealPrice[], key: string): SealPrice | null {
  const wanted = normalizeKey(key);
  return list.find((s) => normalizeKey(s.capacity) === wanted) ?? null;
}
