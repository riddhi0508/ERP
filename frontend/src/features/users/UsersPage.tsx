import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Plus, ShieldCheck, UserCog, Users } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { TextField } from '@/widgets/Field';
import { Modal } from '@/widgets/Modal';
import { ShimmerRow } from '@/widgets/Shimmer';
import { EmptyState, ErrorState } from '@/widgets/State';
import { useToast } from '@/widgets/Toast';
import { usersRepository } from '@/auth/authRepository';
import type { AccessCatalog, AuthUser, Role } from '@/auth/types';
import { formatDateTime } from '@/utils/format';
import { PermissionPicker } from './PermissionPicker';

const selectCls =
  'h-11 w-full rounded-2xl border border-ink-200 bg-white px-3.5 text-sm text-ink-900 outline-none transition-all focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20';

/** "Purchase Orders: View, Create" lines for the card. */
function summarise(user: AuthUser, catalog: AccessCatalog | null): string[] {
  if (!catalog) return [];
  const out: string[] = [];
  for (const m of catalog.modules) {
    const got = m.actions.filter((a) => user.permissions.includes(`${m.key}.${a.key}`)).map((a) => a.label.split(' ')[0]);
    if (got.length) out.push(`${m.label}: ${got.join(', ')}`);
  }
  return out;
}

/** Admin screen: every account, and a way into each person's access settings. */
export function UsersPage() {
  const navigate = useNavigate();
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [catalog, setCatalog] = useState<AccessCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [u, c] = await Promise.all([usersRepository.list(), usersRepository.catalog()]);
      setUsers(u);
      setCatalog(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the staff list.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); }, []);

  const admins = useMemo(() => users.filter((u) => u.role === 'admin'), [users]);
  const staff = useMemo(() => users.filter((u) => u.role === 'staff'), [users]);

  return (
    <div className="space-y-5 animate-fade-in">
      <Card className="p-5">
        <SectionTitle
          title="Staff & Access"
          subtitle="Create staff accounts and choose what each person can use"
          icon={<UserCog className="h-5 w-5" />}
          action={<Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>Add person</Button>}
        />
        {catalog && (
          <p className="mt-3 flex items-start gap-2 text-xs text-ink-500">
            <Lock className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>Always admin-only, never available to staff: {catalog.locked.join(', ')}.</span>
          </p>
        )}
      </Card>

      {error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : loading ? (
        <Card className="p-2"><div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <ShimmerRow key={i} />)}</div></Card>
      ) : (
        <>
          <Section title="Staff" icon={<Users className="h-4 w-4" />} count={staff.length}>
            {staff.length === 0 ? (
              <Card>
                <EmptyState
                  title="No staff accounts yet"
                  description="Add a person, then choose which screens they can see and use."
                  action={{ label: 'Add person', onClick: () => setAdding(true) }}
                />
              </Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {staff.map((u) => <UserCard key={u.id} user={u} lines={summarise(u, catalog)} onOpen={() => navigate(`/users/${u.id}`)} />)}
              </div>
            )}
          </Section>
          <Section title="Admins" icon={<ShieldCheck className="h-4 w-4" />} count={admins.length}>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {admins.map((u) => <UserCard key={u.id} user={u} lines={['Full access to everything']} onOpen={() => navigate(`/users/${u.id}`)} />)}
            </div>
          </Section>
        </>
      )}

      {adding && <AddPersonDialog catalog={catalog} onClose={() => setAdding(false)} onCreated={() => { setAdding(false); void load(); }} />}
    </div>
  );
}

function Section({ title, icon, count, children }: { title: string; icon: React.ReactNode; count: number; children: React.ReactNode }) {
  return (
    <div className="space-y-2.5">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-500">{icon}{title} · {count}</p>
      {children}
    </div>
  );
}

function UserCard({ user, lines, onOpen }: { user: AuthUser; lines: string[]; onOpen: () => void }) {
  return (
    <Card hover onClick={onOpen} className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink-900 truncate">{user.full_name}</p>
          <p className="text-xs text-ink-500 truncate">@{user.username}</p>
        </div>
        <span className={['shrink-0 rounded-full px-2.5 py-0.5 text-2xs font-semibold', user.is_active ? 'bg-success-50 text-success-700' : 'bg-ink-100 text-ink-500'].join(' ')}>
          {user.is_active ? 'Active' : 'Switched off'}
        </span>
      </div>
      <div className="mt-3 border-t border-ink-100 pt-3 space-y-1">
        {lines.length === 0 ? (
          <p className="text-xs text-warning-700">Nothing switched on yet</p>
        ) : (
          lines.map((l) => <p key={l} className="text-xs text-ink-600 truncate">{l}</p>)
        )}
        <p className="text-2xs text-ink-400 pt-1">{user.last_login_at ? `Last login ${formatDateTime(user.last_login_at)}` : 'Never logged in'}</p>
      </div>
    </Card>
  );
}

function AddPersonDialog({ catalog, onClose, onCreated }: { catalog: AccessCatalog | null; onClose: () => void; onCreated: () => void }) {
  const toast = useToast();
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('staff');
  const [perms, setPerms] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit() {
    setError('');
    if (fullName.trim() === '') { setError('Enter the name.'); return; }
    if (!/^[a-z0-9._-]{3,40}$/i.test(username.trim())) { setError('Username: 3-40 letters, numbers, dot, dash or underscore.'); return; }
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }
    setSaving(true);
    try {
      const u = await usersRepository.create({ full_name: fullName.trim(), username: username.trim().toLowerCase(), password, role });
      if (role === 'staff' && perms.size > 0) {
        try {
          const res = await usersRepository.savePermissions(u.id, [...perms]);
          toast.notify(res.warnings.length ? res.warnings[0] : 'Account created with the access you chose.', res.warnings.length ? 'info' : 'success');
        } catch {
          // the account exists; access can be set from its page
          toast.notify('Account created, but the access could not be saved. Open the person and tick it again.', 'error');
        }
      } else {
        toast.notify(role === 'staff' ? 'Account created. Nothing is switched on yet — open the person to choose.' : 'Admin account created.', 'success');
      }
      onCreated();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the account.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Add a person" onClose={onClose} size="xl">
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Full name" autoFocus value={fullName} onChange={(e) => setFullName(e.target.value)} />
          <TextField label="Username (for login)" value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" />
          <TextField label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          <label className="block">
            <span className="block text-xs font-medium text-ink-600 mb-1.5">Type of account</span>
            <select value={role} onChange={(e) => setRole(e.target.value as Role)} className={selectCls}>
              <option value="staff">Staff - sees only what you tick below</option>
              <option value="admin">Admin - can use everything</option>
            </select>
          </label>
        </div>

        {role === 'admin' ? (
          <p className="rounded-2xl bg-ink-50 p-4 text-sm text-ink-600">Admins can use everything — Quotations, Proforma Invoice, Purchase Order, Company, Company Ledger, Inventory, prices, the dashboard and this Staff screen. There is nothing to tick.</p>
        ) : catalog ? (
          <div>
            <p className="mt-2 mb-3 text-sm font-semibold text-ink-900">What can this person use?</p>
            <PermissionPicker catalog={catalog} perms={perms} onChange={setPerms} />
          </div>
        ) : (
          <p className="text-sm text-ink-500">Loading the access list…</p>
        )}

        {error && <p className="text-sm text-danger-600" role="alert">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button loading={saving} onClick={() => void submit()}>Create</Button>
        </div>
      </div>
    </Modal>
  );
}
