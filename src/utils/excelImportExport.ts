import * as XLSX from 'xlsx';
import {
  BLUEPRINT_LIMITS,
  CustomerStatus,
  MapGroup,
  MapIconKey,
  MapLocation,
  MapRoute,
} from '../types/map';
import { MAP_COLOR_PALETTE, resolveIconKey } from '../constants/icons';
import { decodePath } from './polyline';

export interface ParsedExcelData {
  headers: string[];
  rows: Record<string, unknown>[];
  sheetName: string;
}

export interface ExcelColumnMapping {
  name: string;
  lat: string;
  lng: string;
  repName: string;
  branch: string;
  status: string;
  group: string;
  tags: string;
  icon: string;
  notes: string;
  color: string;
}

export interface ExcelImportRowPreview {
  rowIndex: number;
  name: string;
  lat: number | null;
  lng: number | null;
  repName: string;
  branch: string;
  status: CustomerStatus;
  groupName: string;
  tags: string[];
  icon: MapIconKey;
  color: string;
  notes: string;
  valid: boolean;
  error?: string;
}

export async function parseExcelFile(file: File): Promise<ParsedExcelData> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('The uploaded workbook contains no sheets.');
  }
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (rows.length === 0) {
    throw new Error('The selected sheet has no data rows.');
  }
  const headers = Object.keys(rows[0]);
  return { headers, rows, sheetName };
}

export function detectColumnMapping(headers: string[]): ExcelColumnMapping {
  const findCol = (patterns: RegExp[]): string => {
    for (const pat of patterns) {
      const match = headers.find((h) => pat.test(h.trim().toLowerCase()));
      if (match) return match;
    }
    return '';
  };

  return {
    name: findCol([
      /^(name|title|customer|shop|store|location|place|label|stop|site)$/i,
      /name|customer|shop|title|location|place/i,
    ]),
    lat: findCol([/^(lat|latitude|y)$/i, /lat/i]),
    lng: findCol([/^(lng|lon|long|longitude|x)$/i, /lng|lon/i]),
    repName: findCol([
      /^(rep|rep_name|repname|sales_rep|salesrep|agent|salesperson|representative)$/i,
      /rep|agent|salesperson/i,
    ]),
    branch: findCol([
      /^(branch|branch_name|branchname|rep_branch|outlet_branch|depot_branch)$/i,
      /branch/i,
    ]),
    status: findCol([/^(status|state|active|shop_status|customer_status)$/i, /status|active/i]),
    group: findCol([/^(group|layer|category|zone|route_group)$/i, /group|layer|zone/i]),
    tags: findCol([/^(tags|tag|labels|keywords)$/i, /tag/i]),
    icon: findCol([/^(icon|marker|symbol|type)$/i, /icon/i]),
    notes: findCol([/^(notes|note|description|desc|remarks|address)$/i, /note|desc|address/i]),
    color: findCol([/^(color|colour|hex)$/i, /color/i]),
  };
}

function parseCoordinate(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(/°/g, '').replace(/,/g, '.');
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function parseCustomerStatus(val: unknown): CustomerStatus {
  const normalized = String(val ?? '').trim().toLowerCase();
  if (
    ['inactive', 'false', '0', 'no', 'off', 'closed', 'disabled', 'deactivated'].includes(
      normalized
    )
  ) {
    return 'inactive';
  }
  return 'active';
}

export function buildImportPreview(
  rows: Record<string, unknown>[],
  mapping: ExcelColumnMapping,
  defaultGroupName: string,
  defaultColor: string
): ExcelImportRowPreview[] {
  return rows.map((row, idx) => {
    const rawName = mapping.name ? String(row[mapping.name] ?? '').trim() : '';
    const lat = mapping.lat ? parseCoordinate(row[mapping.lat]) : null;
    const lng = mapping.lng ? parseCoordinate(row[mapping.lng]) : null;
    const repName = mapping.repName
      ? String(row[mapping.repName] ?? '').trim().slice(0, BLUEPRINT_LIMITS.MAX_REP_NAME)
      : '';
    const branch = mapping.branch
      ? String(row[mapping.branch] ?? '').trim().slice(0, BLUEPRINT_LIMITS.MAX_BRANCH)
      : '';
    const status: CustomerStatus = mapping.status
      ? parseCustomerStatus(row[mapping.status])
      : 'active';
    const groupName = mapping.group
      ? String(row[mapping.group] ?? '').trim() || defaultGroupName
      : defaultGroupName;

    const rawTags = mapping.tags ? String(row[mapping.tags] ?? '').trim() : '';
    const tags = rawTags
      ? rawTags
          .split(/[,;|]/)
          .map((t) => t.trim().slice(0, BLUEPRINT_LIMITS.MAX_TAG_LENGTH))
          .filter(Boolean)
          .slice(0, BLUEPRINT_LIMITS.MAX_TAGS)
      : [];

    const rawIcon = mapping.icon ? String(row[mapping.icon] ?? '').trim() : '';
    const icon: MapIconKey = resolveIconKey(rawIcon);

    const rawColor = mapping.color ? String(row[mapping.color] ?? '').trim() : '';
    const color = BLUEPRINT_LIMITS.HEX_COLOR_REGEX.test(rawColor) ? rawColor : defaultColor;

    const notes = mapping.notes
      ? String(row[mapping.notes] ?? '').trim().slice(0, BLUEPRINT_LIMITS.MAX_NOTES)
      : '';

    let valid = true;
    let error: string | undefined;

    if (lat === null || lng === null) {
      valid = false;
      error = 'Missing or non-numeric coordinates';
    } else if (lat < -90 || lat > 90) {
      valid = false;
      error = 'Latitude out of range (-90 to 90)';
    } else if (lng < -180 || lng > 180) {
      valid = false;
      error = 'Longitude out of range (-180 to 180)';
    }

    return {
      rowIndex: idx + 1,
      name: (rawName || `Customer Shop ${idx + 1}`).slice(0, BLUEPRINT_LIMITS.MAX_LOCATION_NAME),
      lat,
      lng,
      repName,
      branch,
      status,
      groupName,
      tags,
      icon,
      color,
      notes,
      valid,
      error,
    };
  });
}

export function downloadSampleExcelTemplate(): void {
  const sampleRows = [
    {
      Name: 'Lanka Fresh Supermart',
      Latitude: 6.9344,
      Longitude: 79.8428,
      Rep: 'Kasun Perera',
      Branch: 'Colombo Fort Branch',
      Status: 'Active',
      Group: 'West Zone',
      Tags: 'Retail, Priority',
      Icon: 'supermarket',
      Color: '#2563EB',
      Notes: 'Daily morning delivery window',
    },
    {
      Name: 'Royal Cake & Bake House',
      Latitude: 6.9102,
      Longitude: 79.8501,
      Rep: 'Kasun Perera',
      Branch: 'Colombo Fort Branch',
      Status: 'Active',
      Group: 'West Zone',
      Tags: 'Bakery, Morning',
      Icon: 'cake',
      Color: '#DB2777',
      Notes: 'Custom pastry & flour account',
    },
    {
      Name: 'Bambalapitiya Customer Mart',
      Latitude: 6.8938,
      Longitude: 79.8555,
      Rep: 'Dilani Fernando',
      Branch: 'Colombo Central Branch',
      Status: 'Active',
      Group: 'West Zone',
      Tags: 'Wholesale',
      Icon: 'customer',
      Color: '#059669',
      Notes: 'Key wholesale buyer',
    },
    {
      Name: 'Wellawatte Corner Grocery',
      Latitude: 6.8741,
      Longitude: 79.8611,
      Rep: 'Nimal Silva',
      Branch: 'Colombo South Branch',
      Status: 'Inactive',
      Group: 'West Zone',
      Tags: 'Dormant, Checkpoint',
      Icon: 'storefront',
      Color: '#EA580C',
      Notes: 'Temporarily paused orders (shown in muted gray)',
    },
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Customers');
  XLSX.writeFile(wb, 'pb-route-map-template.xlsx');
}

export function exportWorkspaceToExcel(
  groups: MapGroup[],
  locations: MapLocation[],
  routes: MapRoute[]
): void {
  const groupNameById: Record<string, string> = {};
  groups.forEach((g) => {
    groupNameById[g.id] = g.name;
  });

  const locById: Record<string, MapLocation> = {};
  locations.forEach((l) => {
    locById[l.id] = l;
  });

  const locationRows = locations.map((loc) => ({
    ID: loc.id,
    Name: loc.name,
    Latitude: loc.lat,
    Longitude: loc.lng,
    Rep: loc.repName || '',
    Branch: loc.branch || '',
    Status: loc.status === 'inactive' ? 'Inactive' : 'Active',
    Address: loc.address || '',
    Group: groupNameById[loc.groupId] || loc.groupId,
    Tags: loc.tags.join(', '),
    Icon: loc.icon,
    IconSize: loc.iconSize || 'regular',
    Color: loc.color,
    Notes: loc.notes,
  }));

  const routeRows = routes.map((rt) => ({
    ID: rt.id,
    Name: rt.name,
    Group: groupNameById[rt.groupId] || rt.groupId,
    Color: rt.color,
    TravelMode: rt.travelMode,
    DistanceKm: Number((rt.distanceMeters / 1000).toFixed(2)),
    DurationMinutes: Math.round(rt.durationSeconds / 60),
    Stops: rt.waypointIds.map((id) => locById[id]?.name || id).join(' -> '),
  }));

  const groupRows = groups.map((g) => ({
    ID: g.id,
    Name: g.name,
    Color: g.color,
    Visible: g.visible ? 'Yes' : 'No',
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(locationRows), 'Customers');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(routeRows), 'Routes');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(groupRows), 'Groups');
  XLSX.writeFile(wb, `pb-route-map-export-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportWorkspaceToGeoJSON(
  groups: MapGroup[],
  locations: MapLocation[],
  routes: MapRoute[]
): void {
  const groupNameById: Record<string, string> = {};
  groups.forEach((g) => {
    groupNameById[g.id] = g.name;
  });

  const features = [
    ...locations.map((loc) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [loc.lng, loc.lat],
      },
      properties: {
        id: loc.id,
        name: loc.name,
        repName: loc.repName || '',
        branch: loc.branch || '',
        status: loc.status,
        address: loc.address || '',
        notes: loc.notes,
        group: groupNameById[loc.groupId] || loc.groupId,
        icon: loc.icon,
        iconSize: loc.iconSize || 'regular',
        color: loc.color,
        tags: loc.tags,
      },
    })),
    ...routes.map((rt) => ({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: decodePath(rt.encodedPath).map((pt) => [pt.lng, pt.lat]),
      },
      properties: {
        id: rt.id,
        name: rt.name,
        group: groupNameById[rt.groupId] || rt.groupId,
        color: rt.color,
        travelMode: rt.travelMode,
        distanceMeters: rt.distanceMeters,
        durationSeconds: rt.durationSeconds,
      },
    })),
  ];

  const geojson = {
    type: 'FeatureCollection',
    features,
  };

  const blob = new Blob([JSON.stringify(geojson, null, 2)], { type: 'application/geo+json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pb-route-map-${new Date().toISOString().slice(0, 10)}.geojson`;
  a.click();
  URL.revokeObjectURL(url);
}

export { MAP_COLOR_PALETTE };
