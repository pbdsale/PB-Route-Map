import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  ChevronDown,
  LogIn,
  LogOut,
  Menu,
  Plus,
  Settings,
  User as UserIcon,
  WifiOff,
  X,
} from 'lucide-react';
import { AuthUser } from './types/auth';
import {
  CustomerStatus,
  DEFAULT_WORKSPACE_SETTINGS,
  LatLngPoint,
  MapBaseLayer,
  MapGroup,
  MapIconKey,
  MapIconSize,
  MapLocation,
  MapRoute,
  OfflineAreaSnapshot,
  OverlapSegment,
  TravelModeOption,
  WorkspaceMeta,
  WorkspaceSettings,
} from './types/map';
import { MAP_COLOR_PALETTE } from './constants/icons';
import { computePathLengthMeters, decodePath, encodePath } from './utils/polyline';
import { detectRouteOverlaps } from './utils/overlapDetection';
import {
  clearPendingSyncOp,
  createStarterDataset,
  deleteOfflineSnapshot,
  enqueueSyncOp,
  getPendingSyncOps,
  loadLocalBundle,
  loadOfflineSnapshots,
  normalizeWorkspaceSettings,
  saveLocalBundle,
  saveOfflineSnapshot,
} from './services/offlineDb';
import {
  batchSaveWorkspaceToServer,
  deleteServerGroup,
  deleteServerLocation,
  deleteServerRoute,
  fetchWorkspaceFromServer,
  saveWorkspaceSettingsToServer,
  setAuthToken,
  upsertServerGroup,
  upsertServerLocation,
  upsertServerRoute,
} from './services/apiClient';
import {
  ExcelImportRowPreview,
  exportWorkspaceToExcel,
  exportWorkspaceToGeoJSON,
} from './utils/excelImportExport';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { GoogleMapsCanvas } from './components/GoogleMapsCanvas';
import { OfflineMapCanvas } from './components/OfflineMapCanvas';
import { SidebarTab, SidebarWorkspace } from './components/SidebarWorkspace';
import { LocationModal } from './components/LocationModal';
import { ExcelImportModal } from './components/ExcelImportModal';
import { LoginPage } from './components/LoginPage';
import { ProfileModal } from './components/ProfileModal';
import { SettingsModal } from './components/SettingsModal';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function buildDirectRouteGeometry(
  waypointIds: string[],
  locations: MapLocation[]
): { encodedPath: string; distanceMeters: number; durationSeconds: number } {
  const locById: Record<string, MapLocation> = {};
  locations.forEach((l) => {
    locById[l.id] = l;
  });
  const pts = waypointIds
    .map((id) => locById[id])
    .filter((l): l is MapLocation => Boolean(l))
    .map((l) => ({ lat: l.lat, lng: l.lng }));

  if (pts.length < 2) {
    return { encodedPath: '', distanceMeters: 0, durationSeconds: 0 };
  }
  const dist = computePathLengthMeters(pts);
  // Rough 35 km/h fallback estimate for direct lines
  const durationSec = Math.round(dist / 9.7);
  return {
    encodedPath: encodePath(pts),
    distanceMeters: dist,
    durationSeconds: durationSec,
  };
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  // Core workspace state
  const [hydrated, setHydrated] = useState(false);
  const [workspace, setWorkspace] = useState<WorkspaceMeta>(() => createStarterDataset().workspace);
  const [groups, setGroups] = useState<MapGroup[]>([]);
  const [locations, setLocations] = useState<MapLocation[]>([]);
  const [routes, setRoutes] = useState<MapRoute[]>([]);
  const [snapshots, setSnapshots] = useState<OfflineAreaSnapshot[]>([]);

  // Auth & Server Sync state
  const [offlineBypass, setOfflineBypass] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // UI & Map state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<SidebarTab>('locations');
  const [isOfflinePreview, setIsOfflinePreview] = useState(false);
  const [baseLayer, setBaseLayer] = useState<MapBaseLayer>('roadmap');
  const [isDropPinMode, setIsDropPinMode] = useState(false);
  const [showLabels, setShowLabels] = useState(false);

  // Selections & Filters
  const [activeRouteId, setActiveRouteId] = useState<string | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagMatchMode, setTagMatchMode] = useState<'OR' | 'AND'>('OR');
  const [selectedGroupFilterId, setSelectedGroupFilterId] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [repFilter, setRepFilter] = useState('all');

  // Camera & Compute triggers
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    ts: number;
  } | null>(null);
  const [fitBoundsTrigger, setFitBoundsTrigger] = useState(0);
  const [routeComputeRequest, setRouteComputeRequest] = useState<{
    routeId: string;
    ts: number;
  } | null>(null);

  // Modals & Profile Menu
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<MapLocation | null>(null);
  const [modalInitialCoords, setModalInitialCoords] = useState<LatLngPoint | null>(null);
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  const canEditWorkspace = !user ? offlineBypass : user.role === 'admin';
  const workspaceSettings = useMemo<WorkspaceSettings>(
    () => normalizeWorkspaceSettings(workspace.settings || DEFAULT_WORKSPACE_SETTINGS),
    [workspace.settings]
  );

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(t);
  }, [toastMessage]);

  // Listen for Google Maps quota exceeded event
  useEffect(() => {
    const handleQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  // Load initial local IndexedDB state for offline fallback
  useEffect(() => {
    let active = true;
    void (async () => {
      const [bundle, snaps, pending] = await Promise.all([
        loadLocalBundle(),
        loadOfflineSnapshots(),
        getPendingSyncOps(),
      ]);
      if (!active) return;
      setWorkspace(bundle.workspace);
      const loadedSettings = normalizeWorkspaceSettings(bundle.workspace?.settings);
      setBaseLayer(loadedSettings.defaultBaseLayer);
      setShowLabels(loadedSettings.defaultShowLabels);
      setGroups(bundle.groups || []);
      setLocations(bundle.locations || []);
      setRoutes(bundle.routes || []);
      setLastSyncedAt(bundle.lastSyncedAt);
      setSnapshots(snaps);
      setPendingSyncCount(pending.length);
      if (bundle.routes.length > 0) {
        setActiveRouteId(bundle.routes[0].id);
      }
      setHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Persist to IndexedDB whenever workspace data changes
  useEffect(() => {
    if (!hydrated) return;
    void saveLocalBundle({
      workspace,
      groups,
      locations,
      routes,
      lastSyncedAt,
    });
  }, [hydrated, workspace, groups, locations, routes, lastSyncedAt]);

  // Queue or sync mutation to Express + SQLite backend (Admin only)
  const syncEntityMutation = useCallback(
    async (
      entityType: 'group' | 'location' | 'route',
      action: 'upsert' | 'delete',
      entityId: string,
      payload?: MapGroup | MapLocation | MapRoute
    ) => {
      // Sales Reps have strictly read-only territory views
      if (user && user.role !== 'admin') {
        return;
      }

      if (user?.role === 'admin' && isOnline) {
        try {
          setSyncState('syncing');
          if (entityType === 'group') {
            if (action === 'upsert' && payload) {
              await upsertServerGroup(payload as MapGroup);
            } else {
              await deleteServerGroup(entityId);
            }
          } else if (entityType === 'location') {
            if (action === 'upsert' && payload) {
              await upsertServerLocation(payload as MapLocation);
            } else {
              await deleteServerLocation(entityId);
            }
          } else if (entityType === 'route') {
            if (action === 'upsert' && payload) {
              await upsertServerRoute(payload as MapRoute);
            } else {
              await deleteServerRoute(entityId);
            }
          }
          setSyncState('synced');
          setLastSyncedAt(Date.now());
          return;
        } catch (err) {
          console.warn('Server mutation queued for offline retry:', err);
          setSyncState('error');
        }
      }

      await enqueueSyncOp({
        id: `${entityType}_${entityId}`,
        entityType,
        action,
        entityId,
        payload,
        timestamp: Date.now(),
      });
      const ops = await getPendingSyncOps();
      setPendingSyncCount(ops.length);
    },
    [user, isOnline]
  );

  // Flush pending offline ops (Admin) and hydrate scoped workspace from server
  const flushPendingOpsAndRefresh = useCallback(async (currentUser: AuthUser) => {
    setSyncState('syncing');
    try {
      if (currentUser.role === 'admin') {
        const ops = await getPendingSyncOps();
        for (const op of ops) {
          if (op.entityType === 'group') {
            if (op.action === 'upsert' && op.payload) {
              await upsertServerGroup(op.payload as MapGroup);
            } else if (op.action === 'delete') {
              await deleteServerGroup(op.entityId);
            }
          } else if (op.entityType === 'location') {
            if (op.action === 'upsert' && op.payload) {
              await upsertServerLocation(op.payload as MapLocation);
            } else if (op.action === 'delete') {
              await deleteServerLocation(op.entityId);
            }
          } else if (op.entityType === 'route') {
            if (op.action === 'upsert' && op.payload) {
              await upsertServerRoute(op.payload as MapRoute);
            } else if (op.action === 'delete') {
              await deleteServerRoute(op.entityId);
            }
          }
          await clearPendingSyncOp(op.id);
        }
      }

      const data = await fetchWorkspaceFromServer();
      const serverSettings = normalizeWorkspaceSettings(data.workspace?.settings);
      setWorkspace({ ...data.workspace, settings: serverSettings });
      setBaseLayer(serverSettings.defaultBaseLayer);
      setShowLabels(serverSettings.defaultShowLabels);
      setGroups(data.groups || []);
      setLocations(data.locations || []);
      setRoutes(data.routes || []);
      setActiveRouteId(data.routes[0]?.id || null);
      setSelectedLocationId(null);
      setSelectedRouteId(null);

      const remaining = await getPendingSyncOps();
      setPendingSyncCount(remaining.length);
      setSyncState('synced');
      setLastSyncedAt(Date.now());
    } catch (err) {
      console.error('Sync refresh error:', err);
      setSyncState('error');
      throw err;
    }
  }, []);

  const handleAuthenticated = useCallback(
    async (loggedInUser: AuthUser) => {
      setUser(loggedInUser);
      setOfflineBypass(false);
      setIsDropPinMode(false);
      setRepFilter('all');
      setSelectedGroupFilterId('all');
      if (loggedInUser.role !== 'admin') {
        setActiveTab((prev) => (prev === 'team' ? 'locations' : prev));
      }

      try {
        await flushPendingOpsAndRefresh(loggedInUser);
        setTimeout(() => setFitBoundsTrigger((c) => c + 1), 150);
        showToast(
          loggedInUser.role === 'admin'
            ? `Signed in as Admin (${loggedInUser.displayName})`
            : `Signed in · Showing ${loggedInUser.repName || loggedInUser.displayName}'s shops`
        );
      } catch {
        showToast('Signed in, but could not refresh server workspace.');
      }
    },
    [flushPendingOpsAndRefresh, showToast]
  );

  const handleSignOut = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    setOfflineBypass(false);
    setIsDropPinMode(false);
    setProfileMenuOpen(false);
    setProfileModalOpen(false);
    setSettingsModalOpen(false);
    setSelectedLocationId(null);
    setSelectedRouteId(null);
    setRepFilter('all');
    setSelectedGroupFilterId('all');
    setActiveTab('locations');
    setSyncState('idle');
    showToast('Signed out');
  }, [showToast]);

  // Close profile dropdown when clicking outside or pressing Escape
  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  // Re-sync automatically when coming back online
  useEffect(() => {
    if (isOnline && user) {
      void flushPendingOpsAndRefresh(user).catch(() => {});
    }
  }, [isOnline, user, flushPendingOpsAndRefresh]);

  // Derived tag & group visibility maps
  const visibleGroupIds = useMemo(() => {
    const map: Record<string, boolean> = {};
    groups.forEach((g) => {
      map[g.id] = g.visible;
    });
    return map;
  }, [groups]);

  const allTags = useMemo(() => {
    const set: Record<string, boolean> = {};
    locations.forEach((l) => {
      (l.tags || []).forEach((t) => {
        if (t.trim()) set[t.trim()] = true;
      });
    });
    return Object.keys(set).sort((a, b) => a.localeCompare(b));
  }, [locations]);

  const allReps = useMemo(() => {
    const set: Record<string, boolean> = {};
    locations.forEach((l) => {
      const r = (l.repName || '').trim();
      if (r) set[r] = true;
    });
    return Object.keys(set).sort((a, b) => a.localeCompare(b));
  }, [locations]);

  const allBranches = useMemo(() => {
    const set: Record<string, boolean> = {};
    locations.forEach((l) => {
      const b = (l.branch || '').trim();
      if (b) set[b] = true;
    });
    return Object.keys(set).sort((a, b) => a.localeCompare(b));
  }, [locations]);

  const filteredLocations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return locations.filter((loc) => {
      if (selectedGroupFilterId !== 'all' && loc.groupId !== selectedGroupFilterId) {
        return false;
      }
      if (statusFilter === 'active' && loc.status === 'inactive') {
        return false;
      }
      if (statusFilter === 'inactive' && loc.status !== 'inactive') {
        return false;
      }
      if (repFilter === '__unassigned__') {
        if ((loc.repName || '').trim()) return false;
      } else if (repFilter !== 'all' && (loc.repName || '').trim() !== repFilter) {
        return false;
      }
      if (q) {
        const haystack = [
          loc.name,
          loc.repName || '',
          loc.branch || '',
          loc.address || '',
          loc.status,
          loc.notes,
          loc.lat.toFixed(5),
          loc.lng.toFixed(5),
          ...(loc.tags || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (selectedTags.length > 0) {
        const locTags = loc.tags || [];
        if (tagMatchMode === 'AND') {
          if (!selectedTags.every((t) => locTags.includes(t))) return false;
        } else {
          if (!selectedTags.some((t) => locTags.includes(t))) return false;
        }
      }
      return true;
    });
  }, [
    locations,
    selectedGroupFilterId,
    statusFilter,
    repFilter,
    searchQuery,
    selectedTags,
    tagMatchMode,
  ]);

  const visibleMapLocations = useMemo(
    () => filteredLocations.filter((l) => visibleGroupIds[l.groupId] !== false),
    [filteredLocations, visibleGroupIds]
  );

  const visibleMapRoutes = useMemo(
    () => routes.filter((r) => r.visible && visibleGroupIds[r.groupId] !== false),
    [routes, visibleGroupIds]
  );

  // Automatic Route Overlap Detection
  const overlapResult = useMemo(() => {
    const inputs = visibleMapRoutes
      .map((r) => ({
        id: r.id,
        name: r.name,
        path: decodePath(r.encodedPath),
      }))
      .filter((item) => item.path.length >= 2);
    return detectRouteOverlaps(inputs, workspaceSettings.overlapThresholdMeters, true);
  }, [visibleMapRoutes, workspaceSettings.overlapThresholdMeters]);

  // Append a location to a route & trigger auto-routing
  const appendStopToRoute = useCallback(
    (routeId: string, locId: string, latestLocations: MapLocation[]) => {
      setRoutes((prev) =>
        prev.map((rt) => {
          if (rt.id !== routeId) return rt;
          if (rt.waypointIds[rt.waypointIds.length - 1] === locId) return rt;
          const nextWaypoints = [...rt.waypointIds, locId];
          const direct = buildDirectRouteGeometry(nextWaypoints, latestLocations);
          const updated: MapRoute = {
            ...rt,
            waypointIds: nextWaypoints,
            encodedPath: direct.encodedPath,
            distanceMeters: direct.distanceMeters,
            durationSeconds: direct.durationSeconds,
            updatedAt: Date.now(),
          };
          void syncEntityMutation('route', 'upsert', updated.id, updated);
          return updated;
        })
      );
      setRouteComputeRequest({ routeId, ts: Date.now() });
    },
    [syncEntityMutation]
  );

  // Manual Save Location (Add or Edit)
  const handleSaveLocation = useCallback(
    (data: {
      id?: string;
      name: string;
      lat: number;
      lng: number;
      groupId: string;
      icon: MapIconKey;
      iconSize: MapIconSize;
      color: string;
      status: CustomerStatus;
      repName: string;
      branch: string;
      tags: string[];
      notes: string;
      appendToActiveRoute: boolean;
    }) => {
      if (!canEditWorkspace) return;
      const now = Date.now();
      if (data.id) {
        const existing = locations.find((loc) => loc.id === data.id);
        if (!existing) return;
        const coordsChanged = existing.lat !== data.lat || existing.lng !== data.lng;
        const updatedLoc: MapLocation = {
          ...existing,
          name: data.name,
          lat: data.lat,
          lng: data.lng,
          groupId: data.groupId,
          icon: data.icon,
          iconSize: data.iconSize,
          color: data.color,
          status: data.status,
          repName: data.repName,
          branch: data.branch,
          address: coordsChanged ? '' : existing.address || '',
          tags: data.tags,
          notes: data.notes,
          updatedAt: now,
        };
        const nextLocations = locations.map((loc) =>
          loc.id === updatedLoc.id ? updatedLoc : loc
        );
        setLocations(nextLocations);
        void syncEntityMutation('location', 'upsert', updatedLoc.id, updatedLoc);
        // Recalculate any routes referencing this location
        routes.forEach((rt) => {
          if (rt.waypointIds.includes(updatedLoc.id)) {
            const direct = buildDirectRouteGeometry(rt.waypointIds, nextLocations);
            const nextRt = { ...rt, ...direct, updatedAt: now };
            setRoutes((prev) => prev.map((x) => (x.id === rt.id ? nextRt : x)));
            void syncEntityMutation('route', 'upsert', nextRt.id, nextRt);
            setRouteComputeRequest({ routeId: rt.id, ts: Date.now() });
          }
        });
        showToast(`Updated "${data.name}"`);
      } else {
        const newLoc: MapLocation = {
          id: makeId('loc'),
          ownerId: user?.id || workspace.ownerId,
          workspaceId: workspace.id,
          groupId: data.groupId,
          name: data.name,
          notes: data.notes,
          lat: data.lat,
          lng: data.lng,
          icon: data.icon,
          iconSize: data.iconSize,
          color: data.color,
          status: data.status,
          repName: data.repName,
          branch: data.branch,
          address: '',
          tags: data.tags,
          createdAt: now,
          updatedAt: now,
        };
        const nextLocations = [newLoc, ...locations];
        setLocations(nextLocations);
        setSelectedLocationId(newLoc.id);
        setFocusTarget({ lat: newLoc.lat, lng: newLoc.lng, zoom: 14, ts: Date.now() });
        void syncEntityMutation('location', 'upsert', newLoc.id, newLoc);

        if (data.appendToActiveRoute && activeRouteId) {
          appendStopToRoute(activeRouteId, newLoc.id, nextLocations);
          showToast(`Added "${newLoc.name}" & updated route`);
        } else {
          showToast(`Added "${newLoc.name}"`);
        }
      }
      setLocationModalOpen(false);
      setEditingLocation(null);
      setModalInitialCoords(null);
    },
    [
      canEditWorkspace,
      locations,
      routes,
      user,
      workspace.ownerId,
      workspace.id,
      activeRouteId,
      syncEntityMutation,
      appendStopToRoute,
      showToast,
    ]
  );

  // Map Click in Drop Pin mode
  const handleMapClickAddLocation = useCallback(
    (lat: number, lng: number) => {
      if (!canEditWorkspace) return;
      const targetGroup =
        groups.find((g) => g.id === selectedGroupFilterId) || groups[0];
      const now = Date.now();
      const newLoc: MapLocation = {
        id: makeId('loc'),
        ownerId: user?.id || workspace.ownerId,
        workspaceId: workspace.id,
        groupId: targetGroup?.id || 'grp_default',
        name: `Customer Shop ${locations.length + 1}`,
        notes: 'Added on map',
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        icon: workspaceSettings.defaultIcon,
        iconSize: workspaceSettings.defaultIconSize,
        color: targetGroup?.color || workspaceSettings.defaultPinColor,
        status: 'active',
        repName: '',
        branch: '',
        address: '',
        tags: [],
        createdAt: now,
        updatedAt: now,
      };
      const nextLocations = [newLoc, ...locations];
      setLocations(nextLocations);
      setSelectedLocationId(newLoc.id);
      void syncEntityMutation('location', 'upsert', newLoc.id, newLoc);

      if (activeRouteId && workspaceSettings.autoAppendNewPinsToRoute) {
        const activeRt = routes.find((r) => r.id === activeRouteId);
        if (activeRt && activeRt.autoRoute) {
          appendStopToRoute(activeRouteId, newLoc.id, nextLocations);
          showToast(`Pinned & auto-routed to "${activeRt.name}"`);
          return;
        }
      }
      showToast(`Pinned at ${newLoc.lat.toFixed(4)}, ${newLoc.lng.toFixed(4)}`);
    },
    [
      canEditWorkspace,
      groups,
      selectedGroupFilterId,
      locations,
      routes,
      activeRouteId,
      user,
      workspace.ownerId,
      workspace.id,
      workspaceSettings,
      syncEntityMutation,
      appendStopToRoute,
      showToast,
    ]
  );

  // Add Location from Google Places Search
  const handleAddPlaceFromSearch = useCallback(
    (name: string, lat: number, lng: number, address: string) => {
      if (!canEditWorkspace) return;
      const targetGroup = groups[0];
      const now = Date.now();
      const newLoc: MapLocation = {
        id: makeId('loc'),
        ownerId: user?.id || workspace.ownerId,
        workspaceId: workspace.id,
        groupId: targetGroup?.id || 'grp_default',
        name: name.slice(0, 120),
        notes: address.slice(0, 600),
        lat,
        lng,
        icon: workspaceSettings.defaultIcon,
        iconSize: workspaceSettings.defaultIconSize,
        color: targetGroup?.color || workspaceSettings.defaultPinColor,
        status: 'active',
        repName: '',
        branch: '',
        address: address.slice(0, 300),
        tags: ['Places'],
        createdAt: now,
        updatedAt: now,
      };
      const nextLocations = [newLoc, ...locations];
      setLocations(nextLocations);
      setSelectedLocationId(newLoc.id);
      void syncEntityMutation('location', 'upsert', newLoc.id, newLoc);
      if (activeRouteId && workspaceSettings.autoAppendNewPinsToRoute) {
        appendStopToRoute(activeRouteId, newLoc.id, nextLocations);
      }
      showToast(`Pinned "${newLoc.name}"`);
    },
    [
      canEditWorkspace,
      groups,
      locations,
      user,
      workspace.ownerId,
      workspace.id,
      workspaceSettings,
      activeRouteId,
      syncEntityMutation,
      appendStopToRoute,
      showToast,
    ]
  );

  // Dragging a Marker moves its coordinates & auto-recalculates affected routes
  const handleMoveLocation = useCallback(
    (locId: string, lat: number, lng: number) => {
      if (!canEditWorkspace) return;
      const now = Date.now();
      const existing = locations.find((loc) => loc.id === locId);
      if (!existing) return;
      const movedLoc: MapLocation = {
        ...existing,
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        address: '',
        updatedAt: now,
      };
      const nextLocations = locations.map((loc) =>
        loc.id === locId ? movedLoc : loc
      );
      setLocations(nextLocations);
      void syncEntityMutation('location', 'upsert', movedLoc.id, movedLoc);

      routes.forEach((rt) => {
        if (rt.waypointIds.includes(locId)) {
          const direct = buildDirectRouteGeometry(rt.waypointIds, nextLocations);
          const updatedRt: MapRoute = {
            ...rt,
            encodedPath: direct.encodedPath,
            distanceMeters: direct.distanceMeters,
            durationSeconds: direct.durationSeconds,
            updatedAt: now,
          };
          setRoutes((prev) => prev.map((item) => (item.id === rt.id ? updatedRt : item)));
          void syncEntityMutation('route', 'upsert', updatedRt.id, updatedRt);
          setRouteComputeRequest({ routeId: rt.id, ts: Date.now() });
        }
      });
    },
    [canEditWorkspace, locations, routes, syncEntityMutation]
  );

  // Quick Active/Inactive Toggle
  const handleToggleLocationStatus = useCallback(
    (locId: string) => {
      if (!canEditWorkspace) return;
      const now = Date.now();
      const existing = locations.find((loc) => loc.id === locId);
      if (!existing) return;
      const nextStatus: CustomerStatus =
        existing.status === 'inactive' ? 'active' : 'inactive';
      const updatedLoc: MapLocation = {
        ...existing,
        status: nextStatus,
        updatedAt: now,
      };
      setLocations((prev) => prev.map((loc) => (loc.id === locId ? updatedLoc : loc)));
      void syncEntityMutation('location', 'upsert', updatedLoc.id, updatedLoc);
      showToast(
        nextStatus === 'inactive'
          ? `Marked "${existing.name}" inactive`
          : `Activated "${existing.name}"`
      );
    },
    [canEditWorkspace, locations, syncEntityMutation, showToast]
  );

  // Quick Icon Size Update from Map Popup
  const handleChangeLocationIconSize = useCallback(
    (locId: string, iconSize: MapIconSize) => {
      if (!canEditWorkspace) return;
      const existing = locations.find((loc) => loc.id === locId);
      if (!existing || (existing.iconSize || 'regular') === iconSize) return;
      const updatedLoc: MapLocation = {
        ...existing,
        iconSize,
        updatedAt: Date.now(),
      };
      setLocations((prev) => prev.map((loc) => (loc.id === locId ? updatedLoc : loc)));
      void syncEntityMutation('location', 'upsert', updatedLoc.id, updatedLoc);
    },
    [canEditWorkspace, locations, syncEntityMutation]
  );

  // Cache Reverse-Geocoded Street Address resolved by Google Maps
  const handleAddressResolved = useCallback(
    (locId: string, address: string) => {
      const cleanAddress = address.trim().slice(0, 300);
      if (!cleanAddress) return;
      const existing = locations.find((loc) => loc.id === locId);
      if (!existing || existing.address === cleanAddress) return;
      const updatedLoc: MapLocation = {
        ...existing,
        address: cleanAddress,
        updatedAt: Date.now(),
      };
      setLocations((prev) => prev.map((loc) => (loc.id === locId ? updatedLoc : loc)));
      if (canEditWorkspace) {
        void syncEntityMutation('location', 'upsert', updatedLoc.id, updatedLoc);
      }
    },
    [canEditWorkspace, locations, syncEntityMutation]
  );

  // Delete location & prune from routes
  const handleDeleteLocation = useCallback(
    (locId: string) => {
      if (!canEditWorkspace) return;
      const nextLocations = locations.filter((l) => l.id !== locId);
      setLocations(nextLocations);
      if (selectedLocationId === locId) setSelectedLocationId(null);
      void syncEntityMutation('location', 'delete', locId);

      routes.forEach((rt) => {
        if (rt.waypointIds.includes(locId)) {
          const nextWps = rt.waypointIds.filter((id) => id !== locId);
          const direct = buildDirectRouteGeometry(nextWps, nextLocations);
          const updatedRt: MapRoute = {
            ...rt,
            waypointIds: nextWps,
            ...direct,
            updatedAt: Date.now(),
          };
          setRoutes((prev) => prev.map((x) => (x.id === rt.id ? updatedRt : x)));
          void syncEntityMutation('route', 'upsert', updatedRt.id, updatedRt);
          setRouteComputeRequest({ routeId: rt.id, ts: Date.now() });
        }
      });
    },
    [canEditWorkspace, locations, routes, selectedLocationId, syncEntityMutation]
  );

  // Route computed callback from GoogleMapsCanvas
  const handleRouteComputed = useCallback(
    (routeId: string, encodedPath: string, distanceMeters: number, durationSeconds: number) => {
      setRoutes((prev) =>
        prev.map((rt) => {
          if (rt.id !== routeId) return rt;
          const updated: MapRoute = {
            ...rt,
            encodedPath,
            distanceMeters,
            durationSeconds,
            updatedAt: Date.now(),
          };
          void syncEntityMutation('route', 'upsert', updated.id, updated);
          return updated;
        })
      );
    },
    [syncEntityMutation]
  );

  // Create new Route
  const handleCreateRoute = useCallback(
    (name: string, groupId: string, color: string) => {
      if (!canEditWorkspace) return;
      const now = Date.now();
      const newRoute: MapRoute = {
        id: makeId('rt'),
        ownerId: user?.id || workspace.ownerId,
        workspaceId: workspace.id,
        groupId,
        name,
        color,
        strokeWeight: workspaceSettings.defaultRouteStrokeWeight,
        dashed: workspaceSettings.defaultRouteDashed,
        travelMode: workspaceSettings.defaultTravelMode,
        visible: true,
        autoRoute: true,
        waypointIds: [],
        encodedPath: '',
        distanceMeters: 0,
        durationSeconds: 0,
        createdAt: now,
        updatedAt: now,
      };
      setRoutes((prev) => [newRoute, ...prev]);
      setActiveRouteId(newRoute.id);
      setSelectedRouteId(newRoute.id);
      void syncEntityMutation('route', 'upsert', newRoute.id, newRoute);
      showToast(`Created route "${name}"`);
    },
    [
      canEditWorkspace,
      user,
      workspace.ownerId,
      workspace.id,
      workspaceSettings,
      syncEntityMutation,
      showToast,
    ]
  );

  const handleUpdateRoute = useCallback(
    (routeId: string, patch: Partial<MapRoute>, recompute = false) => {
      const isVisibilityOnly =
        Object.keys(patch).length === 1 && typeof patch.visible === 'boolean';
      if (!canEditWorkspace && !isVisibilityOnly) return;

      setRoutes((prev) =>
        prev.map((rt) => {
          if (rt.id !== routeId) return rt;
          const next: MapRoute = { ...rt, ...patch, updatedAt: Date.now() };
          if (recompute && next.travelMode === 'DIRECT') {
            const direct = buildDirectRouteGeometry(next.waypointIds, locations);
            next.encodedPath = direct.encodedPath;
            next.distanceMeters = direct.distanceMeters;
            next.durationSeconds = direct.durationSeconds;
          }
          if (canEditWorkspace) {
            void syncEntityMutation('route', 'upsert', next.id, next);
          }
          return next;
        })
      );
      if (recompute && canEditWorkspace) {
        setRouteComputeRequest({ routeId, ts: Date.now() });
      }
    },
    [canEditWorkspace, locations, syncEntityMutation]
  );

  const handleDeleteRoute = useCallback(
    (routeId: string) => {
      if (!canEditWorkspace) return;
      setRoutes((prev) => prev.filter((r) => r.id !== routeId));
      if (activeRouteId === routeId) setActiveRouteId(null);
      if (selectedRouteId === routeId) setSelectedRouteId(null);
      void syncEntityMutation('route', 'delete', routeId);
    },
    [canEditWorkspace, activeRouteId, selectedRouteId, syncEntityMutation]
  );

  const handleReorderWaypoint = useCallback(
    (routeId: string, index: number, direction: -1 | 1) => {
      if (!canEditWorkspace) return;
      setRoutes((prev) =>
        prev.map((rt) => {
          if (rt.id !== routeId) return rt;
          const targetIdx = index + direction;
          if (targetIdx < 0 || targetIdx >= rt.waypointIds.length) return rt;
          const nextWps = [...rt.waypointIds];
          const [moved] = nextWps.splice(index, 1);
          nextWps.splice(targetIdx, 0, moved);
          const direct = buildDirectRouteGeometry(nextWps, locations);
          const updated: MapRoute = {
            ...rt,
            waypointIds: nextWps,
            ...direct,
            updatedAt: Date.now(),
          };
          void syncEntityMutation('route', 'upsert', updated.id, updated);
          return updated;
        })
      );
      setRouteComputeRequest({ routeId, ts: Date.now() });
    },
    [canEditWorkspace, locations, syncEntityMutation]
  );

  const handleRemoveWaypoint = useCallback(
    (routeId: string, index: number) => {
      if (!canEditWorkspace) return;
      setRoutes((prev) =>
        prev.map((rt) => {
          if (rt.id !== routeId) return rt;
          const nextWps = rt.waypointIds.filter((_, i) => i !== index);
          const direct = buildDirectRouteGeometry(nextWps, locations);
          const updated: MapRoute = {
            ...rt,
            waypointIds: nextWps,
            ...direct,
            updatedAt: Date.now(),
          };
          void syncEntityMutation('route', 'upsert', updated.id, updated);
          return updated;
        })
      );
      setRouteComputeRequest({ routeId, ts: Date.now() });
    },
    [canEditWorkspace, locations, syncEntityMutation]
  );

  // Group CRUD
  const handleCreateGroup = useCallback(
    (name: string, color: string) => {
      if (!canEditWorkspace) return;
      const now = Date.now();
      const newGroup: MapGroup = {
        id: makeId('grp'),
        ownerId: user?.id || workspace.ownerId,
        workspaceId: workspace.id,
        name,
        color,
        visible: true,
        sortOrder: groups.length,
        createdAt: now,
        updatedAt: now,
      };
      setGroups((prev) => [...prev, newGroup]);
      void syncEntityMutation('group', 'upsert', newGroup.id, newGroup);
      showToast(`Created group "${name}"`);
    },
    [canEditWorkspace, user, workspace.ownerId, workspace.id, groups.length, syncEntityMutation, showToast]
  );

  const handleUpdateGroup = useCallback(
    (groupId: string, patch: Partial<MapGroup>) => {
      setGroups((prev) =>
        prev.map((g) => {
          if (g.id !== groupId) return g;
          const next: MapGroup = { ...g, ...patch, updatedAt: Date.now() };
          if (canEditWorkspace) {
            void syncEntityMutation('group', 'upsert', next.id, next);
          }
          return next;
        })
      );
    },
    [canEditWorkspace, syncEntityMutation]
  );

  const handleDeleteGroup = useCallback(
    (groupId: string) => {
      if (!canEditWorkspace) return;
      const fallbackGroup = groups.find((g) => g.id !== groupId);
      if (!fallbackGroup) return;

      setGroups((prev) => prev.filter((g) => g.id !== groupId));
      setLocations((prev) =>
        prev.map((l) => {
          if (l.groupId !== groupId) return l;
          const updated = { ...l, groupId: fallbackGroup.id, updatedAt: Date.now() };
          void syncEntityMutation('location', 'upsert', updated.id, updated);
          return updated;
        })
      );
      setRoutes((prev) =>
        prev.map((r) => {
          if (r.groupId !== groupId) return r;
          const updated = { ...r, groupId: fallbackGroup.id, updatedAt: Date.now() };
          void syncEntityMutation('route', 'upsert', updated.id, updated);
          return updated;
        })
      );
      void syncEntityMutation('group', 'delete', groupId);
    },
    [groups, syncEntityMutation]
  );

  const handleFitGroupBounds = useCallback(
    (groupId: string) => {
      const grpLocs = locations.filter((l) => l.groupId === groupId);
      if (grpLocs.length === 0) return;
      const avgLat = grpLocs.reduce((s, l) => s + l.lat, 0) / grpLocs.length;
      const avgLng = grpLocs.reduce((s, l) => s + l.lng, 0) / grpLocs.length;
      setFocusTarget({ lat: avgLat, lng: avgLng, zoom: 13, ts: Date.now() });
    },
    [locations]
  );

  // Excel Batch Import Handler
  const handleExcelImportConfirm = useCallback(
    (options: {
      rows: ExcelImportRowPreview[];
      targetGroupId: string;
      createGroupsFromColumn: boolean;
      generateRoute: boolean;
      routeName: string;
      routeColor: string;
      travelMode: TravelModeOption;
    }) => {
      if (!canEditWorkspace) return;
      const now = Date.now();
      const currentGroups = [...groups];
      const groupIdByName: Record<string, string> = {};
      currentGroups.forEach((g) => {
        groupIdByName[g.name.toLowerCase()] = g.id;
      });

      const createdGroups: MapGroup[] = [];
      const createdLocations: MapLocation[] = [];

      options.rows.forEach((row, idx) => {
        if (!row.valid || row.lat === null || row.lng === null) return;
        let grpId = options.targetGroupId;
        if (options.createGroupsFromColumn && row.groupName) {
          const key = row.groupName.toLowerCase();
          if (groupIdByName[key]) {
            grpId = groupIdByName[key];
          } else {
            const newGrp: MapGroup = {
              id: makeId('grp'),
              ownerId: user?.id || workspace.ownerId,
              workspaceId: workspace.id,
              name: row.groupName.slice(0, 80),
              color: MAP_COLOR_PALETTE[(currentGroups.length + createdGroups.length) % MAP_COLOR_PALETTE.length],
              visible: true,
              sortOrder: currentGroups.length + createdGroups.length,
              createdAt: now,
              updatedAt: now,
            };
            groupIdByName[key] = newGrp.id;
            createdGroups.push(newGrp);
            grpId = newGrp.id;
          }
        }

        const newLoc: MapLocation = {
          id: `${makeId('loc')}_${idx}`,
          ownerId: user?.id || workspace.ownerId,
          workspaceId: workspace.id,
          groupId: grpId,
          name: row.name,
          notes: row.notes,
          lat: row.lat,
          lng: row.lng,
          icon: row.icon || workspaceSettings.defaultIcon,
          iconSize: workspaceSettings.defaultIconSize,
          color: row.color || workspaceSettings.defaultPinColor,
          status: row.status,
          repName: row.repName,
          branch: row.branch,
          address: '',
          tags: row.tags,
          createdAt: now,
          updatedAt: now,
        };
        createdLocations.push(newLoc);
      });

      if (createdGroups.length > 0) {
        setGroups((prev) => [...prev, ...createdGroups]);
      }

      const nextLocations = [...createdLocations, ...locations];
      setLocations(nextLocations);

      let createdRoute: MapRoute | null = null;
      if (options.generateRoute && createdLocations.length >= 2) {
        const wpIds = createdLocations.map((l) => l.id);
        const direct = buildDirectRouteGeometry(wpIds, nextLocations);
        createdRoute = {
          id: makeId('rt'),
          ownerId: user?.id || workspace.ownerId,
          workspaceId: workspace.id,
          groupId: createdLocations[0].groupId,
          name: options.routeName,
          color: options.routeColor,
          strokeWeight: workspaceSettings.defaultRouteStrokeWeight,
          dashed: workspaceSettings.defaultRouteDashed,
          travelMode: options.travelMode,
          visible: true,
          autoRoute: true,
          waypointIds: wpIds,
          encodedPath: direct.encodedPath,
          distanceMeters: direct.distanceMeters,
          durationSeconds: direct.durationSeconds,
          createdAt: now,
          updatedAt: now,
        };
        setRoutes((prev) => [createdRoute!, ...prev]);
        setActiveRouteId(createdRoute.id);
        setSelectedRouteId(createdRoute.id);
        setRouteComputeRequest({ routeId: createdRoute.id, ts: Date.now() });
      }

      if (user?.role === 'admin' && isOnline) {
        void batchSaveWorkspaceToServer({
          groups: createdGroups,
          locations: createdLocations,
          routes: createdRoute ? [createdRoute] : [],
        })
          .then(() => {
            setSyncState('synced');
            setLastSyncedAt(Date.now());
          })
          .catch(() => {
            createdGroups.forEach((g) => void syncEntityMutation('group', 'upsert', g.id, g));
            createdLocations.forEach((l) => void syncEntityMutation('location', 'upsert', l.id, l));
            if (createdRoute) {
              void syncEntityMutation('route', 'upsert', createdRoute.id, createdRoute);
            }
          });
      } else {
        createdGroups.forEach((g) => void syncEntityMutation('group', 'upsert', g.id, g));
        createdLocations.forEach((l) => void syncEntityMutation('location', 'upsert', l.id, l));
        if (createdRoute) {
          void syncEntityMutation('route', 'upsert', createdRoute.id, createdRoute);
        }
      }

      if (createdLocations.length > 0) {
        setFocusTarget({
          lat: createdLocations[0].lat,
          lng: createdLocations[0].lng,
          zoom: 12,
          ts: Date.now(),
        });
        setTimeout(() => setFitBoundsTrigger((c) => c + 1), 120);
      }

      showToast(`Imported ${createdLocations.length} locations from Excel`);
    },
    [
      canEditWorkspace,
      groups,
      locations,
      user,
      isOnline,
      workspace.ownerId,
      workspace.id,
      syncEntityMutation,
      showToast,
    ]
  );

  // Offline Area Snapshot caching
  const handleSaveOfflineSnapshot = useCallback(
    async (
      bounds: { north: number; south: number; east: number; west: number },
      center: LatLngPoint,
      zoom: number
    ) => {
      const snap: OfflineAreaSnapshot = {
        id: makeId('snap'),
        name: `Offline Area (${center.lat.toFixed(3)}, ${center.lng.toFixed(3)})`,
        bounds,
        center,
        zoom,
        locationCount: visibleMapLocations.length,
        routeCount: visibleMapRoutes.length,
        savedAt: Date.now(),
      };
      await saveOfflineSnapshot(snap);
      const allSnaps = await loadOfflineSnapshots();
      setSnapshots(allSnaps);
      showToast('Saved viewport bounds & vector data for offline use');
    },
    [visibleMapLocations.length, visibleMapRoutes.length, showToast]
  );

  const handleDeleteSnapshot = useCallback(async (id: string) => {
    await deleteOfflineSnapshot(id);
    setSnapshots(await loadOfflineSnapshots());
  }, []);

  const handleFocusOverlap = useCallback((seg: OverlapSegment) => {
    setFocusTarget({ lat: seg.center.lat, lng: seg.center.lng, zoom: 15, ts: Date.now() });
  }, []);

  const handleSaveSettings = useCallback(
    async (next: WorkspaceSettings) => {
      const normalized = normalizeWorkspaceSettings(next);
      setWorkspace((prev) => ({
        ...prev,
        settings: normalized,
        updatedAt: Date.now(),
      }));
      setBaseLayer(normalized.defaultBaseLayer);
      setShowLabels(normalized.defaultShowLabels);

      if (user?.role === 'admin' && isOnline) {
        try {
          const saved = await saveWorkspaceSettingsToServer(normalized);
          setWorkspace((prev) => ({ ...prev, settings: saved, updatedAt: Date.now() }));
        } catch (err) {
          console.warn('Could not save settings to server:', err);
          showToast('Saved locally (server sync failed)');
          return;
        }
      }
      showToast('Workspace settings saved');
    },
    [user, isOnline, showToast]
  );

  const handleApplyIconSizeToAllPins = useCallback(
    (iconSize: MapIconSize) => {
      if (!canEditWorkspace) return;
      const now = Date.now();
      const updated = locations.map((loc) => ({ ...loc, iconSize, updatedAt: now }));
      setLocations(updated);
      if (user?.role === 'admin' && isOnline) {
        void batchSaveWorkspaceToServer({ groups: [], locations: updated, routes: [] }).catch(
          () => {
            updated.forEach((loc) => void syncEntityMutation('location', 'upsert', loc.id, loc));
          }
        );
      } else {
        updated.forEach((loc) => void syncEntityMutation('location', 'upsert', loc.id, loc));
      }
      showToast(`Applied size to ${updated.length} pins`);
    },
    [canEditWorkspace, locations, user, isOnline, syncEntityMutation, showToast]
  );

  const handleApplyRouteStyleToAllRoutes = useCallback(
    (strokeWeight: number, dashed: boolean) => {
      if (!canEditWorkspace) return;
      const now = Date.now();
      const updated = routes.map((rt) => ({ ...rt, strokeWeight, dashed, updatedAt: now }));
      setRoutes(updated);
      if (user?.role === 'admin' && isOnline) {
        void batchSaveWorkspaceToServer({ groups: [], locations: [], routes: updated }).catch(
          () => {
            updated.forEach((rt) => void syncEntityMutation('route', 'upsert', rt.id, rt));
          }
        );
      } else {
        updated.forEach((rt) => void syncEntityMutation('route', 'upsert', rt.id, rt));
      }
      showToast(`Applied style to ${updated.length} routes`);
    },
    [canEditWorkspace, routes, user, isOnline, syncEntityMutation, showToast]
  );

  const activeRouteName = useMemo(
    () => routes.find((r) => r.id === activeRouteId)?.name || null,
    [routes, activeRouteId]
  );

  const useOfflineCanvas = !isOnline || isOfflinePreview || !MAPS_API_KEY;

  if (!user && !offlineBypass) {
    return (
      <LoginPage
        isOnline={isOnline}
        onAuthenticated={handleAuthenticated}
        onContinueOffline={() => {
          setOfflineBypass(true);
          showToast('Using local offline cache');
        }}
      />
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-50 text-slate-900">
      {/* Quota Banner (Case A Demo Key) */}
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm shrink-0">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Top Navigation Bar (Enterprise SaaS Header) */}
      <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-4 md:px-6 flex items-center justify-between gap-4 z-30">
        {/* Zone 1: App Icon + Single-line Brand Wordmark */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 md:hidden"
            aria-label="Toggle sidebar"
          >
            {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              setSidebarOpen((v) => !v);
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 group"
          >
            <img
              src="/assets/aistudio/PB_Routes_App_Icon_2d0ae118.png"
              alt="PB Routes icon"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover border border-slate-200 shadow-xs shrink-0"
            />
            <span className="text-base md:text-lg font-bold tracking-tight text-slate-900 font-display group-hover:text-blue-700 transition-colors">
              PB Route Map
            </span>
          </a>
        </div>

        {/* Zone 2: Clean Single-Line Nav Actions */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(true);
              setActiveTab('locations');
            }}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'locations' ? 'text-slate-900 underline underline-offset-8 decoration-2' : ''
            }`}
          >
            Customers
          </button>
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(true);
              setActiveTab('routes');
            }}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'routes' ? 'text-slate-900 underline underline-offset-8 decoration-2' : ''
            }`}
          >
            Routes
          </button>
          {canEditWorkspace && (
            <button
              type="button"
              onClick={() => setExcelModalOpen(true)}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Import Excel
            </button>
          )}
          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(true);
                setActiveTab('team');
              }}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'team' ? 'text-slate-900 underline underline-offset-8 decoration-2' : ''
              }`}
            >
              Team
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(true);
              setActiveTab('sync');
            }}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'sync' ? 'text-slate-900 underline underline-offset-8 decoration-2' : ''
            }`}
          >
            Offline &amp; Sync
          </button>
          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
              settingsModalOpen ? 'text-slate-900 underline underline-offset-8 decoration-2' : ''
            }`}
          >
            Settings
          </button>
        </nav>

        {/* Zone 3: Primary Action, Settings & Profile Trigger */}
        <div className="flex items-center gap-2 shrink-0">
          {canEditWorkspace && (
            <button
              type="button"
              onClick={() => {
                setEditingLocation(null);
                setModalInitialCoords(null);
                setLocationModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Add Customer</span>
              <span className="sm:hidden">Add</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200 transition-colors shrink-0"
            title="Workspace Settings"
            aria-label="Open Workspace Settings"
          >
            <Settings className="w-4 h-4" />
          </button>

          {/* Profile Avatar & Name Dropdown */}
          <div className="relative" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => setProfileMenuOpen((v) => !v)}
              aria-expanded={profileMenuOpen}
              aria-haspopup="menu"
              className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-colors shrink-0 max-w-[200px]"
            >
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                  user
                    ? user.role === 'admin'
                      ? 'bg-slate-900 text-white'
                      : 'bg-blue-600 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {user ? (
                  (user.displayName || user.username)
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((p) => p[0])
                    .join('')
                    .toUpperCase()
                ) : (
                  <UserIcon className="w-3.5 h-3.5" />
                )}
              </span>
              <div className="hidden sm:flex flex-col items-start min-w-0 leading-tight">
                <span className="text-xs font-semibold text-slate-900 truncate max-w-[110px]">
                  {user ? user.displayName || user.username : 'Offline Mode'}
                </span>
                <span className="text-[10px] text-slate-500 truncate max-w-[110px]">
                  {user ? (user.role === 'admin' ? 'Admin' : 'Sales Rep') : 'Local Cache'}
                </span>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            {profileMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white shadow-lg py-1.5 z-50"
              >
                <div className="px-3.5 py-2.5 border-b border-slate-100">
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {user ? user.displayName || user.username : 'Offline Local Mode'}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {user
                      ? `@${user.username} · ${
                          user.role === 'admin'
                            ? 'Administrator'
                            : `Rep: ${user.repName || user.displayName}`
                        }`
                      : 'IndexedDB cached workspace'}
                  </div>
                </div>

                <div className="py-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setProfileModalOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 text-left"
                  >
                    <UserIcon className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>{user ? 'View & Edit Profile' : 'Account Details'}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setSettingsModalOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 text-left"
                  >
                    <Settings className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Workspace Settings</span>
                  </button>
                </div>

                <div className="pt-1 border-t border-slate-100">
                  {user ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleSignOut}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 text-left"
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0" />
                      <span>Log Out</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setOfflineBypass(false);
                        setSyncState('idle');
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50 text-left"
                    >
                      <LogIn className="w-3.5 h-3.5 shrink-0" />
                      <span>Sign In with Account</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 flex min-h-0 relative">
        {sidebarOpen && (
          <div className="absolute inset-y-0 left-0 z-20 md:static w-full sm:w-[380px] h-full shrink-0">
            <SidebarWorkspace
              activeTab={activeTab}
              onTabChange={setActiveTab}
              groups={groups}
              locations={locations}
              filteredLocations={filteredLocations}
              routes={routes}
              overlapSegments={overlapResult.segments}
              activeRouteId={activeRouteId}
              selectedLocationId={selectedLocationId}
              selectedRouteId={selectedRouteId}
              searchQuery={searchQuery}
              selectedTags={selectedTags}
              tagMatchMode={tagMatchMode}
              selectedGroupFilterId={selectedGroupFilterId}
              statusFilter={statusFilter}
              repFilter={repFilter}
              allTags={allTags}
              allReps={allReps}
              showLabels={showLabels}
              isOnline={isOnline}
              isOfflinePreview={isOfflinePreview}
              user={user}
              isAdmin={canEditWorkspace}
              syncState={syncState}
              pendingSyncCount={pendingSyncCount}
              lastSyncedAt={lastSyncedAt}
              snapshots={snapshots}
              onToggleLabels={() => setShowLabels((v) => !v)}
              onSearchChange={setSearchQuery}
              onToggleTagFilter={(tag) =>
                setSelectedTags((prev) =>
                  prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                )
              }
              onClearTagFilters={() => setSelectedTags([])}
              onToggleTagMatchMode={() =>
                setTagMatchMode((m) => (m === 'OR' ? 'AND' : 'OR'))
              }
              onGroupFilterChange={setSelectedGroupFilterId}
              onStatusFilterChange={setStatusFilter}
              onRepFilterChange={setRepFilter}
              onSelectLocation={(loc) => {
                setSelectedLocationId(loc.id);
                setFocusTarget({ lat: loc.lat, lng: loc.lng, zoom: 15, ts: Date.now() });
              }}
              onEditLocation={(loc) => {
                setEditingLocation(loc);
                setLocationModalOpen(true);
              }}
              onToggleLocationStatus={handleToggleLocationStatus}
              onDeleteLocation={handleDeleteLocation}
              onAddLocationModal={() => {
                setEditingLocation(null);
                setModalInitialCoords(null);
                setLocationModalOpen(true);
              }}
              onAppendLocationToRoute={(locId) => {
                if (!activeRouteId) {
                  showToast('Select or create an active route in the Routes tab first.');
                  setActiveTab('routes');
                  return;
                }
                appendStopToRoute(activeRouteId, locId, locations);
                showToast('Added stop & recalculated route');
              }}
              onSelectActiveRoute={setActiveRouteId}
              onSelectRoute={(id) => {
                setSelectedRouteId(id);
                const rt = routes.find((r) => r.id === id);
                if (rt) {
                  const pts = decodePath(rt.encodedPath);
                  if (pts.length > 0) {
                    const mid = pts[Math.floor(pts.length / 2)];
                    setFocusTarget({ lat: mid.lat, lng: mid.lng, zoom: 13, ts: Date.now() });
                  }
                }
              }}
              onCreateRoute={handleCreateRoute}
              onUpdateRoute={handleUpdateRoute}
              onDeleteRoute={handleDeleteRoute}
              onReorderRouteWaypoint={handleReorderWaypoint}
              onRemoveRouteWaypoint={handleRemoveWaypoint}
              onRecalculateRoute={(routeId) => {
                setRouteComputeRequest({ routeId, ts: Date.now() });
                showToast('Recalculating route...');
              }}
              onFocusOverlap={handleFocusOverlap}
              onCreateGroup={handleCreateGroup}
              onUpdateGroup={handleUpdateGroup}
              onDeleteGroup={handleDeleteGroup}
              onFitGroupBounds={handleFitGroupBounds}
              onReturnToLogin={() => {
                setOfflineBypass(false);
                setSyncState('idle');
              }}
              onSignOut={handleSignOut}
              onManualSync={() => {
                if (user && isOnline) {
                  void flushPendingOpsAndRefresh(user)
                    .then(() => showToast('Synced with server'))
                    .catch(() => showToast('Sync failed. Check connection.'));
                }
              }}
              onToggleOfflinePreview={() => setIsOfflinePreview((v) => !v)}
              onFocusSnapshot={(snap) => {
                setFocusTarget({
                  lat: snap.center.lat,
                  lng: snap.center.lng,
                  zoom: snap.zoom,
                  ts: Date.now(),
                });
              }}
              onDeleteSnapshot={handleDeleteSnapshot}
              onExportExcel={() => exportWorkspaceToExcel(groups, locations, routes)}
              onExportGeoJSON={() => exportWorkspaceToGeoJSON(groups, locations, routes)}
              onToast={showToast}
            />
          </div>
        )}

        {/* Map Viewport (Unobstructed, Explicit Height) */}
        <main className="flex-1 relative min-w-0 h-full">
          {useOfflineCanvas ? (
            <OfflineMapCanvas
              locations={visibleMapLocations}
              routes={visibleMapRoutes}
              overlapSegments={overlapResult.segments}
              snapshots={snapshots}
              activeRouteId={activeRouteId}
              selectedLocationId={selectedLocationId}
              isDropPinMode={isDropPinMode}
              isOnline={isOnline}
              focusTarget={focusTarget}
              showLabels={showLabels}
              onToggleDropPinMode={() => setIsDropPinMode((v) => !v)}
              onSelectLocation={setSelectedLocationId}
              onMapClickAddLocation={handleMapClickAddLocation}
              onMoveLocation={handleMoveLocation}
              onEditLocation={(loc) => {
                setEditingLocation(loc);
                setLocationModalOpen(true);
              }}
              onToggleLocationStatus={handleToggleLocationStatus}
              onChangeLocationIconSize={handleChangeLocationIconSize}
              onDeleteLocation={handleDeleteLocation}
              onAppendLocationToActiveRoute={(locId) => {
                if (!activeRouteId) {
                  showToast('Select an active route first.');
                  return;
                }
                appendStopToRoute(activeRouteId, locId, locations);
              }}
              onExitOfflinePreview={() => setIsOfflinePreview(false)}
              readOnly={!canEditWorkspace}
            />
          ) : (
            <APIProvider
              apiKey={MAPS_API_KEY}
              libraries={['places', 'routes', 'marker', 'core', 'geocoding']}
              language="en"
              region="LK"
            >
              <GoogleMapsCanvas
                locations={visibleMapLocations}
                routes={visibleMapRoutes}
                overlapSegments={overlapResult.segments}
                activeRouteId={activeRouteId}
                selectedLocationId={selectedLocationId}
                selectedRouteId={selectedRouteId}
                isDropPinMode={isDropPinMode}
                baseLayer={baseLayer}
                focusTarget={focusTarget}
                fitBoundsTrigger={fitBoundsTrigger}
                showLabels={showLabels}
                onToggleDropPinMode={() => setIsDropPinMode((v) => !v)}
                onChangeBaseLayer={setBaseLayer}
                onSelectLocation={setSelectedLocationId}
                onSelectRoute={setSelectedRouteId}
                onMapClickAddLocation={handleMapClickAddLocation}
                onMoveLocation={handleMoveLocation}
                onEditLocation={(loc) => {
                  setEditingLocation(loc);
                  setLocationModalOpen(true);
                }}
                onToggleLocationStatus={handleToggleLocationStatus}
                onChangeLocationIconSize={handleChangeLocationIconSize}
                onAddressResolved={handleAddressResolved}
                onDeleteLocation={handleDeleteLocation}
                onAppendLocationToActiveRoute={(locId) => {
                  if (!activeRouteId) {
                    showToast('Select an active route first.');
                    return;
                  }
                  appendStopToRoute(activeRouteId, locId, locations);
                  showToast('Added stop to route');
                }}
                onAddPlaceFromSearch={handleAddPlaceFromSearch}
                onSaveOfflineSnapshot={handleSaveOfflineSnapshot}
                onRouteComputed={handleRouteComputed}
                routeComputeRequest={routeComputeRequest}
                readOnly={!canEditWorkspace}
              />
            </APIProvider>
          )}
        </main>
      </div>

      {/* Offline Connectivity Banner */}
      {!isOnline && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg">
          <WifiOff className="w-3.5 h-3.5" />
          <span>Offline Mode — Edits cached locally for auto-sync.</span>
        </div>
      )}

      {/* Lightweight Action Toast */}
      {toastMessage && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium shadow-lg">
          {toastMessage}
        </div>
      )}

      {/* Modals */}
      <LocationModal
        isOpen={locationModalOpen}
        editingLocation={editingLocation}
        initialCoords={modalInitialCoords}
        groups={groups}
        defaultGroupId={groups[0]?.id || ''}
        availableTags={allTags}
        availableReps={allReps}
        availableBranches={allBranches}
        activeRouteName={activeRouteName}
        defaultSettings={workspaceSettings}
        onClose={() => {
          setLocationModalOpen(false);
          setEditingLocation(null);
          setModalInitialCoords(null);
        }}
        onSave={handleSaveLocation}
      />

      <ExcelImportModal
        isOpen={excelModalOpen}
        groups={groups}
        defaultGroupId={groups[0]?.id || ''}
        onClose={() => setExcelModalOpen(false)}
        onImportConfirm={handleExcelImportConfirm}
      />

      <ProfileModal
        isOpen={profileModalOpen}
        user={user}
        isOnline={isOnline}
        onClose={() => setProfileModalOpen(false)}
        onProfileUpdated={(updated) => {
          setUser(updated);
          showToast('Profile updated');
        }}
        onSignOut={handleSignOut}
        onSwitchToSignIn={() => {
          setOfflineBypass(false);
          setSyncState('idle');
        }}
      />

      <SettingsModal
        isOpen={settingsModalOpen}
        settings={workspaceSettings}
        canEditWorkspace={canEditWorkspace}
        isAdminAccount={user?.role === 'admin'}
        currentUser={user}
        locationCount={locations.length}
        routeCount={routes.length}
        availableReps={allReps}
        onClose={() => setSettingsModalOpen(false)}
        onSaveSettings={handleSaveSettings}
        onApplyIconSizeToAllPins={handleApplyIconSizeToAllPins}
        onApplyRouteStyleToAllRoutes={handleApplyRouteStyleToAllRoutes}
        onToast={showToast}
      />
    </div>
  );
}
