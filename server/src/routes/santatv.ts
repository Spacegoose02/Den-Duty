// Santa TV: the sleigh tracker as a live TV channel. Parents set it up in Settings → Holiday mode → Santa TV; TV apps
// (BingeBandit, Plex, Jellyfin, VLC…) tune in with the M3U link, whose secret part parents can reset.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { homeCtx } from '../auth.ts';
import { config } from '../config.ts';
import type { Row } from '../db.ts';
import { HttpError, parseJson, randomToken } from '../util.ts';
import { homeInfo, homeToday } from '../chores.ts';
import { holidaySettings } from './holiday.ts';
import { weatherLink } from './weather.ts';
import { sleighRoute } from '../../../shared/holiday.ts';
import { isLang } from '../../../shared/languages.ts';
import { CLIP_WHEN, MAX_CLIPS, UPLOAD_MAX, cleanSantaTv, m3u, northPoleCamClips, uploadName, xmltv, type ClipWhen, type SantaTvSettings } from '../../../shared/santatv.ts';
import type { Readable } from 'node:stream';
import { Channel, crawlWeather } from '../santatv/channel.ts';
import { ClipStore } from '../santatv/clips.ts';
import { logoSvg, png } from '../santatv/frames.ts';
import { Picture, encodePng } from '../santatv/picture.ts';

export function santaTvSettings(db: DatabaseSync, homeId: string): SantaTvSettings {
  const r = db.prepare('SELECT santa_tv FROM homes WHERE id = ?').get(homeId) as Row | undefined;
  const raw = parseJson(r?.santa_tv, null) as Record<string, unknown> | null;
  const token = typeof raw?.token === 'string' && raw.token.length >= 20 ? raw.token : randomToken(18);
  const s = cleanSantaTv(raw, token);
  if (raw?.token !== token) db.prepare('UPDATE homes SET santa_tv = ? WHERE id = ?').run(JSON.stringify(s), homeId);
  return s;
}

const tools: Record<string, Promise<boolean>> = {};
const has = (cmd: string) => (tools[cmd] ??= new Promise((r) => execFile(cmd, ['-version'], (e) => r(!e || (e as NodeJS.ErrnoException).code !== 'ENOENT'))));

/** The address TV apps reach Den Duty at: PUBLIC_URL when it's set, otherwise the one the request came in on. */
function baseUrl(req: FastifyRequest): string {
  if (process.env.PUBLIC_URL) return config.publicUrl;
  const proto = String(req.headers['x-forwarded-proto'] ?? req.protocol).split(',')[0].trim() || 'http';
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? 'localhost').split(',')[0].trim();
  return `${proto}://${host}`;
}

export function santaTvRoutes(app: FastifyInstance, db: DatabaseSync): void {
  let store: ClipStore | null = null;
  const clips = () => (store ??= new ClipStore(config.dataDir));
  const channels = new Map<string, Channel>();
  const load = (homeId: string) => santaTvSettings(db, homeId);
  app.addHook('onClose', async () => { for (const c of channels.values()) c.stop(); });

  const byToken = (token: string): { homeId: string; s: SantaTvSettings } => {
    if (!/^[\w-]{20,}$/.test(token)) throw new HttpError(404, 'No channel here');
    const r = db.prepare("SELECT id FROM homes WHERE json_extract(santa_tv, '$.token') = ?").get(token) as Row | undefined;
    if (!r) throw new HttpError(404, 'No channel here (the link may have been reset)');
    const s = load(r.id as string);
    if (!s.on) throw new HttpError(404, 'Santa TV is off. Turn it on in Settings → Holiday mode.');
    return { homeId: r.id as string, s };
  };
  const routeFor = (homeId: string) => {
    const home = homeInfo(db, homeId);
    return { home, route: sleighRoute(holidaySettings(db, homeId), home.timezone, homeToday(home), isLang(home.language) ? home.language : 'en') };
  };

  const view = (homeId: string) => {
    const s = load(homeId);
    const st = clips();
    const home = homeInfo(db, homeId);
    const hs = holidaySettings(db, homeId);
    const np = northPoleCamClips(hs, home.timezone, new Date());
    const npReady = np.filter((c) => st.peek(c.url).state === 'ready').length;
    return {
      settings: s,
      links: { m3u: `/api/santa-tv/${s.token}.m3u`, guide: `/api/santa-tv/${s.token}.xml`, stream: `/api/santa-tv/${s.token}/live.m3u8` },
      clips: Object.fromEntries(s.clips.map((c) => {
        const f = st.status(c.url);
        return [c.id, { state: f.state, live: !!f.live, seconds: f.duration ? Math.round(f.duration) : null, error: f.error ?? null }];
      })),
      northPoleCams: { mode: hs.cams, ready: npReady, total: np.length },
      folder: st.dropDir,
      uploadMax: UPLOAD_MAX,
      weatherLinked: !!weatherLink(db, homeId).url,
      channel: channels.get(homeId)?.status() ?? { running: false },
    };
  };
  const withTools = async (homeId: string) => ({ ...view(homeId), tools: { ffmpeg: await has('ffmpeg'), ytdlp: await has('yt-dlp') } });

  // ---------- parents ----------

  app.get('/api/homes/:homeId/santa-tv', async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    return withTools(ctx.homeId);
  });

  app.put('/api/homes/:homeId/santa-tv', async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    if (ctx.access === 'caregiver') throw new HttpError(403, 'Ask a parent to change Santa TV');
    const cur = load(ctx.homeId);
    const s = cleanSantaTv({ ...cur, ...(req.body as object ?? {}) }, cur.token);
    db.prepare('UPDATE homes SET santa_tv = ? WHERE id = ?').run(JSON.stringify(s), ctx.homeId);
    if (!s.on) { channels.get(ctx.homeId)?.stop(); channels.delete(ctx.homeId); }
    if (cur.clips.some((c) => uploadName(c.url) && !s.clips.some((n) => n.url === c.url))) pruneUploads();
    return withTools(ctx.homeId);
  });

  /** Deletes uploaded videos that no home's clips use any more. */
  const pruneUploads = () => {
    const inUse = new Set<string>();
    for (const r of db.prepare("SELECT santa_tv FROM homes WHERE santa_tv LIKE '%upload:%'").all() as Row[]) {
      const raw = parseJson(r.santa_tv, null) as { clips?: { url?: unknown }[] } | null;
      for (const c of raw?.clips ?? []) if (typeof c?.url === 'string') inUse.add(c.url);
    }
    clips().pruneUploads(inUse);
  };

  // Upload a video as a clip: the file is the body (streamed to disk, never held in memory), and the clip's name,
  // city and when it plays come in the query. The clip is added to the list straight away.
  app.register(async (scope) => {
    scope.addContentTypeParser('application/octet-stream', (_req, payload, done) => done(null, payload));
    scope.post('/api/homes/:homeId/santa-tv/clips/upload', { bodyLimit: UPLOAD_MAX }, async (req) => {
      const ctx = homeCtx(db, req, 'parent');
      if (ctx.access === 'caregiver') throw new HttpError(403, 'Ask a parent to add clips');
      const q = req.query as { ext?: string; title?: string; city?: string; when?: string };
      const cur = load(ctx.homeId);
      if (cur.clips.length >= MAX_CLIPS) throw new HttpError(400, `Santa TV holds ${MAX_CLIPS} clips at most. Remove one first.`);
      const body = req.body as Readable | undefined;
      if (!body || typeof body.pipe !== 'function') throw new HttpError(400, 'Send the video file as the body');
      let saved;
      try { saved = await clips().saveUpload(body, String(q.ext ?? '')); } catch (e) { throw new HttpError(400, (e as Error).message); }
      const when: ClipWhen = CLIP_WHEN.includes(q.when as ClipWhen) ? q.when as ClipWhen : 'any';
      const clip = { id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, url: saved.url, title: String(q.title ?? '').trim() || 'Santa cam', city: String(q.city ?? '').trim(), start: null, when };
      const s = cleanSantaTv({ ...cur, clips: [...cur.clips, clip] }, cur.token);
      db.prepare('UPDATE homes SET santa_tv = ? WHERE id = ?').run(JSON.stringify(s), ctx.homeId);
      return withTools(ctx.homeId);
    });
  });

  app.post('/api/homes/:homeId/santa-tv/reset-link', async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    if (ctx.access === 'caregiver') throw new HttpError(403, 'Ask a parent to reset the link');
    const s = { ...load(ctx.homeId), token: randomToken(18) };
    db.prepare('UPDATE homes SET santa_tv = ? WHERE id = ?').run(JSON.stringify(s), ctx.homeId);
    channels.get(ctx.homeId)?.stop();
    channels.delete(ctx.homeId);
    return withTools(ctx.homeId);
  });

  app.post('/api/homes/:homeId/santa-tv/clips/:id/retry', async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    const c = load(ctx.homeId).clips.find((x) => x.id === (req.params as { id: string }).id);
    if (!c) throw new HttpError(404, 'That clip is gone');
    clips().retry(c.url);
    return withTools(ctx.homeId);
  });

  // Play a clip on the channel right away, to try it out.
  app.post('/api/homes/:homeId/santa-tv/clips/:id/play', async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    const ch = channels.get(ctx.homeId);
    if (!ch?.isRunning) throw new HttpError(409, "Nobody's watching Santa TV right now. Tune in first, then try again.");
    ch.playNext = (req.params as { id: string }).id;
    return { ok: true };
  });

  // Over to Weather Scout's channel right away, to try it out.
  app.post('/api/homes/:homeId/santa-tv/weather/play', async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    const ch = channels.get(ctx.homeId);
    if (!ch?.isRunning) throw new HttpError(409, "Nobody's watching Santa TV right now. Tune in first, then try again.");
    if (!ch.playWeather()) throw new HttpError(409, 'Link Weather Scout in Settings and turn on weather breaks first.');
    return { ok: true };
  });

  // A still of the channel: now, at a given moment (?at=ISO time), or on the big night (?at=night).
  const previews = new Picture();
  app.get('/api/homes/:homeId/santa-tv/preview.png', async (req, reply) => {
    const ctx = homeCtx(db, req, 'parent');
    const q = req.query as { at?: string };
    const { home, route } = routeFor(ctx.homeId);
    // "night": an hour before Santa reaches home.
    const at = q.at === 'night' ? new Date(Date.parse(`${route.night}T00:00:00Z`) + (route.homeT - 60) * 60e3) : q.at ? new Date(q.at) : new Date();
    if (Number.isNaN(at.getTime())) throw new HttpError(400, 'Pick a time');
    const s = load(ctx.homeId);
    const weather = s.weather ? await crawlWeather(db, ctx.homeId, route.homeName) : null;
    const f = { route, now: at, timeZone: home.timezone, lang: isLang(home.language) ? home.language : 'en' as const, practice: s.practice, weather, news: s.news };
    const frame = await previews.tracker(f, (at.getTime() / 1000) % 3600);
    return reply.type('image/png').header('cache-control', 'no-store').send(encodePng(frame));
  });

  // ---------- TV apps ----------

  let logo: Buffer | null = null;
  app.get('/api/santa-tv/logo.png', async (_req, reply) => {
    logo ??= png(logoSvg());
    return reply.type('image/png').header('cache-control', 'public, max-age=86400').send(logo);
  });

  // <token>.m3u (the playlist to add to a TV app) and <token>.xml (its guide).
  app.get('/api/santa-tv/:file', async (req, reply) => {
    const file = (req.params as { file: string }).file;
    const m = /^(.+)\.(m3u8?|xml)$/.exec(file);
    if (!m) throw new HttpError(404, 'No channel here');
    const { homeId, s } = byToken(m[1]);
    if (m[2] === 'xml') return reply.type('application/xml; charset=utf-8').header('cache-control', 'no-cache').send(xmltv(routeFor(homeId).route, new Date()));
    return reply.type('audio/x-mpegurl; charset=utf-8').header('cache-control', 'no-cache').send(m3u(baseUrl(req), s.token));
  });

  const channelFor = (homeId: string) => {
    let ch = channels.get(homeId);
    if (!ch) { ch = new Channel(db, homeId, clips(), load); channels.set(homeId, ch); }
    ch.lastSeen = Date.now();
    return ch;
  };

  // The live stream. Asking for it starts the channel; it stops a minute after the last viewer.
  app.get('/api/santa-tv/:token/live.m3u8', async (req, reply) => {
    const { homeId } = byToken((req.params as { token: string }).token);
    const ch = channelFor(homeId);
    if (!ch.isRunning) {
      if (!(await has('ffmpeg'))) throw new HttpError(503, "Santa TV needs ffmpeg, and it isn't installed on this server");
      ch.start();
    }
    // The first two-second piece takes a moment after a start.
    for (let i = 0; i < 100 && !fs.existsSync(ch.playlist); i++) {
      if (!ch.isRunning) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    if (!fs.existsSync(ch.playlist)) throw new HttpError(503, ch.status().error ?? 'Santa TV is warming up. Try again in a few seconds.');
    return reply.type('application/vnd.apple.mpegurl').header('cache-control', 'no-cache').send(fs.readFileSync(ch.playlist));
  });

  app.get('/api/santa-tv/:token/:seg', async (req, reply) => {
    const { token, seg } = req.params as { token: string; seg: string };
    if (!/^seg_\d{6}\.ts$/.test(seg)) throw new HttpError(404, 'No such piece');
    const { homeId } = byToken(token);
    const ch = channelFor(homeId);
    const file = path.join(ch.dir, seg);
    if (!fs.existsSync(file)) throw new HttpError(404, 'That piece has gone by');
    return reply.type('video/mp2t').header('cache-control', 'public, max-age=60').send(fs.readFileSync(file));
  });
}
