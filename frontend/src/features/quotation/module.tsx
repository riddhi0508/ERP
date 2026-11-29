import { Boxes, FileText } from 'lucide-react';
import type { AppModule } from '@/app/moduleTypes';
import { PortfolioPage } from '@/features/products/PortfolioPage';
import { ConfigWizardPage } from '@/features/products/ConfigWizardPage';
import { QuotationListPage } from './QuotationListPage';
import { QuotationPage } from './QuotationPage';
import { PdfPreviewPage } from './PdfPreviewPage';

/** Quotation module: equipment portfolio → configuration → quotation sheet → PDF. */
export const quotationModule: AppModule = {
  id: 'quotation',
  label: 'Quotation',
  nav: [
    { to: '/portfolio', label: 'Equipment Portfolio', icon: Boxes, order: 20, access: 'quotations.create' },
    { to: '/quotations', label: 'Quotations', icon: FileText, order: 30, access: 'quotations.view' },
  ],
  routes: [
    { path: '/portfolio', element: <PortfolioPage />, title: 'Equipment Portfolio', access: 'quotations.create' },
    { path: '/portfolio/:productCode', element: <ConfigWizardPage />, title: 'Product Configuration', access: 'quotations.create' },
    { path: '/quotations', element: <QuotationListPage />, title: 'Quotations', access: 'quotations.view' },
    { path: '/quotation/new', element: <QuotationPage />, title: 'Quotation', access: 'quotations.create' },
    { path: '/quotation/:id', element: <QuotationPage />, title: 'Quotation', access: 'quotations.view' },
    { path: '/pdf/:id', element: <PdfPreviewPage />, title: 'PDF Preview', access: 'quotations.view' },
  ],
};
