import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  BLUEPRINT_LIMITS,
  MapGroup,
  MapLocation,
  MapRoute,
  WorkspaceMeta,
} from '../types/map';

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];

export const db: Firestore = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  },
  firebaseConfig.firestoreDatabaseId
);

export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore client is currently offline; using local cache.');
      return false;
    }
    // Missing or permission-denied on test doc still confirms server reachability
    return true;
  }
}

export function subscribeToAuth(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

function sanitizeHexColor(raw: string): string {
  return BLUEPRINT_LIMITS.HEX_COLOR_REGEX.test(raw) ? raw : '#2563EB';
}

function toMillis(ts: unknown, fallback = Date.now()): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'number') return ts;
  return fallback;
}

export async function ensureUserAndWorkspace(
  user: User,
  localWorkspace: WorkspaceMeta
): Promise<string> {
  const uid = user.uid;
  const workspaceId = sanitizeId(`ws_${uid}`, 'ws');
  const userPath = `users/${uid}`;
  const wsPath = `workspaces/${workspaceId}`;

  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName: (user.displayName || 'Route Planner').slice(0, 100),
        activeWorkspaceId: workspaceId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName: (user.displayName || 'Route Planner').slice(0, 100),
        activeWorkspaceId: workspaceId,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  try {
    const wsRef = doc(db, 'workspaces', workspaceId);
    const wsSnap = await getDoc(wsRef);
    if (!wsSnap.exists()) {
      await setDoc(wsRef, {
        id: workspaceId,
        ownerId: uid,
        name: localWorkspace.name.slice(0, BLUEPRINT_LIMITS.MAX_WORKSPACE_NAME) || 'PB Route Map',
        description: (localWorkspace.description || '').slice(0, 500),
        defaultLat: Math.max(-90, Math.min(90, localWorkspace.defaultLat)),
        defaultLng: Math.max(-180, Math.min(180, localWorkspace.defaultLng)),
        defaultZoom: Math.max(1, Math.min(22, localWorkspace.defaultZoom)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, wsPath);
  }

  return workspaceId;
}

export async function upsertCloudGroup(
  uid: string,
  workspaceId: string,
  group: MapGroup
): Promise<void> {
  const safeId = sanitizeId(group.id, 'grp');
  const path = `workspaces/${workspaceId}/groups/${safeId}`;
  try {
    const ref = doc(db, 'workspaces', workspaceId, 'groups', safeId);
    const existingSnap = await getDoc(ref);
    const payload = {
      id: safeId,
      ownerId: uid,
      workspaceId,
      name: (group.name || 'Group').slice(0, BLUEPRINT_LIMITS.MAX_GROUP_NAME),
      color: sanitizeHexColor(group.color),
      visible: Boolean(group.visible),
      sortOrder: Math.max(0, Math.min(10000, Math.round(group.sortOrder || 0))),
      updatedAt: serverTimestamp(),
    };
    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudGroup(workspaceId: string, groupId: string): Promise<void> {
  const safeId = sanitizeId(groupId, 'grp');
  const path = `workspaces/${workspaceId}/groups/${safeId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'groups', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertCloudLocation(
  uid: string,
  workspaceId: string,
  location: MapLocation
): Promise<void> {
  const safeId = sanitizeId(location.id, 'loc');
  const path = `workspaces/${workspaceId}/locations/${safeId}`;
  try {
    const ref = doc(db, 'workspaces', workspaceId, 'locations', safeId);
    const existingSnap = await getDoc(ref);
    const cleanTags = (location.tags || [])
      .map((t) => String(t).trim().slice(0, BLUEPRINT_LIMITS.MAX_TAG_LENGTH))
      .filter((t) => t.length > 0)
      .slice(0, BLUEPRINT_LIMITS.MAX_TAGS);

    const payload = {
      id: safeId,
      ownerId: uid,
      workspaceId,
      groupId: sanitizeId(location.groupId, 'grp'),
      name: (location.name || 'Location').slice(0, BLUEPRINT_LIMITS.MAX_LOCATION_NAME),
      notes: (location.notes || '').slice(0, BLUEPRINT_LIMITS.MAX_NOTES),
      lat: Math.max(-90, Math.min(90, Number(location.lat))),
      lng: Math.max(-180, Math.min(180, Number(location.lng))),
      icon: (location.icon || 'pin').slice(0, 32),
      color: sanitizeHexColor(location.color),
      tags: cleanTags,
      status: location.status === 'inactive' ? 'inactive' : 'active',
      repName: (location.repName || '').trim().slice(0, BLUEPRINT_LIMITS.MAX_REP_NAME),
      address: (location.address || '').trim().slice(0, BLUEPRINT_LIMITS.MAX_ADDRESS),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudLocation(workspaceId: string, locationId: string): Promise<void> {
  const safeId = sanitizeId(locationId, 'loc');
  const path = `workspaces/${workspaceId}/locations/${safeId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'locations', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertCloudRoute(
  uid: string,
  workspaceId: string,
  route: MapRoute
): Promise<void> {
  const safeId = sanitizeId(route.id, 'rt');
  const path = `workspaces/${workspaceId}/routes/${safeId}`;
  try {
    const ref = doc(db, 'workspaces', workspaceId, 'routes', safeId);
    const existingSnap = await getDoc(ref);
    const cleanWaypoints = (route.waypointIds || [])
      .map((id) => sanitizeId(id, 'loc'))
      .slice(0, BLUEPRINT_LIMITS.MAX_WAYPOINTS);

    const payload = {
      id: safeId,
      ownerId: uid,
      workspaceId,
      groupId: sanitizeId(route.groupId, 'grp'),
      name: (route.name || 'Route').slice(0, BLUEPRINT_LIMITS.MAX_LOCATION_NAME),
      color: sanitizeHexColor(route.color),
      strokeWeight: Math.max(1, Math.min(16, Number(route.strokeWeight || 4))),
      dashed: Boolean(route.dashed),
      travelMode: route.travelMode,
      visible: Boolean(route.visible),
      autoRoute: Boolean(route.autoRoute),
      waypointIds: cleanWaypoints,
      encodedPath: (route.encodedPath || '').slice(0, BLUEPRINT_LIMITS.MAX_ENCODED_PATH),
      distanceMeters: Math.max(0, Math.min(50000000, Math.round(route.distanceMeters || 0))),
      durationSeconds: Math.max(0, Math.min(10000000, Math.round(route.durationSeconds || 0))),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudRoute(workspaceId: string, routeId: string): Promise<void> {
  const safeId = sanitizeId(routeId, 'rt');
  const path = `workspaces/${workspaceId}/routes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'routes', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeToCloudWorkspace(
  uid: string,
  workspaceId: string,
  handlers: {
    onGroups: (groups: MapGroup[], fromCache: boolean) => void;
    onLocations: (locations: MapLocation[], fromCache: boolean) => void;
    onRoutes: (routes: MapRoute[], fromCache: boolean) => void;
    onError: (err: Error) => void;
  }
): () => void {
  const groupsPath = `workspaces/${workspaceId}/groups`;
  const locationsPath = `workspaces/${workspaceId}/locations`;
  const routesPath = `workspaces/${workspaceId}/routes`;

  const unsubGroups = onSnapshot(
    query(collection(db, 'workspaces', workspaceId, 'groups'), where('ownerId', '==', uid)),
    { includeMetadataChanges: true },
    (snap) => {
      const list: MapGroup[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id,
          ownerId: data.ownerId,
          workspaceId: data.workspaceId,
          name: data.name,
          color: data.color,
          visible: data.visible,
          sortOrder: data.sortOrder,
          createdAt: toMillis(data.createdAt),
          updatedAt: toMillis(data.updatedAt),
        };
      });
      handlers.onGroups(list, snap.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, groupsPath);
      } catch (e) {
        handlers.onError(e as Error);
      }
    }
  );

  const unsubLocations = onSnapshot(
    query(collection(db, 'workspaces', workspaceId, 'locations'), where('ownerId', '==', uid)),
    { includeMetadataChanges: true },
    (snap) => {
      const list: MapLocation[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id,
          ownerId: data.ownerId,
          workspaceId: data.workspaceId,
          groupId: data.groupId,
          name: data.name,
          notes: data.notes || '',
          lat: data.lat,
          lng: data.lng,
          icon: data.icon,
          color: data.color,
          tags: Array.isArray(data.tags) ? data.tags : [],
          status: data.status === 'inactive' ? 'inactive' : 'active',
          repName: typeof data.repName === 'string' ? data.repName : '',
          address: typeof data.address === 'string' ? data.address : '',
          createdAt: toMillis(data.createdAt),
          updatedAt: toMillis(data.updatedAt),
        };
      });
      handlers.onLocations(list, snap.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, locationsPath);
      } catch (e) {
        handlers.onError(e as Error);
      }
    }
  );

  const unsubRoutes = onSnapshot(
    query(collection(db, 'workspaces', workspaceId, 'routes'), where('ownerId', '==', uid)),
    { includeMetadataChanges: true },
    (snap) => {
      const list: MapRoute[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id,
          ownerId: data.ownerId,
          workspaceId: data.workspaceId,
          groupId: data.groupId,
          name: data.name,
          color: data.color,
          strokeWeight: data.strokeWeight,
          dashed: Boolean(data.dashed),
          travelMode: data.travelMode,
          visible: Boolean(data.visible),
          autoRoute: Boolean(data.autoRoute),
          waypointIds: Array.isArray(data.waypointIds) ? data.waypointIds : [],
          encodedPath: data.encodedPath || '',
          distanceMeters: data.distanceMeters || 0,
          durationSeconds: data.durationSeconds || 0,
          createdAt: toMillis(data.createdAt),
          updatedAt: toMillis(data.updatedAt),
        };
      });
      handlers.onRoutes(list, snap.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, routesPath);
      } catch (e) {
        handlers.onError(e as Error);
      }
    }
  );

  return () => {
    unsubGroups();
    unsubLocations();
    unsubRoutes();
  };
}
