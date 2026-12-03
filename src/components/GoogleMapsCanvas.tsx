import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  useMap,
  useMapsLibrary,
  useAdvancedMarkerRef,
  MapMouseEvent,
} from '@vis.gl/react-google-maps';
import {
  Building2,
  ChevronDown,
  Compass,
  Crosshair,
  Layers,
  MapPin,
  MapPinPlus,
  MoreHorizontal,
  Pencil,
  Power,
  Route as RouteIcon,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  LatLngPoint,
  MapBaseLayer,
  MapIconSize,
  MapLocation,
  MapRoute,
  OverlapSegment,
} from '../types/map';
import {
  ICON_SIZE_OPTIONS,
  ICON_SIZE_SCALE,
  INACTIVE_CUSTOMER_COLOR,
  MarkerPinBadge,
  normalizeIconSize,
} from '../constants/icons';
import { decodePath, formatDistance, formatDuration } from '../utils/polyline';

interface GoogleMapsCanvasProps {
  locations: MapLocation[];
  routes: MapRoute[];
  overlapSegments: OverlapSegment[];
  activeRouteId: string | null;
  selectedLocationId: string | null;
  selectedRouteId: string | null;
  isDropPinMode: boolean;
  baseLayer: MapBaseLayer;
  focusTarget: { lat: number; lng: number; zoom?: number; ts: number } | null;
  fitBoundsTrigger: number;
  showLabels: boolean;
  onToggleDropPinMode: () => void;
  onChangeBaseLayer: (layer: MapBaseLayer) => void;
  onSelectLocation: (id: string | null) => void;
  onSelectRoute: (id: string | null) => void;
  onMapClickAddLocation: (lat: number, lng: number) => void;
  onMoveLocation: (id: string, lat: number, lng: number) => void;
  onEditLocation: (loc: MapLocation) => void;
  onToggleLocationStatus: (id: string) => void;
  onChangeLocationIconSize: (id: string, iconSize: MapIconSize) => void;
  onAddressResolved: (id: string, address: string) => void;
  onDeleteLocation: (id: string) => void;
  onAppendLocationToActiveRoute: (locId: string) => void;
  onAddPlaceFromSearch: (name: string, lat: number, lng: number, address: string) => void;
  onSaveOfflineSnapshot: (bounds: { north: number; south: number; east: number; west: number }, center: LatLngPoint, zoom: number) => void;
  onRouteComputed: (
    routeId: string,
    encodedPath: string,
    distanceMeters: number,
    durationSeconds: number
  ) => void;
  routeComputeRequest: { routeId: string; ts: number } | null;
  readOnly?: boolean;
}

interface DraggableMarkerItemProps {
  location: MapLocation;
  selected: boolean;
  sequenceNumber: number | null;
  showLabel: boolean;
  draggable: boolean;
  onClickMarker: (loc: MapLocation, marker: google.maps.marker.AdvancedMarkerElement) => void;
  onDragEndMarker: (locId: string, lat: number, lng: number) => void;
}

const DraggableMarkerItem: React.FC<DraggableMarkerItemProps> = ({
  location,
  selected,
  sequenceNumber,
  showLabel,
  draggable,
  onClickMarker,
  onDragEndMarker,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <AdvancedMarker
      ref={markerRef}
      position={{ lat: location.lat, lng: location.lng }}
      draggable={draggable}
      title={location.name}
      zIndex={selected ? 1000 : 100}
      onClick={() => {
        if (marker) {
          onClickMarker(location, marker);
        }
      }}
      onDragEnd={(e) => {
        if (!draggable) return;
        const latLng = e.latLng;
        if (latLng) {
          onDragEndMarker(location.id, latLng.lat(), latLng.lng());
        }
      }}
    >
      <MarkerPinBadge
        icon={location.icon}
        iconSize={location.iconSize}
        color={location.color}
        inactive={location.status === 'inactive'}
        selected={selected}
        sequenceNumber={sequenceNumber}
        label={location.name}
        showLabel={showLabel || selected}
      />
    </AdvancedMarker>
  );
};

interface PlacePredictionItem {
  placeId: string;
  mainText: string;
  secondaryText: string;
  toPlace: () => google.maps.places.Place;
}

const PlacesSearchOverlay: React.FC<{
  readOnly?: boolean;
  onSelectPlace: (name: string, lat: number, lng: number, address: string) => void;
}> = ({ readOnly = false, onSelectPlace }) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const [queryText, setQueryText] = useState('');
  const [predictions, setPredictions] = useState<PlacePredictionItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(false);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  useEffect(() => {
    if (!placesLib || !queryText.trim()) {
      setPredictions([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsSearching(true);
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const bounds = map?.getBounds();
        const request: google.maps.places.AutocompleteRequest = {
          input: queryText.trim(),
          sessionToken: sessionTokenRef.current,
          ...(bounds ? { locationBias: bounds.toJSON() } : {}),
        };
        const { suggestions } = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions(request);
        const mapped: PlacePredictionItem[] = suggestions
          .filter((s) => s.placePrediction)
          .map((s) => {
            const pred = s.placePrediction!;
            return {
              placeId: pred.placeId,
              mainText: pred.mainText?.text || pred.text.text,
              secondaryText: pred.secondaryText?.text || '',
              toPlace: () => pred.toPlace(),
            };
          });
        setPredictions(mapped);
        setOpenDropdown(true);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429') || msg.includes('OVER_QUERY_LIMIT')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setPredictions([]);
      } finally {
        setIsSearching(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [placesLib, map, queryText]);

  const handleChoosePrediction = async (item: PlacePredictionItem, addAsLocation: boolean) => {
    try {
      const place = item.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
      });
      sessionTokenRef.current = null;
      setOpenDropdown(false);
      setQueryText('');
      if (place.location) {
        const lat = place.location.lat();
        const lng = place.location.lng();
        if (map) {
          if (place.viewport) {
            map.fitBounds(place.viewport);
          } else {
            map.panTo({ lat, lng });
            map.setZoom(15);
          }
        }
        if (addAsLocation) {
          onSelectPlace(
            place.displayName || item.mainText,
            lat,
            lng,
            place.formattedAddress || item.secondaryText
          );
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429') || msg.includes('OVER_QUERY_LIMIT')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    }
  };

  return (
    <div className="relative w-72 sm:w-80">
      <div className="flex items-center bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg shadow-md px-3 py-1.5 gap-2">
        <Search className="w-4 h-4 text-slate-400 shrink-0" />
        <input
          type="text"
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          onFocus={() => predictions.length > 0 && setOpenDropdown(true)}
          placeholder="Search Google Places to jump or pin..."
          className="w-full text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
        />
        {queryText && (
          <button
            type="button"
            onClick={() => {
              setQueryText('');
              setPredictions([]);
              setOpenDropdown(false);
            }}
            className="text-slate-400 hover:text-slate-600"
            aria-label="Clear place search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {openDropdown && (predictions.length > 0 || isSearching) && (
        <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden z-30 max-h-64 overflow-y-auto custom-scrollbar">
          {isSearching && predictions.length === 0 && (
            <div className="px-3 py-2.5 text-xs text-slate-500">Searching places...</div>
          )}
          {predictions.map((pred) => (
            <div
              key={pred.placeId}
              className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-100 last:border-b-0 hover:bg-slate-50"
            >
              <button
                type="button"
                onClick={() => void handleChoosePrediction(pred, false)}
                className="text-left min-w-0 flex-1"
              >
                <div className="text-xs font-medium text-slate-900 truncate">{pred.mainText}</div>
                {pred.secondaryText && (
                  <div className="text-[11px] text-slate-500 truncate">{pred.secondaryText}</div>
                )}
              </button>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => void handleChoosePrediction(pred, true)}
                  className="shrink-0 px-2 py-1 text-[11px] font-medium rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
                >
                  + Pin
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const MapInnerController: React.FC<GoogleMapsCanvasProps> = (props) => {
  const {
    locations,
    routes,
    overlapSegments,
    activeRouteId,
    selectedLocationId,
    selectedRouteId,
    isDropPinMode,
    baseLayer,
    focusTarget,
    fitBoundsTrigger,
    showLabels,
    onToggleDropPinMode,
    onChangeBaseLayer,
    onSelectLocation,
    onSelectRoute,
    onMoveLocation,
    onEditLocation,
    onToggleLocationStatus,
    onChangeLocationIconSize,
    onAddressResolved,
    onDeleteLocation,
    onAppendLocationToActiveRoute,
    onAddPlaceFromSearch,
    onSaveOfflineSnapshot,
    onRouteComputed,
    routeComputeRequest,
    readOnly = false,
  } = props;

  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const coreLib = useMapsLibrary('core');
  const geocodingLib = useMapsLibrary('geocoding');

  const routePolylinesRef = useRef<google.maps.Polyline[]>([]);
  const overlapPolylinesRef = useRef<google.maps.Polyline[]>([]);
  const addressCacheRef = useRef<Record<string, string>>({});

  const [anchoredMarker, setAnchoredMarker] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const [cursorCoords, setCursorCoords] = useState<LatLngPoint | null>(null);
  const [showLayerMenu, setShowLayerMenu] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [resolvedPopupAddress, setResolvedPopupAddress] = useState<string | null>(null);

  useEffect(() => {
    setMoreMenuOpen(false);
  }, [selectedLocationId]);

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === selectedLocationId) || null,
    [locations, selectedLocationId]
  );

  const hasInactiveShops = useMemo(
    () => locations.some((l) => l.status === 'inactive'),
    [locations]
  );

  // Reverse-geocode selected customer coordinates to display actual Google Maps address
  useEffect(() => {
    if (!selectedLocation) {
      setResolvedPopupAddress(null);
      setResolvingAddress(false);
      return;
    }

    const coordKey = `${selectedLocation.lat.toFixed(5)},${selectedLocation.lng.toFixed(5)}`;
    const cached = addressCacheRef.current[coordKey];
    if (cached) {
      setResolvedPopupAddress(cached);
      setResolvingAddress(false);
      if (selectedLocation.address !== cached) {
        onAddressResolved(selectedLocation.id, cached);
      }
      return;
    }

    if (selectedLocation.address && selectedLocation.address.trim().length > 0) {
      addressCacheRef.current[coordKey] = selectedLocation.address;
      setResolvedPopupAddress(selectedLocation.address);
      setResolvingAddress(false);
      return;
    }

    if (!geocodingLib) return;

    let cancelled = false;
    setResolvingAddress(true);
    setResolvedPopupAddress(null);

    const geocoder = new geocodingLib.Geocoder();
    void geocoder
      .geocode({ location: { lat: selectedLocation.lat, lng: selectedLocation.lng } })
      .then(({ results }) => {
        if (cancelled) return;
        const formatted = results?.[0]?.formatted_address || '';
        if (formatted) {
          addressCacheRef.current[coordKey] = formatted;
          setResolvedPopupAddress(formatted);
          onAddressResolved(selectedLocation.id, formatted);
        } else {
          setResolvedPopupAddress('Exact street address unavailable for these coordinates');
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('429') ||
          msg.includes('OVER_QUERY_LIMIT')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setResolvedPopupAddress('Address lookup unavailable');
      })
      .finally(() => {
        if (!cancelled) setResolvingAddress(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedLocation, geocodingLib, onAddressResolved]);

  // Determine waypoint sequence numbers for the active route
  const activeRouteSequence: Record<string, number> = useMemo(() => {
    const mapSeq: Record<string, number> = {};
    const active = routes.find((r) => r.id === activeRouteId);
    if (!active) return mapSeq;
    active.waypointIds.forEach((id, idx) => {
      mapSeq[id] = idx + 1;
    });
    return mapSeq;
  }, [routes, activeRouteId]);

  // Sync base mapTypeId
  useEffect(() => {
    if (!map) return;
    map.setMapTypeId(baseLayer);
  }, [map, baseLayer]);

  // Cursor coordinate tracking
  useEffect(() => {
    if (!map) return;
    const listener = map.addListener('mousemove', (e: google.maps.MapMouseEvent) => {
      if (e.latLng) {
        setCursorCoords({ lat: e.latLng.lat(), lng: e.latLng.lng() });
      }
    });
    return () => {
      google.maps.event.removeListener(listener);
    };
  }, [map]);

  // Focus camera on demand
  useEffect(() => {
    if (!map || !focusTarget) return;
    map.panTo({ lat: focusTarget.lat, lng: focusTarget.lng });
    if (focusTarget.zoom) {
      map.setZoom(focusTarget.zoom);
    }
  }, [map, focusTarget]);

  // Fit bounds to all visible locations & routes
  useEffect(() => {
    if (!map || !coreLib || fitBoundsTrigger === 0) return;
    const bounds = new coreLib.LatLngBounds();
    let hasAny = false;
    locations.forEach((loc) => {
      bounds.extend({ lat: loc.lat, lng: loc.lng });
      hasAny = true;
    });
    routes.forEach((rt) => {
      decodePath(rt.encodedPath).forEach((pt) => {
        bounds.extend(pt);
        hasAny = true;
      });
    });
    if (hasAny) {
      map.fitBounds(bounds, { top: 64, right: 48, bottom: 64, left: 48 });
    }
  }, [map, coreLib, fitBoundsTrigger, locations, routes]);

  // Render visible Route Polylines
  useEffect(() => {
    if (!map) return;

    routePolylinesRef.current.forEach((p) => p.setMap(null));
    routePolylinesRef.current = [];

    const created: google.maps.Polyline[] = [];

    routes.forEach((route) => {
      if (!route.visible) return;
      const decoded = decodePath(route.encodedPath);
      if (decoded.length < 2) return;

      const isSelected = route.id === selectedRouteId || route.id === activeRouteId;
      const dashedSymbol = {
        path: 'M 0,-1 0,1',
        strokeOpacity: 1,
        scale: Math.max(2.5, route.strokeWeight * 0.65),
      };

      const poly = new google.maps.Polyline({
        path: decoded,
        geodesic: true,
        strokeColor: route.color,
        strokeOpacity: route.dashed ? 0 : isSelected ? 0.95 : 0.78,
        strokeWeight: isSelected ? route.strokeWeight + 2 : route.strokeWeight,
        icons: route.dashed
          ? [{ icon: dashedSymbol, offset: '0', repeat: '14px' }]
          : undefined,
        zIndex: isSelected ? 220 : 120,
        clickable: true,
        map,
      });

      poly.addListener('click', () => {
        onSelectRoute(route.id);
      });

      created.push(poly);
    });

    routePolylinesRef.current = created;

    return () => {
      created.forEach((p) => p.setMap(null));
    };
  }, [map, routes, selectedRouteId, activeRouteId, onSelectRoute]);

  // Render Overlap Highlights on top of routes
  useEffect(() => {
    if (!map) return;

    overlapPolylinesRef.current.forEach((p) => p.setMap(null));
    overlapPolylinesRef.current = [];

    const created: google.maps.Polyline[] = [];

    overlapSegments.forEach((seg) => {
      if (seg.path.length < 2) return;

      // Outer glowing amber halo
      const halo = new google.maps.Polyline({
        path: seg.path,
        geodesic: true,
        strokeColor: '#F59E0B',
        strokeOpacity: 0.45,
        strokeWeight: 14,
        zIndex: 510,
        clickable: true,
        map,
      });

      // High-visibility dashed core
      const core = new google.maps.Polyline({
        path: seg.path,
        geodesic: true,
        strokeColor: '#DC2626',
        strokeOpacity: 0,
        strokeWeight: 4,
        icons: [
          {
            icon: {
              path: 'M 0,-1 0,1',
              strokeOpacity: 1,
              strokeColor: '#DC2626',
              scale: 3.5,
            },
            offset: '0',
            repeat: '12px',
          },
        ],
        zIndex: 520,
        clickable: true,
        map,
      });

      created.push(halo, core);
    });

    overlapPolylinesRef.current = created;

    return () => {
      created.forEach((p) => p.setMap(null));
    };
  }, [map, overlapSegments]);

  // Compute Routes via modern Routes JS SDK (`Route.computeRoutes`)
  useEffect(() => {
    if (!routeComputeRequest || !routesLib) return;
    const route = routes.find((r) => r.id === routeComputeRequest.routeId);
    if (!route) return;

    const locById: Record<string, MapLocation> = {};
    locations.forEach((l) => {
      locById[l.id] = l;
    });

    const pts = route.waypointIds
      .map((id) => locById[id])
      .filter((l): l is MapLocation => Boolean(l))
      .map((l) => ({ lat: l.lat, lng: l.lng }));

    if (pts.length < 2) {
      onRouteComputed(route.id, '', 0, 0);
      return;
    }

    if (route.travelMode === 'DIRECT') {
      // Handled directly by parent geodesic path builder
      return;
    }

    let cancelled = false;

    const runCompute = async () => {
      try {
        // Chunk waypoints in groups of 25 intermediates (max 27 pts per request)
        const allPathPoints: LatLngPoint[] = [];
        let totalDist = 0;
        let totalDurationSec = 0;

        for (let start = 0; start < pts.length - 1; start += 26) {
          const chunk = pts.slice(start, Math.min(pts.length, start + 27));
          if (chunk.length < 2) break;

          const origin = chunk[0];
          const destination = chunk[chunk.length - 1];
          const intermediates = chunk.slice(1, -1).map((p) => ({
            location: { lat: p.lat, lng: p.lng },
          }));

          const request = {
            origin,
            destination,
            intermediates: intermediates.length > 0 ? intermediates : undefined,
            travelMode: route.travelMode,
            fields: ['path', 'distanceMeters', 'durationMillis'],
          };

          const { routes: computed } = await (routesLib.Route as any).computeRoutes(request);
          if (cancelled) return;

          if (computed && computed.length > 0) {
            const first = computed[0];
            totalDist += Number(first.distanceMeters || 0);
            totalDurationSec += Math.round(Number(first.durationMillis || 0) / 1000);
            const rawPath: any[] = first.path || [];
            rawPath.forEach((p) => {
              const lat = typeof p.lat === 'function' ? p.lat() : p.lat;
              const lng = typeof p.lng === 'function' ? p.lng() : p.lng;
              if (typeof lat === 'number' && typeof lng === 'number') {
                allPathPoints.push({ lat, lng });
              }
            });
          }
        }

        if (!cancelled && allPathPoints.length >= 2) {
          const { encodePath } = await import('../utils/polyline');
          onRouteComputed(route.id, encodePath(allPathPoints), totalDist, totalDurationSec);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('429') ||
          msg.includes('OVER_QUERY_LIMIT')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.warn('Routes API fallback to direct polyline:', msg);
      }
    };

    void runCompute();

    return () => {
      cancelled = true;
    };
  }, [routeComputeRequest, routesLib, routes, locations, onRouteComputed]);

  const handleMarkerClick = useCallback(
    (loc: MapLocation, marker: google.maps.marker.AdvancedMarkerElement) => {
      setAnchoredMarker(marker);
      onSelectLocation(loc.id);
    },
    [onSelectLocation]
  );

  const handleSaveSnapshotClick = () => {
    if (!map) return;
    const b = map.getBounds();
    const c = map.getCenter();
    const z = map.getZoom() || 13;
    if (b && c) {
      const ne = b.getNorthEast();
      const sw = b.getSouthWest();
      onSaveOfflineSnapshot(
        {
          north: ne.lat(),
          east: ne.lng(),
          south: sw.lat(),
          west: sw.lng(),
        },
        { lat: c.lat(), lng: c.lng() },
        z
      );
    }
  };

  return (
    <>
      {locations.map((loc) => (
        <DraggableMarkerItem
          key={loc.id}
          location={loc}
          selected={loc.id === selectedLocationId}
          sequenceNumber={activeRouteSequence[loc.id] ?? null}
          showLabel={showLabels}
          draggable={!readOnly}
          onClickMarker={handleMarkerClick}
          onDragEndMarker={onMoveLocation}
        />
      ))}

      {selectedLocation && anchoredMarker && (
        <InfoWindow
          anchor={anchoredMarker}
          pixelOffset={[
            0,
            -Math.round(38 * (ICON_SIZE_SCALE[normalizeIconSize(selectedLocation.iconSize)] ?? 1)),
          ]}
          onCloseClick={() => {
            setAnchoredMarker(null);
            setMoreMenuOpen(false);
            onSelectLocation(null);
          }}
        >
          <div className="min-w-[265px] max-w-[320px] p-1 text-slate-900">
            <div className="flex items-start justify-between gap-2">
              <div className="font-semibold text-sm text-slate-900 leading-snug">
                {selectedLocation.name}
              </div>
              <span
                className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${
                  selectedLocation.status === 'inactive'
                    ? 'bg-slate-200 text-slate-700'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {selectedLocation.status === 'inactive' ? 'Inactive' : 'Active'}
              </span>
            </div>

            <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-700">
              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="font-medium">Branch:</span>
              <span className={selectedLocation.branch ? 'text-slate-900 font-medium' : 'text-slate-400'}>
                {selectedLocation.branch || 'Unassigned'}
              </span>
            </div>

            <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-700">
              <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="font-medium">Rep:</span>
              <span className={selectedLocation.repName ? 'text-slate-900 font-medium' : 'text-slate-400'}>
                {selectedLocation.repName || 'Unassigned'}
              </span>
            </div>

            <div className="mt-1.5 flex items-start gap-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-md px-2 py-1.5">
              <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
              <div className="min-w-0 leading-snug">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Google Maps Address
                </div>
                {resolvingAddress ? (
                  <div className="text-[11px] text-slate-500 italic">
                    Resolving address from coordinates...
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-800 break-words">
                    {resolvedPopupAddress || selectedLocation.address || 'Address lookup pending'}
                  </div>
                )}
              </div>
            </div>

            <div className="text-[11px] font-mono text-slate-500 mt-1.5 tabular-nums">
              {selectedLocation.lat.toFixed(5)}, {selectedLocation.lng.toFixed(5)}
            </div>

            {selectedLocation.tags.length > 0 && (
              <div className="text-[11px] text-slate-600 mt-1">
                {selectedLocation.tags.join(' · ')}
              </div>
            )}
            {selectedLocation.notes && (
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                {selectedLocation.notes}
              </p>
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
                    className="flex-1 max-w-[170px] px-2 py-1 text-[11px] font-medium rounded border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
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
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <Pencil className="w-3 h-3" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAnchoredMarker(null);
                      setMoreMenuOpen(false);
                      onDeleteLocation(selectedLocation.id);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-200 text-red-600 hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setMoreMenuOpen((v) => !v)}
                    aria-expanded={moreMenuOpen}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border transition-colors ml-auto ${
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
        </InfoWindow>
      )}

      {/* Top-Left Floating Places Search + Drop Pin Mode Control */}
      <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2 pointer-events-auto">
        <PlacesSearchOverlay readOnly={readOnly} onSelectPlace={onAddPlaceFromSearch} />
        {!readOnly && (
          <button
            type="button"
            onClick={onToggleDropPinMode}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg shadow-md border transition-colors whitespace-nowrap shrink-0 ${
              isDropPinMode
                ? 'bg-blue-600 text-white border-blue-700'
                : 'bg-white/95 text-slate-800 border-slate-200 hover:bg-white'
            }`}
          >
            <MapPinPlus className="w-3.5 h-3.5" />
            {isDropPinMode ? 'Click Map to Drop Pin' : 'Drop Pin'}
          </button>
        )}
      </div>

      {/* Top-Right Map Layer & Bounds Controls */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5 pointer-events-auto">
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowLayerMenu((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-white/95 text-slate-800 border border-slate-200 shadow-md hover:bg-white transition-colors whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5" />
            <span className="capitalize">{baseLayer}</span>
          </button>
          {showLayerMenu && (
            <div className="absolute right-0 mt-1.5 w-36 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden z-30">
              {(['roadmap', 'satellite', 'hybrid', 'terrain'] as MapBaseLayer[]).map((layer) => (
                <button
                  key={layer}
                  type="button"
                  onClick={() => {
                    onChangeBaseLayer(layer);
                    setShowLayerMenu(false);
                  }}
                  className={`w-full text-left px-3 py-2 text-xs capitalize transition-colors ${
                    baseLayer === layer
                      ? 'bg-blue-50 text-blue-700 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {layer}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleSaveSnapshotClick}
          title="Save current viewport bounds for offline viewing"
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-white/95 text-slate-800 border border-slate-200 shadow-md hover:bg-white transition-colors whitespace-nowrap"
        >
          <Compass className="w-3.5 h-3.5" />
          Cache Area
        </button>
      </div>

      {/* Bottom-Left Overlap Legend & Live Cursor Coordinates */}
      <div className="absolute bottom-4 left-3 z-20 flex flex-wrap items-center gap-2 pointer-events-none">
        {cursorCoords && (
          <div className="bg-slate-900/90 text-white text-[11px] font-mono px-2.5 py-1 rounded-md shadow-sm tabular-nums">
            {cursorCoords.lat.toFixed(5)}, {cursorCoords.lng.toFixed(5)}
          </div>
        )}
        {hasInactiveShops && (
          <div className="bg-white/95 border border-slate-300 text-slate-700 text-[11px] font-medium px-2.5 py-1 rounded-md shadow-sm flex items-center gap-1.5">
            <span
              className="inline-block w-2.5 h-2.5 rounded-full border border-dashed border-slate-300"
              style={{ backgroundColor: INACTIVE_CUSTOMER_COLOR }}
            />
            <span>Inactive Shops</span>
          </div>
        )}
        {overlapSegments.length > 0 && (
          <div className="bg-amber-50/95 border border-amber-300 text-amber-950 text-[11px] font-medium px-2.5 py-1 rounded-md shadow-sm flex items-center gap-2">
            <span className="inline-block w-3 h-1.5 rounded-sm bg-red-600 border border-amber-400" />
            <span>
              {overlapSegments.length} overlapping corridor{overlapSegments.length > 1 ? 's' : ''} ·{' '}
              {formatDistance(overlapSegments.reduce((s, o) => s + o.lengthMeters, 0))}
            </span>
          </div>
        )}
        {selectedRouteId && (
          (() => {
            const rt = routes.find((r) => r.id === selectedRouteId);
            if (!rt) return null;
            return (
              <div className="bg-white/95 border border-slate-200 text-slate-800 text-[11px] px-2.5 py-1 rounded-md shadow-sm flex items-center gap-2 pointer-events-auto">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: rt.color }}
                />
                <span className="font-medium">{rt.name}</span>
                <span className="text-slate-400">·</span>
                <span className="font-mono tabular-nums">{formatDistance(rt.distanceMeters)}</span>
                <span className="text-slate-400">·</span>
                <span className="font-mono tabular-nums">{formatDuration(rt.durationSeconds)}</span>
              </div>
            );
          })()
        )}
      </div>

      {/* Bottom-Right Quick Fit Bounds Button */}
      <div className="absolute bottom-6 right-14 z-20 pointer-events-auto">
        <button
          type="button"
          onClick={() => {
            if (!map || !coreLib) return;
            const bounds = new coreLib.LatLngBounds();
            let has = false;
            locations.forEach((l) => {
              bounds.extend({ lat: l.lat, lng: l.lng });
              has = true;
            });
            if (has) map.fitBounds(bounds, 56);
          }}
          className="p-2 rounded-lg bg-white/95 border border-slate-200 text-slate-700 shadow-md hover:bg-white transition-colors"
          title="Fit all visible markers"
          aria-label="Fit all visible markers"
        >
          <Crosshair className="w-4 h-4" />
        </button>
      </div>
    </>
  );
};

export const GoogleMapsCanvas: React.FC<GoogleMapsCanvasProps> = (props) => {
  const { isDropPinMode, readOnly = false, onMapClickAddLocation, onSelectLocation } = props;

  const handleMapClick = useCallback(
    (e: MapMouseEvent) => {
      if (!readOnly && isDropPinMode && e.detail.latLng) {
        onMapClickAddLocation(e.detail.latLng.lat, e.detail.latLng.lng);
      } else {
        onSelectLocation(null);
      }
    },
    [readOnly, isDropPinMode, onMapClickAddLocation, onSelectLocation]
  );

  return (
    <div
      className={`relative w-full h-full ${!readOnly && isDropPinMode ? 'cursor-crosshair' : ''}`}
      style={{ minHeight: '400px' }}
    >
      <GoogleMap
        defaultCenter={{ lat: 6.918, lng: 79.868 }}
        defaultZoom={13}
        mapId="DEMO_MAP_ID"
        gestureHandling="greedy"
        disableDefaultUI={false}
        streetViewControl={false}
        mapTypeControl={false}
        fullscreenControl={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        onClick={handleMapClick}
        style={{ width: '100%', height: '100%' }}
      >
        <MapInnerController {...props} />
      </GoogleMap>
    </div>
  );
};
