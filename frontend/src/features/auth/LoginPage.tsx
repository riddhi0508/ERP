import { useEffect, useState } from 'react';
import { Fingerprint, LogIn, ShieldCheck } from 'lucide-react';
import { APP_NAME } from '@/constants';
import rajyogLogo from '@/assets/rajyog_logo.png';
import { Button } from '@/widgets/Button';
import { TextField } from '@/widgets/Field';
import { useAuth } from '@/auth/AuthContext';
import { biometricRepository } from '@/auth/biometricRepository';
import { biometricSupported, hasBiometricHint } from '@/auth/webauthn';

/** Login screen. The very first time (no accounts yet) it turns into "create the admin account". */
export function LoginPage() {
  const { status, serverError, login, loginWithBiometric, setupAdmin } = useAuth();
  const setup = status === 'setup';
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [bioReady, setBioReady] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);

  // Offer the fingerprint / face button only when the server has it switched on and this browser can do it.
  useEffect(() => {
    if (status !== 'anon' || !biometricSupported()) return;
    biometricRepository.status().then((s) => setBioReady(s.available)).catch(() => setBioReady(false));
  }, [status]);

  async function biometric() {
    setError(''); setBioBusy(true);
    try { await loginWithBiometric(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not sign in.'); } finally { setBioBusy(false); }
  }

  async function submit() {
    setError('');
    if (setup && fullName.trim() === '') { setError('Enter your name.'); return; }
    if (username.trim() === '' || password === '') { setError('Enter the username and password.'); return; }
    setBusy(true);
    try {
      if (setup) await setupAdmin(fullName, username, password);
      else await login(username, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen grid place-items-center bg-ink-100 px-4 py-10">
      <div className="w-full max-w-sm rounded-3xl bg-white p-7 shadow-xl animate-fade-in">
        <div className="flex flex-col items-center text-center">
          <div className="grid place-items-center h-16 w-16 rounded-full bg-white shadow-sm ring-1 ring-ink-100 overflow-hidden">
            <img src={rajyogLogo} alt="Rajyog Industries" className="h-16 w-16 object-contain" />
          </div>
          <h1 className="mt-4 font-revue text-2xl text-navy-800">{APP_NAME}</h1>
          <p className="text-sm text-ink-500 mt-1">{setup ? 'First time here: create the admin account' : 'Sign in to continue'}</p>
        </div>

        {setup && (
          <div className="mt-4 flex gap-2 rounded-2xl bg-teal-50 p-3 text-xs text-teal-800">
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
            <p>This account can use everything and can create staff accounts. Keep the password safe.</p>
          </div>
        )}

        {bioReady && !setup && (
          <div className="mt-5">
            <Button fullWidth variant={hasBiometricHint() ? 'primary' : 'outline'} loading={bioBusy} leftIcon={<Fingerprint className="h-4 w-4" />} onClick={() => void biometric()}>
              Sign in with fingerprint / face
            </Button>
            <p className="mt-3 text-center text-xs text-ink-400">or use your password</p>
          </div>
        )}

        <div className="mt-4 space-y-3" onKeyDown={(e) => { if (e.key === 'Enter') void submit(); }}>
          {setup && <TextField label="Your name" autoFocus value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" />}
          <TextField label="Username" autoFocus={!setup} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" />
          <TextField label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={setup ? 'new-password' : 'current-password'} />
          {(error || serverError) && <p className="text-sm text-danger-600" role="alert">{error || serverError}</p>}
          <Button fullWidth loading={busy} leftIcon={<LogIn className="h-4 w-4" />} onClick={() => void submit()}>
            {setup ? 'Create admin and continue' : 'Sign in'}
          </Button>
        </div>
      </div>
    </div>
  );
}
