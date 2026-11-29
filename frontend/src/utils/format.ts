// Calculation utilities — entry points for the EXISTING business logic.
//
// IMPORTANT: The numeric formulas live in the existing PHP backend and must be
// preserved exactly. These local helpers only format numbers and compute the
// pure presentation-layer totals (row amounts, column sums) used to render the
// quotation screen live. The authoritative calculation remains server-side.
//
// TODO(backend): Confirm the server-returned totals are used in production
// instead of these client sums where applicable.

import type { BomItem, QuotationSummary } from '@/models';

export const INR = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatCurrency(value: number): string {
  return INR.format(value || 0);
}

export function formatNumber(value: number, decimals = 0): string {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  }).format(value || 0);
}

export function formatWeight(value: number): string {
  return `${formatNumber(value, 2)} kg`;
}

// Row amount = weight × rate. Presentation-only; server totals are authoritative.
export function bomItemAmount(item: Pick<BomItem, 'weight' | 'rate'>): number {
  return Number(((item.weight || 0) * (item.rate || 0)).toFixed(2));
}

export function sumBomWeight(items: BomItem[]): number {
  return Number(items.reduce((acc, i) => acc + (i.weight || 0), 0).toFixed(2));
}

export function sumBomAmount(items: BomItem[]): number {
  return Number(items.reduce((acc, i) => acc + (i.amount || 0), 0).toFixed(2));
}

// Recomputes the live grand total from a summary's components.
export function grandTotal(s: QuotationSummary): number {
  return (
    (s.materialCost || 0) +
    (s.motorCost || 0) +
    (s.gearboxCost || 0) +
    (s.accessoriesCost || 0)
  );
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function relativeTime(iso: string): string {
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return iso;
  const diff = Date.now() - d;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(iso);
}
