import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Access } from '@/app/moduleTypes';
import { ApiError } from '@/network/apiClient';
import { authRepository } from './authRepository';
import { signInWithBiometric } from './webauthn';
import { WIZARD_STORAGE_KEY } from '@/features/quotation/WizardContext';
import { AUTH_EXPIRED_EVENT, session } from './session';
import type { AuthUser } from './types';

type Status = 'loading' | 'anon' | 'setup' | 'ready';

interface AuthValue {
  status: Status;
  user: AuthUser | null;
  isAdmin: boolean;
  /** Set when the server could not be reached (shown on the login screen). */
  serverError: string | null;
  /** 'admin' (default) = admins only · 'any' = any logged-in user · "module.action" = staff who were given it. */
  can: (access?: Access) => boolean;
  login: (username: string, password: string) => Promise<void>;
  /** Fingerprint / face / device-PIN sign-in (WebAuthn). */
  loginWithBiometric: () => Promise<void>;
  setupAdmin: (fullName: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const toLoggedOut = useCallback(async () => {
    session.clear();
    // an unsaved quotation draft only lives until logout
    try { sessionStorage.removeItem(WIZARD_STORAGE_KEY); } catch { /* ignore */ }
    setUser(null);
    try {
      const s = await authRepository.status();
      setServerError(null);
      setStatus(s.needs_setup ? 'setup' : 'anon');
    } catch {
      setServerError("Can't reach the server. Check that the PHP api is running and VITE_API_BASE_URL is right.");
      setStatus('anon');
    }
  }, []);

  // On start-up: is the saved token still good?
  useEffect(() => {
    (async () => {
      if (!session.get()) { await toLoggedOut(); return; }
      try {
        const { user: u } = await authRepository.me();
        setUser(u);
        setStatus('ready');
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) { await toLoggedOut(); return; }
        setServerError("Can't reach the server. Check that the PHP api is running and VITE_API_BASE_URL is right.");
        setStatus('anon');
      }
    })();
  }, [toLoggedOut]);

  // The API client fires this when any request comes back 401 (token expired, or the admin switched the account off).
  useEffect(() => {
    const onExpired = () => { void toLoggedOut(); };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, [toLoggedOut]);

  const login = useCallback(async (username: string, password: string) => {
    const res = await authRepository.login(username.trim(), password);
    session.set(res.token);
    setUser(res.user);
    setServerError(null);
    setStatus('ready');
  }, []);

  const loginWithBiometric = useCallback(async () => {
    const res = await signInWithBiometric();
    session.set(res.token);
    setUser(res.user);
    setServerError(null);
    setStatus('ready');
  }, []);

  const setupAdmin = useCallback(async (fullName: string, username: string, password: string) => {
    const res = await authRepository.setup(fullName.trim(), username.trim(), password);
    session.set(res.token);
    setUser(res.user);
    setStatus('ready');
  }, []);

  const logout = useCallback(async () => {
    try { await authRepository.logout(); } catch { /* the token is dropped locally either way */ }
    await toLoggedOut();
  }, [toLoggedOut]);

  const value = useMemo<AuthValue>(() => {
    const isAdmin = user?.role === 'admin';
    const can = (access: Access = 'admin') => {
      if (!user) return false;
      if (isAdmin) return true;
      if (access === 'any') return true;
      if (access === 'admin') return false;
      return user.permissions.includes(access);
    };
    return { status, user, isAdmin, serverError, can, login, loginWithBiometric, setupAdmin, logout };
  }, [status, user, serverError, login, loginWithBiometric, setupAdmin, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
