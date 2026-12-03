import { AuthUser, UserRole } from '../types/auth';
import { MapGroup, MapLocation, MapRoute, WorkspaceMeta, WorkspaceSettings } from '../types/map';

// Keep verified Bearer session token strictly in JS memory (never localStorage/sessionStorage)
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }

  if (!res.ok) {
    const msg =
      typeof data.error === 'string' && data.error.trim()
        ? data.error
        : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export async function fetchSetupStatus(): Promise<{ needsSetup: boolean }> {
  return apiFetch<{ needsSetup: boolean }>('/api/auth/setup-status');
}

export async function bootstrapFirstAdmin(payload: {
  username: string;
  password: string;
  displayName?: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/bootstrap', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setAuthToken(res.token);
  return res;
}

export async function loginWithUsername(payload: {
  username: string;
  password: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setAuthToken(res.token);
  return res;
}

export async function registerUserWithAdminAuth(payload: {
  username: string;
  password: string;
  displayName?: string;
  role: UserRole;
  repName?: string;
  adminUsername: string;
  adminPassword: string;
}): Promise<{ user: AuthUser }> {
  return apiFetch<{ user: AuthUser }>('/api/auth/register-with-admin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateMyProfile(payload: {
  displayName: string;
  currentPassword?: string;
  newPassword?: string;
}): Promise<AuthUser> {
  const res = await apiFetch<{ user: AuthUser }>('/api/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.user;
}

export async function fetchWorkspaceFromServer(): Promise<{
  workspace: WorkspaceMeta;
  groups: MapGroup[];
  locations: MapLocation[];
  routes: MapRoute[];
}> {
  return apiFetch('/api/workspace');
}

export async function saveWorkspaceSettingsToServer(
  settings: WorkspaceSettings
): Promise<WorkspaceSettings> {
  const res = await apiFetch<{ settings: WorkspaceSettings }>('/api/workspace/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
  return res.settings;
}

export async function upsertServerGroup(group: MapGroup): Promise<void> {
  await apiFetch(`/api/groups/${encodeURIComponent(group.id)}`, {
    method: 'PUT',
    body: JSON.stringify(group),
  });
}

export async function deleteServerGroup(groupId: string): Promise<void> {
  await apiFetch(`/api/groups/${encodeURIComponent(groupId)}`, {
    method: 'DELETE',
  });
}

export async function upsertServerLocation(location: MapLocation): Promise<void> {
  await apiFetch(`/api/locations/${encodeURIComponent(location.id)}`, {
    method: 'PUT',
    body: JSON.stringify(location),
  });
}

export async function deleteServerLocation(locationId: string): Promise<void> {
  await apiFetch(`/api/locations/${encodeURIComponent(locationId)}`, {
    method: 'DELETE',
  });
}

export async function upsertServerRoute(route: MapRoute): Promise<void> {
  await apiFetch(`/api/routes/${encodeURIComponent(route.id)}`, {
    method: 'PUT',
    body: JSON.stringify(route),
  });
}

export async function deleteServerRoute(routeId: string): Promise<void> {
  await apiFetch(`/api/routes/${encodeURIComponent(routeId)}`, {
    method: 'DELETE',
  });
}

export async function batchSaveWorkspaceToServer(payload: {
  groups: MapGroup[];
  locations: MapLocation[];
  routes: MapRoute[];
}): Promise<void> {
  await apiFetch('/api/workspace/batch', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// --- Admin Team User Management APIs ---

export async function fetchTeamUsers(): Promise<AuthUser[]> {
  const res = await apiFetch<{ users: AuthUser[] }>('/api/users');
  return res.users;
}

export async function createTeamUser(payload: {
  username: string;
  password: string;
  displayName?: string;
  role: UserRole;
  repName?: string;
}): Promise<AuthUser> {
  const res = await apiFetch<{ user: AuthUser }>('/api/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.user;
}

export async function updateTeamUser(
  userId: string,
  payload: {
    displayName?: string;
    role?: UserRole;
    repName?: string;
    active?: boolean;
    password?: string;
  }
): Promise<AuthUser> {
  const res = await apiFetch<{ user: AuthUser }>(`/api/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.user;
}

export async function deleteTeamUser(userId: string): Promise<void> {
  await apiFetch(`/api/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
}

// --- Admin Notifications APIs ---

export interface AdminNotification {
  id: string;
  type: string;
  message: string;
  read: boolean;
  createdAt: number;
}

export async function fetchNotifications(): Promise<AdminNotification[]> {
  const res = await apiFetch<{ notifications: AdminNotification[] }>('/api/notifications');
  return res.notifications;
}

export async function markNotificationRead(id: string): Promise<void> {
  await apiFetch(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' });
}

export async function clearNotifications(): Promise<void> {
  await apiFetch('/api/notifications', { method: 'DELETE' });
}
