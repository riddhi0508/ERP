// Proforma Invoice + company ledger (get_pis.php, get_pi.php, save_pi.php, get_company_ledger.php, …)

export type GstMode = 'IGST' | 'CGST_SGST'; // IGST = outside Gujarat · CGST_SGST = inside Gujarat
export type PbgPercent = 0 | 5 | 10;

export interface ProformaInvoiceListItem {
  id: number;
  pi_number: string; // "023 / 2026-27"
  pi_fy: string;     // "2026-27"
  pi_date: string;   // YYYY-MM-DD
  po_number: string;
  company_id: number;
  company_name: string;
  material_value: number;
  gst_amount: number;
  invoice_value: number;
  advance: number;
  net_payable: number;
}

export interface ProformaInvoiceLine {
  description: string;
  qty: number;
  unit: string;
  rate: number;
  amount?: number;
}

export interface ProformaInvoiceDetail {
  id: number;
  pi_number: string;
  pi_fy: string;
  pi_date: string;
  po_number: string;
  po_date: string | null;
  company_id: number;
  company_name: string;
  company_address: string;
  gst_number: string;
  gst_mode: GstMode;
  material_value: number;
  igst_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  gst_amount: number;
  invoice_value: number;
  advance: number;
  balance_due: number;
  pbg_percent: number;
  pbg_amount: number;
  net_payable: number;
  payment_terms: string;
  delivery_terms: string;
  items: ProformaInvoiceLine[];
}

export interface ProformaInvoicePayload {
  id?: number;
  company_id: number;
  po_number: string;
  po_date: string; // YYYY-MM-DD or ''
  gst_mode: GstMode;
  advance: number;
  pbg_percent: PbgPercent;
  payment_terms: string;
  delivery_terms: string;
  items: ProformaInvoiceLine[];
}

export interface NextPiNumber {
  pi_number: string;
  pi_fy: string;
  pi_date: string;
}

// ---- Ledger ----

export type LedgerRowKind = 'invoice' | 'advance' | 'receipt' | 'debit_adjustment';

export interface LedgerRow {
  date: string;
  kind: LedgerRowKind;
  ref_id: number; // PI id for invoice/advance, ledger_entries id for receipt/debit_adjustment
  reference: string;
  particulars: string;
  debit: number;
  credit: number;
  balance: number;
}

export interface CompanyLedger {
  company: { company_id: number; company_name: string; gst_number: string };
  fy: string;
  fy_start: string;
  fy_end: string;
  years: string[];
  opening_balance: number;
  total_debit: number;
  total_credit: number;
  closing_balance: number;
  rows: LedgerRow[];
}

export interface LedgerEntryPayload {
  company_id: number;
  entry_date: string;
  direction: 'credit' | 'debit';
  amount: number;
  reference: string;
  narration: string;
}
