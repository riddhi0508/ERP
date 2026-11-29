import { apiClient } from '@/network/apiClient';

export type FollowStatus = 'pending' | 'won' | 'lost' | 'on_hold';
export type FollowView = 'sent' | 'all' | 'pending' | 'won' | 'lost' | 'on_hold' | 'due';

export interface FollowRow {
  id: number; quotation_no: string; quotation_date: string; product: string; client_name: string; client_email: string; client_phone: string;
  grand_total: number; status: FollowStatus; next_follow_up: string | null; lost_reason: string; lost_note: string; competitor: string;
  client_po_no: string; closed_on: string | null; sent_on: string | null; emailed: boolean; last_contact: string | null; last_remark: string | null;
  contacts: number; is_overdue: boolean; is_due_today: boolean;
  /** true when the quotation has both a PO number and PO date: it is Won automatically */
  auto_won: boolean;
}
export interface FollowLogEntry { id: number; contacted_on: string; mode: string; remark: string; next_follow_up: string | null; created_at: string; by_name: string | null }
export interface FollowAnalytics {
  total_sent: number;
  by_status: Record<FollowStatus, { count: number; value: number }>;
  conversion_by_count: number | null; conversion_by_value: number | null; avg_days_to_win: number | null;
  overdue: number; due_today: number; due_this_week: number;
  lost_reasons: Array<{ code: string; label: string; count: number; value: number }>;
}
export interface OutcomePayload {
  quotation_id: number; status: FollowStatus; lost_reason?: string; lost_note?: string; competitor?: string; client_po_no?: string; next_follow_up?: string;
}

export const followupRepository = {
  list: (view: FollowView, fy: string, search: string) => {
    const qs = new URLSearchParams({ action: 'list', view, fy });
    if (search) qs.set('search', search);
    return apiClient.get<{ rows: FollowRow[]; reasons: Record<string, string> }>(`/followups_api.php?${qs}`);
  },
  analytics: (fy: string) => apiClient.get<FollowAnalytics>(`/followups_api.php?action=analytics&fy=${encodeURIComponent(fy)}`),
  get: (quotationId: number) =>
    apiClient.get<{ quotation: FollowRow; log: FollowLogEntry[]; reasons: Record<string, string> }>(`/followups_api.php?action=get&quotation_id=${quotationId}`),
  addLog: (p: { quotation_id: number; contacted_on: string; mode: string; remark: string; next_follow_up?: string }) =>
    apiClient.post<Record<string, never>>('/followups_api.php?action=add_log', p),
  setOutcome: (p: OutcomePayload) => apiClient.post<Record<string, never>>('/followups_api.php?action=set_outcome', p),
  markSent: (quotation_id: number, sent_on: string) => apiClient.post<Record<string, never>>('/followups_api.php?action=mark_sent', { quotation_id, sent_on }),
};
