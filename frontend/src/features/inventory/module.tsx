import { Warehouse } from 'lucide-react';
import type { AppModule } from '@/app/moduleTypes';
import { InventoryPage } from './InventoryPage';

/** Inventory: stock levels, stock in / out log, low-stock alerts. Staff-assignable (see erp_catalog() in api/auth_common.php). */
export const inventoryModule: AppModule = {
  id: 'inventory',
  label: 'Inventory',
  nav: [{ to: '/inventory', label: 'Inventory', icon: Warehouse, order: 45, access: 'inventory.view' }],
  routes: [{ path: '/inventory', element: <InventoryPage />, title: 'Inventory', access: 'inventory.view' }],
};
