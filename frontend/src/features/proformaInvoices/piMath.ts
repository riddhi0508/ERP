import { round2 } from '@/shared/money';
import type { GstMode, PbgPercent } from '@/models';

// Proforma Invoice arithmetic — one pure function, mirrored by pi_compute() in pi_common.php.
// The server recalculates everything when saving, so these figures are what the user SEES while
// typing and the PHP result is what gets stored and printed. Keep the two in step.
//
//   Material Value = Σ (Qty × Rate)
//   GST            = outside Gujarat: IGST 18 %      inside Gujarat: CGST 9 % + SGST 9 %
//   Invoice Value  = Material Value + GST
//   Balance Due    = Invoice Value − Advance           (an advance can never exceed the invoice)
//   PBG            = 5 % or 10 % of the MATERIAL value (not of the invoice value)
//   Net Payable    = Balance Due − PBG

export const GST_PERCENT = 18;

export interface PiTotals {
  material: number;
  igst: number;
  cgst: number;
  sgst: number;
  gst: number;
  invoice: number;
  advance: number;
  balance: number;
  pbgPercent: PbgPercent;
  pbgAmount: number;
  net: number;
}

export function computePi(material: number, mode: GstMode | null, advanceInput: number, pbg: PbgPercent): PiTotals {
  material = round2(material);
  const igst = mode === 'IGST' ? round2((material * GST_PERCENT) / 100) : 0;
  const cgst = mode === 'CGST_SGST' ? round2((material * (GST_PERCENT / 2)) / 100) : 0;
  const sgst = mode === 'CGST_SGST' ? round2((material * (GST_PERCENT / 2)) / 100) : 0;
  const gst = round2(igst + cgst + sgst);
  const invoice = round2(material + gst);
  const advance = round2(Math.min(Math.max(0, advanceInput || 0), invoice));
  const balance = round2(invoice - advance);
  const pbgAmount = round2((material * pbg) / 100);
  const net = round2(balance - pbgAmount);
  return { material, igst, cgst, sgst, gst, invoice, advance, balance, pbgPercent: pbg, pbgAmount, net };
}
