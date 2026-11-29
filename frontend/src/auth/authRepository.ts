import { apiClient } from '@/network/apiClient';
import type { AccessCatalog, AuthUser, Role } from './types';

export const authRepository = {
  status: () => apiClient.get<{ needs_setup: boolean }>('/auth_api.php?action=status'),
  me: () => apiClient.get<{ user: AuthUser }>('/auth_api.php?action=me'),
  login: (username: string, password: string) =>
    apiClient.post<{ token: string; user: AuthUser }>('/auth_api.php?action=login', { username, password }),
  setup: (full_name: string, username: string, password: string) =>
    apiClient.post<{ token: string; user: AuthUser }>('/auth_api.php?action=setup', { full_name, username, password }),
  logout: () => apiClient.post<Record<string, never>>('/auth_api.php?action=logout', {}),
  changePassword: (current_password: string, new_password: string) =>
    apiClient.post<Record<string, never>>('/auth_api.php?action=change_password', { current_password, new_password }),
};

// Admin-only: staff accounts and what each staff member may use.
export const usersRepository = {
  catalog: () => apiClient.get<AccessCatalog>('/users_api.php?action=catalog'),
  list: () => apiClient.get<AuthUser[]>('/users_api.php?action=list'),
  get: (id: number) => apiClient.get<AuthUser>(`/users_api.php?action=get&id=${id}`),
  create: (p: { full_name: string; username: string; password: string; role: Role }) =>
    apiClient.post<AuthUser>('/users_api.php?action=create', p),
  update: (p: { id: number; full_name: string; username: string; role: Role; is_active: boolean }) =>
    apiClient.post<AuthUser>('/users_api.php?action=update', p),
  setPassword: (id: number, new_password: string) =>
    apiClient.post<Record<string, never>>('/users_api.php?action=set_password', { id, new_password }),
  savePermissions: (id: number, permissions: string[]) =>
    apiClient.post<{ user: AuthUser; warnings: string[] }>('/users_api.php?action=save_permissions', { id, permissions }),
};
