import type { Company } from '@/models';

/** Partial, case-insensitive match on every typed word; names starting with the text come first. */
export function matchCompanies(list: Company[], text: string): Company[] {
  const tokens = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  return list
    .map((c) => {
      const name = c.company_name.toLowerCase();
      if (!tokens.every((t) => name.includes(t))) return null;
      const rank = name.startsWith(tokens[0]) ? 0 : name.split(/[\s.,&()-]+/).some((w) => w.startsWith(tokens[0])) ? 1 : 2;
      return { c, rank };
    })
    .filter((x): x is { c: Company; rank: number } => x !== null)
    .sort((a, b) => a.rank - b.rank || a.c.company_name.localeCompare(b.c.company_name))
    .map((x) => x.c);
}

/** Address block: the stored address, then "location - pincode" unless it is already in it (same rule as pi_company_address()). */
export function companyAddress(c: Pick<Company, 'company_address' | 'location' | 'pincode'>): string {
  const address = (c.company_address ?? '').trim();
  const extra = [c.location, c.pincode]
    .map((s) => (s ?? '').trim())
    .filter((t) => t && !address.toLowerCase().includes(t.toLowerCase()))
    .join(' - ');
  return [address, extra].filter(Boolean).join('\n');
}
