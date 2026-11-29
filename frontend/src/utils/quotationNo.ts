// Quotation No. and Performa Invoice (PI) No. generators.
//
// Both are financial-year aware: the Indian FY runs 1 April – 31 March, and
// the sequence resets to 1 on every 1st April. Given today's date is within
// FY 2026–27, that FY's short/long labels are "26-27" / "2026-2027".
//
// TODO(backend): these are display/placeholder generators only. The
// authoritative next number should be issued by the PHP backend (reading
// existing rows for the current FY) so two people creating a quotation at
// the same time can never collide — see api/save_quotation.php /
// api/get_quotations.php. The frontend calls quotationRepository.list() to
// seed these with real data before falling back to an empty list.

/** 1 April of `date`'s year if `date` is on/after 1 April, else 1 April of the previous year. */
function financialYearStart(date: Date): number {
  return date.getMonth() >= 3 /* April = index 3 */ ? date.getFullYear() : date.getFullYear() - 1;
}

/** e.g. 5 Sept 2026 -> "26-27". 2 Jan 2027 -> "26-27". 1 Apr 2027 -> "27-28". */
export function financialYearShort(date: Date = new Date()): string {
  const startYear = financialYearStart(date);
  return `${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`;
}

/** e.g. 5 Sept 2026 -> "2026-2027". */
export function financialYearLong(date: Date = new Date()): string {
  const startYear = financialYearStart(date);
  return `${startYear}-${startYear + 1}`;
}

/** Pulls the trailing numeric sequence off "RAJ/26-27/144" -> 144. */
function trailingSeq(value: string): number {
  const match = value.match(/(\d+)\s*$/);
  return match ? parseInt(match[1], 10) : NaN;
}

/**
 * Pulls the sequence number out of a PI No., e.g. "PI-003/2026-2027" -> 3.
 * NOTE: this must NOT use trailingSeq() above — the PI format ends in
 * "/2026-2027", which itself ends in digits ("2027"), so a plain
 * "last digits in the string" match grabs the financial year's end-year
 * instead of the actual sequence, letting the sequence silently drift up
 * to match the year (e.g. producing "PI-2028/2026-2027" instead of
 * resetting to "PI-001"). The sequence only ever appears right after "PI-".
 */
function piSeq(value: string): number {
  const match = value.match(/^PI-(\d+)\//);
  return match ? parseInt(match[1], 10) : NaN;
}

/**
 * Quotation No. — format "RAJ/26-27/144", matching the company's existing
 * numbering (see the reference quotation "RAJ/26-27/144"). The sequence is
 * scoped to the current financial year: pass in only quotation numbers
 * already belonging to the current FY (see financialYearShort) and this
 * returns FY-start/1 the first time, otherwise max+1.
 */
export function generateQuotationNo(existingInCurrentFy: { quotationNo: string }[], date: Date = new Date()): string {
  const nums = existingInCurrentFy.map((q) => trailingSeq(q.quotationNo)).filter((n) => !Number.isNaN(n));
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  return `RAJ/${financialYearShort(date)}/${next}`;
}

/**
 * PI (Performa Invoice) No. — format "PI-001/2026-2027", 3-digit padded,
 * resetting to PI-001 on every 1st April.
 */
export function generatePiNumber(existingInCurrentFy: { piNumber: string }[], date: Date = new Date()): string {
  const nums = existingInCurrentFy.map((q) => piSeq(q.piNumber)).filter((n) => !Number.isNaN(n));
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  return `PI-${String(next).padStart(3, '0')}/${financialYearLong(date)}`;
}

/** True if `value` (a quotation_no or pi_number) belongs to the FY containing `date`. */
export function belongsToCurrentFy(value: string | undefined, date: Date = new Date()): boolean {
  if (!value) return false;
  return value.includes(financialYearShort(date)) || value.includes(financialYearLong(date));
}
