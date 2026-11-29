import { useState } from 'react';
import { Modal } from '@/widgets/Modal';
import { Button } from '@/widgets/Button';
import { TextField } from '@/widgets/Field';
import { SelectField, TextAreaField } from '@/widgets/FormControls';
import { useToast } from '@/widgets/Toast';
import { useLoad } from '@/shared/hooks/useLoad';
import { companyRepository } from '@/repositories';
import { jobRepository, type Job } from '@/repositories/jobRepository';

/** Create or edit a job. The client is picked from the company list (typing a new name also works). The job number is given by the server. */
export function JobEditDialog({ job, onClose, onSaved }: { job: Job | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const companies = useLoad(() => companyRepository.list(), []);
  const [client, setClient] = useState(job?.client_name ?? '');
  const [companyId, setCompanyId] = useState<number | null>(job?.company_id ?? null);
  const [orderRef, setOrderRef] = useState(job?.order_ref ?? '');
  const [title, setTitle] = useState(job?.title ?? '');
  const [qty, setQty] = useState(String(job?.qty ?? 1));
  const [priority, setPriority] = useState<'normal' | 'high'>(job?.priority ?? 'normal');
  const [start, setStart] = useState(job?.start_date ?? '');
  const [dispatch, setDispatch] = useState(job?.dispatch_date ?? '');
  const [remarks, setRemarks] = useState(job?.remarks ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function onClient(v: string) {
    setClient(v);
    const hit = companies.data?.find((c) => c.company_name.trim().toLowerCase() === v.trim().toLowerCase());
    setCompanyId(hit ? hit.company_id : null);
  }

  async function save() {
    setError('');
    if (!client.trim()) { setError('Enter the client name.'); return; }
    if (!title.trim()) { setError('Enter what is being made.'); return; }
    setSaving(true);
    try {
      const r = await jobRepository.save({ id: job?.id, company_id: companyId, client_name: client, order_ref: orderRef, title, qty: Number(qty) || 1, priority, start_date: start, dispatch_date: dispatch, remarks });
      toast.notify(job ? 'Job updated' : `Job created — ${r.job_no}`);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
      setSaving(false);
    }
  }

  return (
    <Modal title={job ? `Edit ${job.job_no}` : 'New job'} onClose={onClose} size="lg">
      <datalist id="job-companies">{companies.data?.map((c) => <option key={c.company_id} value={c.company_name} />)}</datalist>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Client" list="job-companies" autoFocus value={client} onChange={(e) => onClient(e.target.value)} placeholder="Start typing a company…" />
        <TextField label="Client PO / order ref." value={orderRef} onChange={(e) => setOrderRef(e.target.value)} />
        <TextField label="What is being made" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. ANFD 2 KL GMP" />
        <TextField label="Quantity" type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
        <TextField label="Start date" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        <TextField label="Scheduled dispatch date" type="date" value={dispatch} onChange={(e) => setDispatch(e.target.value)} />
        <SelectField label="Priority" value={priority} onChange={(v) => setPriority(v as 'normal' | 'high')} options={[{ value: 'normal', label: 'Normal' }, { value: 'high', label: 'High' }]} />
        <div className="sm:col-span-2"><TextAreaField label="Remarks" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} /></div>
      </div>
      {error && <p className="mt-3 text-sm text-danger-600" role="alert">{error}</p>}
      <div className="mt-5 flex justify-end gap-2.5">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button loading={saving} onClick={() => void save()}>{job ? 'Save changes' : 'Create job'}</Button>
      </div>
    </Modal>
  );
}
