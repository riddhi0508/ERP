/** Number / date wording of the printed PI and PO (same as the Word/PDF: "Rs. 25,00,000", "05-11-2026"). */
const inr = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export const rsDoc = (n: number): string => `Rs. ${inr.format(Number.isFinite(n) ? n : 0)}`;
export const qtyDoc = (n: number): string => inr.format(Number.isFinite(n) ? n : 0);

/** "2026-11-05" -> "05-11-2026"; anything else is shown as it is. */
export function dmy(date: string | null | undefined): string {
  if (!date) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : date;
}
