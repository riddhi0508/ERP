export type Role = 'admin' | 'staff';

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  /** Permission keys such as "purchase_orders.view"; admins carry ["*"]. */
  permissions: string[];
  last_login_at: string | null;
}

export interface CatalogAction { key: string; label: string }
export interface CatalogModule {
  key: string;
  label: string;
  description: string;
  /** The module shows rates / totals, so the staff member also needs "see amounts". */
  needs_amounts: boolean;
  actions: CatalogAction[];
}
export interface CatalogPreset { key: string; label: string; permissions: string[] }

/** Everything the admin can switch on for a staff member — comes from the server (api/auth_common.php). */
export interface AccessCatalog {
  amounts_key: string;
  amounts_label: string;
  amounts_help: string;
  modules: CatalogModule[];
  locked: string[];
  presets: CatalogPreset[];
}
