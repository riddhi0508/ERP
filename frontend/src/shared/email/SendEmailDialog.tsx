import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ExternalLink, FileText, Info, Send } from 'lucide-react';
import { Modal } from '@/widgets/Modal';
import { Button } from '@/widgets/Button';
import { TextField } from '@/widgets/Field';
import { TextAreaField } from '@/widgets/FormControls';
import { useToast } from '@/widgets/Toast';
import { formatDateTime } from '@/utils/format';
import { emailRepository, type EmailDocType, type EmailDraft } from './emailRepository';

/**
 * The "review and press Send" card. The server fills it in (recipient from the saved company / quotation, standard
 * subject + message, the document's PDF as the attachment) so the person only checks it and sends.
 * One dialog serves Quotation, Proforma Invoice and Purchase Order — see DocumentEmailProvider.
 */
export function SendEmailDialog({ type, id, onClose }: { type: EmailDocType; id: number; onClose: () => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState<EmailDraft | null>(null);
  const [loadError, setLoadError] = useState('');
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const sendRef = useRef<HTMLButtonElement>(null);
  const toRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    emailRepository.prepare(type, id)
      .then((d) => { if (alive) { setDraft(d); setTo(d.to); setCc(d.cc); setSubject(d.subject); setBody(d.body); } })
      .catch((e: unknown) => { if (alive) setLoadError(e instanceof Error ? e.message : 'Could not prepare the e-mail.'); });
    return () => { alive = false; };
  }, [type, id]);

  // Ready to send -> focus "Send"; no recipient on file -> focus the address box.
  useEffect(() => {
    if (!draft) return;
    const t = setTimeout(() => (draft.to && draft.configured ? sendRef.current : toRef.current)?.focus(), 50);
    return () => clearTimeout(t);
  }, [draft]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !sending) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sending, onClose]);

  async function send() {
    setError('');
    if (!to.trim()) { setError('Enter the e-mail address to send to.'); toRef.current?.focus(); return; }
    setSending(true);
    try {
      const res = await emailRepository.send({ type, id, to, cc, subject, body });
      toast.notify(`${draft?.label ?? 'Document'} e-mailed to ${res.sent_to.join(', ')}`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the e-mail.');
      setSending(false);
    }
  }

  return (
    <Modal title={draft ? `E-mail ${draft.label} ${draft.number}` : 'E-mail'} onClose={() => { if (!sending) onClose(); }} size="lg">
      {!draft && !loadError && <p className="py-10 text-center text-sm text-ink-500">Preparing the e-mail…</p>}
      {loadError && (
        <div className="space-y-4">
          <p className="flex gap-2 text-sm text-danger-600" role="alert"><AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />{loadError}</p>
          <div className="flex justify-end"><Button variant="outline" onClick={onClose}>Close</Button></div>
        </div>
      )}
      {draft && (
        <div className="space-y-3.5">
          {!draft.configured && (
            <p className="flex gap-2 rounded-2xl bg-warning-50 p-3 text-xs text-warning-800" role="alert">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              E-mail is not set up on the server yet, so it cannot be sent. Fill in config/mail.php on the server (Gmail app password).
            </p>
          )}
          {draft.last_sent && (
            <p className="flex gap-2 rounded-2xl bg-steel-50 p-3 text-xs text-steel-800">
              <Info className="h-4 w-4 shrink-0 mt-0.5" />
              Already e-mailed to {draft.last_sent.to} on {formatDateTime(draft.last_sent.at.replace(' ', 'T'))}. Send again only if you need to.
            </p>
          )}
          <TextField ref={toRef} label={draft.party ? `To — ${draft.party}` : 'To'} value={to} onChange={(e) => setTo(e.target.value)}
            placeholder="name@company.com (separate several with commas)" autoComplete="off" />
          {!draft.to && <p className="-mt-2 text-xs text-ink-500">No e-mail is saved for this party. Type one here; add it under Companies to have it filled in next time.</p>}
          <TextField label="Cc (optional)" value={cc} onChange={(e) => setCc(e.target.value)} autoComplete="off" />
          <TextField label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
          <TextAreaField label="Message" rows={9} value={body} onChange={(e) => setBody(e.target.value)} />
          <div className="flex items-center gap-2.5 rounded-2xl border border-ink-200 bg-ink-50 px-3.5 py-2.5 text-sm">
            <FileText className="h-4 w-4 text-navy-700 shrink-0" />
            <span className="flex-1 truncate text-ink-800">{draft.attachment_name}</span>
            <a href={emailRepository.pdfUrl(type, id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-teal-600 hover:text-teal-700">
              Preview <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          {error && <p className="text-sm text-danger-600" role="alert">{error}</p>}
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <Button variant="ghost" onClick={onClose} disabled={sending}>Skip</Button>
            <Button ref={sendRef} leftIcon={<Send className="h-4 w-4" />} loading={sending} disabled={!draft.configured} onClick={() => void send()}>Send</Button>
          </div>
          {sending && <p className="text-right text-xs text-ink-500">Making the PDF and sending… this can take up to a minute.</p>}
        </div>
      )}
    </Modal>
  );
}
