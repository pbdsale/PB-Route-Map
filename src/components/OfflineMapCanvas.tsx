import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  ChevronDown,
  Crosshair,
  MapPin,
  MapPinPlus,
  Minus,
  MoreHorizontal,
  Pencil,
  Plus,
  Power,
  Route as RouteIcon,
  Trash2,
  User,
  WifiOff,
} from 'lucide-react';
import {
  LatLngPoint,
  MapIconSize,
  MapLocation,
  MapRoute,
  OfflineAreaSnapshot,
  OverlapSegment,
} from '../types/map';
import { ICON_SIZE_OPTIONS, MarkerPinBadge, normalizeIconSize } from '../constants/icons';
import { decodePath, formatDistance } from '../utils/polyline';

interface OfflineMapCanvasProps {
  locations: MapLocation[];
  routes: MapRoute[];
  overlapSegments: OverlapSegment[];
  snapshots: OfflineAreaSnapshot[];
  activeRouteId: string | null;
  selectedLocationId: string | null;
  isDropPinMode: boolean;
  isOnline: boolean;
  focusTarget: { lat: number; lng: number; zoom?: number; ts: number } | null;
  showLabels: boolean;
  onToggleDropPinMode: () => void;
  onSelectLocation: (id: string | null) => void;
  onMapClickAddLocation: (lat: number, lng: number) => void;
  onMoveLocation: (id: string, lat: number, lng: number) => void;
  onEditLocation: (loc: MapLocation) => void;
  onToggleLocationStatus: (id: string) => void;
  onChangeLocationIconSize: (id: string, iconSize: MapIconSize) => void;
  onDeleteLocation: (id: string) => void;
  onAppendLocationToActiveRoute: (locId: string) => void;
  onExitOfflinePreview?: () => void;
  readOnly?: boolean;
}

const TILE_SIZE = 256;

function projectMercator(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const siny = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = scale * (0.5 + lng / 360);
  const y = scale * (0.5 - Math.log((1 + siny) / (1 - siny)) / (4 * Math.PI));
  return { x, y };
}

function unprojectMercator(x: number, y: number, zoom: number): LatLngPoint {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lng = (x / scale - 0.5) * 360;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lng };
}

export const OfflineMapCanvas: React.FC<OfflineMapCanvasProps> = ({
  locations,
  routes,
  overlapSegments,
  snapshots,
  activeRouteId,
  selectedLocationId,
  isDropPinMode,
  isOnline,
  focusTarget,
  showLabels,
  onToggleDropPinMode,
  onSelectLocation,
  onMapClickAddLocation,
  onMoveLocation,
  onEditLocation,
  onToggleLocationStatus,
  onChangeLocationIconSize,
  onDeleteLocation,
  onAppendLocationToActiveRoute,
  onExitOfflinePreview,
  readOnly = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 960, height: 640 });
  const [center, setCenter] = useState<LatLngPoint>({ lat: 6.918, lng: 79.868 });
  const [zoom, setZoom] = useState<number>(13);

  const [panDrag, setPanDrag] = useState<{
    startX: number;
    startY: number;
    startCenter: LatLngPoint;
    moved: boolean;
  } | null>(null);

  const [markerDrag, setMarkerDrag] = useState<{
    locId: string;
    lat: number;
    lng: number;
  } | null>(null);

  const [cursorCoords, setCursorCoords] = useState<LatLngPoint | null>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  useEffect(() => {
    setMoreMenuOpen(false);
  }, [selectedLocationId]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setSize({
          width: Math.max(320, entry.contentRect.width),
          height: Math.max(320, entry.contentRect.height),
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (focusTarget) {
      setCenter({ lat: focusTarget.lat, lng: focusTarget.lng });
      if (focusTarget.zoom) setZoom(focusTarget.zoom);
    }
  }, [focusTarget]);

  const centerWorld = useMemo(
    () => projectMercator(center.lat, center.lng, zoom),
    [center, zoom]
  );

  const latLngToScreen = useCallback(
    (lat: number, lng: number) => {
      const world = projectMercator(lat, lng, zoom);
      return {
        x: size.width / 2 + (world.x - centerWorld.x),
        y: size.height / 2 + (world.y - centerWorld.y),
      };
    },
    [centerWorld, size.height, size.width, zoom]
  );

  const screenToLatLng = useCallback(
    (sx: number, sy: number) => {
      const wx = centerWorld.x + (sx - size.width / 2);
      const wy = centerWorld.y + (sy - size.height / 2);
      return unprojectMercator(wx, wy, zoom);
    },
    [centerWorld, size.height, size.width, zoom]
  );

  const fitAll = useCallback(() => {
    if (locations.length === 0) return;
    const avgLat = locations.reduce((s, l) => s + l.lat, 0) / locations.length;
    const avgLng = locations.reduce((s, l) => s + l.lng, 0) / locations.length;
    setCenter({ lat: avgLat, lng: avgLng });
  }, [locations]);

  const activeRouteSequence: Record<string, number> = useMemo(() => {
    const mapSeq: Record<string, number> = {};
    const active = routes.find((r) => r.id === activeRouteId);
    if (!active) return mapSeq;
    active.waypointIds.forEach((id, idx) => {
      mapSeq[id] = idx + 1;
    });
    return mapSeq;
  }, [routes, activeRouteId]);

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === selectedLocationId) || null,
    [locations, selectedLocationId]
  );

  // Graticule grid lines
  const graticule = useMemo(() => {
    const topLeft = screenToLatLng(0, 0);
    const bottomRight = screenToLatLng(size.width, size.height);
    const spanLat = Math.abs(topLeft.lat - bottomRight.lat);
    const step = spanLat > 2 ? 0.5 : spanLat > 0.4 ? 0.1 : spanLat > 0.08 ? 0.02 : 0.005;

    const lats: number[] = [];
    const startLat = Math.floor(bottomRight.lat / step) * step;
    for (let lat = startLat; lat <= topLeft.lat + step; lat += step) {
      lats.push(Number(lat.toFixed(4)));
    }

    const lngs: number[] = [];
    const startLng = Math.floor(topLeft.lng / step) * step;
    for (let lng = startLng; lng <= bottomRight.lng + step; lng += step) {
      lngs.push(Number(lng.toFixed(4)));
    }

    return { lats, lngs };
  }, [screenToLatLng, size.width, size.height]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-offline-marker]')) return;
    if ((e.target as HTMLElement).closest('[data-offline-ui]')) return;
    setPanDrag({
      startX: e.clientX,
      startY: e.clientY,
      startCenter: center,
      moved: false,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const pt = screenToLatLng(sx, sy);
    setCursorCoords(pt);

    if (markerDrag) {
      setMarkerDrag({ locId: markerDrag.locId, lat: pt.lat, lng: pt.lng });
      return;
    }

    if (panDrag) {
      const dx = e.clientX - panDrag.startX;
      const dy = e.clientY - panDrag.startY;
      const startWorld = projectMercator(panDrag.startCenter.lat, panDrag.startCenter.lng, zoom);
      const nextCenter = unprojectMercator(startWorld.x - dx, startWorld.y - dy, zoom);
      setCenter(nextCenter);
      if (Math.hypot(dx, dy) > 4 && !panDrag.moved) {
        setPanDrag({ ...panDrag, moved: true });
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (markerDrag) {
      onMoveLocation(markerDrag.locId, markerDrag.lat, markerDrag.lng);
      setMarkerDrag(null);
      return;
    }

    if (panDrag) {
      if (!panDrag.moved && !readOnly && isDropPinMode) {
        const rect = containerRef.current?.getBoundingClientRect();
        if (rect) {
          const pt = screenToLatLng(e.clientX - rect.left, e.clientY - rect.top);
          onMapClickAddLocation(pt.lat, pt.lng);
        }
      } else if (!panDrag.moved) {
        onSelectLocation(null);
      }
      setPanDrag(null);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const delta = e.deltaY < 0 ? 0.5 : -0.5;
    setZoom((z) => Math.max(3, Math.min(19, Number((z + delta).toFixed(1)))));
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onWheel={handleWheel}
      className={`relative w-full h-full overflow-hidden select-none bg-[#EEF2F6] ${
        !readOnly && isDropPinMode ? 'cursor-crosshair' : panDrag ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      {/* Vector Grid, Cached Bounds, Routes, and Overlap Layers */}
      <svg width={size.width} height={size.height} className="absolute inset-0 pointer-events-none">
        {/* Coordinate Graticule */}
        {graticule.lats.map((lat) => {
          const p = latLngToScreen(lat, center.lng);
          return (
            <g key={`lat_${lat}`}>
              <line
                x1={0}
                y1={p.y}
                x2={size.width}
                y2={p.y}
                stroke="#CBD5E1"
                strokeWidth={0.75}
                strokeDasharray="3 4"
              />
              <text x={8} y={p.y - 4} fontSize={10} fill="#64748B" fontFamily="JetBrains Mono">
                {lat.toFixed(3)}°
              </text>
            </g>
          );
        })}
        {graticule.lngs.map((lng) => {
          const p = latLngToScreen(center.lat, lng);
          return (
            <g key={`lng_${lng}`}>
              <line
                x1={p.x}
                y1={0}
                x2={p.x}
                y2={size.height}
                stroke="#CBD5E1"
                strokeWidth={0.75}
                strokeDasharray="3 4"
              />
              <text x={p.x + 4} y={14} fontSize={10} fill="#64748B" fontFamily="JetBrains Mono">
                {lng.toFixed(3)}°
              </text>
            </g>
          );
        })}

        {/* Saved Offline Area Snapshots */}
        {snapshots.map((snap) => {
          const nw = latLngToScreen(snap.bounds.north, snap.bounds.west);
          const se = latLngToScreen(snap.bounds.south, snap.bounds.east);
          return (
            <rect
              key={snap.id}
              x={nw.x}
              y={nw.y}
              width={Math.max(4, se.x - nw.x)}
              height={Math.max(4, se.y - nw.y)}
              fill="#3B82F6"
              fillOpacity={0.05}
              stroke="#3B82F6"
              strokeOpacity={0.35}
              strokeWidth={1}
              strokeDasharray="6 4"
            />
          );
        })}

        {/* Route Polylines */}
        {routes
          .filter((r) => r.visible)
          .map((rt) => {
            const pts = decodePath(rt.encodedPath);
            if (pts.length < 2) return null;
            const polyPoints = pts
              .map((p) => {
                const s = latLngToScreen(p.lat, p.lng);
                return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
              })
              .join(' ');
            return (
              <polyline
                key={rt.id}
                points={polyPoints}
                fill="none"
                stroke={rt.color}
                strokeWidth={rt.strokeWeight}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={rt.dashed ? '10 8' : undefined}
                opacity={0.9}
              />
            );
          })}

        {/* Highlighted Overlapping Route Corridors */}
        {overlapSegments.map((seg) => {
          if (seg.path.length < 2) return null;
          const polyPoints = seg.path
            .map((p) => {
              const s = latLngToScreen(p.lat, p.lng);
              return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
            })
            .join(' ');
          return (
            <g key={seg.id}>
              <polyline
                points={polyPoints}
                fill="none"
                stroke="#F59E0B"
                strokeWidth={14}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.42}
              />
              <polyline
                points={polyPoints}
                fill="none"
                stroke="#DC2626"
                strokeWidth={4}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="8 6"
              />
            </g>
          );
        })}
      </svg>

      {/* Draggable Vector Pins */}
      {locations.map((loc) => {
        const activePos =
          markerDrag && markerDrag.locId === loc.id
            ? { lat: markerDrag.lat, lng: markerDrag.lng }
            : { lat: loc.lat, lng: loc.lng };
        const screen = latLngToScreen(activePos.lat, activePos.lng);

        return (
          <div
            key={loc.id}
            data-offline-marker
            onPointerDown={(e) => {
              e.stopPropagation();
              if (!readOnly) {
                setMarkerDrag({ locId: loc.id, lat: loc.lat, lng: loc.lng });
              }
            }}
            onClick={(e) => {
              e.stopPropagation();
              onSelectLocation(loc.id);
            }}
            style={{
              transform: `translate(${screen.x}px, ${screen.y}px) translate(-50%, -100%)`,
            }}
            className="absolute top-0 left-0 z-10"
          >
            <MarkerPinBadge
              icon={loc.icon}
              iconSize={loc.iconSize}
              color={loc.color}
              inactive={loc.status === 'inactive'}
              selected={loc.id === selectedLocationId}
              sequenceNumber={activeRouteSequence[loc.id] ?? null}
              label={loc.name}
              showLabel={showLabels || loc.id === selectedLocationId}
            />
          </div>
        );
      })}

      {/* Floating Selected Marker Card */}
      {selectedLocation && (
        <div
          data-offline-ui
          className="absolute top-16 left-3 z-20 w-80 bg-white border border-slate-200 rounded-xl shadow-lg p-3.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <div className="text-sm font-semibold text-slate-900">{selectedLocation.name}</div>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                    selectedLocation.status === 'inactive'
                      ? 'bg-slate-200 text-slate-700'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {selectedLocation.status === 'inactive' ? 'Inactive' : 'Active'}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-1 text-xs text-slate-700">
                <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="font-medium">Branch:</span>
                <span className={selectedLocation.branch ? 'text-slate-900 font-medium' : 'text-slate-400'}>
                  {selectedLocation.branch || 'Unassigned'}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-1 text-xs text-slate-700">
                <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="font-medium">Rep:</span>
                <span>{selectedLocation.repName || 'Unassigned'}</span>
              </div>
              {selectedLocation.address && (
                <div className="mt-1 flex items-start gap-1 text-[11px] text-slate-700 bg-slate-50 border border-slate-200/80 rounded px-2 py-1">
                  <MapPin className="w-3 h-3 text-blue-600 shrink-0 mt-0.5" />
                  <span>{selectedLocation.address}</span>
                </div>
              )}
              <div className="text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
                {selectedLocation.lat.toFixed(5)}, {selectedLocation.lng.toFixed(5)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectLocation(null)}
              className="text-slate-400 hover:text-slate-600 text-xs shrink-0"
            >
              Close
            </button>
          </div>
          {selectedLocation.tags.length > 0 && (
            <div className="text-[11px] text-slate-600 mt-1.5">
              {selectedLocation.tags.join(' · ')}
            </div>
          )}
          {!readOnly && (
            <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                  Icon Size
                </label>
                <select
                  value={normalizeIconSize(selectedLocation.iconSize)}
                  onChange={(e) =>
                    onChangeLocationIconSize(
                      selectedLocation.id,
                      normalizeIconSize(e.target.value)
                    )
                  }
                  aria-label="Icon Size"
                  className="flex-1 max-w-[175px] px-2 py-1 text-[11px] font-medium rounded border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  {ICON_SIZE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onEditLocation(selectedLocation)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  <Pencil className="w-3 h-3" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onDeleteLocation(selectedLocation.id);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-200 text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="w-3 h-3" />
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => setMoreMenuOpen((v) => !v)}
                  aria-expanded={moreMenuOpen}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border ml-auto ${
                    moreMenuOpen
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                  <span>More</span>
                  <ChevronDown
                    className={`w-3 h-3 transition-transform ${moreMenuOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>

              {moreMenuOpen && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-1 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      onAppendLocationToActiveRoute(selectedLocation.id);
                      setMoreMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 text-[11px] font-medium rounded-md text-slate-800 hover:bg-blue-600 hover:text-white transition-colors text-left"
                  >
                    <RouteIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>Add to Route</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onToggleLocationStatus(selectedLocation.id);
                      setMoreMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 text-[11px] font-medium rounded-md text-slate-800 hover:bg-slate-200/80 transition-colors text-left"
                  >
                    <Power className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {selectedLocation.status === 'inactive' ? 'Activate' : 'Deactivate'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Top Controls */}
      <div data-offline-ui className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium shadow-md">
          <WifiOff className="w-3.5 h-3.5 text-amber-400" />
          <span>{isOnline ? 'Offline Vector Canvas Preview' : 'Offline Vector Map Active'}</span>
        </div>

        {!readOnly && (
          <button
            type="button"
            onClick={onToggleDropPinMode}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg shadow-md border transition-colors ${
              isDropPinMode
                ? 'bg-blue-600 text-white border-blue-700'
                : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <MapPinPlus className="w-3.5 h-3.5" />
            {isDropPinMode ? 'Click Map to Drop Pin' : 'Drop Pin'}
          </button>
        )}

        {isOnline && onExitOfflinePreview && (
          <button
            type="button"
            onClick={onExitOfflinePreview}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-white text-slate-800 border border-slate-200 shadow-md hover:bg-slate-50"
          >
            Switch to Live Google Map
          </button>
        )}
      </div>

      {/* Zoom & Fit Controls */}
      <div
        data-offline-ui
        className="absolute bottom-6 right-4 z-20 flex flex-col gap-1.5 bg-white border border-slate-200 rounded-lg shadow-md p-1"
      >
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(19, z + 1))}
          className="p-1.5 text-slate-700 hover:bg-slate-100 rounded"
          aria-label="Zoom in"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(3, z - 1))}
          className="p-1.5 text-slate-700 hover:bg-slate-100 rounded"
          aria-label="Zoom out"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={fitAll}
          className="p-1.5 text-slate-700 hover:bg-slate-100 rounded border-t border-slate-100"
          title="Center on markers"
          aria-label="Center on markers"
        >
          <Crosshair className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom Status */}
      <div className="absolute bottom-4 left-3 z-20 flex flex-wrap items-center gap-2 pointer-events-none">
        {cursorCoords && (
          <div className="bg-slate-900/90 text-white text-[11px] font-mono px-2.5 py-1 rounded-md tabular-nums">
            {cursorCoords.lat.toFixed(5)}, {cursorCoords.lng.toFixed(5)} · Z{zoom.toFixed(1)}
          </div>
        )}
        {overlapSegments.length > 0 && (
          <div className="bg-amber-50 border border-amber-300 text-amber-950 text-[11px] font-medium px-2.5 py-1 rounded-md flex items-center gap-2">
            <span className="inline-block w-3 h-1.5 rounded-sm bg-red-600" />
            <span>
              {overlapSegments.length} overlap corridor{overlapSegments.length > 1 ? 's' : ''} ·{' '}
              {formatDistance(overlapSegments.reduce((s, o) => s + o.lengthMeters, 0))}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
