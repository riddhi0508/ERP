import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Check, KeyRound, Save } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { TextField } from '@/widgets/Field';
import { ShimmerRow } from '@/widgets/Shimmer';
import { ErrorState } from '@/widgets/State';
import { useToast } from '@/widgets/Toast';
import { usersRepository } from '@/auth/authRepository';
import { useAuth } from '@/auth/AuthContext';
import type { AccessCatalog, AuthUser, Role } from '@/auth/types';
import { PermissionPicker, Switch } from './PermissionPicker';

const selectCls =
  'h-11 w-full rounded-2xl border border-ink-200 bg-white px-3.5 text-sm text-ink-900 outline-none transition-all focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20';

const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));

/** One person: account details, password reset, and the checkboxes that decide what they can see and use. */
export function UserEditorPage() {
  const { id } = useParams();
  const userId = Number(id);
  const navigate = useNavigate();
  const toast = useToast();
  const { user: me } = useAuth();

  const [user, setUser] = useState<AuthUser | null>(null);
  const [catalog, setCatalog] = useState<AccessCatalog | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  // account details
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<Role>('staff');
  const [active, setActive] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // access
  const [perms, setPerms] = useState<Set<string>>(new Set());
  const [savedPerms, setSavedPerms] = useState<Set<string>>(new Set());
  const [savingPerms, setSavingPerms] = useState(false);

  function applyUser(u: AuthUser) {
    setUser(u);
    setFullName(u.full_name);
    setUsername(u.username);
    setRole(u.role);
    setActive(u.is_active);
    const p = new Set(u.role === 'admin' ? [] : u.permissions);
    setPerms(p);
    setSavedPerms(p);
  }

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [u, c] = await Promise.all([usersRepository.get(userId), usersRepository.catalog()]);
      applyUser(u);
      setCatalog(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load this person.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [userId]);

  const dirty = !sameSet(perms, savedPerms);
  const isSelf = !!user && !!me && user.id === me.id;
  const profileDirty = !!user && (fullName.trim() !== user.full_name || username.trim().toLowerCase() !== user.username || role !== user.role || active !== user.is_active);

  async function saveProfile() {
    if (!user) return;
    setSavingProfile(true);
    try {
      const u = await usersRepository.update({ id: user.id, full_name: fullName.trim(), username: username.trim().toLowerCase(), role, is_active: active });
      const keep = u.role === 'admin' ? new Set<string>() : perms;
      applyUser(u);
      if (u.role === 'staff') { setPerms(keep); setSavedPerms(new Set(u.permissions)); }
      toast.notify('Saved', 'success');
    } catch (e) {
      toast.notify(e instanceof Error ? e.message : 'Could not save', 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function resetPassword() {
    if (!user) return;
    if (newPassword.length < 6) { toast.notify('Password must be at least 6 characters', 'error'); return; }
    setSavingPassword(true);
    try {
      await usersRepository.setPassword(user.id, newPassword);
      setNewPassword('');
      toast.notify(isSelf ? 'Your password was changed' : `New password set. ${user.full_name} was signed out everywhere.`, 'success');
    } catch (e) {
      toast.notify(e instanceof Error ? e.message : 'Could not change the password', 'error');
    } finally {
      setSavingPassword(false);
    }
  }

  async function savePermissions() {
    if (!user) return;
    setSavingPerms(true);
    try {
      const res = await usersRepository.savePermissions(user.id, [...perms]);
      const clean = new Set(res.user.permissions);
      setPerms(clean);
      setSavedPerms(clean);
      setUser(res.user);
      toast.notify(res.warnings.length ? res.warnings[0] : 'Access saved. It applies the next time they open a screen.', res.warnings.length ? 'info' : 'success');
    } catch (e) {
      toast.notify(e instanceof Error ? e.message : 'Could not save access', 'error');
    } finally {
      setSavingPerms(false);
    }
  }

  if (loading) return <Card className="p-2"><div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <ShimmerRow key={i} />)}</div></Card>;
  if (error || !user || !catalog) return <ErrorState message={error || 'Person not found.'} onRetry={() => void load()} />;

  return (
    <div className="space-y-5 animate-fade-in pb-24">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/users')} className="grid place-items-center h-10 w-10 rounded-xl bg-white text-ink-600 hover:bg-ink-50 border border-ink-200" aria-label="Back to staff list">
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-ink-900 truncate">{user.full_name}</h2>
          <p className="text-xs text-ink-500">@{user.username} · {user.role === 'admin' ? 'Admin' : 'Staff'}</p>
        </div>
      </div>

      {/* ---- account ---- */}
      <Card className="p-5">
        <SectionTitle title="Account" subtitle="Name, login and whether the account is switched on" />
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <TextField label="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          <TextField label="Username" value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" />
          <label className="block">
            <span className="block text-xs font-medium text-ink-600 mb-1.5">Type of account</span>
            <select value={role} disabled={isSelf} onChange={(e) => setRole(e.target.value as Role)} className={selectCls}>
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <div className="flex items-end">
            <label className="flex h-11 items-center gap-3 text-sm text-ink-800 cursor-pointer select-none">
              <Switch checked={active} disabled={isSelf} onChange={setActive} label="Account active" />
              {active ? 'Account is active' : 'Account is switched off (cannot log in)'}
            </label>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-end gap-2">
            <TextField label="Set a new password" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" className="w-56" />
            <Button variant="outline" leftIcon={<KeyRound className="h-4 w-4" />} loading={savingPassword} onClick={() => void resetPassword()}>Set password</Button>
          </div>
          <Button leftIcon={<Save className="h-4 w-4" />} loading={savingProfile} disabled={!profileDirty} onClick={() => void saveProfile()}>Save account</Button>
        </div>
        {role === 'admin' && user.role === 'staff' && profileDirty && (
          <p className="mt-3 flex items-center gap-2 text-xs text-warning-700"><AlertTriangle className="h-3.5 w-3.5" /> Admins can use everything, including prices, quotations and this screen.</p>
        )}
      </Card>

      {/* ---- access ---- */}
      {user.role === 'admin' ? (
        <Card className="p-5">
          <SectionTitle title="Access" subtitle="Admins can use everything. Switch the account type to Staff to restrict it." />
        </Card>
      ) : (
        <>
          <Card className="p-5">
            <SectionTitle title="What this person can use" subtitle="Tick what should be visible to them. Anything unticked is hidden, and blocked on the server too." />

            <div className="mt-4"><PermissionPicker catalog={catalog} perms={perms} onChange={setPerms} /></div>
          </Card>

          {/* sticky save bar */}
          <div className="fixed bottom-0 left-0 right-0 z-30 lg:left-72 border-t border-ink-200 bg-white/95 backdrop-blur px-4 sm:px-8 py-3 flex items-center justify-end gap-3">
            <p className="text-xs text-ink-500 mr-auto">{dirty ? 'You have unsaved access changes.' : 'Access is saved.'}</p>
            <Button variant="outline" disabled={!dirty} onClick={() => setPerms(new Set(savedPerms))}>Undo changes</Button>
            <Button leftIcon={dirty ? <Save className="h-4 w-4" /> : <Check className="h-4 w-4" />} loading={savingPerms} disabled={!dirty} onClick={() => void savePermissions()}>
              Save access
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
