import { useState } from 'react';
import { Modal } from '@/widgets/Modal';
import { Button } from '@/widgets/Button';
import { TextField } from '@/widgets/Field';
import { useToast } from '@/widgets/Toast';
import { authRepository } from '@/auth/authRepository';

export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit() {
    setError('');
    if (next.length < 6) { setError('New password must be at least 6 characters.'); return; }
    if (next !== again) { setError('The two new passwords do not match.'); return; }
    setSaving(true);
    try {
      await authRepository.changePassword(current, next);
      toast.notify('Password changed. Other devices were signed out.', 'success');
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change the password.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Change my password" onClose={onClose}>
      <div className="space-y-3" onKeyDown={(e) => { if (e.key === 'Enter') void submit(); }}>
        <TextField label="Current password" type="password" autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
        <TextField label="New password" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        <TextField label="New password again" type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
        {error && <p className="text-sm text-danger-600" role="alert">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button loading={saving} onClick={() => void submit()}>Change password</Button>
        </div>
      </div>
    </Modal>
  );
}
