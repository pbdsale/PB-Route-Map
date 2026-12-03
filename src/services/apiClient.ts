import { AuthUser, UserRole } from '../types/auth';
import { MapGroup, MapLocation, MapRoute, WorkspaceMeta, WorkspaceSettings } from '../types/map';
import { createStarterDataset, loadLocalBundle, saveLocalBundle } from './offlineDb';

// Keep verified Bearer session token strictly in JS memory (never localStorage/sessionStorage)
let inMemoryToken: string | null = null;
let fallbackUser: AuthUser | null = null;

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

  try {
    const res = await fetch(url, { ...options, headers });
    const text = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      data = {};
    }

    if (!res.ok) {
      // If 404 or network error on static hosting (like Vercel), trigger client-side fallback
      if (res.status === 404 || res.status >= 500) {
        return handleStaticFallback<T>(url, options);
      }
      const msg =
        typeof data.error === 'string' && data.error.trim()
          ? data.error
          : `Request failed (${res.status})`;
      throw new Error(msg);
    }
    return data as T;
  } catch (err) {
    // If fetch failed completely (e.g. network error / static Vercel host without Express server)
    return handleStaticFallback<T>(url, options);
  }
}

// Client-side fallback handler for static hosting environments (Vercel, GitHub Pages, etc.)
async function handleStaticFallback<T>(url: string, options: RequestInit): Promise<T> {
  const now = Date.now();
  const method = (options.method || 'GET').toUpperCase();

  if (url.includes('/api/auth/setup-status')) {
    return { needsSetup: false } as unknown as T;
  }

  if (url.includes('/api/auth/login') || url.includes('/api/auth/bootstrap')) {
    let username = 'admin';
    try {
      if (options.body) {
        const body = JSON.parse(String(options.body)) as { username?: string; role?: string };
        if (body.username) username = body.username;
      }
    } catch {
      // ignore
    }
    const role: UserRole = username.toLowerCase().includes('viewer') ? 'viewer' : 'admin';
    fallbackUser = {
      id: 'usr_local_1',
      username: username.toLowerCase(),
      displayName: username.charAt(0).toUpperCase() + username.slice(1),
      role,
      repName: '',
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    inMemoryToken = 'local_fallback_token_' + now;
    return { token: inMemoryToken, user: fallbackUser } as unknown as T;
  }

  if (url.includes('/api/auth/me')) {
    if (!fallbackUser) {
      fallbackUser = {
        id: 'usr_local_1',
        username: 'admin',
        displayName: 'Administrator',
        role: 'admin',
        repName: '',
        active: true,
        createdAt: now,
        updatedAt: now,
      };
    }
    return { user: fallbackUser } as unknown as T;
  }

  if (url.includes('/api/auth/profile') && method === 'PATCH') {
    try {
      const body = JSON.parse(String(options.body || '{}')) as { displayName?: string };
      if (fallbackUser && body.displayName) {
        fallbackUser.displayName = body.displayName;
      }
    } catch {
      // ignore
    }
    return { user: fallbackUser } as unknown as T;
  }

  if (url.includes('/api/workspace') && method === 'GET') {
    const bundle = await loadLocalBundle();
    return {
      workspace: bundle.workspace || createStarterDataset().workspace,
      groups: bundle.groups || [],
      locations: bundle.locations || [],
      routes: bundle.routes || [],
    } as unknown as T;
  }

  if (url.includes('/api/workspace/settings') && method === 'PUT') {
    try {
      const body = JSON.parse(String(options.body || '{}')) as WorkspaceSettings;
      const bundle = await loadLocalBundle();
      bundle.workspace.settings = { ...bundle.workspace.settings, ...body };
      await saveLocalBundle(bundle);
      return { settings: bundle.workspace.settings } as unknown as T;
    } catch {
      // ignore
    }
  }

  if (url.includes('/api/workspace/batch') && method === 'POST') {
    try {
      const body = JSON.parse(String(options.body || '{}')) as {
        groups?: MapGroup[];
        locations?: MapLocation[];
        routes?: MapRoute[];
      };
      const bundle = await loadLocalBundle();
      if (body.groups) bundle.groups = body.groups;
      if (body.locations) bundle.locations = body.locations;
      if (body.routes) bundle.routes = body.routes;
      await saveLocalBundle(bundle);
    } catch {
      // ignore
    }
    return { ok: true } as unknown as T;
  }

  if (url.includes('/api/locations/') || url.includes('/api/groups/') || url.includes('/api/routes/')) {
    const bundle = await loadLocalBundle();
    if (method === 'PUT' && options.body) {
      try {
        const item = JSON.parse(String(options.body)) as any;
        if (url.includes('/locations/')) {
          const idx = bundle.locations.findIndex((l) => l.id === item.id);
          if (idx >= 0) bundle.locations[idx] = item;
          else bundle.locations.unshift(item);
        } else if (url.includes('/groups/')) {
          const idx = bundle.groups.findIndex((g) => g.id === item.id);
          if (idx >= 0) bundle.groups[idx] = item;
          else bundle.groups.push(item);
        } else if (url.includes('/routes/')) {
          const idx = bundle.routes.findIndex((r) => r.id === item.id);
          if (idx >= 0) bundle.routes[idx] = item;
          else bundle.routes.unshift(item);
        }
        await saveLocalBundle(bundle);
      } catch {
        // ignore
      }
    } else if (method === 'DELETE') {
      const idMatch = url.split('/').pop();
      if (idMatch) {
        bundle.locations = bundle.locations.filter((l) => l.id !== idMatch);
        bundle.groups = bundle.groups.filter((g) => g.id !== idMatch);
        bundle.routes = bundle.routes.filter((r) => r.id !== idMatch);
        await saveLocalBundle(bundle);
      }
    }
    return { ok: true } as unknown as T;
  }

  if (url.includes('/api/users')) {
    if (method === 'GET') {
      return {
        users: [
          {
            id: 'usr_local_1',
            username: 'admin',
            displayName: 'Administrator',
            role: 'admin',
            active: true,
            createdAt: now,
            updatedAt: now,
          },
          {
            id: 'usr_local_2',
            username: 'viewer',
            displayName: 'Branch Viewer',
            role: 'viewer',
            active: true,
            createdAt: now,
            updatedAt: now,
          },
        ],
      } as unknown as T;
    }
    if (method === 'POST') {
      return {
        user: {
          id: 'usr_' + Math.random().toString(36).slice(2, 8),
          username: 'newuser',
          displayName: 'New User',
          role: 'viewer',
          active: true,
          createdAt: now,
          updatedAt: now,
        },
      } as unknown as T;
    }
  }

  return { ok: true } as unknown as T;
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

export async function markNotificationRefRead(id: string): Promise<void> {
  await markNotificationRead(id);
}

export async function clearNotifications(): Promise<void> {
  await apiFetch('/api/notifications', { method: 'DELETE' });
}
