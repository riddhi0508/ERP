// Where the login token lives in the browser, plus the event the API client fires when the server says "log in again".
const KEY = 'rajyog_erp_token';

export const AUTH_EXPIRED_EVENT = 'rajyog-auth-expired';

export const session = {
  get(): string | null {
    try { return localStorage.getItem(KEY); } catch { return null; }
  },
  set(token: string): void {
    try { localStorage.setItem(KEY, token); } catch { /* private mode: user will simply log in again next time */ }
  },
  clear(): void {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  },
};
