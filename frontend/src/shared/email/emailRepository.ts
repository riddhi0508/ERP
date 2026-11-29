import { apiClient, withToken } from '@/network/apiClient';

/** The documents that can be e-mailed. Adding another kind later = one more entry here and one case in api/mail_common.php. */
export type EmailDocType = 'quotation' | 'pi' | 'po';

export interface EmailDraft {
  label: string;
  number: string;
  party: string;
  to: string;
  cc: string;
  subject: string;
  body: string;
  attachment_name: string;
  /** false until config/mail.php has the real SMTP password. */
  configured: boolean;
  last_sent: { to: string; at: string } | null;
}

const base = () => import.meta.env.VITE_API_BASE_URL ?? '';
const PDF_ENDPOINT: Record<EmailDocType, string> = {
  quotation: 'generate_quotation_pdf.php',
  pi: 'generate_pi_pdf.php',
  po: 'generate_po_pdf.php',
};

export const emailRepository = {
  prepare: (type: EmailDocType, id: number) => apiClient.get<EmailDraft>(`/email_api.php?action=prepare&type=${type}&id=${id}`),
  // The server builds the PDF (LibreOffice) before sending, so allow a minute and a half.
  send: (p: { type: EmailDocType; id: number; to: string; cc: string; subject: string; body: string }) =>
    apiClient.post<{ sent_to: string[] }>('/email_api.php?action=send', p, 90000),
  pdfUrl: (type: EmailDocType, id: number) => withToken(`${base()}/${PDF_ENDPOINT[type]}?id=${id}`),
};
