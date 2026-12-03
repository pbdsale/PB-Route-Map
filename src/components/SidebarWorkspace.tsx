import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Cloud,
  CloudOff,
  Download,
  Eye,
  EyeOff,
  FolderPlus,
  Layers,
  MapPin,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Route as RouteIcon,
  Search,
  Trash2,
  User as UserIcon,
  UserCheck,
  LogOut,
  X,
} from 'lucide-react';
import { AuthUser } from '../types/auth';
import {
  MapGroup,
  MapLocation,
  MapRoute,
  OfflineAreaSnapshot,
  OverlapSegment,
  TravelModeOption,
} from '../types/map';
import { INACTIVE_CUSTOMER_COLOR, MAP_COLOR_PALETTE, MapGlyphIcon } from '../constants/icons';
import { formatDistance, formatDuration } from '../utils/polyline';
import { PWAInstallButton } from './PWAInstallButton';
import { TeamManagementPanel } from './TeamManagementPanel';

export type SidebarTab = 'locations' | 'routes' | 'groups' | 'team' | 'sync';

interface SidebarWorkspaceProps {
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  groups: MapGroup[];
  locations: MapLocation[];
  filteredLocations: MapLocation[];
  routes: MapRoute[];
  overlapSegments: OverlapSegment[];
  activeRouteId: string | null;
  selectedLocationId: string | null;
  selectedRouteId: string | null;
  searchQuery: string;
  selectedTags: string[];
  tagMatchMode: 'OR' | 'AND';
  selectedGroupFilterId: string;
  statusFilter: 'all' | 'active' | 'inactive';
  repFilter: string;
  allTags: string[];
  allReps: string[];
  showLabels: boolean;
  isOnline: boolean;
  isOfflinePreview: boolean;
  user: AuthUser | null;
  isAdmin: boolean;
  syncState: 'idle' | 'syncing' | 'synced' | 'error';
  pendingSyncCount: number;
  lastSyncedAt: number | null;
  snapshots: OfflineAreaSnapshot[];
  onToggleLabels: () => void;
  onSearchChange: (val: string) => void;
  onToggleTagFilter: (tag: string) => void;
  onClearTagFilters: () => void;
  onToggleTagMatchMode: () => void;
  onGroupFilterChange: (groupId: string) => void;
  onStatusFilterChange: (status: 'all' | 'active' | 'inactive') => void;
  onRepFilterChange: (rep: string) => void;
  onSelectLocation: (loc: MapLocation) => void;
  onEditLocation: (loc: MapLocation) => void;
  onToggleLocationStatus: (id: string) => void;
  onDeleteLocation: (id: string) => void;
  onAddLocationModal: () => void;
  onAppendLocationToRoute: (locId: string) => void;
  onSelectActiveRoute: (routeId: string | null) => void;
  onSelectRoute: (routeId: string) => void;
  onCreateRoute: (name: string, groupId: string, color: string) => void;
  onUpdateRoute: (routeId: string, patch: Partial<MapRoute>, recompute?: boolean) => void;
  onDeleteRoute: (routeId: string) => void;
  onReorderRouteWaypoint: (routeId: string, index: number, direction: -1 | 1) => void;
  onRemoveRouteWaypoint: (routeId: string, index: number) => void;
  onRecalculateRoute: (routeId: string) => void;
  onFocusOverlap: (segment: OverlapSegment) => void;
  onCreateGroup: (name: string, color: string) => void;
  onUpdateGroup: (groupId: string, patch: Partial<MapGroup>) => void;
  onDeleteGroup: (groupId: string) => void;
  onFitGroupBounds: (groupId: string) => void;
  onReturnToLogin: () => void;
  onSignOut: () => void;
  onManualSync: () => void;
  onToggleOfflinePreview: () => void;
  onFocusSnapshot: (snapshot: OfflineAreaSnapshot) => void;
  onDeleteSnapshot: (id: string) => void;
  onExportExcel: () => void;
  onExportGeoJSON: () => void;
  onToast: (msg: string) => void;
}

export const SidebarWorkspace: React.FC<SidebarWorkspaceProps> = ({
  activeTab,
  onTabChange,
  groups,
  locations,
  filteredLocations,
  routes,
  overlapSegments,
  activeRouteId,
  selectedLocationId,
  selectedRouteId,
  searchQuery,
  selectedTags,
  tagMatchMode,
  selectedGroupFilterId,
  statusFilter,
  repFilter,
  allTags,
  allReps,
  showLabels,
  isOnline,
  isOfflinePreview,
  user,
  isAdmin,
  syncState,
  pendingSyncCount,
  lastSyncedAt,
  snapshots,
  onToggleLabels,
  onSearchChange,
  onToggleTagFilter,
  onClearTagFilters,
  onToggleTagMatchMode,
  onGroupFilterChange,
  onStatusFilterChange,
  onRepFilterChange,
  onSelectLocation,
  onEditLocation,
  onToggleLocationStatus,
  onDeleteLocation,
  onAddLocationModal,
  onAppendLocationToRoute,
  onSelectActiveRoute,
  onSelectRoute,
  onCreateRoute,
  onUpdateRoute,
  onDeleteRoute,
  onReorderRouteWaypoint,
  onRemoveRouteWaypoint,
  onRecalculateRoute,
  onFocusOverlap,
  onCreateGroup,
  onUpdateGroup,
  onDeleteGroup,
  onFitGroupBounds,
  onReturnToLogin,
  onSignOut,
  onManualSync,
  onToggleOfflinePreview,
  onFocusSnapshot,
  onDeleteSnapshot,
  onExportExcel,
  onExportGeoJSON,
  onToast,
}) => {
  const [newRouteName, setNewRouteName] = useState('');
  const [newRouteGroupId, setNewRouteGroupId] = useState(groups[0]?.id || '');
  const [newRouteColor, setNewRouteColor] = useState('#2563EB');
  const [showNewRouteForm, setShowNewRouteForm] = useState(false);

  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupColor, setNewGroupColor] = useState('#0891B2');

  const [expandedRouteId, setExpandedRouteId] = useState<string | null>(activeRouteId);

  const groupById = useMemo(() => {
    const dict: Record<string, MapGroup> = {};
    groups.forEach((g) => {
      dict[g.id] = g;
    });
    return dict;
  }, [groups]);

  const locById = useMemo(() => {
    const dict: Record<string, MapLocation> = {};
    locations.forEach((l) => {
      dict[l.id] = l;
    });
    return dict;
  }, [locations]);

  const totalOverlapMeters = useMemo(
    () => overlapSegments.reduce((s, o) => s + o.lengthMeters, 0),
    [overlapSegments]
  );

  const activeCustomerCount = useMemo(
    () => locations.filter((l) => l.status !== 'inactive').length,
    [locations]
  );
  const inactiveCustomerCount = locations.length - activeCustomerCount;

  const handleCreateRouteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRouteName.trim()) return;
    const gid = newRouteGroupId || groups[0]?.id;
    if (!gid) return;
    onCreateRoute(newRouteName.trim(), gid, newRouteColor);
    setNewRouteName('');
    setShowNewRouteForm(false);
  };

  const handleCreateGroupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    onCreateGroup(newGroupName.trim(), newGroupColor);
    setNewGroupName('');
  };

  return (
    <aside className="w-full md:w-[380px] shrink-0 bg-white border-r border-slate-200 flex flex-col h-full overflow-hidden">
      {/* Segmented Navigation Tabs */}
      <div className="px-3 pt-3 pb-2 border-b border-slate-200">
        {(() => {
          const tabs: [SidebarTab, string][] = [
            ['locations', 'Customers'],
            ['routes', 'Routes'],
            ['groups', 'Groups'],
            ...(isAdmin && user ? ([['team', 'Team']] as [SidebarTab, string][]) : []),
            ['sync', 'Sync'],
          ];
          return (
            <div
              className={`grid ${tabs.length === 5 ? 'grid-cols-5' : 'grid-cols-4'} gap-1 p-1 bg-slate-100 rounded-lg`}
            >
              {tabs.map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => onTabChange(tabKey)}
                  className={`py-1.5 px-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    activeTab === tabKey
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          );
        })()}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto custom-scrollbar">
        {/* LOCATIONS / CUSTOMERS TAB */}
        {activeTab === 'locations' && (
          <div className="p-3.5 space-y-3">
            {/* Search & Add Row */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Search customers, rep, branch, address, tags..."
                  className="w-full pl-8 pr-7 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={onAddLocationModal}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              )}
            </div>

            {/* Group Filter & Labels Toggle */}
            <div className="flex items-center justify-between gap-2">
              <select
                value={selectedGroupFilterId}
                onChange={(e) => onGroupFilterChange(e.target.value)}
                className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
              >
                <option value="all">All Groups ({locations.length})</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onToggleLabels}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap ${
                  showLabels
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {showLabels ? 'Labels On' : 'Labels Off'}
              </button>
            </div>

            {/* Customer Status & Sales Rep Filters */}
            <div className="flex items-center gap-2">
              <div className="grid grid-cols-3 gap-0.5 p-0.5 bg-slate-100 rounded-lg shrink-0">
                {(
                  [
                    ['all', `All`],
                    ['active', `Active (${activeCustomerCount})`],
                    ['inactive', `Inactive (${inactiveCustomerCount})`],
                  ] as ['all' | 'active' | 'inactive', string][]
                ).map(([st, lbl]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => onStatusFilterChange(st)}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap tabular-nums ${
                      statusFilter === st
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <select
                value={repFilter}
                onChange={(e) => onRepFilterChange(e.target.value)}
                className="flex-1 min-w-0 px-2 py-1.5 text-[11px] border border-slate-200 rounded-lg bg-white text-slate-700"
                aria-label="Filter by sales rep"
              >
                <option value="all">All Reps</option>
                {allReps.map((rep) => (
                  <option key={rep} value={rep}>
                    Rep: {rep}
                  </option>
                ))}
                <option value="__unassigned__">Unassigned Rep</option>
              </select>
            </div>

            {/* Custom Tag Filtering Bar */}
            {allTags.length > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-500">
                    Filter by Tags
                  </span>
                  <div className="flex items-center gap-2">
                    {selectedTags.length > 1 && (
                      <button
                        type="button"
                        onClick={onToggleTagMatchMode}
                        className="text-[11px] font-mono font-medium text-blue-600 hover:text-blue-700"
                      >
                        Match: {tagMatchMode}
                      </button>
                    )}
                    {selectedTags.length > 0 && (
                      <button
                        type="button"
                        onClick={onClearTagFilters}
                        className="text-[11px] text-slate-500 hover:text-slate-800 underline"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {allTags.map((tag) => {
                    const active = selectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => onToggleTagFilter(tag)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Locations List */}
            <div className="pt-1 border-t border-slate-200 divide-y divide-slate-100">
              {filteredLocations.length === 0 ? (
                <div className="py-10 text-center">
                  <MapPin className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-medium text-slate-700">No matching locations</p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {isAdmin
                      ? 'Add manually, click Drop Pin on the map, or import an Excel sheet.'
                      : 'No assigned customer shops match your current filters.'}
                  </p>
                </div>
              ) : (
                filteredLocations.map((loc) => {
                  const grp = groupById[loc.groupId];
                  const isSelected = loc.id === selectedLocationId;
                  const isInactive = loc.status === 'inactive';
                  const swatchColor = isInactive ? INACTIVE_CUSTOMER_COLOR : loc.color;
                  return (
                    <div
                      key={loc.id}
                      className={`py-2.5 px-2 rounded-lg transition-colors ${
                        isSelected
                          ? 'bg-blue-50/70'
                          : isInactive
                          ? 'bg-slate-50/70 hover:bg-slate-100/70'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={() => onSelectLocation(loc)}
                          className={`mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 shadow-xs ${
                            isInactive ? 'opacity-80 border border-dashed border-white/80' : ''
                          }`}
                          style={{ backgroundColor: swatchColor }}
                          title="Focus on map"
                        >
                          <MapGlyphIcon icon={loc.icon} size={14} />
                        </button>
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => onSelectLocation(loc)}
                            className="text-left w-full"
                          >
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`text-xs font-semibold truncate ${
                                  isInactive ? 'text-slate-500 line-through' : 'text-slate-900'
                                }`}
                              >
                                {loc.name}
                              </span>
                              {isInactive && (
                                <span className="px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide rounded bg-slate-200 text-slate-600 shrink-0">
                                  Inactive
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 text-[11px] text-slate-600 mt-0.5 truncate">
                              <UserIcon className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="font-medium truncate">
                                {loc.branch && loc.repName
                                  ? `${loc.branch} - ${loc.repName}`
                                  : loc.branch || loc.repName || 'Unassigned'}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5 truncate">
                              {loc.address
                                ? loc.address
                                : `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`}
                            </div>
                          </button>
                          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                            <span>{grp?.name || 'Ungrouped'}</span>
                            {loc.tags.length > 0 && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>{loc.tags.join(' · ')}</span>
                              </>
                            )}
                          </div>
                        </div>
                        {isAdmin && (
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onToggleLocationStatus(loc.id)}
                              className={`p-1 rounded transition-colors ${
                                isInactive
                                  ? 'text-slate-400 hover:text-emerald-600'
                                  : 'text-emerald-600 hover:text-slate-600'
                              }`}
                              title={isInactive ? 'Activate customer' : 'Mark customer inactive'}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onAppendLocationToRoute(loc.id)}
                              className="p-1 text-slate-400 hover:text-blue-600 rounded"
                              title="Add stop to active route"
                            >
                              <RouteIcon className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditLocation(loc)}
                              className="p-1 text-slate-400 hover:text-slate-700 rounded"
                              title="Edit customer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteLocation(loc.id)}
                              className="p-1 text-slate-400 hover:text-red-600 rounded"
                              title="Delete customer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ROUTES TAB */}
        {activeTab === 'routes' && (
          <div className="p-3.5 space-y-4">
            {/* Active Auto-Route Banner & New Route Trigger */}
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs text-slate-600">
                <span className="font-semibold text-slate-900 tabular-nums">{routes.length}</span>{' '}
                Routes
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowNewRouteForm((v) => !v)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Route
                </button>
              )}
            </div>

            {isAdmin && showNewRouteForm && (
              <form
                onSubmit={handleCreateRouteSubmit}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5"
              >
                <input
                  type="text"
                  value={newRouteName}
                  onChange={(e) => setNewRouteName(e.target.value)}
                  placeholder="Route name (e.g. West Delivery Run)"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                  required
                />
                <div className="flex items-center gap-2">
                  <select
                    value={newRouteGroupId || groups[0]?.id || ''}
                    onChange={(e) => setNewRouteGroupId(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="color"
                    value={newRouteColor}
                    onChange={(e) => setNewRouteColor(e.target.value)}
                    className="w-8 h-7 rounded border border-slate-200 cursor-pointer p-0"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewRouteForm(false)}
                    className="px-2.5 py-1 text-xs text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                  >
                    Create
                  </button>
                </div>
              </form>
            )}

            {/* Overlap Detection Summary */}
            <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/70 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Overlapping Route Areas</span>
                </div>
                <span className="text-xs font-mono font-semibold text-amber-900 tabular-nums">
                  {overlapSegments.length} · {formatDistance(totalOverlapMeters)}
                </span>
              </div>
              {overlapSegments.length === 0 ? (
                <p className="text-[11px] text-amber-900/80">
                  No overlapping corridors currently detected across visible routes.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar">
                  {overlapSegments.map((seg, idx) => (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => onFocusOverlap(seg)}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg bg-white/90 border border-amber-200 hover:border-amber-400 transition-colors flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-slate-900 truncate">
                          #{idx + 1} · {seg.routeNames.join(' + ')}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-amber-900 shrink-0 tabular-nums">
                        {formatDistance(seg.lengthMeters)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Routes List */}
            <div className="space-y-2.5">
              {routes.map((rt) => {
                const isActive = rt.id === activeRouteId;
                const isExpanded = expandedRouteId === rt.id;
                const isSelected = rt.id === selectedRouteId;
                return (
                  <div
                    key={rt.id}
                    className={`border rounded-xl overflow-hidden transition-colors ${
                      isActive || isSelected ? 'border-slate-900 bg-slate-50/50' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {isAdmin ? (
                            <input
                              type="color"
                              value={rt.color}
                              onChange={(e) => onUpdateRoute(rt.id, { color: e.target.value })}
                              title="Change route color"
                              className="w-6 h-6 rounded border border-slate-200 cursor-pointer p-0 shrink-0"
                            />
                          ) : (
                            <span
                              className="w-4 h-4 rounded-full border border-slate-200 shrink-0"
                              style={{ backgroundColor: rt.color }}
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              onSelectRoute(rt.id);
                              setExpandedRouteId(isExpanded ? null : rt.id);
                            }}
                            className="text-left min-w-0"
                          >
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {rt.name}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                              {rt.waypointIds.length} stops · {formatDistance(rt.distanceMeters)} ·{' '}
                              {formatDuration(rt.durationSeconds)}
                            </div>
                          </button>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onUpdateRoute(rt.id, { visible: !rt.visible })}
                            className="p-1 text-slate-500 hover:text-slate-900 rounded"
                            title={rt.visible ? 'Hide route' : 'Show route'}
                          >
                            {rt.visible ? (
                              <Eye className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => onRecalculateRoute(rt.id)}
                                className="p-1 text-slate-500 hover:text-blue-600 rounded"
                                title="Recalculate road route"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteRoute(rt.id)}
                                className="p-1 text-slate-400 hover:text-red-600 rounded"
                                title="Delete route"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Quick Action Row */}
                      <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-100">
                        {isAdmin ? (
                          <button
                            type="button"
                            onClick={() => onSelectActiveRoute(isActive ? null : rt.id)}
                            className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                              isActive
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {isActive ? 'Auto-Route Target Active' : 'Set as Auto-Route Target'}
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-500">
                            {groupById[rt.groupId]?.name || 'Route'}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedRouteId(isExpanded ? null : rt.id)}
                          className="text-[11px] font-medium text-slate-600 hover:text-slate-900"
                        >
                          {isExpanded ? 'Hide Details' : isAdmin ? 'Style & Stops' : 'View Stops'}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="px-3 pb-3 pt-2 border-t border-slate-200 bg-white space-y-3">
                        {isAdmin && (
                          <>
                            {/* Quick Color Swatches */}
                            <div>
                              <div className="text-[11px] font-medium text-slate-600 mb-1">
                                Route Color
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {MAP_COLOR_PALETTE.map((c) => (
                                  <button
                                    key={c}
                                    type="button"
                                    onClick={() => onUpdateRoute(rt.id, { color: c })}
                                    className={`w-5 h-5 rounded-full border ${
                                      rt.color.toLowerCase() === c.toLowerCase()
                                        ? 'ring-2 ring-slate-900 ring-offset-1 border-white'
                                        : 'border-slate-200'
                                    }`}
                                    style={{ backgroundColor: c }}
                                    aria-label={`Set route color ${c}`}
                                  />
                                ))}
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                  Travel Mode
                                </label>
                                <select
                                  value={rt.travelMode}
                                  onChange={(e) =>
                                    onUpdateRoute(
                                      rt.id,
                                      { travelMode: e.target.value as TravelModeOption },
                                      true
                                    )
                                  }
                                  className="w-full px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white"
                                >
                                  <option value="DRIVING">Driving</option>
                                  <option value="WALKING">Walking</option>
                                  <option value="BICYCLING">Bicycling</option>
                                  <option value="TWO_WHEELER">Two-Wheeler</option>
                                  <option value="DIRECT">Direct Line</option>
                                </select>
                              </div>

                              <div>
                                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                  Group
                                </label>
                                <select
                                  value={rt.groupId}
                                  onChange={(e) => onUpdateRoute(rt.id, { groupId: e.target.value })}
                                  className="w-full px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white"
                                >
                                  {groups.map((g) => (
                                    <option key={g.id} value={g.id}>
                                      {g.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-3">
                              <label className="flex items-center gap-2 text-xs text-slate-700">
                                <span>Width</span>
                                <input
                                  type="range"
                                  min={2}
                                  max={12}
                                  value={rt.strokeWeight}
                                  onChange={(e) =>
                                    onUpdateRoute(rt.id, { strokeWeight: Number(e.target.value) })
                                  }
                                  className="w-20"
                                />
                                <span className="font-mono text-[11px] tabular-nums">
                                  {rt.strokeWeight}px
                                </span>
                              </label>

                              <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={rt.dashed}
                                  onChange={(e) => onUpdateRoute(rt.id, { dashed: e.target.checked })}
                                  className="rounded border-slate-300"
                                />
                                Dashed
                              </label>
                            </div>
                          </>
                        )}

                        {/* Ordered Waypoints */}
                        <div>
                          <div className="text-[11px] font-medium text-slate-600 mb-1.5">
                            Stop Sequence ({rt.waypointIds.length})
                          </div>
                          {rt.waypointIds.length === 0 ? (
                            <p className="text-[11px] text-slate-400">
                              {isAdmin
                                ? 'Click any marker or add a location while this route is active.'
                                : 'No assigned stops on this route.'}
                            </p>
                          ) : (
                            <div className="space-y-1 max-h-44 overflow-y-auto custom-scrollbar">
                              {rt.waypointIds.map((wpId, idx) => {
                                const loc = locById[wpId];
                                return (
                                  <div
                                    key={`${wpId}_${idx}`}
                                    className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-50 border border-slate-100 text-xs"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="font-mono text-[10px] font-semibold text-slate-500 tabular-nums">
                                        {idx + 1}.
                                      </span>
                                      <span className="truncate text-slate-800">
                                        {loc ? loc.name : 'Assigned stop'}
                                      </span>
                                    </div>
                                    {isAdmin && (
                                      <div className="flex items-center gap-0.5 shrink-0">
                                        <button
                                          type="button"
                                          disabled={idx === 0}
                                          onClick={() => onReorderRouteWaypoint(rt.id, idx, -1)}
                                          className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                                          aria-label="Move stop up"
                                        >
                                          <ArrowUp className="w-3 h-3" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={idx === rt.waypointIds.length - 1}
                                          onClick={() => onReorderRouteWaypoint(rt.id, idx, 1)}
                                          className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                                          aria-label="Move stop down"
                                        >
                                          <ArrowDown className="w-3 h-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onRemoveRouteWaypoint(rt.id, idx)}
                                          className="p-0.5 text-slate-400 hover:text-red-600"
                                          aria-label="Remove stop"
                                        >
                                          <X className="w-3 h-3" />
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* GROUPS TAB */}
        {activeTab === 'groups' && (
          <div className="p-3.5 space-y-4">
            {isAdmin && (
              <form
                onSubmit={handleCreateGroupSubmit}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5"
              >
                <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <FolderPlus className="w-3.5 h-3.5" />
                  Create Location & Route Group
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="Group name (e.g. South Zone)"
                    className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    required
                  />
                  <input
                    type="color"
                    value={newGroupColor}
                    onChange={(e) => setNewGroupColor(e.target.value)}
                    className="w-8 h-7 rounded border border-slate-200 cursor-pointer p-0"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800"
                >
                  Add Group
                </button>
              </form>
            )}

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white overflow-hidden">
              {groups.map((grp) => {
                const locCount = locations.filter((l) => l.groupId === grp.id).length;
                const routeCount = routes.filter((r) => r.groupId === grp.id).length;
                return (
                  <div key={grp.id} className="p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {isAdmin ? (
                          <input
                            type="color"
                            value={grp.color}
                            onChange={(e) => onUpdateGroup(grp.id, { color: e.target.value })}
                            className="w-5 h-5 rounded border border-slate-200 cursor-pointer p-0 shrink-0"
                            title="Group color"
                          />
                        ) : (
                          <span
                            className="w-4 h-4 rounded border border-slate-200 shrink-0"
                            style={{ backgroundColor: grp.color }}
                          />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {grp.name}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {locCount} locations · {routeCount} routes
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onFitGroupBounds(grp.id)}
                          className="p-1 text-slate-500 hover:text-blue-600 rounded"
                          title="Focus group on map"
                        >
                          <Layers className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateGroup(grp.id, { visible: !grp.visible })}
                          className="p-1 text-slate-500 hover:text-slate-900 rounded"
                          title={grp.visible ? 'Hide group' : 'Show group'}
                        >
                          {grp.visible ? (
                            <Eye className="w-3.5 h-3.5" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {isAdmin && groups.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteGroup(grp.id)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded"
                            title="Delete group"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TEAM MANAGEMENT TAB (ADMIN ONLY) */}
        {activeTab === 'team' && isAdmin && user && (
          <div className="p-3.5">
            <TeamManagementPanel
              currentUser={user}
              availableReps={allReps}
              onToast={onToast}
            />
          </div>
        )}

        {/* SYNC & OFFLINE TAB */}
        {activeTab === 'sync' && (
          <div className="p-3.5 space-y-4">
            {/* Connectivity & Server Sync */}
            <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {isOnline ? (
                    <Cloud className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <CloudOff className="w-4 h-4 text-amber-600" />
                  )}
                  <span className="text-xs font-semibold text-slate-900">
                    {isOnline ? 'Online & Local Cache Ready' : 'Offline Mode Active'}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {pendingSyncCount} queued
                </span>
              </div>

              {user ? (
                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <UserCheck className="w-4 h-4 text-blue-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 truncate">
                          {user.displayName || user.username}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          @{user.username} ·{' '}
                          {user.role === 'admin'
                            ? 'Admin'
                            : `Rep: ${user.repName || user.displayName}`}
                          {lastSyncedAt
                            ? ` · Synced ${new Date(lastSyncedAt).toLocaleTimeString()}`
                            : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="p-1.5 text-slate-500 hover:text-red-600 rounded-lg border border-slate-200"
                      title="Sign out"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!isOnline || syncState === 'syncing'}
                    onClick={onManualSync}
                    className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${syncState === 'syncing' ? 'animate-spin' : ''}`}
                    />
                    {syncState === 'syncing'
                      ? 'Syncing Workspace...'
                      : user.role === 'admin'
                      ? 'Sync Now'
                      : 'Refresh Assigned Territory'}
                  </button>
                </div>
              ) : (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Changes save automatically to your browser&apos;s IndexedDB offline store. Sign
                    in with your username and password to sync across devices.
                  </p>
                  <button
                    type="button"
                    onClick={onReturnToLogin}
                    className="w-full py-2 px-3 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800"
                  >
                    Sign In to Sync
                  </button>
                </div>
              )}
            </div>

            {/* Offline Vector Map & Cached Areas */}
            <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">
                  Offline Map Support
                </span>
                <button
                  type="button"
                  onClick={onToggleOfflinePreview}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md border ${
                    isOfflinePreview
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {isOfflinePreview ? 'Using Offline Canvas' : 'Preview Offline Canvas'}
                </button>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Click <strong>Cache Area</strong> on the map to store viewport bounds for offline
                reference. All routes, pins, and overlap highlights remain editable offline.
              </p>

              {snapshots.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <div className="text-[11px] font-medium text-slate-500">
                    Cached Area Snapshots ({snapshots.length})
                  </div>
                  {snapshots.map((snap) => (
                    <div
                      key={snap.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200"
                    >
                      <button
                        type="button"
                        onClick={() => onFocusSnapshot(snap)}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="text-xs font-medium text-slate-900 truncate">
                          {snap.name}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                          {snap.locationCount} pins · {snap.routeCount} routes ·{' '}
                          {new Date(snap.savedAt).toLocaleDateString()}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSnapshot(snap.id)}
                        className="p-1 text-slate-400 hover:text-red-600"
                        aria-label="Delete snapshot"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <PWAInstallButton />
            </div>

            {/* Export Tools */}
            <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2">
              <div className="text-xs font-semibold text-slate-900">Export Workspace</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onExportExcel}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={onExportGeoJSON}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  GeoJSON
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
