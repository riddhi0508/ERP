// Domain models — mapped to the EXACT JSON shapes returned by the PHP backend.

// --- material_rates (get_materials.php / update_material.php) ---
// GET returns: { success: true, data: [{ id, material, price }] }
// update by `material` name, returns { success, message }
export interface MaterialRate {
  id: number;
  material: string;
  price: number;
}

// --- motor_prices (get_motor.php / update_motor.php) ---
// GET returns: { success: true, data: [{ id, motor_name, price }] }
// update by `motor_name`, returns { success, message }
export interface MotorPrice {
  id: number;
  motor_name: string;
  price: number;
}

// --- gearbox_prices (get_gearbox.php / update_gearbox.php) ---
// GET returns: { success: true, data: [{ id, gearbox, price }] }
// update by `gearbox` name, returns { success, message }
export interface GearboxPrice {
  id: number;
  gearbox: string;
  price: number;
}

// --- stool_prices (get_stool.php / update_stool.php) ---
// GET returns: { success: true, data: [{ id, capacity, price }] }
// update by `capacity`, returns { success, message }
export interface StoolPrice {
  id: number;
  capacity: string;
  price: number;
}

// --- seal_prices (get_seal.php / update_seal.php) ---
// Double mechanical seal price per capacity range, grouped like stool_prices
// (e.g. "5 KL/6 KL/7 KL"). GET returns: { success: true, data: [{ id, capacity, price }] }
// update by `capacity`, returns { success, message }
export interface SealPrice {
  id: number;
  capacity: string;
  price: number;
}

// --- company_list (company_api.php) ---
// fetch returns: { success: true, data: [row...] }
// insert/update use POST form fields
export interface Company {
  company_id: number;
  company_name: string;
  company_address: string;
  pincode: string;
  location: string;
  company_email: string;
  company_phone: string;
  /** 15-character GSTIN, e.g. 24AOHPP7393E1ZO. Empty until entered. Used by the Proforma Invoice module. */
  gst_number?: string;
}

// --- BOM template (get_anfd_3kl.php) ---
// GET ?product=ANFD&type=Monoblock&capacity=3kl -> { success, data: [row...] }
// Columns depend on the table; we expose a flexible shape and map in the UI.
export interface BomTemplateRow {
  [key: string]: string | number | null;
}

// --- Quotation save (save_quotation.php) ---
// POST body must match this exact schema (see PHP bind_param order).
export interface QuotationItemPayload {
  description: string;
  moc: string;
  material_type: string;
  thickness: number;
  weight: number;
  qty: number;
  rate: number;
  amount: number;
  // Which part of the quotation screen this row came from — needed so a
  // saved quotation can be split back into its BOM / Discharge Valve /
  // Manhole / fixed-cost sections when it's re-opened for editing (the
  // items table otherwise has no way to tell them apart). Requires the
  // quotation_anfd_items.item_group column — see db_migration.sql.
  group?: 'BOM' | 'DV' | 'MANHOLE' | 'FIXED';
}

export interface QuotationPayload {
  // Present only when updating an existing quotation ("Save Quotation" in
  // edit mode). Omitted (or undefined) means "insert a new row" — see
  // "Save as New Quotation".
  id?: number;
  quotation_no: string;
  // po_number / po_date (client's PO number and the date it was received) are only ever set/edited in edit mode.
  // The old pi_number column is no longer used by quotations.
  po_number: string;
  po_date: string | null; // YYYY-MM-DD
  quotation_date: string;
  product: string;
  design_type: string;
  variation: string;
  capacity: string;
  client_name: string;
  client_location: string;
  client_phone: string;
  client_email: string;
  motor_name: string;
  motor_price: number;
  gearbox_name: string;
  gearbox_price: number;
  stool_price: number;
  ss316_rate: number;
  ss304_rate: number;
  is2062_rate: number;
  dv_total: number;
  manhole_total: number;
  leg_total: number;
  shell_total: number;
  grand_total: number;
  // Everything else the screen needs to faithfully reconstruct itself on
  // edit but that doesn't have a dedicated column (manhole bolt spec, seal
  // price, labour override, profit %, etc.) — stored as one JSON blob in
  // quotation_anfd.meta. See db_migration.sql.
  meta: Record<string, unknown>;
  items: QuotationItemPayload[];
}

// --- Presentation-side domain types (UI-facing, derived from backend) ---
// These keep the existing UI code working while the backend speaks its own shape.

export type ProductCode = 'ANF' | 'ANFD' | 'RCVD' | 'RVPD' | 'REACTOR' | 'TANKS';
export type DesignType = 'Detachable' | 'Monoblock';
export type Variation = 'GMP' | 'Non GMP';

export interface Product {
  code: ProductCode;
  name: string;
  fullName: string;
  description: string;
  hasDesignType: boolean;
}

export interface CapacityOption {
  id: string;
  label: string;
  valueLiters: number;
}

export interface BomItem {
  id: string;
  description: string;
  material: string;
  weight: number;
  rate: number;
  amount: number;
  category?: string;
  /** Geometry fields returned by the BOM template and used by ANFD formulas. */
  thickness?: number;
  widthHeight?: number;
  lengthCf?: number;
  qty?: number;
  size?: string;
  schedule?: string;
}

export interface QuotationSummary {
  product: ProductCode;
  productName: string;
  designType?: DesignType;
  variation: Variation;
  capacity: string;
  capacityLiters: number;
  customer: string;
  date: string;
  quotationNo: string;
  totalWeight: number;
  materialCost: number;
  motorCost: number;
  gearboxCost: number;
  accessoriesCost: number;
  grandTotal: number;
}

export interface QuotationRecord extends QuotationSummary {
  id: string;
  bom: BomItem[];
  createdAt: string;
}

export interface ActivityEntry {
  id: string;
  type: 'quotation' | 'price' | 'bom' | 'settings';
  title: string;
  detail: string;
  timestamp: string;
}

export interface DashboardStats {
  totalQuotations: number;
  todayQuotations: number;
  products: number;
  materialsUpdated: number;
}

// Server response envelope used by most PHP endpoints.
export interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  message?: string;
}

// --- ADDITIONS: append everything below to the existing models/index.ts ---
// Supports the new get_quotations.php / get_quotation.php endpoints.

// Row shape returned by GET get_quotations.php
export interface QuotationListItem {
  id: number;
  quotation_no: string;
  po_number: string;
  po_date: string | null;
  quotation_date: string;
  product: string;
  design_type: string;
  variation: string;
  capacity: string;
  client_name: string;
  client_location: string;
  client_phone: string;
  client_email: string;
  grand_total: number;
}

// Full row shape returned by GET get_quotation.php?id= (quotation_anfd row + items)
export interface QuotationDetail extends QuotationListItem {
  motor_name: string;
  motor_price: number;
  gearbox_name: string;
  gearbox_price: number;
  stool_price: number;
  ss316_rate: number;
  ss304_rate: number;
  is2062_rate: number;
  dv_total: number;
  manhole_total: number;
  leg_total: number;
  shell_total: number;
  // JSON string (as stored) — see QuotationPayload.meta. Parse with JSON.parse.
  meta: string | null;
  items: QuotationItemPayload[];
}

// ---- Purchase Orders (save_po.php / get_pos.php / get_po.php) ----
export interface PurchaseOrderListItem {
  id: number;
  po_number: string;
  po_date: string;
  qt_ref_no: string;
  qt_ref_date: string | null;
  vendor_name: string;
  /** company_list row this PO is filed under; 0 when the company is not in the list. */
  company_id: number;
  company_name: string;
  total_basic: number;
  gst_amount: number;
  total_with_gst: number;
}

export interface PurchaseOrderLine {
  description: string;
  qty: number;
  unit: string;
  rate: number;
  amount?: number;
}

export interface PurchaseOrderDetail {
  id: number;
  po_number: string;
  po_date: string;
  qt_ref_no: string;
  qt_ref_date: string | null;
  vendor_text: string;
  payment_terms: string;
  delivery: string;
  total_basic: number;
  gst_amount: number;
  total_with_gst: number;
  items: PurchaseOrderLine[];
}

export interface PurchaseOrderPayload {
  id?: number;
  /** The company picked in the wizard (the server finds it by name when omitted). */
  company_id?: number;
  po_date: string; // YYYY-MM-DD
  qt_ref_no: string;
  qt_ref_date: string; // YYYY-MM-DD or ''
  vendor_text: string;
  payment_terms: string;
  delivery: string;
  items: PurchaseOrderLine[];
}

export * from './proformaInvoice';
