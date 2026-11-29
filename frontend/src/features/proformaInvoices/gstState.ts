import type { Company, GstMode } from '@/models';

// Is the company inside or outside Gujarat? (decides IGST vs CGST + SGST). Mirrors pi_detect_gst_mode().
//   1. the state code in the company's GST number — 24 is Gujarat, any other valid code is outside;
//   2. "Gujarat" / "Gujrat" written in the address or location.
// If neither is available the answer is "unknown" and the wizard asks the user to choose.

export const GUJARAT_STATE_CODE = '24';

export interface GstDetection {
  mode: GstMode | null;
  source: 'gst' | 'address' | null;
}

const GSTIN = /^(0[1-9]|[1-2][0-9]|3[0-8]|9[79])[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function detectGstMode(company: Pick<Company, 'gst_number' | 'company_address' | 'location'> | null): GstDetection {
  if (!company) return { mode: null, source: null };
  const gst = (company.gst_number ?? '').trim().toUpperCase();
  if (GSTIN.test(gst)) {
    return { mode: gst.slice(0, 2) === GUJARAT_STATE_CODE ? 'CGST_SGST' : 'IGST', source: 'gst' };
  }
  const text = `${company.company_address ?? ''} ${company.location ?? ''}`.toLowerCase();
  if (/\bguj(a)?rat\b/.test(text)) return { mode: 'CGST_SGST', source: 'address' };
  return { mode: null, source: null };
}
