// The home map: a drawing of the house, floor by floor, with each room tied to Home Assistant. Lights in a room glow
// on the map and a tap switches them; a motion sensor in a room walks footprints across it. Parents draw the rooms
// over a floor-plan photo or sketch (or let Claude trace it, when AI ideas are on), and pick the entities per room.
//
// Home Assistant's address and a long-lived access token are saved once per home (the token sealed like the other
// keys). This server talks to Home Assistant, so the wall tablet never holds the token or needs to reach it itself.
// Only the entities placed on the map are ever read back to a screen, and only as on / off.
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { homeCtx, type HomeCtx } from '../auth.ts';
import { tx, type Row } from '../db.ts';
import { config } from '../config.ts';
import { HttpError, newId, parseJson, str } from '../util.ts';
import { decodePhoto } from '../photos.ts';
import { HOUSE_ROOM_KINDS, HOUSE_THINGS, openKey, sealKey, traceFloorPlan, type TracedRoom } from '../ai.ts';

// ---------- settings ----------

export type MapStyle = 'inked' | 'arcade' | 'bunker';
export const MAP_STYLES: MapStyle[] = ['inked', 'arcade', 'bunker'];

export interface HouseMapSettings {
  /** How the map is drawn: an inked plan on parchment, a neon arcade screen, or a green fallout-shelter terminal. */
  style: MapStyle;
  /** Show the map on the family wall (a 🏠 House button and a tile). */
  wall: boolean;
  /** Let the family tablet (kids) switch lights from the map. Parents always can. */
  kidsLights: boolean;
  /** Show the floor-plan picture under the drawing. */
  showPhoto: boolean;
}

export const HOUSE_MAP_DEFAULTS: HouseMapSettings = { style: 'inked', wall: false, kidsLights: false, showPhoto: false };

export function houseMapSettings(db: DatabaseSync, homeId: string): HouseMapSettings {
  const raw = parseJson<Partial<HouseMapSettings>>((db.prepare('SELECT house_map FROM homes WHERE id = ?').get(homeId) as Row | undefined)?.house_map, {});
  return {
    style: MAP_STYLES.includes(raw.style as MapStyle) ? raw.style as MapStyle : HOUSE_MAP_DEFAULTS.style,
    wall: !!raw.wall, kidsLights: !!raw.kidsLights, showPhoto: !!raw.showPhoto,
  };
}

// ---------- Home Assistant ----------

let fetchImpl: typeof fetch = (...a) => fetch(...a);
/** Tests: a stand-in for Home Assistant. */
export function setHassFetch(f: typeof fetch): void {
  fetchImpl = f;
}

interface HassLink { url: string; token: string }

function hassLink(db: DatabaseSync, homeId: string): HassLink | null {
  const r = db.prepare('SELECT hass_url, hass_token FROM homes WHERE id = ?').get(homeId) as Row | undefined;
  const token = r?.hass_token ? openKey(r.hass_token as string) : null;
  return r?.hass_url && token ? { url: r.hass_url as string, token } : null;
}

async function hass(link: HassLink, p: string, body?: unknown): Promise<Response> {
  return fetchImpl(`${link.url}${p}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${link.token}`, accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8_000),
  });
}

interface HassState { state: string; name: string; deviceClass: string | null; changedAt: string | null }

/** States are read in one request and kept a couple of seconds, so a wall and two phones polling cost one read. */
const FRESH_MS = 2_000;
const cache = new Map<string, { at: number; states: Map<string, HassState> | null }>();
const inflight = new Map<string, Promise<Map<string, HassState> | null>>();

/** Tests and switches: the next read asks Home Assistant again. */
export function expireHassCache(homeId?: string): void {
  if (homeId) cache.delete(homeId); else cache.clear();
}

async function readStates(link: HassLink): Promise<Map<string, HassState> | null> {
  try {
    const res = await hass(link, '/api/states');
    if (!res.ok) return null;
    const list = await res.json() as unknown;
    if (!Array.isArray(list)) return null;
    const out = new Map<string, HassState>();
    for (const s of list.slice(0, 20_000) as Row[]) {
      if (typeof s?.entity_id !== 'string' || typeof s.state !== 'string') continue;
      const attrs = (s.attributes && typeof s.attributes === 'object' ? s.attributes : {}) as Row;
      out.set(s.entity_id, {
        state: s.state.slice(0, 40),
        name: typeof attrs.friendly_name === 'string' ? attrs.friendly_name.slice(0, 80) : s.entity_id,
        deviceClass: typeof attrs.device_class === 'string' ? attrs.device_class.slice(0, 30) : null,
        changedAt: typeof s.last_changed === 'string' ? s.last_changed : null,
      });
    }
    return out;
  } catch {
    return null;
  }
}

async function hassStates(db: DatabaseSync, homeId: string): Promise<Map<string, HassState> | null> {
  const link = hassLink(db, homeId);
  if (!link) return null;
  const hit = cache.get(homeId);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.states;
  const running = inflight.get(homeId);
  if (running) return running;
  const p = readStates(link).then((states) => { cache.set(homeId, { at: Date.now(), states }); return states; })
    .finally(() => inflight.delete(homeId));
  inflight.set(homeId, p);
  return p;
}

// ---------- floors and rooms ----------

const LIGHT_ID = /^(light|switch)\.[a-z0-9_]{1,120}$/;
const MOTION_ID = /^binary_sensor\.[a-z0-9_]{1,120}$/;
const MAX_FLOORS = 6;
const MAX_ROOMS = 40;
export const MAP_WIDTH = 1000;

const imgDir = (homeId: string) => path.join(config.dataDir, 'housemap', homeId.replace(/[^a-zA-Z0-9-]/g, ''));
const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export interface HouseThing { kind: string; x: number; y: number }
export interface HouseRoom { id: string; name: string; kind: string; points: [number, number][]; things: HouseThing[]; lights: string[]; motion: string[] }
export interface HouseFloor { id: string; name: string; image: string | null; aspect: number; height: number; rooms: HouseRoom[] }

const heightOf = (aspect: number) => Math.round(MAP_WIDTH * aspect);

function floorsOf(db: DatabaseSync, homeId: string, withEntities: boolean): HouseFloor[] {
  const rooms = db.prepare('SELECT * FROM house_rooms WHERE home_id = ? ORDER BY position, rowid').all(homeId) as Row[];
  return (db.prepare('SELECT * FROM house_floors WHERE home_id = ? ORDER BY position, created_at').all(homeId) as Row[]).map((f) => ({
    id: f.id as string, name: f.name as string, aspect: f.aspect as number, height: heightOf(f.aspect as number),
    image: f.image ? `/api/homes/${homeId}/house/floors/${f.id as string}/image?v=${encodeURIComponent(f.image as string)}` : null,
    rooms: rooms.filter((r) => r.floor_id === f.id).map((r) => ({
      id: r.id as string, name: r.name as string, kind: r.kind as string,
      points: parseJson<[number, number][]>(r.shape, []), things: parseJson<HouseThing[]>(r.things, []),
      // The wall only needs to know whether a room has lights or a sensor, not which ones.
      lights: withEntities ? parseJson<string[]>(r.lights, []) : parseJson<string[]>(r.lights, []).map(() => ''),
      motion: withEntities ? parseJson<string[]>(r.motion, []) : parseJson<string[]>(r.motion, []).map(() => ''),
    })),
  }));
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const coord = (v: unknown, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(clamp(v, 0, max)) : null);

/** A room as sent by the editor or traced by Claude, cleaned: a name, a kind, 3 to 24 corners on the canvas, a few things. */
export function cleanRoom(raw: unknown, height: number): Omit<HouseRoom, 'id'> | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Row;
  const name = str(r.name, 40);
  if (!name) return null;
  const points = (Array.isArray(r.points) ? r.points : []).slice(0, 24)
    .map((p) => (Array.isArray(p) ? [coord(p[0], MAP_WIDTH), coord(p[1], height)] : [null, null]))
    .filter((p): p is [number, number] => p[0] != null && p[1] != null);
  if (points.length < 3) return null;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  if (Math.max(...xs) - Math.min(...xs) < 5 || Math.max(...ys) - Math.min(...ys) < 5) return null;
  const things = (Array.isArray(r.things) ? r.things : []).slice(0, 12).map((t) => (t && typeof t === 'object' ? t : {}) as Row)
    .filter((t) => (HOUSE_THINGS as readonly string[]).includes(t.kind as string))
    .map((t) => ({ kind: t.kind as string, x: coord(t.x, MAP_WIDTH) ?? 0, y: coord(t.y, height) ?? 0 }));
  const ids = (v: unknown, re: RegExp) => [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && re.test(x)))].slice(0, 12);
  return {
    name, kind: (HOUSE_ROOM_KINDS as readonly string[]).includes(r.kind as string) ? r.kind as string : 'room',
    points, things, lights: ids(r.lights, LIGHT_ID), motion: ids(r.motion, MOTION_ID),
  };
}

function floorRow(db: DatabaseSync, homeId: string, id: string): Row {
  const f = db.prepare('SELECT * FROM house_floors WHERE id = ? AND home_id = ?').get(id, homeId) as Row | undefined;
  if (!f) throw new HttpError(404, 'No such floor');
  return f;
}

/** Who may look at the map: parents and caregivers, and the family tablet (a kid on it too) once it's on the wall. */
function canSee(db: DatabaseSync, ctx: HomeCtx): void {
  if (ctx.actor.kind === 'parent') return;
  if (ctx.actor.kind === 'token') throw new HttpError(403, 'Not for tokens');
  if (!houseMapSettings(db, ctx.homeId).wall) throw new HttpError(403, 'The home map is not on the family wall');
}

// ---------- what the map shows right now ----------

export interface RoomLive { lightsOn: number; lights: number; motion: 'now' | 'recent' | null }
export interface HouseLive { linked: boolean; ok: boolean; rooms: Record<string, RoomLive> }

/** Footprints keep walking this long after a sensor goes quiet, fading out. */
export const RECENT_MS = 90_000;

export async function houseLive(db: DatabaseSync, homeId: string, now = Date.now()): Promise<HouseLive> {
  const link = hassLink(db, homeId);
  const rooms = db.prepare('SELECT id, lights, motion FROM house_rooms WHERE home_id = ?').all(homeId) as Row[];
  if (!link) return { linked: false, ok: false, rooms: {} };
  const states = await hassStates(db, homeId);
  const out: Record<string, RoomLive> = {};
  for (const r of rooms) {
    const lights = parseJson<string[]>(r.lights, []);
    const motion = parseJson<string[]>(r.motion, []);
    const lit = lights.filter((id) => states?.get(id)?.state === 'on').length;
    let m: RoomLive['motion'] = null;
    for (const id of motion) {
      const s = states?.get(id);
      if (s?.state === 'on') { m = 'now'; break; }
      const t = s?.changedAt ? Date.parse(s.changedAt) : NaN;
      if (s?.state === 'off' && Number.isFinite(t) && now - t < RECENT_MS) m = 'recent';
    }
    out[r.id as string] = { lightsOn: lit, lights: lights.length, motion: m };
  }
  return { linked: true, ok: !!states, rooms: out };
}

// ---------- routes ----------

export function houseMapRoutes(app: FastifyInstance, db: DatabaseSync): void {
  const base = '/api/homes/:homeId/house';

  // The map: settings, floors and rooms. Parents also get Home Assistant's address and the entity ids per room.
  app.get(base, async (req) => {
    const ctx = homeCtx(db, req);
    canSee(db, ctx);
    const parent = ctx.actor.kind === 'parent';
    const r = db.prepare('SELECT hass_url, hass_token FROM homes WHERE id = ?').get(ctx.homeId) as Row;
    const token = r.hass_token ? openKey(r.hass_token as string) : null;
    return {
      settings: houseMapSettings(db, ctx.homeId),
      hass: parent ? { url: (r.hass_url as string | null) ?? null, linked: !!(r.hass_url && token), tokenHint: token ? `…${token.slice(-4)}` : null } : null,
      canSwitch: parent || houseMapSettings(db, ctx.homeId).kidsLights,
      floors: floorsOf(db, ctx.homeId, parent),
    };
  });

  app.put(`${base}/settings`, async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    const b = (req.body ?? {}) as Partial<HouseMapSettings>;
    const cur = houseMapSettings(db, ctx.homeId);
    const next: HouseMapSettings = {
      style: b.style === undefined ? cur.style : MAP_STYLES.includes(b.style) ? b.style : (() => { throw new HttpError(400, 'Unknown map style'); })(),
      wall: b.wall === undefined ? cur.wall : !!b.wall,
      kidsLights: b.kidsLights === undefined ? cur.kidsLights : !!b.kidsLights,
      showPhoto: b.showPhoto === undefined ? cur.showPhoto : !!b.showPhoto,
    };
    db.prepare('UPDATE homes SET house_map = ? WHERE id = ?').run(JSON.stringify(next), ctx.homeId);
    return next;
  });

  // { url, token? } links Home Assistant (a blank token keeps the saved one); { url: null } unlinks it.
  app.put(`${base}/hass`, async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    const b = (req.body ?? {}) as { url?: unknown; token?: unknown };
    expireHassCache(ctx.homeId);
    if (b.url === null || b.url === '') {
      db.prepare('UPDATE homes SET hass_url = NULL, hass_token = NULL WHERE id = ?').run(ctx.homeId);
      return { linked: false };
    }
    const raw = str(b.url, 300);
    let url: URL;
    try { url = new URL(raw ?? ''); } catch { throw new HttpError(400, 'Home Assistant\'s address looks like http://homeassistant.local:8123'); }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new HttpError(400, 'Use an http:// or https:// address');
    const clean = `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
    const token = str(b.token, 1000);
    const had = (db.prepare('SELECT hass_token FROM homes WHERE id = ?').get(ctx.homeId) as Row).hass_token;
    if (!token && !had) throw new HttpError(400, 'Paste a long-lived access token from your Home Assistant profile');
    db.prepare('UPDATE homes SET hass_url = ?, hass_token = COALESCE(?, hass_token) WHERE id = ?').run(clean, token ? sealKey(token) : null, ctx.homeId);
    return { linked: true, url: clean };
  });

  // Tries the link: Home Assistant's name and version, and how many lights and motion sensors it has.
  app.post(`${base}/hass/test`, async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    const link = hassLink(db, ctx.homeId);
    if (!link) throw new HttpError(400, 'Link Home Assistant first');
    let res: Response;
    try { res = await hass(link, '/api/config'); } catch { throw new HttpError(502, `Couldn't reach Home Assistant at ${link.url} from the Den Duty server`); }
    if (res.status === 401 || res.status === 403) throw new HttpError(400, 'Home Assistant turned the token down. Make a new long-lived access token and paste it again.');
    if (!res.ok) throw new HttpError(502, `Home Assistant answered ${res.status}`);
    const conf = await res.json().catch(() => ({})) as Row;
    expireHassCache(ctx.homeId);
    const states = await hassStates(db, ctx.homeId);
    const ids = [...(states?.keys() ?? [])];
    return {
      ok: true, name: str(conf.location_name, 80), version: str(conf.version, 30),
      lights: ids.filter((id) => LIGHT_ID.test(id)).length, sensors: ids.filter((id) => MOTION_ID.test(id)).length,
    };
  });

  // What can go on the map: lights and switches, and binary sensors (motion, occupancy and presence first).
  app.get(`${base}/entities`, async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    if (!hassLink(db, ctx.homeId)) return { linked: false, lights: [], sensors: [] };
    expireHassCache(ctx.homeId);
    const states = await hassStates(db, ctx.homeId);
    if (!states) throw new HttpError(502, "Couldn't read Home Assistant's devices. Try the link in Settings → Apps → Home map.");
    const list = [...states.entries()].map(([id, s]) => ({ id, name: s.name, state: s.state, deviceClass: s.deviceClass }));
    const moving = (d: string | null) => d === 'motion' || d === 'occupancy' || d === 'presence';
    return {
      linked: true,
      lights: list.filter((e) => LIGHT_ID.test(e.id)).sort((a, b) => a.id.localeCompare(b.id)),
      sensors: list.filter((e) => MOTION_ID.test(e.id)).sort((a, b) => Number(moving(b.deviceClass)) - Number(moving(a.deviceClass)) || a.id.localeCompare(b.id)),
    };
  });

  // Lights on / off and footprints, per room.
  app.get(`${base}/live`, async (req) => {
    const ctx = homeCtx(db, req);
    canSee(db, ctx);
    return houseLive(db, ctx.homeId);
  });

  // { on?: boolean } switches every light in a room (no `on`: flip, off if any is on).
  app.post(`${base}/rooms/:roomId/lights`, async (req) => {
    const ctx = homeCtx(db, req);
    canSee(db, ctx);
    if (ctx.actor.kind !== 'parent' && !houseMapSettings(db, ctx.homeId).kidsLights) throw new HttpError(403, 'Ask a grown-up to switch the lights');
    const room = db.prepare('SELECT lights FROM house_rooms WHERE id = ? AND home_id = ?').get((req.params as { roomId: string }).roomId, ctx.homeId) as Row | undefined;
    if (!room) throw new HttpError(404, 'No such room');
    const lights = parseJson<string[]>(room.lights, []);
    if (!lights.length) throw new HttpError(400, 'This room has no lights on the map yet');
    const link = hassLink(db, ctx.homeId);
    if (!link) throw new HttpError(400, 'Home Assistant is not linked');
    let on = (req.body as { on?: unknown } | undefined)?.on;
    if (typeof on !== 'boolean') {
      const states = await hassStates(db, ctx.homeId);
      on = !lights.some((id) => states?.get(id)?.state === 'on');
    }
    for (const domain of ['light', 'switch']) {
      const ids = lights.filter((id) => id.startsWith(`${domain}.`));
      if (!ids.length) continue;
      let res: Response;
      try { res = await hass(link, `/api/services/${domain}/turn_${on ? 'on' : 'off'}`, { entity_id: ids }); } catch { throw new HttpError(502, "Couldn't reach Home Assistant"); }
      if (!res.ok) throw new HttpError(502, `Home Assistant answered ${res.status}`);
    }
    expireHassCache(ctx.homeId);
    return { on };
  });

  // ---- floors ----

  app.post(`${base}/floors`, { bodyLimit: 4 * 1024 * 1024 }, async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    const b = (req.body ?? {}) as { name?: unknown; aspect?: unknown };
    const n = (db.prepare('SELECT COUNT(*) AS n FROM house_floors WHERE home_id = ?').get(ctx.homeId) as Row).n as number;
    if (n >= MAX_FLOORS) throw new HttpError(400, `Up to ${MAX_FLOORS} floors`);
    const id = newId();
    const aspect = typeof b.aspect === 'number' && Number.isFinite(b.aspect) ? clamp(b.aspect, 0.3, 2) : 0.7;
    db.prepare('INSERT INTO house_floors (id, home_id, name, position, aspect) VALUES (?, ?, ?, ?, ?)')
      .run(id, ctx.homeId, str(b.name, 40) ?? (n ? `Floor ${n + 1}` : 'Main floor'), n, aspect);
    return floorsOf(db, ctx.homeId, true).find((f) => f.id === id);
  });

  // { name?, image?: a data: URL (the floor-plan picture; sets the canvas shape), aspect?, removeImage? }
  app.patch(`${base}/floors/:floorId`, { bodyLimit: 4 * 1024 * 1024 }, async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    const f = floorRow(db, ctx.homeId, (req.params as { floorId: string }).floorId);
    const b = (req.body ?? {}) as { name?: unknown; image?: unknown; aspect?: unknown; removeImage?: unknown; position?: unknown };
    const dir = imgDir(ctx.homeId);
    const dropOld = () => { if (f.image) fs.rmSync(path.join(dir, path.basename(f.image as string)), { force: true }); };
    if (b.name !== undefined) db.prepare('UPDATE house_floors SET name = ? WHERE id = ?').run(str(b.name, 40) ?? (f.name as string), f.id as string);
    if (typeof b.position === 'number' && Number.isInteger(b.position)) db.prepare('UPDATE house_floors SET position = ? WHERE id = ?').run(clamp(b.position, 0, 99), f.id as string);
    if (b.image !== undefined) {
      const img = decodePhoto(b.image);
      const file = `${f.id as string}-${Date.now().toString(36)}.${img.ext}`;
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, file), img.bytes);
      dropOld();
      db.prepare('UPDATE house_floors SET image = ? WHERE id = ?').run(file, f.id as string);
    } else if (b.removeImage) {
      dropOld();
      db.prepare('UPDATE house_floors SET image = NULL WHERE id = ?').run(f.id as string);
    }
    if (typeof b.aspect === 'number' && Number.isFinite(b.aspect)) {
      // A new shape squeezes the rooms to fit, so a picture with a different shape keeps the drawing on it.
      const aspect = clamp(b.aspect, 0.3, 2);
      const old = f.aspect as number;
      tx(db, () => {
        db.prepare('UPDATE house_floors SET aspect = ? WHERE id = ?').run(aspect, f.id as string);
        if (Math.abs(aspect - old) > 0.001) {
          const k = aspect / old;
          for (const r of db.prepare('SELECT id, shape, things FROM house_rooms WHERE floor_id = ?').all(f.id as string) as Row[]) {
            const pts = parseJson<[number, number][]>(r.shape, []).map(([x, y]) => [x, Math.round(y * k)]);
            const things = parseJson<HouseThing[]>(r.things, []).map((t) => ({ ...t, y: Math.round(t.y * k) }));
            db.prepare('UPDATE house_rooms SET shape = ?, things = ? WHERE id = ?').run(JSON.stringify(pts), JSON.stringify(things), r.id as string);
          }
        }
      });
    }
    return floorsOf(db, ctx.homeId, true).find((x) => x.id === f.id);
  });

  app.delete(`${base}/floors/:floorId`, async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    const f = floorRow(db, ctx.homeId, (req.params as { floorId: string }).floorId);
    if (f.image) fs.rmSync(path.join(imgDir(ctx.homeId), path.basename(f.image as string)), { force: true });
    db.prepare('DELETE FROM house_floors WHERE id = ?').run(f.id as string);
    return { ok: true };
  });

  app.get(`${base}/floors/:floorId/image`, async (req, reply) => {
    const ctx = homeCtx(db, req);
    canSee(db, ctx);
    const f = floorRow(db, ctx.homeId, (req.params as { floorId: string }).floorId);
    const file = f.image ? path.join(imgDir(ctx.homeId), path.basename(f.image as string)) : null;
    if (!file || !fs.existsSync(file)) throw new HttpError(404, 'No picture for this floor');
    return reply.header('content-type', MIME[path.extname(file).slice(1)] ?? 'application/octet-stream')
      .header('cache-control', 'private, max-age=86400').header('x-content-type-options', 'nosniff').send(fs.readFileSync(file));
  });

  // { rooms: [...] } replaces every room on a floor (the editor saves the whole floor at once).
  app.put(`${base}/floors/:floorId/rooms`, async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    const f = floorRow(db, ctx.homeId, (req.params as { floorId: string }).floorId);
    const raw = (req.body as { rooms?: unknown } | undefined)?.rooms;
    if (!Array.isArray(raw)) throw new HttpError(400, 'Send the rooms');
    if (raw.length > MAX_ROOMS) throw new HttpError(400, `Up to ${MAX_ROOMS} rooms on a floor`);
    const height = heightOf(f.aspect as number);
    const mine = new Set((db.prepare('SELECT id FROM house_rooms WHERE floor_id = ?').all(f.id as string) as Row[]).map((r) => r.id as string));
    tx(db, () => {
      db.prepare('DELETE FROM house_rooms WHERE floor_id = ?').run(f.id as string);
      raw.forEach((r, i) => {
        const room = cleanRoom(r, height);
        if (!room) throw new HttpError(400, `Room ${i + 1} needs a name and at least three corners`);
        const keep = (r as Row).id;
        const id = typeof keep === 'string' && mine.has(keep) ? keep : newId();
        db.prepare('INSERT INTO house_rooms (id, home_id, floor_id, name, kind, shape, things, lights, motion, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .run(id, ctx.homeId, f.id as string, room.name, room.kind, JSON.stringify(room.points), JSON.stringify(room.things), JSON.stringify(room.lights), JSON.stringify(room.motion), i);
      });
    });
    return floorsOf(db, ctx.homeId, true).find((x) => x.id === f.id);
  });

  // The whole map as a file (floors and rooms, without pictures), to keep or to load into another home.
  app.get(`${base}/export`, async (req, reply) => {
    const ctx = homeCtx(db, req, 'parent');
    const floors = floorsOf(db, ctx.homeId, true).map((f) => ({
      name: f.name, aspect: f.aspect, rooms: f.rooms.map(({ name, kind, points, things, lights, motion }) => ({ name, kind, points, things, lights, motion })),
    }));
    return reply.header('content-disposition', 'attachment; filename="home-map.json"').send({ denDutyHouseMap: 1, floors });
  });

  // { floors: [...] (as exported), replace?: true } adds the floors, or swaps every floor for them.
  app.post(`${base}/import`, { bodyLimit: 1024 * 1024 }, async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    const b = (req.body ?? {}) as { floors?: unknown; replace?: unknown };
    if (!Array.isArray(b.floors) || !b.floors.length) throw new HttpError(400, "That file doesn't have a home map in it");
    const have = b.replace ? 0 : (db.prepare('SELECT COUNT(*) AS n FROM house_floors WHERE home_id = ?').get(ctx.homeId) as Row).n as number;
    if (have + b.floors.length > MAX_FLOORS) throw new HttpError(400, `Up to ${MAX_FLOORS} floors`);
    const floors = b.floors.map((raw, i) => {
      const f = (raw && typeof raw === 'object' ? raw : {}) as Row;
      const aspect = typeof f.aspect === 'number' && Number.isFinite(f.aspect) ? clamp(f.aspect, 0.3, 2) : 0.7;
      const list = Array.isArray(f.rooms) ? f.rooms : [];
      if (list.length > MAX_ROOMS) throw new HttpError(400, `Up to ${MAX_ROOMS} rooms on a floor`);
      const rooms = list.map((r, j) => {
        const room = cleanRoom(r, heightOf(aspect));
        if (!room) throw new HttpError(400, `Floor ${i + 1}, room ${j + 1} needs a name and at least three corners`);
        return room;
      });
      return { name: str(f.name, 40) ?? `Floor ${i + 1}`, aspect, rooms };
    });
    tx(db, () => {
      if (b.replace) {
        for (const f of db.prepare('SELECT image FROM house_floors WHERE home_id = ? AND image IS NOT NULL').all(ctx.homeId) as Row[]) {
          fs.rmSync(path.join(imgDir(ctx.homeId), path.basename(f.image as string)), { force: true });
        }
        db.prepare('DELETE FROM house_floors WHERE home_id = ?').run(ctx.homeId);
      }
      floors.forEach((f, i) => {
        const id = newId();
        db.prepare('INSERT INTO house_floors (id, home_id, name, position, aspect) VALUES (?, ?, ?, ?, ?)').run(id, ctx.homeId, f.name, have + i, f.aspect);
        f.rooms.forEach((r, j) => {
          db.prepare('INSERT INTO house_rooms (id, home_id, floor_id, name, kind, shape, things, lights, motion, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .run(newId(), ctx.homeId, id, r.name, r.kind, JSON.stringify(r.points), JSON.stringify(r.things), JSON.stringify(r.lights), JSON.stringify(r.motion), j);
        });
      });
    });
    return { floors: floorsOf(db, ctx.homeId, true) };
  });

  // Claude traces the floor's picture into rooms (needs AI ideas on). Nothing is saved: the editor shows the
  // tracing to fix up, and saving it replaces the floor's rooms.
  app.post(`${base}/floors/:floorId/trace`, async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    const f = floorRow(db, ctx.homeId, (req.params as { floorId: string }).floorId);
    const file = f.image ? path.join(imgDir(ctx.homeId), path.basename(f.image as string)) : null;
    if (!file || !fs.existsSync(file)) throw new HttpError(400, 'Add a floor-plan picture first');
    const ext = path.extname(file).slice(1);
    const height = heightOf(f.aspect as number);
    const traced: TracedRoom[] = await traceFloorPlan(db, ctx.homeId, { mediaType: MIME[ext] ?? 'image/jpeg', data: fs.readFileSync(file).toString('base64') }, height);
    const rooms = traced.slice(0, MAX_ROOMS).map((r) => cleanRoom({ ...r, lights: [], motion: [] }, height)).filter((r): r is NonNullable<typeof r> => !!r);
    if (!rooms.length) throw new HttpError(422, "Claude couldn't find rooms in that picture. Try a clearer, straight-on photo, or draw the rooms yourself.");
    return { rooms };
  });
}
