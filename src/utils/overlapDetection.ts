import { LatLngPoint, OverlapSegment } from '../types/map';
import { computePathLengthMeters, haversineDistanceMeters } from './polyline';

export interface RoutePathInput {
  id: string;
  name: string;
  path: LatLngPoint[];
}

interface ResampledPoint {
  point: LatLngPoint;
  routeId: string;
  routeName: string;
  idx: number;
}

/**
 * Resamples a polyline path so vertices are at most `stepMeters` apart.
 */
function resamplePath(path: LatLngPoint[], stepMeters = 30): LatLngPoint[] {
  if (path.length <= 1) return path;
  const output: LatLngPoint[] = [path[0]];

  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const dist = haversineDistanceMeters(a, b);
    if (dist > stepMeters) {
      const steps = Math.min(200, Math.ceil(dist / stepMeters));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        output.push({
          lat: a.lat + (b.lat - a.lat) * t,
          lng: a.lng + (b.lng - a.lng) * t,
        });
      }
    }
    output.push(b);
  }
  return output;
}

/**
 * Spatial grid key for fast proximity lookups (~0.00045 deg ≈ 50m).
 */
function cellKey(lat: number, lng: number, cellDeg = 0.00045): string {
  const cy = Math.floor(lat / cellDeg);
  const cx = Math.floor(lng / cellDeg);
  return `${cy}:${cx}`;
}

/**
 * Detects overlapping corridors across multiple routes (and/or self-overlapping backtracks)
 * and extracts contiguous highlighted overlap segments.
 */
export function detectRouteOverlaps(
  routes: RoutePathInput[],
  thresholdMeters = 32,
  includeSelfOverlap = true
): {
  segments: OverlapSegment[];
  totalOverlapMeters: number;
} {
  if (routes.length === 0) {
    return { segments: [], totalOverlapMeters: 0 };
  }

  const cellDeg = 0.00045;
  const grid: Record<string, ResampledPoint[]> = {};
  const resampledRoutes: { id: string; name: string; points: LatLngPoint[] }[] = [];

  for (const r of routes) {
    if (r.path.length < 2) continue;
    const pts = resamplePath(r.path, 28);
    resampledRoutes.push({ id: r.id, name: r.name, points: pts });

    pts.forEach((pt, idx) => {
      const k = cellKey(pt.lat, pt.lng, cellDeg);
      if (!grid[k]) grid[k] = [];
      grid[k].push({ point: pt, routeId: r.id, routeName: r.name, idx });
    });
  }

  const segments: OverlapSegment[] = [];
  const emittedSignatures: Record<string, boolean> = {};

  for (let rIdx = 0; rIdx < resampledRoutes.length; rIdx++) {
    const route = resampledRoutes[rIdx];
    let currentPoints: LatLngPoint[] = [];
    let currentPartnerIds: Record<string, string> = {};

    const flushSegment = () => {
      if (currentPoints.length >= 2) {
        const lengthMeters = computePathLengthMeters(currentPoints);
        if (lengthMeters >= 25) {
          const partnerKeys = Object.keys(currentPartnerIds).sort();
          const allIds = Array.from(new Set([route.id, ...partnerKeys])).sort();
          const mid = currentPoints[Math.floor(currentPoints.length / 2)];
          const sig = `${allIds.join('+')}:${mid.lat.toFixed(3)},${mid.lng.toFixed(3)}:${Math.round(lengthMeters / 40)}`;
          if (!emittedSignatures[sig]) {
            emittedSignatures[sig] = true;
            const allNames = allIds.map((id) => {
              const found = resampledRoutes.find((rr) => rr.id === id);
              return found ? found.name : id;
            });
            segments.push({
              id: `ov_${segments.length + 1}_${allIds.join('_')}`,
              routeIds: allIds,
              routeNames: allNames,
              path: currentPoints,
              lengthMeters,
              center: mid,
            });
          }
        }
      }
      currentPoints = [];
      currentPartnerIds = {};
    };

    for (let i = 0; i < route.points.length; i++) {
      const pt = route.points[i];
      const baseCy = Math.floor(pt.lat / cellDeg);
      const baseCx = Math.floor(pt.lng / cellDeg);

      const matchedPartners: Record<string, string> = {};

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const bucket = grid[`${baseCy + dy}:${baseCx + dx}`];
          if (!bucket) continue;

          for (let b = 0; b < bucket.length; b++) {
            const candidate = bucket[b];
            if (candidate.routeId === route.id) {
              if (!includeSelfOverlap) continue;
              // Require substantial index separation along the same route to count as a backtrack/overlap
              if (Math.abs(candidate.idx - i) < 12) continue;
            }
            const d = haversineDistanceMeters(pt, candidate.point);
            if (d <= thresholdMeters) {
              matchedPartners[candidate.routeId] = candidate.routeName;
            }
          }
        }
      }

      if (Object.keys(matchedPartners).length > 0) {
        currentPoints.push(pt);
        Object.entries(matchedPartners).forEach(([pid, pname]) => {
          currentPartnerIds[pid] = pname;
        });
      } else {
        flushSegment();
      }
    }
    flushSegment();
  }

  const totalOverlapMeters = segments.reduce((sum, seg) => sum + seg.lengthMeters, 0);
  return { segments, totalOverlapMeters };
}
