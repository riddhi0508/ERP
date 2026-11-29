import type { AppModule, ModuleNavItem, ModuleRoute } from './moduleTypes';
import { coreModule } from '@/features/core/module';
import { quotationModule } from '@/features/quotation/module';
import { purchaseOrderModule } from '@/features/purchaseOrders/module';
import { proformaInvoiceModule } from '@/features/proformaInvoices/module';
import { usersModule } from '@/features/users/module';
import { inventoryModule } from '@/features/inventory/module';
import { jobsModule } from '@/features/jobs/module';
import { followUpsModule } from '@/features/followups/module';

/**
 * The module registry. To add a feature (Inventory, Production, ...):
 *   1. build it as a module under features/<name>/ (module.tsx),
 *   2. add it to this list,
 *   3. give its nav items / routes an `access` key (default is admin-only),
 *   4. if staff may use it: add it to erp_catalog() and erp_rule() in api/auth_common.php.
 */
export const modules: AppModule[] = [coreModule, quotationModule, followUpsModule, purchaseOrderModule, proformaInvoiceModule, inventoryModule, jobsModule, usersModule];

export const navItems: ModuleNavItem[] = modules.flatMap((m) => m.nav).sort((a, b) => a.order - b.order);
// The core module holds the catch-all "*" route, so it must come last.
export const routes: ModuleRoute[] = [...modules.filter((m) => m.id !== 'core'), ...modules.filter((m) => m.id === 'core')].flatMap((m) => m.routes);
