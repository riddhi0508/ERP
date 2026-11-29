// Indian financial year (1 April – 31 March), shared by the PI folders, the ledger and the wizards.
// Mirrors doc_common.php (doc_fy_start_year / doc_fy_label), so front end and server always agree.

/** Start year of the FY containing `date` (31 Mar 2027 → 2026, 1 Apr 2027 → 2027). */
export function fyStartYear(date: Date = new Date()): number {
  return date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
}

/** 2026 → "2026-27" */
export function fyLabel(startYear: number): string {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

export function currentFy(): string {
  return fyLabel(fyStartYear());
}

/** "YYYY-MM-DD" → its FY label. */
export function fyOfIso(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  return fyLabel(m >= 4 ? y : y - 1);
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Newest first, so the current year is on top. */
export function sortFyDesc(labels: string[]): string[] {
  return [...labels].sort((a, b) => b.localeCompare(a));
}
