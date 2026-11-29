import { apiClient, withToken } from '@/network/apiClient';
import type {
  NextPiNumber,
  ProformaInvoiceDetail,
  ProformaInvoiceListItem,
  ProformaInvoicePayload,
} from '@/models';

const base = () => import.meta.env.VITE_API_BASE_URL ?? '';

export const proformaInvoiceRepository = {
  // What the wizard shows for a new PI; save_pi.php assigns the real number when saving.
  nextNumber(): Promise<NextPiNumber> {
    return apiClient.get<NextPiNumber>('/get_next_pi_number.php');
  },
  save(payload: ProformaInvoicePayload): Promise<{ id: number; pi_number: string }> {
    return apiClient.post<{ id: number; pi_number: string }>('/save_pi.php', payload);
  },
  list(filter?: { companyId?: number; fy?: string }): Promise<ProformaInvoiceListItem[]> {
    const qs = new URLSearchParams();
    if (filter?.companyId) qs.set('company_id', String(filter.companyId));
    if (filter?.fy) qs.set('fy', filter.fy);
    const q = qs.toString();
    return apiClient.get<ProformaInvoiceListItem[]>(`/get_pis.php${q ? `?${q}` : ''}`);
  },
  get(id: number): Promise<ProformaInvoiceDetail> {
    return apiClient.get<ProformaInvoiceDetail>(`/get_pi.php?id=${id}`);
  },
  async remove(id: number): Promise<void> {
    await apiClient.post('/delete_pi.php', { id });
  },
  // generate_pi_docx.php / generate_pi_pdf.php fill templates/pi_template.docx
  docxUrl: (id: number) => withToken(`${base()}/generate_pi_docx.php?id=${id}`),
  pdfUrl: (id: number) => withToken(`${base()}/generate_pi_pdf.php?id=${id}`),
};
