import { useState } from 'react';
import { Modal } from '@/widgets/Modal';
import { Button } from '@/widgets/Button';
import { TextField } from '@/widgets/Field';
import { SelectField } from '@/widgets/FormControls';
import { useToast } from '@/widgets/Toast';
import { useAuth } from '@/auth/AuthContext';
import { useLoad } from '@/shared/hooks/useLoad';
import { formatDateTime } from '@/utils/format';
import { jobRepository, JOB_STATUS_LABEL, type Job, type JobStatus } from '@/repositories/jobRepository';

const ORDER: JobStatus[] = ['new', 'in_production', 'quality_check', 'ready', 'on_hold', 'dispatched'];

/** Move a job to its next stage (with a note and, if needed, a new dispatch date) and see its status history. */
export function JobStatusDialog({ job, onClose, onSaved }: { job: Job; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const { can } = useAuth();
  const canChange = can('jobs.update_status') && job.status !== 'dispatched';
  const history = useLoad(() => jobRepository.get(job.id), [job.id]);
  const [status, setStatus] = useState<JobStatus>(job.status);
  const [note, setNote] = useState('');
  const [dispatch, setDispatch] = useState(job.dispatch_date ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setError('');
    if (status === job.status && dispatch === (job.dispatch_date ?? '')) { setError('Nothing has changed.'); return; }
    setSaving(true);
    try {
      await jobRepository.setStatus({ id: job.id, status, note, dispatch_date: dispatch && dispatch !== job.dispatch_date ? dispatch : undefined });
      toast.notify(`${job.job_no}: ${JOB_STATUS_LABEL[status]}`);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
      setSaving(false);
    }
  }

  return (
    <Modal title={`${job.job_no} — ${job.title}`} onClose={onClose} size="lg">
      <p className="text-sm text-ink-600 mb-4">{job.client_name}{job.order_ref ? ` · ${job.order_ref}` : ''}</p>
      {canChange && (
        <div className="space-y-3">
          <SelectField label="Status" value={status} onChange={(v) => setStatus(v as JobStatus)} options={ORDER.map((s) => ({ value: s, label: JOB_STATUS_LABEL[s] }))} />
          <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Hydro test passed" />
          <TextField label="Scheduled dispatch date" type="date" value={dispatch} onChange={(e) => setDispatch(e.target.value)} />
          {status === 'dispatched' && <p className="text-xs text-ink-500">Dispatched jobs move off the running list; today is recorded as the dispatch date.</p>}
          {error && <p className="text-sm text-danger-600" role="alert">{error}</p>}
          <div className="flex justify-end gap-2.5"><Button variant="ghost" onClick={onClose}>Close</Button><Button loading={saving} onClick={() => void save()}>Update</Button></div>
        </div>
      )}
      <h4 className="mt-5 mb-2 text-sm font-semibold text-ink-900">History</h4>
      {history.loading && !history.data && <p className="text-sm text-ink-500">Loading…</p>}
      <ul className="space-y-2">
        {history.data?.log.map((l, i) => (
          <li key={i} className="rounded-xl bg-ink-50 px-3 py-2 text-sm">
            <p className="text-ink-900">{l.from_status ? `${JOB_STATUS_LABEL[l.from_status as JobStatus] ?? l.from_status} → ` : ''}<strong>{JOB_STATUS_LABEL[l.to_status as JobStatus] ?? l.to_status}</strong></p>
            <p className="text-xs text-ink-500">{formatDateTime(l.created_at.replace(' ', 'T'))}{l.by_name ? ` · ${l.by_name}` : ''}{l.note ? ` · ${l.note}` : ''}</p>
          </li>
        ))}
      </ul>
      {!canChange && <div className="mt-4 flex justify-end"><Button variant="outline" onClick={onClose}>Close</Button></div>}
    </Modal>
  );
}
