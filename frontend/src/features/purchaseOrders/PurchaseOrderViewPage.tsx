import { useNavigate, useParams } from 'react-router-dom';
import { FileText, FileType2, Mail, Pencil } from 'lucide-react';
import { Button } from '@/widgets/Button';
import { ErrorState } from '@/widgets/State';
import { useAuth } from '@/auth/AuthContext';
import { useLoad } from '@/shared/hooks/useLoad';
import { useDocumentEmail } from '@/shared/email/DocumentEmailProvider';
import { purchaseOrderRepository } from '@/repositories';
import { PoDocument } from '@/features/documents/PoDocument';
import { DocumentToolbar } from '@/features/documents/DocumentToolbar';

/** A saved Purchase Order, opened from the list. It looks like the downloaded PDF; "Edit" opens the sheet editor. */
export function PurchaseOrderViewPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const { promptEmail, canEmail } = useDocumentEmail();
  const poId = Number(id);
  const { data: po, loading, error, reload } = useLoad(() => purchaseOrderRepository.get(poId), [poId]);

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (loading || !po) return <div className="mx-auto max-w-[860px]"><div className="shimmer h-[640px] rounded-2xl" /></div>;

  return (
    <div className="animate-fade-in pb-8">
      <DocumentToolbar title={`Purchase Order ${po.po_number}`} subtitle={po.vendor_text.split(/\r?\n/)[0]} onBack={() => navigate('/purchase-orders')}>
        {can('purchase_orders.edit') && <Button variant="outline" size="sm" leftIcon={<Pencil className="h-4 w-4" />} onClick={() => navigate(`/purchase-order/${po.id}/edit`)}>Edit</Button>}
        {can('purchase_orders.download') && (
          <>
            <Button variant="outline" size="sm" leftIcon={<FileType2 className="h-4 w-4" />} onClick={() => window.open(purchaseOrderRepository.docxUrl(po.id), '_blank')}>Word</Button>
            <Button size="sm" leftIcon={<FileText className="h-4 w-4" />} onClick={() => window.open(purchaseOrderRepository.pdfUrl(po.id), '_blank')}>PDF</Button>
          </>
        )}
        {canEmail('po') && <Button variant="outline" size="sm" leftIcon={<Mail className="h-4 w-4" />} onClick={() => promptEmail('po', po.id)}>Email</Button>}
      </DocumentToolbar>
      <PoDocument po={po} />
    </div>
  );
}
