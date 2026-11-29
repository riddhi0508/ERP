import { apiClient } from '@/network/apiClient';
import type { AuthUser } from './types';

/** Server side of biometric (WebAuthn) sign-in: api/webauthn_api.php. All binary values travel as base64url. */
export interface CredentialOption { type: 'public-key'; id: string }
export interface BiometricDevice { id: number; user_id: number; username: string; full_name: string; label: string; created_at: string; last_used_at: string | null }

export const biometricRepository = {
  status: () => apiClient.get<{ available: boolean; reason: string }>('/webauthn_api.php?action=status'),
  loginOptions: () =>
    apiClient.post<{ challenge: string; rpId: string; timeout: number; userVerification: UserVerificationRequirement; allowCredentials: CredentialOption[] }>('/webauthn_api.php?action=login_options', {}),
  loginVerify: (p: { id: string; clientDataJSON: string; authenticatorData: string; signature: string; userHandle?: string }) =>
    apiClient.post<{ token: string; user: AuthUser }>('/webauthn_api.php?action=login_verify', p),
  registerOptions: () =>
    apiClient.post<{
      challenge: string; rp: { id: string; name: string }; user: { id: string; name: string; displayName: string };
      pubKeyCredParams: PublicKeyCredentialParameters[]; timeout: number; attestation: AttestationConveyancePreference;
      authenticatorSelection: AuthenticatorSelectionCriteria; excludeCredentials: CredentialOption[];
    }>('/webauthn_api.php?action=register_options', {}),
  registerVerify: (p: { label: string; clientDataJSON: string; attestationObject: string }) =>
    apiClient.post<Record<string, never>>('/webauthn_api.php?action=register_verify', p),
  list: () => apiClient.get<BiometricDevice[]>('/webauthn_api.php?action=list'),
  listAll: () => apiClient.get<BiometricDevice[]>('/webauthn_api.php?action=list_all'),
  remove: (id: number) => apiClient.post<Record<string, never>>('/webauthn_api.php?action=remove', { id }),
};
