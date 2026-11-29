// API client for the existing PHP backend.
//
// This is the ONLY module that performs network I/O. It understands the two
// response formats used by the PHP endpoints:
//   1. Envelope:  { success: true, data: [...] }   (most endpoints)
//   2. Raw array: [ {...}, {...} ]                  (get_material_rates.php)
//
// The base URL comes from VITE_API_BASE_URL in .env. Point it at the folder
// that contains your PHP files, e.g. http://localhost/quotation-api/api.

import type { ApiEnvelope } from '@/models';
import { AUTH_EXPIRED_EVENT, session } from '@/auth/session';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly endpoint: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';
const DEFAULT_TIMEOUT_MS = 20000;

function buildHeaders(custom?: HeadersInit): HeadersInit {
  const token = session.get();
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(token ? { 'X-Auth-Token': token } : {}),
    ...(custom as Record<string, string> | undefined),
  };
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const url = `${BASE_URL}${endpoint}`;
  try {
    const res = await fetch(url, {
      ...options,
      headers: buildHeaders(options.headers),
      signal: controller.signal,
    });
    if (!res.ok) {
      // The PHP guard answers 401 (log in) / 403 (not allowed) with a JSON message — show that message.
      let message = `Request failed (${res.status})`;
      try {
        const b = await res.json();
        if (b && typeof b.message === 'string') message = b.message;
      } catch { /* not JSON */ }
      if (res.status === 401) window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
      throw new ApiError(message, res.status, endpoint);
    }
    const text = await res.text();
    if (!text) return undefined as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  } finally {
    clearTimeout(timer);
  }
}

// Unwraps the standard { success, data, message } envelope and throws on failure.
async function requestEnvelope<T>(endpoint: string, options?: RequestInit, timeoutMs?: number): Promise<T> {
  const body = await request<ApiEnvelope<T> | T>(endpoint, options, timeoutMs);
  // Handle envelope shape.
  if (body && typeof body === 'object' && 'success' in (body as ApiEnvelope<T>)) {
    const env = body as ApiEnvelope<T>;
    if (!env.success) {
      throw new ApiError(env.message ?? 'Request unsuccessful', 0, endpoint);
    }
    if ('data' in env) return env.data as T;
    // Some endpoints (e.g. save_quotation.php: { success, quotation_id }) put
    // their payload fields directly alongside `success` instead of nesting
    // them under `data`. Previously this fell through to `env.data`, which
    // is undefined for these endpoints — the caller then crashed reading a
    // property off it (e.g. "Cannot read properties of undefined (reading
    // 'quotation_id')"). Return the envelope minus its own bookkeeping keys.
    const { success: _success, message: _message, ...rest } = env as ApiEnvelope<T> & Record<string, unknown>;
    return rest as T;
  }
  // Otherwise it's already the raw payload (e.g. get_material_rates.php array).
  return body as T;
}

export const apiClient = {
  // Returns the unwrapped data array/object from an envelope endpoint.
  get: <T>(endpoint: string) => requestEnvelope<T>(endpoint, { method: 'GET' }),
  // Sends a JSON body and returns the envelope data.
  // `timeoutMs` is only for slow calls (building a PDF and e-mailing it); everything else keeps the 20 s default.
  post: <T>(endpoint: string, body: unknown, timeoutMs?: number) =>
    requestEnvelope<T>(endpoint, { method: 'POST', body: JSON.stringify(body) }, timeoutMs),
  // Sends form-encoded fields (company_api.php uses $_POST, not JSON).
  postForm: <T>(endpoint: string, params: Record<string, string>) => {
    const form = new URLSearchParams(params);
    return requestEnvelope<T>(endpoint, {
      method: 'POST',
      body: form.toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
  },
};

/** Links opened in a new tab (Word / PDF downloads) cannot send headers, so the token rides in the address. */
export function withToken(url: string): string {
  const token = session.get();
  if (!token) return url;
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
}

/** Headers for the one place that calls fetch() directly (BOM upload, multipart). */
export function authHeaders(): Record<string, string> {
  const token = session.get();
  return token ? { 'X-Auth-Token': token } : {};
}
