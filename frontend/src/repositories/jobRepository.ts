import { apiClient } from '@/network/apiClient';

export type JobStatus = 'new' | 'in_production' | 'quality_check' | 'ready' | 'on_hold' | 'dispatched';

export const JOB_STATUS_LABEL: Record<JobStatus, string> = {
  new: 'New',
  in_production: 'In production',
  quality_check: 'Quality check',
  ready: 'Ready for dispatch',
  on_hold: 'On hold',
  dispatched: 'Dispatched',
};

export interface Job {
  id: number; job_no: string; company_id: number | null; client_name: string; order_ref: string; title: string; qty: number;
  status: JobStatus; priority: 'normal' | 'high'; start_date: string | null; dispatch_date: string | null; dispatched_on: string | null;
  remarks: string; updated_at: string; days_to_dispatch: number | null; is_overdue: boolean;
}
export interface JobSummary {
  by_status: Record<Exclude<JobStatus, 'dispatched'>, number>;
  running: number; overdue: number; due_this_week: number; dispatched_30d: number;
}
export interface JobLogEntry { from_status: string; to_status: string; note: string; created_at: string; by_name: string | null }
export interface JobPayload {
  id?: number; company_id?: number | null; client_name: string; order_ref: string; title: string; qty: number;
  priority: 'normal' | 'high'; start_date: string; dispatch_date: string; remarks: string;
}

export const jobRepository = {
  summary: () => apiClient.get<JobSummary>('/jobs_api.php?action=summary'),
  list: (f: { view?: 'running' | 'dispatched' | 'all'; status?: string; search?: string } = {}) => {
    const qs = new URLSearchParams({ action: 'list', view: f.view ?? 'running' });
    if (f.status) qs.set('status', f.status);
    if (f.search) qs.set('search', f.search);
    return apiClient.get<Job[]>(`/jobs_api.php?${qs}`);
  },
  get: (id: number) => apiClient.get<{ job: Job; log: JobLogEntry[] }>(`/jobs_api.php?action=get&id=${id}`),
  save: (p: JobPayload) => apiClient.post<{ id: number; job_no: string }>('/jobs_api.php?action=save', p),
  setStatus: (p: { id: number; status: JobStatus; note?: string; dispatch_date?: string }) =>
    apiClient.post<Record<string, never>>('/jobs_api.php?action=set_status', p),
};
