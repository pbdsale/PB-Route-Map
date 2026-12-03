import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

// Ensure SQLite storage directory exists
const dataDir = path.resolve(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
const dbPath = process.env.SQLITE_DB_PATH || path.join(dataDir, 'pb-route-map.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Schema setup
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'rep')),
    rep_name TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workspace_meta (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    default_lat REAL NOT NULL,
    default_lng REAL NOT NULL,
    default_zoom INTEGER NOT NULL,
    settings_json TEXT NOT NULL DEFAULT '{}',
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS map_groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    visible INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS map_locations (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL,
    name TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    icon TEXT NOT NULL DEFAULT 'store',
    icon_size TEXT NOT NULL DEFAULT 'regular',
    color TEXT NOT NULL DEFAULT '#2563EB',
    tags_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
    rep_name TEXT NOT NULL DEFAULT '',
    branch TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS map_routes (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#2563EB',
    stroke_weight INTEGER NOT NULL DEFAULT 5,
    dashed INTEGER NOT NULL DEFAULT 0,
    travel_mode TEXT NOT NULL DEFAULT 'DRIVING',
    visible INTEGER NOT NULL DEFAULT 1,
    auto_route INTEGER NOT NULL DEFAULT 1,
    waypoint_ids_json TEXT NOT NULL DEFAULT '[]',
    encoded_path TEXT NOT NULL DEFAULT '',
    distance_meters INTEGER NOT NULL DEFAULT 0,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
`);

// Safe schema migration for existing SQLite databases missing icon_size, branch, or settings_json
const locColumns = db.prepare('PRAGMA table_info(map_locations)').all() as Array<{ name: string }>;
if (!locColumns.some((col) => col.name === 'icon_size')) {
  db.exec("ALTER TABLE map_locations ADD COLUMN icon_size TEXT NOT NULL DEFAULT 'regular'");
}
if (!locColumns.some((col) => col.name === 'branch')) {
  db.exec("ALTER TABLE map_locations ADD COLUMN branch TEXT NOT NULL DEFAULT ''");
}
const wsColumns = db.prepare('PRAGMA table_info(workspace_meta)').all() as Array<{ name: string }>;
if (!wsColumns.some((col) => col.name === 'settings_json')) {
  db.exec("ALTER TABLE workspace_meta ADD COLUMN settings_json TEXT NOT NULL DEFAULT '{}'");
}

// Google Encoded Polyline helper for starter routes
function encodePolyline(points: Array<{ lat: number; lng: number }>): string {
  let prevLat = 0;
  let prevLng = 0;
  let result = '';

  const encodeSigned = (val: number) => {
    let v = val < 0 ? ~(val << 1) : val << 1;
    let out = '';
    while (v >= 0x20) {
      out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    out += String.fromCharCode(v + 63);
    return out;
  };

  for (const pt of points) {
    const latE5 = Math.round(pt.lat * 1e5);
    const lngE5 = Math.round(pt.lng * 1e5);
    result += encodeSigned(latE5 - prevLat);
    result += encodeSigned(lngE5 - prevLng);
    prevLat = latE5;
    prevLng = lngE5;
  }
  return result;
}

function haversineMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function pathLengthMeters(pts: Array<{ lat: number; lng: number }>): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += haversineMeters(pts[i - 1], pts[i]);
  }
  return Math.round(total);
}

// Seed starter workspace if empty
function seedWorkspaceIfEmpty() {
  const groupCount = (db.prepare('SELECT COUNT(*) as c FROM map_groups').get() as { c: number }).c;
  const locCount = (db.prepare('SELECT COUNT(*) as c FROM map_locations').get() as { c: number }).c;
  const wsExists = db.prepare('SELECT id FROM workspace_meta WHERE id = ?').get('ws_shared');
  const now = Date.now();

  if (!wsExists) {
    db.prepare(
      `INSERT INTO workspace_meta (id, name, description, default_lat, default_lng, default_zoom, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'ws_shared',
      'PB Route Map',
      'Field routing, customer accounts, and multi-rep territory workspace',
      6.918,
      79.868,
      13,
      now
    );
  }

  if (groupCount === 0 && locCount === 0) {
    const insertGroup = db.prepare(
      `INSERT INTO map_groups (id, name, color, visible, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const insertLoc = db.prepare(
      `INSERT INTO map_locations (id, group_id, name, notes, lat, lng, icon, color, tags_json, status, rep_name, address, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertRoute = db.prepare(
      `INSERT INTO map_routes (id, group_id, name, color, stroke_weight, dashed, travel_mode, visible, auto_route, waypoint_ids_json, encoded_path, distance_meters, duration_seconds, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const pathA = [
      { lat: 6.9344, lng: 79.8428 },
      { lat: 6.9296, lng: 79.8655 },
      { lat: 6.9147, lng: 79.8778 },
      { lat: 6.9094, lng: 79.8946 },
    ];
    const pathB = [
      { lat: 6.9361, lng: 79.8521 },
      { lat: 6.9296, lng: 79.8655 },
      { lat: 6.9147, lng: 79.8778 },
      { lat: 6.9157, lng: 79.8636 },
      { lat: 6.8935, lng: 79.8768 },
    ];

    db.transaction(() => {
      insertGroup.run('grp_north_corridor', 'North Corridor', '#2563EB', 1, 0, now, now);
      insertGroup.run('grp_city_loop', 'Central & South Loop', '#059669', 1, 1, now, now);

      insertLoc.run(
        'loc_hub_fort',
        'grp_north_corridor',
        'Central Dispatch Hub',
        'Primary dispatch depot and loading bay',
        6.9344,
        79.8428,
        'depot',
        '#2563EB',
        JSON.stringify(['Hub', 'Priority']),
        'active',
        'Kasun Perera',
        '',
        now,
        now
      );
      insertLoc.run(
        'loc_maradana',
        'grp_north_corridor',
        'Maradana Super Bakers',
        'Shared transit junction customer',
        6.9296,
        79.8655,
        'cake',
        '#DB2777',
        JSON.stringify(['Bakery', 'Shared']),
        'active',
        'Kasun Perera',
        '',
        now,
        now
      );
      insertLoc.run(
        'loc_borella',
        'grp_north_corridor',
        'Borella Retail Mart',
        'Morning parcel dropoff',
        6.9147,
        79.8778,
        'store',
        '#0891B2',
        JSON.stringify(['Retail', 'Morning']),
        'active',
        'Nimal Silva',
        '',
        now,
        now
      );
      insertLoc.run(
        'loc_rajagiriya',
        'grp_north_corridor',
        'Rajagiriya Wholesale Shop',
        'Express distributor outlet',
        6.9094,
        79.8946,
        'wholesale',
        '#7C3AED',
        JSON.stringify(['Express', 'Wholesale']),
        'active',
        'Kasun Perera',
        '',
        now,
        now
      );
      insertLoc.run(
        'loc_petah_fuel',
        'grp_city_loop',
        'Pettah Corner Grocery (Inactive)',
        'Temporarily closed for renovation',
        6.9361,
        79.8521,
        'grocery',
        '#059669',
        JSON.stringify(['Grocery']),
        'inactive',
        'Nimal Silva',
        '',
        now,
        now
      );
      insertLoc.run(
        'loc_townhall',
        'grp_city_loop',
        'Town Hall Pharmacy',
        'Priority cold-chain delivery',
        6.9157,
        79.8636,
        'pharmacy',
        '#059669',
        JSON.stringify(['Medical', 'Priority']),
        'active',
        'Dilani Fernando',
        '',
        now,
        now
      );
      insertLoc.run(
        'loc_narahenpita',
        'grp_city_loop',
        'Narahenpita VIP Customer',
        'Afternoon branch collection',
        6.8935,
        79.8768,
        'vip_customer',
        '#D97706',
        JSON.stringify(['VIP', 'Collection']),
        'active',
        'Dilani Fernando',
        '',
        now,
        now
      );

      insertRoute.run(
        'rt_north_express',
        'grp_north_corridor',
        'Route A · North Express',
        '#2563EB',
        5,
        0,
        'DRIVING',
        1,
        1,
        JSON.stringify(['loc_hub_fort', 'loc_maradana', 'loc_borella', 'loc_rajagiriya']),
        encodePolyline(pathA),
        pathLengthMeters(pathA),
        1080,
        now,
        now
      );
      insertRoute.run(
        'rt_central_loop',
        'grp_city_loop',
        'Route B · Central & South',
        '#059669',
        5,
        0,
        'DRIVING',
        1,
        0,
        JSON.stringify([
          'loc_petah_fuel',
          'loc_maradana',
          'loc_borella',
          'loc_townhall',
          'loc_narahenpita',
        ]),
        encodePolyline(pathB),
        pathLengthMeters(pathB),
        1320,
        now,
        now
      );
    })();
  }
}

seedWorkspaceIfEmpty();

// Password hashing & Bearer token helpers
function hashPassword(password: string): string {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = crypto.scryptSync(password, saltHex, 64).toString('hex');
  return `scrypt:${saltHex}:${hashHex}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, saltHex, hashHex] = parts;
  const derived = crypto.scryptSync(password, saltHex, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface SessionPayload {
  sub: string;
  username: string;
  role: 'admin' | 'rep';
  exp: number;
}

function signSessionToken(payload: SessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.sub !== 'string' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

interface DbUserRow {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  role: 'admin' | 'rep';
  rep_name: string;
  active: number;
  created_at: number;
  updated_at: number;
}

function toPublicUser(row: DbUserRow) {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    repName: row.rep_name,
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function normalizeUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

function isValidUsername(username: string): boolean {
  return /^[a-z0-9._-]{3,32}$/.test(username);
}

function sanitizeId(raw: unknown, prefix: string): string {
  if (typeof raw !== 'string') return `${prefix}_${Date.now()}`;
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean || `${prefix}_${Date.now()}`;
}

function sanitizeHexColor(raw: unknown): string {
  return typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : '#2563EB';
}

const ALLOWED_ICON_SIZES = new Set([
  'tiny',
  'very_small',
  'small',
  'regular',
  'large',
  'extra_large',
]);

function sanitizeIconSize(raw: unknown): string {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (ALLOWED_ICON_SIZES.has(clean)) return clean;
  }
  return 'regular';
}

const ALLOWED_TRAVEL_MODES = new Set(['DRIVING', 'WALKING', 'BICYCLING', 'TWO_WHEELER', 'DIRECT']);
const ALLOWED_BASE_LAYERS = new Set(['roadmap', 'satellite', 'hybrid', 'terrain']);

function sanitizeWorkspaceSettings(raw: unknown) {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const defaultIcon =
    typeof src.defaultIcon === 'string' && /^[a-z0-9_]{2,40}$/.test(src.defaultIcon)
      ? src.defaultIcon
      : 'store';
  const defaultIconSize = sanitizeIconSize(src.defaultIconSize);
  const defaultPinColor = sanitizeHexColor(src.defaultPinColor);
  const strokeRaw = Number(src.defaultRouteStrokeWeight);
  const defaultRouteStrokeWeight =
    Number.isFinite(strokeRaw) && strokeRaw >= 2 && strokeRaw <= 12 ? Math.round(strokeRaw) : 5;
  const defaultRouteDashed = src.defaultRouteDashed === true;
  const defaultTravelMode =
    typeof src.defaultTravelMode === 'string' && ALLOWED_TRAVEL_MODES.has(src.defaultTravelMode)
      ? src.defaultTravelMode
      : 'DRIVING';
  const defaultBaseLayer =
    typeof src.defaultBaseLayer === 'string' && ALLOWED_BASE_LAYERS.has(src.defaultBaseLayer)
      ? src.defaultBaseLayer
      : 'roadmap';
  const defaultShowLabels = src.defaultShowLabels === true;
  const autoAppendNewPinsToRoute = src.autoAppendNewPinsToRoute !== false;
  const overlapRaw = Number(src.overlapThresholdMeters);
  const overlapThresholdMeters =
    Number.isFinite(overlapRaw) && overlapRaw >= 10 && overlapRaw <= 150
      ? Math.round(overlapRaw)
      : 35;

  return {
    defaultIcon,
    defaultIconSize,
    defaultPinColor,
    defaultRouteStrokeWeight,
    defaultRouteDashed,
    defaultTravelMode,
    defaultBaseLayer,
    defaultShowLabels,
    autoAppendNewPinsToRoute,
    overlapThresholdMeters,
  };
}

interface AuthedRequest extends Request {
  authUser?: ReturnType<typeof toPublicUser>;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const row = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(payload.sub) as DbUserRow | undefined;
  if (!row || row.active !== 1) {
    res.status(401).json({ error: 'Account is disabled or no longer exists.' });
    return;
  }
  req.authUser = toPublicUser(row);
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Admin permission required for this action.' });
    return;
  }
  next();
}

const app = express();
app.use(express.json({ limit: '5mb' }));

// --- Auth & User Setup Routes ---

app.get('/api/auth/setup-status', (_req: Request, res: Response) => {
  const count = (
    db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get() as { c: number }
  ).c;
  res.json({ needsSetup: count === 0 });
});

app.post('/api/auth/bootstrap', (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const displayNameRaw = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';

  if (!isValidUsername(username)) {
    res.status(400).json({
      error: 'Username must be 3-32 characters (letters, numbers, ., _, -).',
    });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    return;
  }

  const displayName = (displayNameRaw || username).slice(0, 80);
  const now = Date.now();
  const userId = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const passwordHash = hashPassword(password);

  try {
    const createFirstAdmin = db.transaction(() => {
      const existingAdmins = (
        db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get() as { c: number }
      ).c;
      if (existingAdmins > 0) {
        return null;
      }
      db.prepare(
        `INSERT INTO users (id, username, display_name, password_hash, role, rep_name, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'admin', '', 1, ?, ?)`
      ).run(userId, username, displayName, passwordHash, now, now);
      return db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as DbUserRow;
    });

    const created = createFirstAdmin();
    if (!created) {
      res.status(409).json({
        error: 'An Admin account already exists. Ask your Admin to create new user accounts.',
      });
      return;
    }

    const user = toPublicUser(created);
    const token = signSessionToken({
      sub: user.id,
      username: user.username,
      role: user.role,
      exp: Date.now() + SESSION_TTL_MS,
    });
    res.status(201).json({ token, user });
  } catch (err) {
    console.error('Bootstrap error:', err);
    res.status(500).json({ error: 'Failed to create initial Admin account.' });
  }
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    res.status(400).json({ error: 'Enter both username and password.' });
    return;
  }

  const row = db
    .prepare('SELECT * FROM users WHERE username = ?')
    .get(username) as DbUserRow | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }
  if (row.active !== 1) {
    res.status(403).json({ error: 'This account has been deactivated by an Admin.' });
    return;
  }

  const user = toPublicUser(row);
  const token = signSessionToken({
    sub: user.id,
    username: user.username,
    role: user.role,
    exp: Date.now() + SESSION_TTL_MS,
  });
  res.json({ token, user });
});

app.post('/api/auth/register-with-admin', (req: Request, res: Response) => {
  const adminUsername = normalizeUsername(req.body?.adminUsername);
  const adminPassword = typeof req.body?.adminPassword === 'string' ? req.body.adminPassword : '';
  const username = normalizeUsername(req.body?.username);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const displayNameRaw = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
  const role = req.body?.role === 'admin' ? 'admin' : 'rep';
  const repNameRaw = typeof req.body?.repName === 'string' ? req.body.repName.trim() : '';

  if (!adminUsername || !adminPassword) {
    res.status(401).json({ error: 'Admin username and password are required to register users.' });
    return;
  }

  const adminRow = db
    .prepare("SELECT * FROM users WHERE username = ? AND role = 'admin' AND active = 1")
    .get(adminUsername) as DbUserRow | undefined;
  if (!adminRow || !verifyPassword(adminPassword, adminRow.password_hash)) {
    res.status(403).json({ error: 'Invalid Admin authorization credentials.' });
    return;
  }

  if (!isValidUsername(username)) {
    res.status(400).json({
      error: 'Username must be 3-32 characters (letters, numbers, ., _, -).',
    });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    return;
  }

  const repName = role === 'rep' ? (repNameRaw || displayNameRaw || username).slice(0, 100) : '';
  const displayName = (displayNameRaw || repName || username).slice(0, 80);

  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) {
    res.status(409).json({ error: 'That username is already registered.' });
    return;
  }

  const now = Date.now();
  const userId = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  db.prepare(
    `INSERT INTO users (id, username, display_name, password_hash, role, rep_name, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
  ).run(userId, username, displayName, hashPassword(password), role, repName, now, now);

  const created = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as DbUserRow;
  res.status(201).json({ user: toPublicUser(created) });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ user: req.authUser });
});

app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const authed = req.authUser!;
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(authed.id) as
    | DbUserRow
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  const displayNameRaw =
    typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : existing.display_name;
  if (!displayNameRaw) {
    res.status(400).json({ error: 'Display name cannot be empty.' });
    return;
  }
  const nextDisplayName = displayNameRaw.slice(0, 80);

  let nextHash = existing.password_hash;
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  const currentPassword =
    typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';

  if (newPassword.length > 0) {
    if (!currentPassword || !verifyPassword(currentPassword, existing.password_hash)) {
      res.status(403).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 6 and 128 characters.' });
      return;
    }
    nextHash = hashPassword(newPassword);
  }

  const now = Date.now();
  db.prepare(
    `UPDATE users SET display_name = ?, password_hash = ?, updated_at = ? WHERE id = ?`
  ).run(nextDisplayName, nextHash, now, authed.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(authed.id) as DbUserRow;
  res.json({ user: toPublicUser(updated) });
});

// --- Admin User Management Routes ---

app.get('/api/users', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT * FROM users ORDER BY created_at DESC')
    .all() as DbUserRow[];
  res.json({ users: rows.map(toPublicUser) });
});

app.post('/api/users', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const displayNameRaw = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
  const role = req.body?.role === 'admin' ? 'admin' : 'rep';
  const repNameRaw = typeof req.body?.repName === 'string' ? req.body.repName.trim() : '';

  if (!isValidUsername(username)) {
    res.status(400).json({
      error: 'Username must be 3-32 characters (letters, numbers, ., _, -).',
    });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) {
    res.status(409).json({ error: 'That username is already in use.' });
    return;
  }

  const repName = role === 'rep' ? (repNameRaw || displayNameRaw || username).slice(0, 100) : '';
  const displayName = (displayNameRaw || repName || username).slice(0, 80);
  const now = Date.now();
  const userId = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

  db.prepare(
    `INSERT INTO users (id, username, display_name, password_hash, role, rep_name, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
  ).run(userId, username, displayName, hashPassword(password), role, repName, now, now);

  const created = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as DbUserRow;
  res.status(201).json({ user: toPublicUser(created) });
});

app.patch('/api/users/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const targetId = sanitizeId(req.params.id, 'usr');
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as
    | DbUserRow
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const nextRole = req.body?.role === 'admin' || req.body?.role === 'rep' ? req.body.role : existing.role;
  const nextActive =
    typeof req.body?.active === 'boolean' ? (req.body.active ? 1 : 0) : existing.active;
  const nextDisplayName =
    typeof req.body?.displayName === 'string' && req.body.displayName.trim()
      ? req.body.displayName.trim().slice(0, 80)
      : existing.display_name;
  const nextRepName =
    nextRole === 'admin'
      ? ''
      : typeof req.body?.repName === 'string'
      ? req.body.repName.trim().slice(0, 100)
      : existing.rep_name;

  // Prevent locking out the last active admin
  if (existing.role === 'admin' && (nextRole !== 'admin' || nextActive === 0)) {
    const otherActiveAdmins = (
      db
        .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin' AND active = 1 AND id != ?")
        .get(targetId) as { c: number }
    ).c;
    if (otherActiveAdmins === 0) {
      res.status(400).json({ error: 'Cannot remove or disable the only active Admin account.' });
      return;
    }
  }

  let nextHash = existing.password_hash;
  if (typeof req.body?.password === 'string' && req.body.password.length > 0) {
    if (req.body.password.length < 6 || req.body.password.length > 128) {
      res.status(400).json({ error: 'New password must be between 6 and 128 characters.' });
      return;
    }
    nextHash = hashPassword(req.body.password);
  }

  const now = Date.now();
  db.prepare(
    `UPDATE users
     SET display_name = ?, password_hash = ?, role = ?, rep_name = ?, active = ?, updated_at = ?
     WHERE id = ?`
  ).run(nextDisplayName, nextHash, nextRole, nextRepName, nextActive, now, targetId);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as DbUserRow;
  res.json({ user: toPublicUser(updated) });
});

app.delete('/api/users/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const targetId = sanitizeId(req.params.id, 'usr');
  if (req.authUser?.id === targetId) {
    res.status(400).json({ error: 'You cannot delete the currently signed-in account.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as
    | DbUserRow
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (existing.role === 'admin') {
    const otherAdmins = (
      db
        .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin' AND active = 1 AND id != ?")
        .get(targetId) as { c: number }
    ).c;
    if (otherAdmins === 0) {
      res.status(400).json({ error: 'Cannot delete the only active Admin account.' });
      return;
    }
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
  res.json({ deleted: true });
});

// --- Workspace & Territory Data Routes ---

interface DbGroupRow {
  id: string;
  name: string;
  color: string;
  visible: number;
  sort_order: number;
  created_at: number;
  updated_at: number;
}

interface DbLocationRow {
  id: string;
  group_id: string;
  name: string;
  notes: string;
  lat: number;
  lng: number;
  icon: string;
  icon_size: string;
  color: string;
  tags_json: string;
  status: 'active' | 'inactive';
  rep_name: string;
  branch: string;
  address: string;
  created_at: number;
  updated_at: number;
}

interface DbRouteRow {
  id: string;
  group_id: string;
  name: string;
  color: string;
  stroke_weight: number;
  dashed: number;
  travel_mode: string;
  visible: number;
  auto_route: number;
  waypoint_ids_json: string;
  encoded_path: string;
  distance_meters: number;
  duration_seconds: number;
  created_at: number;
  updated_at: number;
}

function mapGroupRow(r: DbGroupRow) {
  return {
    id: r.id,
    ownerId: 'ws_shared',
    workspaceId: 'ws_shared',
    name: r.name,
    color: r.color,
    visible: r.visible === 1,
    sortOrder: r.sort_order,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapLocationRow(r: DbLocationRow) {
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(r.tags_json);
    if (Array.isArray(parsed)) tags = parsed.filter((t) => typeof t === 'string');
  } catch {
    tags = [];
  }
  return {
    id: r.id,
    ownerId: 'ws_shared',
    workspaceId: 'ws_shared',
    groupId: r.group_id,
    name: r.name,
    notes: r.notes,
    lat: r.lat,
    lng: r.lng,
    icon: r.icon,
    iconSize: sanitizeIconSize(r.icon_size),
    color: r.color,
    tags,
    status: r.status === 'inactive' ? 'inactive' : 'active',
    repName: r.rep_name,
    branch: r.branch || '',
    address: r.address,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapRouteRow(r: DbRouteRow) {
  let waypointIds: string[] = [];
  try {
    const parsed = JSON.parse(r.waypoint_ids_json);
    if (Array.isArray(parsed)) waypointIds = parsed.filter((w) => typeof w === 'string');
  } catch {
    waypointIds = [];
  }
  return {
    id: r.id,
    ownerId: 'ws_shared',
    workspaceId: 'ws_shared',
    groupId: r.group_id,
    name: r.name,
    color: r.color,
    strokeWeight: r.stroke_weight,
    dashed: r.dashed === 1,
    travelMode: r.travel_mode,
    visible: r.visible === 1,
    autoRoute: r.auto_route === 1,
    waypointIds,
    encodedPath: r.encoded_path,
    distanceMeters: r.distance_meters,
    durationSeconds: r.duration_seconds,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

app.get('/api/workspace', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  const ws = db.prepare('SELECT * FROM workspace_meta WHERE id = ?').get('ws_shared') as
    | {
        id: string;
        name: string;
        description: string;
        default_lat: number;
        default_lng: number;
        default_zoom: number;
        settings_json?: string;
        updated_at: number;
      }
    | undefined;

  const allGroups = (
    db.prepare('SELECT * FROM map_groups ORDER BY sort_order ASC, created_at ASC').all() as DbGroupRow[]
  ).map(mapGroupRow);
  const allLocations = (
    db.prepare('SELECT * FROM map_locations ORDER BY created_at DESC').all() as DbLocationRow[]
  ).map(mapLocationRow);
  const allRoutes = (
    db.prepare('SELECT * FROM map_routes ORDER BY created_at DESC').all() as DbRouteRow[]
  ).map(mapRouteRow);

  let parsedSettings: unknown = {};
  if (ws?.settings_json) {
    try {
      parsedSettings = JSON.parse(ws.settings_json);
    } catch {
      parsedSettings = {};
    }
  }
  const settings = sanitizeWorkspaceSettings(parsedSettings);

  const workspace = ws
    ? {
        id: ws.id,
        ownerId: user.id,
        name: ws.name,
        description: ws.description,
        defaultLat: ws.default_lat,
        defaultLng: ws.default_lng,
        defaultZoom: ws.default_zoom,
        settings,
        createdAt: ws.updated_at,
        updatedAt: ws.updated_at,
      }
    : {
        id: 'ws_shared',
        ownerId: user.id,
        name: 'PB Route Map',
        description: 'Field routing workspace',
        defaultLat: 6.918,
        defaultLng: 79.868,
        defaultZoom: 13,
        settings,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

  if (user.role === 'admin') {
    res.json({ workspace, groups: allGroups, locations: allLocations, routes: allRoutes });
    return;
  }

  // Sales Rep view: strictly scope locations to this rep's assigned repName (or displayName fallback)
  const targetRepKey = (user.repName || user.displayName || user.username).trim().toLowerCase();
  const scopedLocations = allLocations.filter(
    (loc) => loc.repName.trim().toLowerCase() === targetRepKey
  );
  const allowedLocIds = new Set(scopedLocations.map((l) => l.id));

  // Include routes that serve at least one of the rep's assigned customers
  const scopedRoutes = allRoutes
    .filter((rt) => rt.waypointIds.some((wpId) => allowedLocIds.has(wpId)))
    .map((rt) => ({
      ...rt,
      waypointIds: rt.waypointIds.filter((wpId) => allowedLocIds.has(wpId)),
    }));

  const usedGroupIds = new Set([
    ...scopedLocations.map((l) => l.groupId),
    ...scopedRoutes.map((r) => r.groupId),
  ]);
  const scopedGroups = allGroups.filter((g) => usedGroupIds.has(g.id));

  res.json({
    workspace,
    groups: scopedGroups,
    locations: scopedLocations,
    routes: scopedRoutes,
  });
});

app.put('/api/workspace/settings', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const sanitized = sanitizeWorkspaceSettings(req.body || {});
  const now = Date.now();
  const exists = db.prepare('SELECT id FROM workspace_meta WHERE id = ?').get('ws_shared');
  if (exists) {
    db.prepare('UPDATE workspace_meta SET settings_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(sanitized),
      now,
      'ws_shared'
    );
  } else {
    db.prepare(
      `INSERT INTO workspace_meta (id, name, description, default_lat, default_lng, default_zoom, settings_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'ws_shared',
      'PB Route Map',
      'Field routing, customer accounts, and multi-rep territory workspace',
      6.918,
      79.868,
      13,
      JSON.stringify(sanitized),
      now
    );
  }
  res.json({ settings: sanitized });
});

app.put('/api/groups/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(req.params.id, 'grp');
  const name = (typeof req.body?.name === 'string' ? req.body.name.trim() : 'Group').slice(0, 80) || 'Group';
  const color = sanitizeHexColor(req.body?.color);
  const visible = req.body?.visible === false ? 0 : 1;
  const sortOrder = Math.max(0, Math.min(10000, Math.round(Number(req.body?.sortOrder || 0))));
  const now = Date.now();

  const existing = db.prepare('SELECT created_at FROM map_groups WHERE id = ?').get(id) as
    | { created_at: number }
    | undefined;
  const createdAt = existing?.created_at ?? now;

  db.prepare(
    `INSERT INTO map_groups (id, name, color, visible, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       color = excluded.color,
       visible = excluded.visible,
       sort_order = excluded.sort_order,
       updated_at = excluded.updated_at`
  ).run(id, name, color, visible, sortOrder, createdAt, now);

  res.json({ ok: true });
});

app.delete('/api/groups/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(req.params.id, 'grp');
  db.prepare('DELETE FROM map_groups WHERE id = ?').run(id);
  res.json({ ok: true });
});

function upsertLocationStmt(id: string, body: Record<string, unknown>, now: number) {
  const groupId = sanitizeId(body.groupId, 'grp');
  const name =
    (typeof body.name === 'string' ? body.name.trim() : 'Customer').slice(0, 120) || 'Customer';
  const notes = (typeof body.notes === 'string' ? body.notes : '').slice(0, 600);
  const lat = Math.max(-90, Math.min(90, Number(body.lat)));
  const lng = Math.max(-180, Math.min(180, Number(body.lng)));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error('Invalid coordinates.');
  }
  const icon = (typeof body.icon === 'string' ? body.icon.trim() : 'store').slice(0, 32) || 'store';
  const iconSize = sanitizeIconSize(body.iconSize);
  const color = sanitizeHexColor(body.color);
  const tags = Array.isArray(body.tags)
    ? body.tags
        .map((t) => String(t).trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 15)
    : [];
  const status = body.status === 'inactive' ? 'inactive' : 'active';
  const repName = (typeof body.repName === 'string' ? body.repName.trim() : '').slice(0, 100);
  const branch = (typeof body.branch === 'string' ? body.branch.trim() : '').slice(0, 100);
  const address = (typeof body.address === 'string' ? body.address.trim() : '').slice(0, 300);

  const existing = db.prepare('SELECT created_at FROM map_locations WHERE id = ?').get(id) as
    | { created_at: number }
    | undefined;
  const createdAt = existing?.created_at ?? now;

  db.prepare(
    `INSERT INTO map_locations (id, group_id, name, notes, lat, lng, icon, icon_size, color, tags_json, status, rep_name, branch, address, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       group_id = excluded.group_id,
       name = excluded.name,
       notes = excluded.notes,
       lat = excluded.lat,
       lng = excluded.lng,
       icon = excluded.icon,
       icon_size = excluded.icon_size,
       color = excluded.color,
       tags_json = excluded.tags_json,
       status = excluded.status,
       rep_name = excluded.rep_name,
       branch = excluded.branch,
       address = excluded.address,
       updated_at = excluded.updated_at`
  ).run(
    id,
    groupId,
    name,
    notes,
    lat,
    lng,
    icon,
    iconSize,
    color,
    JSON.stringify(tags),
    status,
    repName,
    branch,
    address,
    createdAt,
    now
  );
}

app.put('/api/locations/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(req.params.id, 'loc');
  try {
    upsertLocationStmt(id, req.body || {}, Date.now());
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid location payload.' });
  }
});

app.delete('/api/locations/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(req.params.id, 'loc');
  db.prepare('DELETE FROM map_locations WHERE id = ?').run(id);
  res.json({ ok: true });
});

function upsertRouteStmt(id: string, body: Record<string, unknown>, now: number) {
  const groupId = sanitizeId(body.groupId, 'grp');
  const name =
    (typeof body.name === 'string' ? body.name.trim() : 'Route').slice(0, 120) || 'Route';
  const color = sanitizeHexColor(body.color);
  const strokeWeight = Math.max(1, Math.min(16, Number(body.strokeWeight || 5)));
  const dashed = body.dashed ? 1 : 0;
  const allowedModes = ['DRIVING', 'WALKING', 'BICYCLING', 'TWO_WHEELER', 'DIRECT'];
  const travelMode =
    typeof body.travelMode === 'string' && allowedModes.includes(body.travelMode)
      ? body.travelMode
      : 'DRIVING';
  const visible = body.visible === false ? 0 : 1;
  const autoRoute = body.autoRoute === false ? 0 : 1;
  const waypointIds = Array.isArray(body.waypointIds)
    ? body.waypointIds.map((w) => sanitizeId(w, 'loc')).slice(0, 60)
    : [];
  const encodedPath = (typeof body.encodedPath === 'string' ? body.encodedPath : '').slice(0, 200000);
  const distanceMeters = Math.max(0, Math.min(50000000, Math.round(Number(body.distanceMeters || 0))));
  const durationSeconds = Math.max(0, Math.min(10000000, Math.round(Number(body.durationSeconds || 0))));

  const existing = db.prepare('SELECT created_at FROM map_routes WHERE id = ?').get(id) as
    | { created_at: number }
    | undefined;
  const createdAt = existing?.created_at ?? now;

  db.prepare(
    `INSERT INTO map_routes (id, group_id, name, color, stroke_weight, dashed, travel_mode, visible, auto_route, waypoint_ids_json, encoded_path, distance_meters, duration_seconds, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       group_id = excluded.group_id,
       name = excluded.name,
       color = excluded.color,
       stroke_weight = excluded.stroke_weight,
       dashed = excluded.dashed,
       travel_mode = excluded.travel_mode,
       visible = excluded.visible,
       auto_route = excluded.auto_route,
       waypoint_ids_json = excluded.waypoint_ids_json,
       encoded_path = excluded.encoded_path,
       distance_meters = excluded.distance_meters,
       duration_seconds = excluded.duration_seconds,
       updated_at = excluded.updated_at`
  ).run(
    id,
    groupId,
    name,
    color,
    strokeWeight,
    dashed,
    travelMode,
    visible,
    autoRoute,
    JSON.stringify(waypointIds),
    encodedPath,
    distanceMeters,
    durationSeconds,
    createdAt,
    now
  );
}

app.put('/api/routes/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(req.params.id, 'rt');
  upsertRouteStmt(id, req.body || {}, Date.now());
  res.json({ ok: true });
});

app.delete('/api/routes/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(req.params.id, 'rt');
  db.prepare('DELETE FROM map_routes WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.post('/api/workspace/batch', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const groups = Array.isArray(req.body?.groups) ? (req.body.groups as Record<string, unknown>[]) : [];
  const locations = Array.isArray(req.body?.locations)
    ? (req.body.locations as Record<string, unknown>[])
    : [];
  const routes = Array.isArray(req.body?.routes) ? (req.body.routes as Record<string, unknown>[]) : [];
  const now = Date.now();

  try {
    db.transaction(() => {
      for (const g of groups) {
        const gid = sanitizeId(g.id, 'grp');
        const name = (typeof g.name === 'string' ? g.name.trim() : 'Group').slice(0, 80) || 'Group';
        const color = sanitizeHexColor(g.color);
        const visible = g.visible === false ? 0 : 1;
        const sortOrder = Math.max(0, Math.min(10000, Math.round(Number(g.sortOrder || 0))));
        db.prepare(
          `INSERT INTO map_groups (id, name, color, visible, sort_order, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name, color = excluded.color, visible = excluded.visible, sort_order = excluded.sort_order, updated_at = excluded.updated_at`
        ).run(gid, name, color, visible, sortOrder, now, now);
      }
      for (const l of locations) {
        upsertLocationStmt(sanitizeId(l.id, 'loc'), l, now);
      }
      for (const r of routes) {
        upsertRouteStmt(sanitizeId(r.id, 'rt'), r, now);
      }
    })();
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Batch save failed.' });
  }
});

app.get('/api/download-source', (_req: Request, res: Response) => {
  const filePath = path.resolve(__dirname, 'public/pb-route-map-source.tar.gz');
  if (fs.existsSync(filePath)) {
    res.download(filePath, 'pb-route-map-source.tar.gz');
  } else {
    res.status(404).json({ error: 'Source archive not found.' });
  }
});

// Return JSON 404 for unknown /api routes
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`PB Route Map server running at http://0.0.0.0:${PORT}`);
  });
}

void startServer();
