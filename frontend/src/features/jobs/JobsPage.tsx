import { useState } from 'react';
import { AlertTriangle, CalendarClock, CheckCircle2, Factory, Flag, History, Pencil, Plus, Truck } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { SearchField } from '@/widgets/Field';
import { Pill } from '@/widgets/FormControls';
import { MetricCard } from '@/widgets/Metric';
import { ShimmerRow } from '@/widgets/Shimmer';
import { EmptyState, ErrorState } from '@/widgets/State';
import { useAuth } from '@/auth/AuthContext';
import { useLoad } from '@/shared/hooks/useLoad';
import { formatDate } from '@/utils/format';
import { jobRepository, JOB_STATUS_LABEL, type Job, type JobStatus } from '@/repositories/jobRepository';
import { JobEditDialog } from './JobEditDialog';
import { JobStatusDialog } from './JobStatusDialog';

const FILTERS: Array<{ key: string; label: string }> = [
  { key: '', label: 'All running' }, { key: 'new', label: 'New' }, { key: 'in_production', label: 'In production' },
  { key: 'quality_check', label: 'Quality check' }, { key: 'ready', label: 'Ready' }, { key: 'on_hold', label: 'On hold' },
];

export function statusTone(s: JobStatus): 'ok' | 'warn' | 'bad' | 'info' | 'muted' {
  return s === 'ready' ? 'ok' : s === 'in_production' ? 'info' : s === 'quality_check' ? 'warn' : s === 'on_hold' ? 'bad' : 'muted';
}

/** Current job runnings & production status: every job not yet dispatched, with status, client / order and the dispatch date. */
export function JobsPage() {
  const { can } = useAuth();
  const [view, setView] = useState<'running' | 'dispatched'>('running');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Job | 'new' | null>(null);
  const [changing, setChanging] = useState<Job | null>(null);

  const summary = useLoad(() => jobRepository.summary(), []);
  const list = useLoad(() => jobRepository.list({ view, status: view === 'running' ? status : '', search }), [view, status, search]);
  // Summary-card filters that the server list does not do itself (applied here; search and status chips keep working)
  const [quick, setQuick] = useState<'' | 'overdue' | 'week'>('');
  const all = list.data ?? [];
  const jobs = quick === 'overdue' ? all.filter((j) => j.is_overdue)
    : quick === 'week' ? all.filter((j) => j.days_to_dispatch !== null && j.days_to_dispatch >= 0 && j.days_to_dispatch <= 7)
    : all;
  const cardFilter = (q: '' | 'overdue' | 'week', v: 'running' | 'dispatched' = 'running') => { setView(v); setStatus(''); setQuick((cur) => (cur === q && v === 'running' ? '' : q)); };
  const s = summary.data;

  function refresh() { summary.reload(); list.reload(); }

  function dispatchCell(j: Job) {
    if (j.status === 'dispatched') return <span className="text-ink-700">{j.dispatched_on ? formatDate(j.dispatched_on) : '–'}</span>;
    if (!j.dispatch_date) return <span className="text-ink-400">Not scheduled</span>;
    const d = j.days_to_dispatch ?? 0;
    return (
      <div>
        <p className="text-ink-900">{formatDate(j.dispatch_date)}</p>
        <p className={`text-xs ${j.is_overdue ? 'font-semibold text-danger-600' : d <= 3 ? 'text-warning-700' : 'text-ink-500'}`}>
          {j.is_overdue ? `${Math.abs(d)} day${Math.abs(d) === 1 ? '' : 's'} late` : d === 0 ? 'Due today' : `in ${d} day${d === 1 ? '' : 's'}`}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="grid gap-4 grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Jobs running" value={s?.running ?? '–'} icon={<Factory className="h-5 w-5" />} onClick={() => { setView('running'); setStatus(''); setQuick(''); }} active={view === 'running' && quick === '' && status === ''} />
        <MetricCard label="Overdue" value={s?.overdue ?? '–'} accent="warning" icon={<AlertTriangle className="h-5 w-5" />} onClick={() => cardFilter('overdue')} active={view === 'running' && quick === 'overdue'} />
        <MetricCard label="Dispatch in 7 days" value={s?.due_this_week ?? '–'} accent="steel" icon={<CalendarClock className="h-5 w-5" />} onClick={() => cardFilter('week')} active={view === 'running' && quick === 'week'} />
        <MetricCard label="Dispatched (30 days)" value={s?.dispatched_30d ?? '–'} accent="success" icon={<Truck className="h-5 w-5" />} onClick={() => { setQuick(''); setStatus(''); setView((v) => (v === 'dispatched' ? 'running' : 'dispatched')); }} active={view === 'dispatched'} />
      </div>

      <Card className="p-5">
        <SectionTitle
          title={view === 'dispatched' ? 'Dispatched jobs' : quick === 'overdue' ? 'Overdue jobs' : quick === 'week' ? 'Jobs due for dispatch in 7 days' : 'Running jobs'}
          subtitle={view === 'running' ? 'Soonest dispatch first.' : 'Most recently dispatched first.'}
          action={
            <div className="flex gap-2">
              <Button size="sm" variant={view === 'running' ? 'primary' : 'outline'} onClick={() => { setView('running'); setQuick(''); }}>Running</Button>
              <Button size="sm" variant={view === 'dispatched' ? 'primary' : 'outline'} leftIcon={<CheckCircle2 className="h-4 w-4" />} onClick={() => setView('dispatched')}>Dispatched</Button>
              {can('jobs.create') && <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>New job</Button>}
            </div>
          }
        />
        {view === 'running' && (
          <div className="mt-4 flex flex-wrap gap-2">
            {FILTERS.map((f) => {
              const n = f.key ? s?.by_status[f.key as keyof typeof s.by_status] : s?.running;
              return (
                <button key={f.key} onClick={() => setStatus(f.key)}
                  className={`rounded-xl px-3 h-9 text-sm font-medium border transition-colors ${status === f.key ? 'bg-navy-700 text-white border-navy-700' : 'bg-white text-ink-700 border-ink-200 hover:bg-ink-50'}`}>
                  {f.label}{n !== undefined ? ` (${n})` : ''}
                </button>
              );
            })}
          </div>
        )}
        {quick && <p className="mt-3 text-sm text-ink-600">Showing {jobs.length} job{jobs.length === 1 ? '' : 's'} from the card you clicked. <button className="font-medium text-steel-600 hover:text-navy-700" onClick={() => setQuick('')}>Show all running</button></p>}
        <div className="mt-3"><SearchField value={search} onChange={setSearch} placeholder="Search job no., client, order ref or item…" /></div>

        {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
        {list.loading && !list.data && <div className="mt-4 space-y-2"><ShimmerRow /><ShimmerRow /><ShimmerRow /></div>}
        {list.data && jobs.length === 0 && <EmptyState title={view === 'dispatched' ? 'Nothing dispatched yet' : quick ? 'No jobs match this card' : 'No running jobs'} description={view === 'running' && can('jobs.create') ? 'Create a job with “New job”.' : undefined} />}
        {jobs.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-ink-500 border-b border-ink-100">
                  <th className="py-2 pr-3 font-medium">Job</th><th className="py-2 pr-3 font-medium">Client / order</th><th className="py-2 pr-3 font-medium">Item</th>
                  <th className="py-2 pr-3 font-medium">Status</th><th className="py-2 pr-3 font-medium">{view === 'running' ? 'Dispatch' : 'Dispatched on'}</th><th className="py-2 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id} className={`border-b border-ink-50 last:border-0 hover:bg-ink-50/60 ${j.is_overdue ? 'bg-danger-50/40' : ''}`}>
                    <td className="py-2.5 pr-3 whitespace-nowrap font-medium text-ink-900">
                      {j.priority === 'high' && <Flag className="inline h-3.5 w-3.5 mr-1 text-danger-600" aria-label="High priority" />}{j.job_no}
                    </td>
                    <td className="py-2.5 pr-3"><p className="text-ink-900">{j.client_name}</p><p className="text-xs text-ink-500">{j.order_ref || 'No order ref'}</p></td>
                    <td className="py-2.5 pr-3"><p className="text-ink-900">{j.title}</p><p className="text-xs text-ink-500">Qty {j.qty}</p></td>
                    <td className="py-2.5 pr-3">
                      {can('jobs.update_status') && j.status !== 'dispatched'
                        ? <button onClick={() => setChanging(j)} title="Change status"><Pill tone={statusTone(j.status)}>{JOB_STATUS_LABEL[j.status]} ▾</Pill></button>
                        : <Pill tone={statusTone(j.status)}>{JOB_STATUS_LABEL[j.status]}</Pill>}
                    </td>
                    <td className="py-2.5 pr-3">{dispatchCell(j)}</td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <Button variant="ghost" size="sm" aria-label="History" onClick={() => setChanging(j)}><History className="h-4 w-4" /></Button>
                      {can('jobs.edit') && <Button variant="ghost" size="sm" aria-label="Edit" onClick={() => setEditing(j)}><Pencil className="h-4 w-4" /></Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editing && <JobEditDialog job={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
      {changing && <JobStatusDialog job={changing} onClose={() => setChanging(null)} onSaved={() => { setChanging(null); refresh(); }} />}
    </div>
  );
}
