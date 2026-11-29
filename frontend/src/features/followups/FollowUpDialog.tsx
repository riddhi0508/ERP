import { useState } from 'react';
import { Modal } from '@/widgets/Modal';
import { Button } from '@/widgets/Button';
import { TextField } from '@/widgets/Field';
import { SelectField, TextAreaField } from '@/widgets/FormControls';
import { useToast } from '@/widgets/Toast';
import { useLoad } from '@/shared/hooks/useLoad';
import { todayIso } from '@/shared/fy';
import { formatCurrency, formatDate } from '@/utils/format';
import { followupRepository, type FollowRow, type FollowStatus } from '@/repositories/followupRepository';

const MODES = [{ value: 'call', label: 'Phone call' }, { value: 'email', label: 'E-mail' }, { value: 'whatsapp', label: 'WhatsApp' }, { value: 'visit', label: 'Visit / meeting' }, { value: 'other', label: 'Other' }];

/** One quotation: log a contact (remark + next date), or close it as Won / Lost (with the reason no PO came) / On hold / re-open. */
export function FollowUpDialog({ row, onClose, onChanged }: { row: FollowRow; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const detail = useLoad(() => followupRepository.get(row.id), [row.id]);
  const q = detail.data?.quotation ?? row;
  const reasons = detail.data?.reasons ?? {};
  const [mode, setMode] = useState('call');
  const [remark, setRemark] = useState('');
  const [date, setDate] = useState(todayIso());
  const [next, setNext] = useState(row.next_follow_up ?? '');
  const [outcome, setOutcome] = useState<FollowStatus | ''>('');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [competitor, setCompetitor] = useState('');
  const [poNo, setPoNo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(fn: () => Promise<unknown>, done: string, close = false) {
    setError(''); setBusy(true);
    try {
      await fn();
      toast.notify(done);
      onChanged();
      if (close) onClose(); else { detail.reload(); setRemark(''); setOutcome(''); }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally { setBusy(false); }
  }

  const saveLog = () => {
    if (!remark.trim()) { setError('Write a short remark about the conversation.'); return; }
    void run(() => followupRepository.addLog({ quotation_id: row.id, contacted_on: date, mode, remark, next_follow_up: next || undefined }), 'Follow-up saved');
  };
  const saveOutcome = () => {
    if (!outcome) return;
    void run(() => followupRepository.setOutcome({ quotation_id: row.id, status: outcome, lost_reason: reason, lost_note: note, competitor, client_po_no: poNo, next_follow_up: next || undefined }),
      outcome === 'won' ? 'Marked as won' : outcome === 'lost' ? 'Marked as lost' : 'Status updated', true);
  };

  return (
    <Modal title={`${q.quotation_no} — ${q.client_name}`} onClose={onClose} size="xl">
      <p className="text-sm text-ink-600 mb-4">{q.product} · {formatCurrency(q.grand_total)} · {q.client_phone || 'no phone'} · {q.client_email || 'no e-mail'}</p>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <h4 className="text-sm font-semibold text-ink-900">Log a follow-up</h4>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Date of contact" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <SelectField label="How" value={mode} onChange={setMode} options={MODES} />
          </div>
          <TextAreaField label="Remark" rows={3} value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="What did the client say?" />
          <TextField label="Next follow-up date" type="date" value={next} onChange={(e) => setNext(e.target.value)} />
          <Button loading={busy && !outcome} onClick={saveLog}>Save follow-up</Button>

          <div className="mt-2 border-t border-ink-100 pt-4 space-y-3">
            <h4 className="text-sm font-semibold text-ink-900">Outcome</h4>
            {q.auto_won && <p className="rounded-2xl bg-success-50 p-3 text-sm text-success-800">Won automatically — this quotation has a PO number and PO date{q.client_po_no ? ` (PO ${q.client_po_no})` : ''}. Clear them on the quotation to change the status.</p>}
            {!q.auto_won && <SelectField value={outcome} onChange={(v) => setOutcome(v as FollowStatus | '')} placeholder="Change status…"
              options={[{ value: 'won', label: 'Won — PO received' }, { value: 'lost', label: 'Lost — no PO' }, { value: 'on_hold', label: 'On hold' }, { value: 'pending', label: 'Re-open (pending)' }]} />}
            {outcome === 'won' && <TextField label="Client PO number (optional)" value={poNo} onChange={(e) => setPoNo(e.target.value)} />}
            {outcome === 'lost' && (
              <>
                <SelectField label="Reason the PO was not received" value={reason} onChange={setReason} placeholder="Choose a reason…" options={Object.entries(reasons).map(([value, label]) => ({ value, label }))} />
                {reason === 'competitor' && <TextField label="Which competitor? (optional)" value={competitor} onChange={(e) => setCompetitor(e.target.value)} />}
                <TextAreaField label={reason === 'other' ? 'Describe the reason' : 'Details (optional)'} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
              </>
            )}
            {outcome === 'on_hold' && <TextField label="Check again on (optional)" type="date" value={next} onChange={(e) => setNext(e.target.value)} />}
            {outcome && <Button variant={outcome === 'lost' ? 'danger' : 'primary'} loading={busy} onClick={saveOutcome}>Save outcome</Button>}
          </div>
          {error && <p className="text-sm text-danger-600" role="alert">{error}</p>}
        </div>

        <div>
          <h4 className="mb-2 text-sm font-semibold text-ink-900">History</h4>
          {!q.sent_on && <Button variant="outline" size="sm" className="mb-3" onClick={() => void run(() => followupRepository.markSent(row.id, todayIso()), 'Marked as sent today')}>Mark as sent today</Button>}
          {detail.loading && !detail.data && <p className="text-sm text-ink-500">Loading…</p>}
          {detail.data && detail.data.log.length === 0 && <p className="text-sm text-ink-500">No follow-ups recorded yet.</p>}
          <ul className="space-y-2 max-h-[22rem] overflow-y-auto pr-1">
            {detail.data?.log.map((l) => (
              <li key={l.id} className="rounded-xl bg-ink-50 px-3 py-2 text-sm">
                <p className="text-ink-900">{l.remark}</p>
                <p className="text-xs text-ink-500">{formatDate(l.contacted_on)} · {l.mode}{l.by_name ? ` · ${l.by_name}` : ''}{l.next_follow_up ? ` · next ${formatDate(l.next_follow_up)}` : ''}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Modal>
  );
}
