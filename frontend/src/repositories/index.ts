// Repository layer — calls the REAL PHP endpoints.
//
// Endpoint map:
//   Materials  -> GET  get_materials.php          { data: [{ id, material, price }] }
//              -> POST update_material.php        { material, price }
//   Motors     -> GET  get_motor.php              { data: [{ id, motor_name, price }] }
//              -> POST update_motor.php           { motor_name, price }
//   Gearboxes  -> GET  get_gearbox.php            { data: [{ id, gearbox, price }] }
//              -> POST update_gearbox.php         { gearbox, price }
//   Stools     -> GET  get_stool.php              { data: [{ id, capacity, price }] }
//              -> POST update_stool.php           { capacity, price }
//   Seals      -> GET  get_seal.php               { data: [{ id, capacity, price }] }
//              -> POST update_seal.php            { capacity, price }
//   Companies  -> GET  company_api.php?action=fetch
//              -> POST company_api.php?action=insert|update  (form-encoded)
//   BOM tmpl   -> GET  get_anfd_3kl.php?product=&type=&capacity=
//   Save quote -> POST save_quotation.php         (exact schema in QuotationPayload)
//   List quote -> GET  get_quotations.php?limit=&search=   [NEW — see quotation_api_additions]
//   Get quote  -> GET  get_quotation.php?id=               [NEW — see quotation_api_additions]
//   Upload BOM -> POST upload_anfd_capacity.php   multipart (file, capacity)
//
// NOTE: update_* endpoints update by NAME (not id) and return only a message —
// no updated record. After a successful update we optimistically patch the local
// list with the new price so the UI reflects the change immediately.

import { apiClient, ApiError, withToken, authHeaders } from '@/network/apiClient';
import type {
  MaterialRate,
  MotorPrice,
  GearboxPrice,
  StoolPrice,
  SealPrice,
  Company,
  BomTemplateRow,
  QuotationPayload,
  QuotationListItem,
  QuotationDetail,
  PurchaseOrderListItem,
  PurchaseOrderDetail,
  PurchaseOrderPayload,
} from '@/models';

export type PriceComponent = 'motors' | 'gearboxes' | 'stools' | 'seals' | 'materials';

/** Adds a new row under one price component (admin only). Used by the Add button on the Update Prices page. */
export const priceAddRepository = {
  async add(component: PriceComponent, name: string, price: number): Promise<void> {
    await apiClient.post('/prices/add_price.php', { component, name, price });
  },
};

export const materialRepository = {
  async list(): Promise<MaterialRate[]> {
    return apiClient.get<MaterialRate[]>('/prices/get_materials.php');
  },
  async updatePrice(material: string, price: number): Promise<void> {
    await apiClient.post('/prices/update_material.php', { material, price });
  },
};

export const motorRepository = {
  async list(): Promise<MotorPrice[]> {
    return apiClient.get<MotorPrice[]>('/prices/get_motor.php');
  },
  async updatePrice(motor_name: string, price: number): Promise<void> {
    await apiClient.post('/prices/update_motor.php', { motor_name, price });
  },
};

export const gearboxRepository = {
  async list(): Promise<GearboxPrice[]> {
    return apiClient.get<GearboxPrice[]>('/prices/get_gearbox.php');
  },
  async updatePrice(gearbox: string, price: number): Promise<void> {
    await apiClient.post('/prices/update_gearbox.php', { gearbox, price });
  },
};

export const stoolRepository = {
  async list(): Promise<StoolPrice[]> {
    return apiClient.get<StoolPrice[]>('/prices/get_stool.php');
  },
  async updatePrice(capacity: string, price: number): Promise<void> {
    await apiClient.post('/prices/update_stool.php', { capacity, price });
  },
};

export const sealRepository = {
  async list(): Promise<SealPrice[]> {
    return apiClient.get<SealPrice[]>('/prices/get_seal.php');
  },
  async updatePrice(capacity: string, price: number): Promise<void> {
    await apiClient.post('/prices/update_seal.php', { capacity, price });
  },
};

export const companyRepository = {
  async list(): Promise<Company[]> {
    return apiClient.get<Company[]>('/company_api.php?action=fetch');
  },
  async insert(c: Omit<Company, 'company_id'>): Promise<void> {
    await apiClient.postForm('/company_api.php?action=insert', {
      company_name: c.company_name,
      company_address: c.company_address,
      pincode: c.pincode,
      location: c.location,
      company_email: c.company_email,
      company_phone: c.company_phone,
      gst_number: c.gst_number ?? '',
    });
  },
  async update(c: Company): Promise<void> {
    await apiClient.postForm('/company_api.php?action=update', {
      company_id: String(c.company_id),
      company_name: c.company_name,
      company_address: c.company_address,
      pincode: c.pincode,
      location: c.location,
      company_email: c.company_email,
      company_phone: c.company_phone,
      gst_number: c.gst_number ?? '',
    });
  },
  // NOTE: company_api.php has no "delete" action (neither does the Flutter
  // app). If you need this, add a `case "delete":` branch to company_api.php
  // first — there is nothing to wire up to on the React side yet.
};

export const bomTemplateRepository = {
  // Fetches the BOM template for a product/design/variation/capacity
  // combination. get_bom_template.php resolves the table dynamically using
  // the same naming rules upload_anfd_capacity.php uses to create it (see
  // api/bom_table_naming.php) — any combination whose BOM has been
  // uploaded works automatically, no per-equipment/per-capacity file or
  // code change needed. Combos with no matching table return
  // { success: false, message: "..." } which surfaces as an error.
  async get(product: string, type: string, variation: string, capacity: string): Promise<BomTemplateRow[]> {
    const qs = new URLSearchParams({
      product, type, variation, capacity,
    });
    return apiClient.get<BomTemplateRow[]>(`/get_bom_template.php?${qs.toString()}`);
  },
};

export const purchaseOrderRepository = {
  // The number shown on a new PO; save_po.php assigns the real one when saving.
  async nextNumber(): Promise<string> {
    const res = await apiClient.get<{ po_number: string }>('/get_next_po_number.php');
    return res.po_number;
  },
  async save(payload: PurchaseOrderPayload): Promise<{ id: number; po_number: string }> {
    return apiClient.post<{ id: number; po_number: string }>('/save_po.php', payload);
  },
  async list(search?: string): Promise<PurchaseOrderListItem[]> {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    return apiClient.get<PurchaseOrderListItem[]>(`/get_pos.php${qs}`);
  },
  async get(id: number): Promise<PurchaseOrderDetail> {
    return apiClient.get<PurchaseOrderDetail>(`/get_po.php?id=${id}`);
  },
  // generate_po_docx.php fills templates/po_template.docx and streams the Word file.
  docxUrl(id: number): string {
    return withToken(`${import.meta.env.VITE_API_BASE_URL ?? ''}/generate_po_docx.php?id=${id}`);
  },
  // generate_po_pdf.php: same template, converted to PDF with LibreOffice.
  pdfUrl(id: number): string {
    return withToken(`${import.meta.env.VITE_API_BASE_URL ?? ''}/generate_po_pdf.php?id=${id}`);
  },
};

export const quotationRepository = {
  // save_quotation.php inserts the quotation + line items and returns
  // { success: true, quotation_id } on success.
  async save(payload: QuotationPayload): Promise<{ quotation_id: number }> {
    return apiClient.post<{ quotation_id: number }>('/save_quotation.php', payload);
  },
  // Requires the new get_quotations.php endpoint (see
  // quotation_api_additions/api/get_quotations.php in this delivery).
  async list(search?: string): Promise<QuotationListItem[]> {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    return apiClient.get<QuotationListItem[]>(`/get_quotations.php${qs}`);
  },
  // Requires the new get_quotation.php endpoint.
  async get(id: number): Promise<QuotationDetail> {
    return apiClient.get<QuotationDetail>(`/get_quotation.php?id=${id}`);
  },
};

// What upload_anfd_capacity.php reports back. `bought_inserted` is the number of
// bought-out items saved (with their BOUGHT PRICE and qty); `warnings` explains
// anything that stopped them being picked up (e.g. the price column is missing).
export interface BomUploadResult {
  table: string;
  inserted: number;
  bought_inserted?: number;
  excluded?: number;
  skipped: number;
  mode?: 'full' | 'bought_only';
  warnings?: string[];
  bought_samples?: string[];
}

export const bomUploadRepository = {
  // Uploads an Excel sheet of BOM items for a specific equipment
  // configuration: multipart/form-data with `file`, `product`, `design_type`
  // (only for products that have one, e.g. ANF/ANFD), `variation`, and
  // `capacity`.
  async upload(
    file: File,
    options: { product: string; designType?: string; variation: string; capacity: string },
  ): Promise<BomUploadResult> {
    const form = new FormData();
    form.append('file', file);
    form.append('product', options.product);
    if (options.designType) form.append('design_type', options.designType);
    form.append('variation', options.variation);
    form.append('capacity', options.capacity);
    const res = await fetch(
      `${import.meta.env.VITE_API_BASE_URL ?? ''}/upload_anfd_capacity.php`,
      { method: 'POST', body: form, headers: authHeaders() },
    );
    const body = await res.json();
    if (!body.success) {
      throw new ApiError(body.message ?? 'Upload failed', res.status, '/upload_anfd_capacity.php');
    }
    return body;
  },
  // Capacity ids (e.g. "5kl") that already have a BOM uploaded for this configuration.
  // Requires get_uploaded_capacities.php.
  async uploadedCapacities(
    options: { product: string; designType?: string; variation: string; capacities: string[] },
  ): Promise<string[]> {
    const qs = new URLSearchParams({
      product: options.product,
      type: options.designType ?? '',
      variation: options.variation,
      capacities: options.capacities.join(','),
    });
    return apiClient.get<string[]>(`/get_uploaded_capacities.php?${qs.toString()}`);
  },
};

export { ApiError };
export { proformaInvoiceRepository } from './proformaInvoiceRepository';
export { ledgerRepository } from './ledgerRepository';
