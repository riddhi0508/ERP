import { ClipboardList } from 'lucide-react';
import type { AppModule } from '@/app/moduleTypes';
import { PurchaseOrderFoldersPage } from './PurchaseOrderFoldersPage';
import { PurchaseOrderViewPage } from './PurchaseOrderViewPage';
import { PurchaseOrderPage } from './PurchaseOrderPage';
import { PurchaseOrderWizard } from './PurchaseOrderWizard';

/**
 * Purchase Order module: company/year folders, 3-card "New PO" wizard, sheet-style editor with Word / PDF download.
 * Staff-assignable: each screen needs the matching permission (see erp_catalog() in api/auth_common.php).
 */
export const purchaseOrderModule: AppModule = {
  id: 'purchase-order',
  label: 'Purchase Order',
  nav: [{ to: '/purchase-orders', label: 'Purchase Orders', icon: ClipboardList, order: 40, access: 'purchase_orders.view' }],
  routes: [
    { path: '/purchase-orders', element: <PurchaseOrderFoldersPage />, title: 'Purchase Orders', access: 'purchase_orders.view' },
    { path: '/purchase-order/new', element: <PurchaseOrderWizard />, title: 'New Purchase Order', access: 'purchase_orders.create' },
    { path: '/purchase-order/:id', element: <PurchaseOrderViewPage />, title: 'Purchase Order', access: 'purchase_orders.view' },
    { path: '/purchase-order/:id/edit', element: <PurchaseOrderPage />, title: 'Edit Purchase Order', access: 'purchase_orders.edit' },
  ],
};
