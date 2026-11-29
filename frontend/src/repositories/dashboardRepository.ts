import { apiClient } from '@/network/apiClient';

export interface DashboardMonth { month: string; label: string; quotations: number; quotation_value: number; po_received: number; po_received_value: number; po_value: number; pi_value: number }
export interface DashboardActivity { at: string; user: string; role: 'admin' | 'staff' | ''; action: string; entity: string; label: string }
export interface DashboardData {
  fy: string;
  kpis: {
    quotations: number; quotation_value: number; po_received: number; po_received_value: number; po_count: number; po_value: number; pi_count: number; pi_value: number;
    jobs_running: number; jobs_overdue: number; low_stock: number; follow_ups_overdue: number;
  };
  months: DashboardMonth[];
  /** quotations that have a PO number but no PO date (counted in the month they were quoted) */
  po_received_undated: number;
  pipeline: { pending: number; won: number; lost: number; on_hold: number; conversion: number | null; total: number };
  products: Array<{ product: string; count: number; value: number }>;
  jobs: Record<'new' | 'in_production' | 'quality_check' | 'ready' | 'on_hold', number>;
  stock: { ok: number; low: number; out: number; moves_in: number; moves_out: number };
  activity: DashboardActivity[];
}

export const dashboardRepository = {
  overview: () => apiClient.get<DashboardData>('/dashboard_api.php?action=overview'),
};
