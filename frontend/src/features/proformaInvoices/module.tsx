import { BookOpen, Receipt } from 'lucide-react';
import type { AppModule } from '@/app/moduleTypes';
import { LedgerPage } from '@/features/ledger/LedgerPage';
import { ProformaInvoiceFoldersPage } from './ProformaInvoiceFoldersPage';
import { ProformaInvoiceViewPage } from './ProformaInvoiceViewPage';
import { ProformaInvoiceWizard } from './ProformaInvoiceWizard';

/** Proforma Invoice module: company/year folders, the 3-card wizard, and the yearly company ledger. */
export const proformaInvoiceModule: AppModule = {
  id: 'proforma-invoice',
  label: 'Proforma Invoice',
  nav: [
    { to: '/proforma-invoices', label: 'Proforma Invoices', icon: Receipt, order: 50, access: 'proforma_invoices.view' },
    { to: '/ledger', label: 'Company Ledger', icon: BookOpen, order: 60, access: 'company_ledger.view' },
  ],
  routes: [
    { path: '/proforma-invoices', element: <ProformaInvoiceFoldersPage />, title: 'Proforma Invoices', access: 'proforma_invoices.view' },
    { path: '/proforma-invoice/new', element: <ProformaInvoiceWizard />, title: 'New Proforma Invoice', access: 'proforma_invoices.create' },
    { path: '/proforma-invoice/:id', element: <ProformaInvoiceViewPage />, title: 'Proforma Invoice', access: 'proforma_invoices.view' },
    { path: '/proforma-invoice/:id/edit', element: <ProformaInvoiceWizard />, title: 'Edit Proforma Invoice', access: 'proforma_invoices.edit' },
    { path: '/ledger', element: <LedgerPage />, title: 'Company Ledger', access: 'company_ledger.view' },
  ],
};
