import {
  DEFAULT_WORKSPACE_SETTINGS,
  MapGroup,
  MapLocation,
  MapRoute,
  OfflineAreaSnapshot,
  WorkspaceMeta,
  WorkspaceSettings,
} from '../types/map';
import { normalizeIconSize } from '../constants/icons';
import { computePathLengthMeters, encodePath } from '../utils/polyline';

const DB_NAME = 'pb-route-map-db';
const DB_VERSION = 1;
const STORE_STATE = 'workspace_state';
const STORE_QUEUE = 'pending_sync_ops';
const STORE_SNAPSHOTS = 'offline_snapshots';

export interface PendingSyncOp {
  id: string;
  entityType: 'group' | 'location' | 'route';
  action: 'upsert' | 'delete';
  entityId: string;
  payload?: MapGroup | MapLocation | MapRoute;
  timestamp: number;
}

export interface PersistedWorkspaceBundle {
  workspace: WorkspaceMeta;
  groups: MapGroup[];
  locations: MapLocation[];
  routes: MapRoute[];
  lastSyncedAt: number | null;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_STATE)) {
        db.createObjectStore(STORE_STATE);
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
        db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function createStarterDataset(ownerId = 'local_user', workspaceId = 'ws_local'): PersistedWorkspaceBundle {
  const now = Date.now();
  const groups: MapGroup[] = [
    {
      id: 'grp_north_corridor',
      ownerId,
      workspaceId,
      name: 'North Corridor',
      color: '#2563EB',
      visible: true,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'grp_city_loop',
      ownerId,
      workspaceId,
      name: 'Central & South Loop',
      color: '#059669',
      visible: true,
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    },
  ];

  // Sample field locations around Colombo demonstrating unique icons, tags, groups, and overlapping shared corridor
  const locations: MapLocation[] = [
    {
      id: 'loc_hub_fort',
      ownerId,
      workspaceId,
      groupId: 'grp_north_corridor',
      name: 'Central Dispatch Hub',
      notes: 'Primary dispatch depot and loading bay',
      lat: 6.9344,
      lng: 79.8428,
      icon: 'depot',
      color: '#2563EB',
      tags: ['Hub', 'Priority'],
      status: 'active',
      repName: 'Kasun Perera',
      address: '',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'loc_maradana',
      ownerId,
      workspaceId,
      groupId: 'grp_north_corridor',
      name: 'Maradana Super Bakers',
      notes: 'Shared transit junction customer',
      lat: 6.9296,
      lng: 79.8655,
      icon: 'cake',
      color: '#DB2777',
      tags: ['Bakery', 'Shared'],
      status: 'active',
      repName: 'Kasun Perera',
      address: '',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'loc_borella',
      ownerId,
      workspaceId,
      groupId: 'grp_north_corridor',
      name: 'Borella Retail Mart',
      notes: 'Morning parcel dropoff',
      lat: 6.9147,
      lng: 79.8778,
      icon: 'store',
      color: '#0891B2',
      tags: ['Retail', 'Morning'],
      status: 'active',
      repName: 'Nimal Silva',
      address: '',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'loc_rajagiriya',
      ownerId,
      workspaceId,
      groupId: 'grp_north_corridor',
      name: 'Rajagiriya Wholesale Shop',
      notes: 'Express distributor outlet',
      lat: 6.9094,
      lng: 79.8946,
      icon: 'wholesale',
      color: '#7C3AED',
      tags: ['Express', 'Wholesale'],
      status: 'active',
      repName: 'Kasun Perera',
      address: '',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'loc_petah_fuel',
      ownerId,
      workspaceId,
      groupId: 'grp_city_loop',
      name: 'Pettah Corner Grocery (Inactive)',
      notes: 'Temporarily closed for renovation',
      lat: 6.9361,
      lng: 79.8521,
      icon: 'grocery',
      color: '#059669',
      tags: ['Grocery'],
      status: 'inactive',
      repName: 'Nimal Silva',
      address: '',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'loc_townhall',
      ownerId,
      workspaceId,
      groupId: 'grp_city_loop',
      name: 'Town Hall Pharmacy',
      notes: 'Priority cold-chain delivery',
      lat: 6.9157,
      lng: 79.8636,
      icon: 'pharmacy',
      color: '#059669',
      tags: ['Medical', 'Priority'],
      status: 'active',
      repName: 'Dilani Fernando',
      address: '',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'loc_narahenpita',
      ownerId,
      workspaceId,
      groupId: 'grp_city_loop',
      name: 'Narahenpita VIP Customer',
      notes: 'Afternoon branch collection',
      lat: 6.8935,
      lng: 79.8768,
      icon: 'vip_customer',
      color: '#D97706',
      tags: ['VIP', 'Collection'],
      status: 'active',
      repName: 'Dilani Fernando',
      address: '',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const pathA = [
    { lat: 6.9344, lng: 79.8428 },
    { lat: 6.9296, lng: 79.8655 },
    { lat: 6.9147, lng: 79.8778 },
    { lat: 6.9094, lng: 79.8946 },
  ];

  // Shares the Fort -> Maradana -> Borella corridor before branching south to Narahenpita
  const pathB = [
    { lat: 6.9361, lng: 79.8521 },
    { lat: 6.9296, lng: 79.8655 },
    { lat: 6.9147, lng: 79.8778 },
    { lat: 6.9157, lng: 79.8636 },
    { lat: 6.8935, lng: 79.8768 },
  ];

  const routes: MapRoute[] = [
    {
      id: 'rt_north_express',
      ownerId,
      workspaceId,
      groupId: 'grp_north_corridor',
      name: 'Route A · North Express',
      color: '#2563EB',
      strokeWeight: 5,
      dashed: false,
      travelMode: 'DRIVING',
      visible: true,
      autoRoute: true,
      waypointIds: ['loc_hub_fort', 'loc_maradana', 'loc_borella', 'loc_rajagiriya'],
      encodedPath: encodePath(pathA),
      distanceMeters: computePathLengthMeters(pathA),
      durationSeconds: 1080,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'rt_central_loop',
      ownerId,
      workspaceId,
      groupId: 'grp_city_loop',
      name: 'Route B · Central & South',
      color: '#059669',
      strokeWeight: 5,
      dashed: false,
      travelMode: 'DRIVING',
      visible: true,
      autoRoute: false,
      waypointIds: ['loc_petah_fuel', 'loc_maradana', 'loc_borella', 'loc_townhall', 'loc_narahenpita'],
      encodedPath: encodePath(pathB),
      distanceMeters: computePathLengthMeters(pathB),
      durationSeconds: 1320,
      createdAt: now,
      updatedAt: now,
    },
  ];

  return {
    workspace: {
      id: workspaceId,
      ownerId,
      name: 'PB Route Map',
      description: 'Field routing, multi-group waypoints, and overlap workspace',
      defaultLat: 6.918,
      defaultLng: 79.868,
      defaultZoom: 13,
      settings: { ...DEFAULT_WORKSPACE_SETTINGS },
      createdAt: now,
      updatedAt: now,
    },
    groups,
    locations,
    routes,
    lastSyncedAt: null,
  };
}

export function normalizeWorkspaceSettings(raw?: Partial<WorkspaceSettings> | null): WorkspaceSettings {
  const src = raw && typeof raw === 'object' ? raw : {};
  const stroke = Number(src.defaultRouteStrokeWeight);
  const overlap = Number(src.overlapThresholdMeters);
  return {
    defaultIcon: src.defaultIcon || DEFAULT_WORKSPACE_SETTINGS.defaultIcon,
    defaultIconSize: normalizeIconSize(src.defaultIconSize || DEFAULT_WORKSPACE_SETTINGS.defaultIconSize),
    defaultPinColor:
      typeof src.defaultPinColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(src.defaultPinColor)
        ? src.defaultPinColor
        : DEFAULT_WORKSPACE_SETTINGS.defaultPinColor,
    defaultRouteStrokeWeight:
      Number.isFinite(stroke) && stroke >= 2 && stroke <= 12
        ? Math.round(stroke)
        : DEFAULT_WORKSPACE_SETTINGS.defaultRouteStrokeWeight,
    defaultRouteDashed:
      typeof src.defaultRouteDashed === 'boolean'
        ? src.defaultRouteDashed
        : DEFAULT_WORKSPACE_SETTINGS.defaultRouteDashed,
    defaultTravelMode: src.defaultTravelMode || DEFAULT_WORKSPACE_SETTINGS.defaultTravelMode,
    defaultBaseLayer: src.defaultBaseLayer || DEFAULT_WORKSPACE_SETTINGS.defaultBaseLayer,
    defaultShowLabels:
      typeof src.defaultShowLabels === 'boolean'
        ? src.defaultShowLabels
        : DEFAULT_WORKSPACE_SETTINGS.defaultShowLabels,
    autoAppendNewPinsToRoute:
      typeof src.autoAppendNewPinsToRoute === 'boolean'
        ? src.autoAppendNewPinsToRoute
        : DEFAULT_WORKSPACE_SETTINGS.autoAppendNewPinsToRoute,
    overlapThresholdMeters:
      Number.isFinite(overlap) && overlap >= 10 && overlap <= 150
        ? Math.round(overlap)
        : DEFAULT_WORKSPACE_SETTINGS.overlapThresholdMeters,
  };
}

export async function loadLocalBundle(): Promise<PersistedWorkspaceBundle> {
  try {
    const db = await openDatabase();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_STATE, 'readonly');
      const store = tx.objectStore(STORE_STATE);
      const req = store.get('bundle');
      req.onsuccess = () => {
        if (req.result) {
          const bundle = req.result as PersistedWorkspaceBundle;
          if (bundle.workspace) {
            bundle.workspace = {
              ...bundle.workspace,
              settings: normalizeWorkspaceSettings(bundle.workspace.settings),
            };
          }
          bundle.locations = (bundle.locations || []).map((loc) => ({
            ...loc,
            iconSize: loc.iconSize || 'regular',
            status: loc.status === 'inactive' ? 'inactive' : 'active',
            repName: typeof loc.repName === 'string' ? loc.repName : '',
            branch: typeof loc.branch === 'string' ? loc.branch : '',
            address: typeof loc.address === 'string' ? loc.address : '',
          }));
          resolve(bundle);
        } else {
          resolve(createStarterDataset());
        }
      };
      req.onerror = () => resolve(createStarterDataset());
    });
  } catch {
    return createStarterDataset();
  }
}

export async function saveLocalBundle(bundle: PersistedWorkspaceBundle): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readwrite');
      const store = tx.objectStore(STORE_STATE);
      const req = store.put(bundle, 'bundle');
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('IndexedDB save failed:', err);
  }
}

export async function enqueueSyncOp(op: PendingSyncOp): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      const store = tx.objectStore(STORE_QUEUE);
      const req = store.put(op);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Failed to enqueue offline sync op:', err);
  }
}

export async function getPendingSyncOps(): Promise<PendingSyncOp[]> {
  try {
    const db = await openDatabase();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const store = tx.objectStore(STORE_QUEUE);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as PendingSyncOp[]) || []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function clearPendingSyncOp(opId: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      const store = tx.objectStore(STORE_QUEUE);
      const req = store.delete(opId);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function clearAllPendingSyncOps(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      const store = tx.objectStore(STORE_QUEUE);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function saveOfflineSnapshot(snapshot: OfflineAreaSnapshot): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
      const store = tx.objectStore(STORE_SNAPSHOTS);
      const req = store.put(snapshot);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Failed to save offline snapshot:', err);
  }
}

export async function loadOfflineSnapshots(): Promise<OfflineAreaSnapshot[]> {
  try {
    const db = await openDatabase();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
      const store = tx.objectStore(STORE_SNAPSHOTS);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as OfflineAreaSnapshot[]) || [];
        resolve(rows.sort((a, b) => b.savedAt - a.savedAt));
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function deleteOfflineSnapshot(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
      const store = tx.objectStore(STORE_SNAPSHOTS);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}
