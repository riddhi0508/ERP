import { useState } from 'react';
import { Fingerprint, Trash2 } from 'lucide-react';
import { Modal } from '@/widgets/Modal';
import { Button } from '@/widgets/Button';
import { TextField } from '@/widgets/Field';
import { useToast } from '@/widgets/Toast';
import { useAuth } from '@/auth/AuthContext';
import { useLoad } from '@/shared/hooks/useLoad';
import { formatDateTime } from '@/utils/format';
import { biometricRepository } from '@/auth/biometricRepository';
import { biometricSupported, registerThisDevice } from '@/auth/webauthn';

function guessLabel(): string {
  const ua = navigator.userAgent;
  const os = /Android/i.test(ua) ? 'Android phone' : /iPhone|iPad/i.test(ua) ? 'iPhone / iPad' : /Windows/i.test(ua) ? 'Windows PC' : /Mac/i.test(ua) ? 'Mac' : 'This device';
  return os;
}

/** My registered fingerprint / face devices; register this one; admins can also see and remove everyone's (lost phone, leaver). */
export function BiometricDialog({ onClose }: { onClose: () => void }) {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const status = useLoad(() => biometricRepository.status(), []);
  const [everyone, setEveryone] = useState(false);
  const devices = useLoad(() => (everyone ? biometricRepository.listAll() : biometricRepository.list()), [everyone]);
  const [label, setLabel] = useState(guessLabel());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const supported = biometricSupported();
  const available = status.data?.available === true;

  async function register() {
    setError(''); setBusy(true);
    try {
      await registerThisDevice(label.trim() || guessLabel());
      toast.notify('This device is registered. Next time, use “Sign in with fingerprint / face”.');
      devices.reload();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not register.'); }
    finally { setBusy(false); }
  }
  async function remove(id: number) {
    if (!window.confirm('Remove this device? It will no longer sign in with biometrics.')) return;
    try { await biometricRepository.remove(id); devices.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not remove.'); }
  }

  return (
    <Modal title="Biometric sign-in" onClose={onClose} size="lg">
      {status.data && !available && <p className="rounded-2xl bg-warning-50 p-3 text-sm text-warning-800">{status.data.reason}</p>}
      {available && !supported && <p className="rounded-2xl bg-warning-50 p-3 text-sm text-warning-800">This browser cannot do biometric sign-in here. It needs HTTPS (or localhost) and a browser with fingerprint / face / PIN support.</p>}
      {available && supported && (
        <div className="space-y-3">
          <p className="text-sm text-ink-600">Register this device once, then sign in with your fingerprint, face or device PIN instead of typing a password. Your password keeps working as a backup.</p>
          <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
            <div className="flex-1"><TextField label="Name for this device" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} /></div>
            <Button leftIcon={<Fingerprint className="h-4 w-4" />} loading={busy} onClick={() => void register()}>Register this device</Button>
          </div>
        </div>
      )}
      {error && <p className="mt-3 text-sm text-danger-600" role="alert">{error}</p>}

      <div className="mt-5 flex items-center justify-between">
        <h4 className="text-sm font-semibold text-ink-900">{everyone ? 'Everyone’s devices' : 'My devices'}</h4>
        {isAdmin && <Button variant="ghost" size="sm" onClick={() => setEveryone((v) => !v)}>{everyone ? 'Show only mine' : 'Show all accounts'}</Button>}
      </div>
      {devices.data && devices.data.length === 0 && <p className="mt-2 text-sm text-ink-500">No devices registered yet.</p>}
      <ul className="mt-2 space-y-2">
        {devices.data?.map((d) => (
          <li key={d.id} className="flex items-center gap-3 rounded-2xl bg-ink-50 px-3.5 py-2.5 text-sm">
            <Fingerprint className="h-4 w-4 text-navy-700 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-medium text-ink-900 truncate">{d.label}{everyone ? ` — ${d.full_name} (@${d.username})` : ''}</p>
              <p className="text-xs text-ink-500">Added {formatDateTime(d.created_at.replace(' ', 'T'))}{d.last_used_at ? ` · last used ${formatDateTime(d.last_used_at.replace(' ', 'T'))}` : ' · not used yet'}</p>
            </div>
            <Button variant="ghost" size="sm" aria-label="Remove device" onClick={() => void remove(d.id)}><Trash2 className="h-4 w-4" /></Button>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex justify-end"><Button variant="outline" onClick={onClose}>Close</Button></div>
    </Modal>
  );
}
