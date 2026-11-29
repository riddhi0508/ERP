import { useNavigate, useParams } from 'react-router-dom';
import { FileText, FileType2, Mail, Pencil } from 'lucide-react';
import { Button } from '@/widgets/Button';
import { ErrorState } from '@/widgets/State';
import { useAuth } from '@/auth/AuthContext';
import { useLoad } from '@/shared/hooks/useLoad';
import { useDocumentEmail } from '@/shared/email/DocumentEmailProvider';
import { proformaInvoiceRepository } from '@/repositories/proformaInvoiceRepository';
import { PiDocument } from '@/features/documents/PiDocument';
import { DocumentToolbar } from '@/features/documents/DocumentToolbar';

/** A saved Proforma Invoice, opened from the list. It looks like the downloaded PDF (see features/documents/PiDocument.tsx). */
export function ProformaInvoiceViewPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const { promptEmail, canEmail } = useDocumentEmail();
  const piId = Number(id);
  const { data: pi, loading, error, reload } = useLoad(() => proformaInvoiceRepository.get(piId), [piId]);

  const back = () => {
    const fy = pi?.pi_fy ? `&fy=${encodeURIComponent(pi.pi_fy)}` : '';
    navigate(pi ? `/proforma-invoices?company=${pi.company_id}${fy}&highlight=${pi.id}` : '/proforma-invoices');
  };

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (loading || !pi) return <div className="mx-auto max-w-[860px]"><div className="shimmer h-[640px] rounded-2xl" /></div>;

  return (
    <div className="animate-fade-in pb-8">
      <DocumentToolbar title={`Proforma Invoice ${pi.pi_number}`} subtitle={pi.company_name} onBack={back}>
        {can('proforma_invoices.edit') && <Button variant="outline" size="sm" leftIcon={<Pencil className="h-4 w-4" />} onClick={() => navigate(`/proforma-invoice/${pi.id}/edit`)}>Edit</Button>}
        {can('proforma_invoices.download') && (
          <>
            <Button variant="outline" size="sm" leftIcon={<FileType2 className="h-4 w-4" />} onClick={() => window.open(proformaInvoiceRepository.docxUrl(pi.id), '_blank')}>Word</Button>
            <Button size="sm" leftIcon={<FileText className="h-4 w-4" />} onClick={() => window.open(proformaInvoiceRepository.pdfUrl(pi.id), '_blank')}>PDF</Button>
          </>
        )}
        {canEmail('pi') && <Button variant="outline" size="sm" leftIcon={<Mail className="h-4 w-4" />} onClick={() => promptEmail('pi', pi.id)}>Email</Button>}
      </DocumentToolbar>
      <PiDocument pi={pi} />
    </div>
  );
}
