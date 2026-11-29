import { biometricRepository } from './biometricRepository';
import type { AuthUser } from './types';

/** Browser side of biometric sign-in (fingerprint / face / Windows Hello / phone passkey), using the standard WebAuthn API. */

const HINT_KEY = 'rajyog_biometric_hint';

export function b64uToBuf(s: string): ArrayBuffer {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out.buffer;
}
export function bufToB64u(buf: ArrayBuffer): string {
  let s = '';
  new Uint8Array(buf).forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Browsers only offer WebAuthn on HTTPS (or localhost). */
export function biometricSupported(): boolean {
  return typeof window !== 'undefined' && window.isSecureContext && 'PublicKeyCredential' in window && !!navigator.credentials;
}
export const hasBiometricHint = () => { try { return localStorage.getItem(HINT_KEY) === '1'; } catch { return false; } };
const setHint = () => { try { localStorage.setItem(HINT_KEY, '1'); } catch { /* private mode: no hint, no harm */ } };

function friendly(e: unknown): Error {
  if (e instanceof DOMException) {
    if (e.name === 'NotAllowedError' || e.name === 'AbortError') return new Error('Cancelled, or the fingerprint / face check did not complete.');
    if (e.name === 'InvalidStateError') return new Error('This device is already registered.');
    if (e.name === 'SecurityError') return new Error('Biometric sign-in is not allowed on this address. It needs HTTPS and the domain set in config/webauthn.php.');
    if (e.name === 'NotSupportedError') return new Error('This device cannot do biometric sign-in.');
  }
  return e instanceof Error ? e : new Error('Biometric sign-in failed.');
}

/** Sign in with a registered fingerprint / face. Returns what the password login returns (token + user). */
export async function signInWithBiometric(): Promise<{ token: string; user: AuthUser }> {
  const opt = await biometricRepository.loginOptions();
  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.get({
      publicKey: {
        challenge: b64uToBuf(opt.challenge),
        rpId: opt.rpId,
        timeout: opt.timeout,
        userVerification: opt.userVerification,
        allowCredentials: opt.allowCredentials.map((c) => ({ type: 'public-key' as const, id: b64uToBuf(c.id) })),
      },
    })) as PublicKeyCredential | null;
  } catch (e) { throw friendly(e); }
  if (!cred) throw new Error('Biometric sign-in was cancelled.');
  const r = cred.response as AuthenticatorAssertionResponse;
  const res = await biometricRepository.loginVerify({
    id: cred.id,
    clientDataJSON: bufToB64u(r.clientDataJSON),
    authenticatorData: bufToB64u(r.authenticatorData),
    signature: bufToB64u(r.signature),
    userHandle: r.userHandle ? bufToB64u(r.userHandle) : undefined,
  });
  setHint();
  return res;
}

/** Register THIS device for the signed-in person. */
export async function registerThisDevice(label: string): Promise<void> {
  const o = await biometricRepository.registerOptions();
  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.create({
      publicKey: {
        challenge: b64uToBuf(o.challenge),
        rp: o.rp,
        user: { id: b64uToBuf(o.user.id), name: o.user.name, displayName: o.user.displayName },
        pubKeyCredParams: o.pubKeyCredParams,
        timeout: o.timeout,
        attestation: o.attestation,
        authenticatorSelection: o.authenticatorSelection,
        excludeCredentials: o.excludeCredentials.map((c) => ({ type: 'public-key' as const, id: b64uToBuf(c.id) })),
      },
    })) as PublicKeyCredential | null;
  } catch (e) { throw friendly(e); }
  if (!cred) throw new Error('Registration was cancelled.');
  const r = cred.response as AuthenticatorAttestationResponse;
  await biometricRepository.registerVerify({ label, clientDataJSON: bufToB64u(r.clientDataJSON), attestationObject: bufToB64u(r.attestationObject) });
  setHint();
}
