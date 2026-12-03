export interface LatLngPoint {
  lat: number;
  lng: number;
}

export type TravelModeOption = 'DRIVING' | 'WALKING' | 'BICYCLING' | 'TWO_WHEELER' | 'DIRECT';

export type CustomerStatus = 'active' | 'inactive';

export type MapIconSize =
  | 'tiny'
  | 'very_small'
  | 'small'
  | 'regular'
  | 'large'
  | 'extra_large';

export type MapIconKey =
  | 'store'
  | 'customer'
  | 'vip_customer'
  | 'customers_group'
  | 'supermarket'
  | 'grocery'
  | 'boutique'
  | 'wholesale'
  | 'cash_cod'
  | 'pos_outlet'
  | 'kiosk'
  | 'pharmacy'
  | 'electronics'
  | 'bakery'
  | 'cake'
  | 'bread_bakery'
  | 'cupcake'
  | 'donut_pastry'
  | 'ice_cream'
  | 'order_bag'
  | 'outlet_branch'
  | 'depot'
  | 'delivery'
  | 'truck'
  | 'flag'
  | 'pin'
  | 'star'
  | 'fuel'
  | 'food'
  | 'medical'
  | 'office'
  | 'home'
  | 'wrench'
  | 'camera'
  | 'warning'
  | 'anchor';

export interface MapGroup {
  id: string;
  ownerId: string;
  workspaceId: string;
  name: string;
  color: string;
  visible: boolean;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface MapLocation {
  id: string;
  ownerId: string;
  workspaceId: string;
  groupId: string;
  name: string;
  notes: string;
  lat: number;
  lng: number;
  icon: MapIconKey;
  iconSize?: MapIconSize;
  color: string;
  tags: string[];
  status: CustomerStatus;
  repName: string;
  branch?: string;
  address?: string;
  createdAt: number;
  updatedAt: number;
}

export interface MapRoute {
  id: string;
  ownerId: string;
  workspaceId: string;
  groupId: string;
  name: string;
  color: string;
  strokeWeight: number;
  dashed: boolean;
  travelMode: TravelModeOption;
  visible: boolean;
  autoRoute: boolean;
  waypointIds: string[];
  encodedPath: string;
  distanceMeters: number;
  durationSeconds: number;
  createdAt: number;
  updatedAt: number;
}

export interface WorkspaceSettings {
  defaultIcon: MapIconKey;
  defaultIconSize: MapIconSize;
  defaultPinColor: string;
  defaultRouteStrokeWeight: number;
  defaultRouteDashed: boolean;
  defaultTravelMode: TravelModeOption;
  defaultBaseLayer: MapBaseLayer;
  defaultShowLabels: boolean;
  autoAppendNewPinsToRoute: boolean;
  overlapThresholdMeters: number;
}

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  defaultIcon: 'store',
  defaultIconSize: 'regular',
  defaultPinColor: '#2563EB',
  defaultRouteStrokeWeight: 5,
  defaultRouteDashed: false,
  defaultTravelMode: 'DRIVING',
  defaultBaseLayer: 'roadmap',
  defaultShowLabels: false,
  autoAppendNewPinsToRoute: true,
  overlapThresholdMeters: 35,
};

export interface WorkspaceMeta {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  defaultLat: number;
  defaultLng: number;
  defaultZoom: number;
  settings?: WorkspaceSettings;
  createdAt: number;
  updatedAt: number;
}

export interface OverlapSegment {
  id: string;
  routeIds: string[];
  routeNames: string[];
  path: LatLngPoint[];
  lengthMeters: number;
  center: LatLngPoint;
}

export interface OfflineAreaSnapshot {
  id: string;
  name: string;
  bounds: {
    north: number;
    south: number;
    east: number;
    west: number;
  };
  center: LatLngPoint;
  zoom: number;
  locationCount: number;
  routeCount: number;
  savedAt: number;
}

export type MapBaseLayer = 'roadmap' | 'satellite' | 'hybrid' | 'terrain';

// Validation constants synchronized with firebase-blueprint.json
export const BLUEPRINT_LIMITS = {
  MAX_WORKSPACE_NAME: 100,
  MAX_GROUP_NAME: 80,
  MAX_LOCATION_NAME: 120,
  MAX_REP_NAME: 100,
  MAX_BRANCH: 100,
  MAX_ADDRESS: 300,
  MAX_NOTES: 600,
  MAX_TAGS: 15,
  MAX_TAG_LENGTH: 40,
  MAX_WAYPOINTS: 60,
  MAX_ENCODED_PATH: 200000,
  VALID_ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  HEX_COLOR_REGEX: /^#[0-9a-fA-F]{6}$/,
};
