import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '@/auth/AuthContext';
import { SendEmailDialog } from './SendEmailDialog';
import type { EmailDocType } from './emailRepository';

interface DocumentEmailValue {
  /** Opens the pre-filled e-mail card for a SAVED document. Does nothing when this person may not e-mail that kind of document. */
  promptEmail: (type: EmailDocType, id: number) => void;
  canEmail: (type: EmailDocType) => boolean;
}

const Ctx = createContext<DocumentEmailValue | null>(null);

/**
 * ONE e-mail card for the whole ERP. Quotation, Proforma Invoice and Purchase Order never build their own mail screen:
 * after a successful save each simply calls  promptEmail('po', id)  and this provider shows the card
 * (it lives above the router, so it stays open while the app moves on to the next page).
 * Quotation + PI e-mailing is admin-only; PO e-mailing needs the "Email to vendor" permission.
 */
export function DocumentEmailProvider({ children }: { children: ReactNode }) {
  const { can } = useAuth();
  const [target, setTarget] = useState<{ type: EmailDocType; id: number; nonce: number } | null>(null);

  const canEmail = useCallback((type: EmailDocType) => (type === 'po' ? can('purchase_orders.email') : type === 'pi' ? can('proforma_invoices.email') : can('quotations.email')), [can]);
  const promptEmail = useCallback((type: EmailDocType, id: number) => {
    if (!canEmail(type) || id <= 0) return;
    setTarget({ type, id, nonce: Date.now() });
  }, [canEmail]);

  const value = useMemo(() => ({ promptEmail, canEmail }), [promptEmail, canEmail]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {target && <SendEmailDialog key={target.nonce} type={target.type} id={target.id} onClose={() => setTarget(null)} />}
    </Ctx.Provider>
  );
}

export function useDocumentEmail(): DocumentEmailValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useDocumentEmail must be used inside <DocumentEmailProvider>');
  return v;
}
