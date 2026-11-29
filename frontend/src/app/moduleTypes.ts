import type { ReactElement } from 'react';
import type { LucideIcon } from 'lucide-react';

/**
 * Who may open a screen:
 *   'admin' (the default when left out) - admins only. New screens are locked until you decide otherwise.
 *   'any'                                - every logged-in person (home, 404).
 *   'purchase_orders.view' ...           - staff who were given that permission by the admin
 *                                          (the keys come from erp_catalog() in api/auth_common.php).
 */
export type Access = 'admin' | 'any' | (string & {});

/**
 * A feature module (Quotation, Purchase Order, Proforma Invoice, Staff & Access, ...) describes itself with one of these.
 * The app shell (App.tsx, Sidebar) only reads the registry in app/modules.ts - it never imports a module's
 * pages directly, and modules never import each other. They share only:
 *   - the same database / PHP api folder,
 *   - the shared kernel: widgets/, shared/, auth/, models/, repositories/, utils/.
 */
export interface ModuleNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Position in the sidebar (lower = higher up). */
  order: number;
  /** Exact-match highlight (used by the dashboard link). */
  end?: boolean;
  /** Who sees this entry in the sidebar. Default: admin only. */
  access?: Access;
}

export interface ModuleRoute {
  path: string;
  element: ReactElement;
  /** Heading shown in the top bar. */
  title?: string;
  /** Who may open this screen. Default: admin only. */
  access?: Access;
}

export interface AppModule {
  id: 'core' | 'quotation' | 'purchase-order' | 'proforma-invoice' | 'users' | 'inventory' | 'jobs' | 'followups' | (string & {});
  label: string;
  nav: ModuleNavItem[];
  routes: ModuleRoute[];
}
