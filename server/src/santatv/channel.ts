// Santa TV's live stream for one home. While someone is watching, Den Duty draws the tracker 10 times a second,
// plays a clip in its camera window every so often (or a city's clip when Santa lands there), and pipes the pictures into
// ffmpeg, which adds the radio and writes a rolling HLS playlist. Nobody watching for a minute: it stops.
import { spawn, type ChildProcess, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type { Writable } from 'node:stream';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { homeInfo, homeToday } from '../chores.ts';
import { holidaySettings } from '../routes/holiday.ts';
import { homeWeather, weatherLink } from '../routes/weather.ts';
import { sleighRoute, type HolidaySettings, type SleighRoute } from '../../../shared/holiday.ts';
import { isLang, type Lang } from '../../../shared/languages.ts';
import {
  CRAWL_SPEEDS, PRACTICE_STRETCH, WEATHER_THEMES, cityMatches, clipWindow, northPoleCamClips, playsNow, sleighWeatherLine, stopLabel, weatherBreakDue, weatherStreamUrl, type SantaTvSettings,
} from '../../../shared/santatv.ts';
import { CAM, H, W, scene, type FrameInput } from './frames.ts';
import { Picture, camWipe, over } from './picture.ts';
import type { ClipStore, Playable } from './clips.ts';

export const FPS = 20;
/** The sound: 48 kHz, stereo, 16-bit. */
const RATE = 48000;
const AUDIO_FRAME = (RATE / FPS) * 4;
const AUDIO_MAX = RATE * 4 * 4;
const SILENCE = Buffer.alloc(AUDIO_FRAME);
/** How long to wait before trying a radio that stopped again. */
const RADIO_RETRY = 30_000;
const FRAME = W * H * 4;
/** Seconds without a viewer before the stream stops. */
const IDLE = 60;
/** A clip that hasn't sent a picture after this long is skipped. */
const CLIP_WAIT = 15_000;

interface Ctx { route: SleighRoute; hs: HolidaySettings; timeZone: string; lang: Lang; s: SantaTvSettings; /** Weather Scout's channel, when weather breaks are on and it's linked. */ weatherStream: string | null }
/** How often the crawl's weather line is looked at again (Weather Scout's answer is cached a few minutes anyway). */
const WEATHER_EVERY = 5 * 60_000;

export class Channel {
  readonly dir: string;
  lastSeen = Date.now();
  /** Why the radio isn't playing, if it isn't. */
  radioError: string | null = null;
  error: string | null = null;
  /** Why the last weather break didn't come through, if it didn't. */
  weatherError: string | null = null;
  private enc: ChildProcess | null = null;
  private encIn: Writable | null = null;
  private encAudio: Writable | null = null;
  private running = false;
  private t0 = 0;
  private written = 0;
  private last: Buffer = Buffer.alloc(FRAME);
  /** The last picture was the tracker's (so the crawl can slide on over it). */
  private lastTracker = false;
  private picture = new Picture();
  private ctx: Ctx | null = null;
  private ctxAt = 0;
  /** The radio, decoded to raw sound by its own ffmpeg, so a radio that drops never stops the picture. */
  private radio: { url: string; proc: ChildProcess; chunks: Buffer[]; len: number; playing: boolean } | null = null;
  private radioRetryAt = 0;
  // What's on.
  private mode: 'tracker' | 'clip' = 'tracker';
  private segEnd = 0;
  private rotation = 0;
  /** Breaks so far, to make every few of them a weather break. */
  private breaks = 0;
  private weatherLine: string | null = null;
  private weatherAt = 0;
  private cursors = new Map<string, number>();
  private fired = new Set<string>();
  private queued: Playable[] = [];
  private clip: { p: Playable; dec: ChildProcessWithoutNullStreams; frames: Buffer[]; partial: Buffer[]; partialLen: number; started: number; first: number | null; done: boolean; size: number } | null = null;
  /** Ask for one clip next, from the settings card's "Play now". */
  playNext: string | null = null;
  /** When the camera window last switched between tracker and clip, for a brief wipe transition. */
  private switchAt = 0;

  private db: DatabaseSync;
  readonly homeId: string;
  private clips: ClipStore;
  private load: (homeId: string) => SantaTvSettings;

  constructor(db: DatabaseSync, homeId: string, clips: ClipStore, load: (homeId: string) => SantaTvSettings) {
    this.db = db;
    this.homeId = homeId;
    this.clips = clips;
    this.load = load;
    this.dir = path.join(os.tmpdir(), 'den-duty-santa-tv', homeId.replace(/[^\w-]/g, '_'));
  }

  get playlist(): string { return path.join(this.dir, 'live.m3u8'); }
  get isRunning(): boolean { return this.running; }

  /** The route, settings and language, looked at again every few seconds so changes show up without a restart. */
  private context(): Ctx {
    if (this.ctx && Date.now() - this.ctxAt < 5000) return this.ctx;
    const home = homeInfo(this.db, this.homeId);
    const hs = holidaySettings(this.db, this.homeId);
    const lang: Lang = isLang(home.language) ? home.language : 'en';
    const route = sleighRoute(hs, home.timezone, homeToday(home), lang);
    const s = this.load(this.homeId);
    const link = weatherLink(this.db, this.homeId);
    const weatherStream = s.weather && link.url ? weatherStreamUrl(link.url, link.key, s.weatherTheme) : null;
    this.ctx = { route, hs, timeZone: home.timezone, lang, s, weatherStream };
    this.ctxAt = Date.now();
    if (Date.now() - this.weatherAt > WEATHER_EVERY) {
      this.weatherAt = Date.now();
      if (s.weather) void crawlWeather(this.db, this.homeId, route.homeName).then((line) => { this.weatherLine = line; });
      else this.weatherLine = null;
    }
    return this.ctx;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.error = null;
    fs.rmSync(this.dir, { recursive: true, force: true });
    fs.mkdirSync(this.dir, { recursive: true });
    this.spawnEncoder();
    void this.loop();
  }

  stop(): void {
    this.running = false;
    this.endClip();
    this.stopRadio();
    const enc = this.enc;
    this.enc = null;
    if (enc) { this.encIn?.destroy(); this.encAudio?.destroy(); enc.kill('SIGTERM'); setTimeout(() => enc.kill('SIGKILL'), 3000).unref(); }
    fs.rmSync(this.dir, { recursive: true, force: true });
  }

  private spawnEncoder(): void {
    // Pictures come in on stdin and sound on a fourth pipe, both written here frame by frame, so they always keep time
    // with each other. The options are the rawvideo and s16le demuxers' own, which every ffmpeg since 5.1 knows.
    const args = [
      '-hide_banner', '-loglevel', 'error',
      // Both are fully described, so there's nothing to probe (probing would wait for seconds of them to arrive).
      '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${W}x${H}`, '-framerate', String(FPS), '-probesize', '32', '-analyzeduration', '0', '-i', 'pipe:0',
      '-f', 's16le', '-sample_rate', String(RATE), '-ch_layout', 'stereo', '-probesize', '32', '-analyzeduration', '0', '-i', 'pipe:3',
      '-map', '0:v', '-map', '1:a',
      '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-profile:v', 'main', '-pix_fmt', 'yuv420p',
      '-g', String(FPS * 2), '-keyint_min', String(FPS * 2), '-sc_threshold', '0', '-b:v', '2500k', '-maxrate', '3000k', '-bufsize', '6000k',
      '-c:a', 'aac', '-b:a', '128k',
      '-f', 'hls', '-hls_time', '2', '-hls_list_size', '10',
      '-hls_flags', 'delete_segments+independent_segments+omit_endlist+temp_file',
      '-hls_segment_filename', path.join(this.dir, 'seg_%06d.ts'), this.playlist,
    ];
    let err = '';
    const enc = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'pipe', 'pipe'] });
    this.enc = enc;
    this.encIn = enc.stdin as Writable;
    this.encAudio = enc.stdio[3] as Writable;
    this.t0 = Date.now();
    this.written = 0;
    enc.stderr!.on('data', (d) => { if (err.length < 8000) err += d; });
    this.encIn.on('error', () => { /* the encoder went away; 'close' deals with it */ });
    this.encAudio.on('error', () => { /* same */ });
    enc.on('error', (e) => { this.error = (e as NodeJS.ErrnoException).code === 'ENOENT' ? "ffmpeg isn't installed" : e.message; });
    enc.on('close', (code) => {
      if (this.enc !== enc) return;
      this.enc = null;
      if (!this.running) return;
      this.error = ffmpegError(err) ?? `ffmpeg stopped (${code})`;
      if (this.error === "ffmpeg isn't installed") { this.running = false; return; }
      setTimeout(() => { if (this.running && !this.enc) this.spawnEncoder(); }, 2000);
    });
  }

  /** Starts (or restarts) the radio, decoded to 48 kHz stereo and kept a few seconds ahead. */
  private startRadio(url: string): void {
    this.stopRadio();
    let err = '';
    const proc = spawn('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-nostdin',
      ...(/^https?:/i.test(url) ? ['-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '10', '-rw_timeout', '20000000'] : []),
      '-i', url, '-vn', '-f', 's16le', '-ar', String(RATE), '-ac', '2', 'pipe:1',
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
    const r = { url, proc, chunks: [] as Buffer[], len: 0, playing: false };
    this.radio = r;
    proc.stderr!.on('data', (d) => { if (err.length < 8000) err += d; });
    proc.stdout!.on('data', (d: Buffer) => {
      r.chunks.push(d);
      r.len += d.length;
      if (this.radioError) this.radioError = null;
      // Keep a few seconds ready and no more: wait to read on (a station's burst, or a plain file read at full speed).
      if (r.len > AUDIO_MAX) proc.stdout!.pause();
    });
    proc.on('error', (e) => { this.radioError = (e as NodeJS.ErrnoException).code === 'ENOENT' ? "ffmpeg isn't installed" : e.message; });
    proc.on('close', (code) => {
      if (this.radio !== r) return;
      this.radio = null;
      this.radioError = ffmpegError(err) ?? `the radio stopped (${code})`;
      this.radioRetryAt = Date.now() + RADIO_RETRY;
    });
  }

  private stopRadio(): void {
    const r = this.radio;
    this.radio = null;
    if (r) { r.proc.stdout?.destroy(); r.proc.kill('SIGKILL'); }
  }

  /** One frame's worth of sound: the radio's, or quiet while it isn't there (or is catching up). */
  private audioChunk(): Buffer {
    const r = this.radio;
    if (!r || (!r.playing && r.len < AUDIO_FRAME * (FPS / 2))) return SILENCE;
    if (r.len < AUDIO_FRAME) { r.playing = false; return SILENCE; } // ran dry: wait for half a second again
    r.playing = true;
    const out = Buffer.allocUnsafe(AUDIO_FRAME);
    let at = 0;
    while (at < AUDIO_FRAME) {
      const c = r.chunks[0];
      const n = Math.min(c.length, AUDIO_FRAME - at);
      c.copy(out, at, 0, n);
      at += n;
      if (n === c.length) r.chunks.shift(); else r.chunks[0] = c.subarray(n);
    }
    r.len -= AUDIO_FRAME;
    if (r.len < AUDIO_MAX / 2) r.proc.stdout?.resume();
    return out;
  }

  /** Writes a frame and its sound, waiting (briefly) when ffmpeg is behind. */
  private async write(frame: Buffer): Promise<void> {
    const vin = this.encIn, ain = this.encAudio;
    if (!this.enc || !vin || vin.destroyed || !ain || ain.destroyed) return;
    ain.write(this.audioChunk());
    if (!vin.write(frame)) {
      await new Promise<void>((resolve) => {
        const done = () => { clearTimeout(t); vin.off('drain', done); resolve(); };
        const t = setTimeout(done, 1000);
        vin.once('drain', done);
      });
    }
    this.written++;
  }

  private async loop(): Promise<void> {
    while (this.running) {
      if (Date.now() - this.lastSeen > IDLE * 1000) { this.stop(); return; }
      if (!this.enc) { await sleep(200); continue; }
      // The radio was changed in Settings, or it's time to try it again after it dropped.
      const wantRadio = this.context().s.radioUrl;
      if (!wantRadio) { if (this.radio) this.stopRadio(); this.radioError = null; }
      else if (this.radio ? this.radio.url !== wantRadio : Date.now() >= this.radioRetryAt) this.startRadio(wantRadio);
      const due = Math.floor(((Date.now() - this.t0) * FPS) / 1000);
      if (this.written >= due) { await sleep(Math.max(1, this.t0 + ((this.written + 1) * 1000) / FPS - Date.now())); continue; }
      try {
        this.last = await this.frame();
      } catch (e) {
        this.error = (e as Error).message;
      }
      await this.write(this.last);
      // Fell behind (a slow moment): repeat the picture to keep time with the sound.
      const now = Math.floor(((Date.now() - this.t0) * FPS) / 1000);
      for (let n = 0; this.written < now - 1 && n < FPS; n++) await this.write(this.last);
      if (this.written < now - FPS * 5) { this.t0 = Date.now() - (this.written * 1000) / FPS; }
    }
  }

  private input(ctx: Ctx, now: Date): FrameInput {
    return { route: ctx.route, now, timeZone: ctx.timeZone, lang: ctx.lang, practice: ctx.s.practice, weather: this.weatherLine, news: ctx.s.news };
  }

  /** The next picture: a clip's, or the tracker's (drawn at 10 a second; in between, only the crawl moves on). */
  private async frame(): Promise<Buffer> {
    const ctx = this.context();
    const nowMs = Date.now();
    const now = new Date(nowMs);
    const f = this.input(ctx, now);
    const sec = (nowMs - this.t0) / 1000;
    await this.schedule(ctx, f, nowMs);
    if (this.mode === 'clip' && this.clip) {
      const c = this.clip;
      const pic = c.frames.shift();
      if (pic) {
        if (c.first == null) { c.first = nowMs; this.switchAt = nowMs; }
        if (c.frames.length < 10) c.dec.stdout.resume();
        this.lastTracker = false;
        if (c.p.weather) {
          // Weather Scout's channel fills the screen, with a little Santa TV tag on it.
          const tag = await this.picture.weatherLayer(f, sec);
          over(pic, tag.pixels);
          return pic;
        }
        // A clip plays in the camera window, with the radar and the counters carrying on around it.
        const out = await this.picture.tracker(f, sec, this.written * CRAWL_SPEEDS[ctx.s.crawlSpeed].step, { title: c.p.title, city: c.p.city || undefined, pixels: pic });
        const wipeU = (nowMs - this.switchAt) / 350;
        if (wipeU > 0 && wipeU < 1) camWipe(out, wipeU);
        return out;
      }
      // Still waiting for the clip's first picture: keep the tracker going.
      if (c.first != null) return this.last;
    }
    const wipeU = (nowMs - this.switchAt) / 350;
    if (this.written % 2 === 1 && this.lastTracker && !(wipeU > 0 && wipeU < 1)) {
      return this.picture.slideCrawl(this.last, this.written * CRAWL_SPEEDS[ctx.s.crawlSpeed].step) ?? this.last;
    }
    const pic = await this.picture.tracker(f, sec, this.written * CRAWL_SPEEDS[ctx.s.crawlSpeed].step);
    if (wipeU > 0 && wipeU < 1) camWipe(pic, wipeU);
    this.lastTracker = true;
    return pic;
  }

  /** Decides what's on: the tracker, the next clip in the rotation, or a city's clip when Santa lands there. */
  private async schedule(ctx: Ctx, f: FrameInput, nowMs: number): Promise<void> {
    const camPool = ctx.s.northPoleCams ? northPoleCamClips(ctx.hs, ctx.timeZone, f.now) : [];
    const clips = await this.clips.playable([...ctx.s.clips, ...camPool]);
    if (this.mode === 'clip') {
      const c = this.clip;
      const len = c?.p.weather?.sec ?? ctx.s.clipSec;
      const finished = !c || (c.first == null ? nowMs - c.started > CLIP_WAIT : nowMs - c.first > len * 1000) || (c.done && c.frames.length === 0 && c.first != null);
      if (!finished) return;
      this.endClip();
      this.mode = 'tracker';
      this.switchAt = nowMs;
      this.segEnd = nowMs + ctx.s.every * 1000;
    }
    // Clips for the big night play only on the real night; the "before" ones during the countdown and practice flights.
    const sc = scene(f);
    const bigNight = sc.live && !sc.m.practice;
    const onNow = clips.filter((c) => playsNow(c.when, bigNight));
    // A city's clip: when Santa lands somewhere a clip is set for (once per place each night, or each practice drop-in).
    if (sc.live && sc.p.landed && sc.p.state === 'fly') {
      const name = stopLabel(ctx.route, sc.p.i);
      const key = `${ctx.route.night}|${sc.m.practice ? Math.floor(nowMs / (PRACTICE_STRETCH * 1000)) : 'real'}|${sc.p.i}`;
      if (!this.fired.has(key)) {
        const hit = onNow.find((c) => c.city && cityMatches(c.city, name));
        if (hit) {
          this.fired.add(key);
          this.queued.push({ ...hit, city: hit.city });
        }
      }
    }
    if (this.playNext) {
      const hit = clips.find((c) => c.id === this.playNext);
      this.playNext = null;
      if (hit) this.queued.unshift({ ...hit, city: '' }); // played by hand: not "now in <city>"
    }
    if (this.queued.length) { this.startClip(this.queued.shift()!, ctx); return; }
    if (!this.segEnd) this.segEnd = nowMs + ctx.s.every * 1000;
    if (nowMs < this.segEnd) return;
    const pool = onNow.filter((c) => !c.city);
    // Every few breaks (or every break, with no clips to show): over to Weather Scout's channel.
    if (ctx.weatherStream && weatherBreakDue(this.breaks, ctx.s.weatherEvery, pool.length)) {
      this.breaks++;
      this.startClip(this.weatherBreak(ctx), ctx);
      return;
    }
    if (!pool.length) { this.segEnd = nowMs + ctx.s.every * 1000; return; }
    this.breaks++;
    this.startClip(pool[this.rotation++ % pool.length], ctx);
  }

  /** A break on Weather Scout's channel, set in Santa TV's settings. */
  private weatherBreak(ctx: Ctx): Playable {
    return {
      id: 'weather', title: `${WEATHER_THEMES[ctx.s.weatherTheme]} on Weather Scout`, city: '', start: null,
      file: ctx.weatherStream!, duration: 0, when: 'any', weather: { sec: ctx.s.weatherSec },
    };
  }

  /** Over to the weather right now, from the settings card. */
  playWeather(): boolean {
    const ctx = this.context();
    if (!ctx.weatherStream) return false;
    this.queued.unshift(this.weatherBreak(ctx));
    return true;
  }

  private startClip(p: Playable, ctx: Ctx): void {
    this.endClip();
    this.mode = 'clip';
    const len = p.weather?.sec ?? ctx.s.clipSec;
    const started = Date.now();
    const frames: Buffer[] = [];
    // Weather Scout's channel fills the screen; a clip fills the camera window.
    const [fw, fh] = p.weather ? [W, H] : [CAM.w, CAM.h];
    const size = fw * fh * 4;
    const state = { p, dec: null as unknown as ChildProcessWithoutNullStreams, frames, partial: [] as Buffer[], partialLen: 0, started, first: null as number | null, done: false, size };
    this.clip = state;
    const go = (input: string[]) => {
      if (this.clip !== state) return;
      const dec = spawn('ffmpeg', [
        '-hide_banner', '-loglevel', 'error', ...input, '-t', String(len), '-an',
        '-vf', `scale=${fw}:${fh}:force_original_aspect_ratio=increase,crop=${fw}:${fh},fps=${FPS},format=rgba`,
        '-f', 'rawvideo', 'pipe:1',
      ], { stdio: ['ignore', 'pipe', 'pipe'] }) as unknown as ChildProcessWithoutNullStreams;
      state.dec = dec;
      let err = '';
      dec.stderr.on('data', (d: Buffer) => { if (err.length < 2000) err += d; });
      dec.on('error', () => { state.done = true; });
      dec.stdout.on('data', (d: Buffer) => {
        state.partial.push(d);
        state.partialLen += d.length;
        while (state.partialLen >= size) {
          const all = Buffer.concat(state.partial);
          state.frames.push(all.subarray(0, size));
          const rest = all.subarray(size);
          state.partial = rest.length ? [Buffer.from(rest)] : [];
          state.partialLen = rest.length;
        }
        // Keep a second's worth ready and no more: a full-screen frame is 3.7 MB.
        if (state.frames.length > FPS) dec.stdout.pause();
      });
      dec.on('close', () => {
        state.done = true;
        if (p.weather) this.weatherError = state.first == null && !state.frames.length ? weatherWhy(err) : null;
      });
    };
    if (p.weather) {
      // Weather Scout's own HLS stream: from near its live edge. It takes a few seconds to start when nobody was watching.
      go(['-rw_timeout', '10000000', '-live_start_index', '-2', '-i', p.file]);
    } else if (p.live) {
      this.clips.liveSource(p.file)
        .then((src) => go(['-rw_timeout', '10000000', '-i', src]))
        .catch(() => { state.done = true; state.first = Date.now() - len * 1000; });
    } else {
      const { from, next } = clipWindow(p, p.duration, this.cursors.get(p.id) ?? 0, len);
      this.cursors.set(p.id, next);
      go(['-ss', from.toFixed(2), '-i', p.file]);
    }
  }

  private endClip(): void {
    const c = this.clip;
    this.clip = null;
    if (c?.dec) { c.dec.stdout?.destroy(); c.dec.kill('SIGKILL'); }
    if (c?.p.live && c.first == null) this.clips.dropSource(c.p.file);
  }

  /** What's on, for the settings card. */
  status() {
    return { running: this.running, mode: this.mode, clip: this.clip?.p.title ?? null, radioError: this.radioError, weatherError: this.weatherError, error: this.error };
  }
}

/** The crawl's weather line for a home, from Weather Scout (null when it isn't linked or can't be reached). */
export async function crawlWeather(db: DatabaseSync, homeId: string, homeName: string): Promise<string | null> {
  try {
    const w = await homeWeather(db, homeId);
    return w?.now ? sleighWeatherLine({
      place: w.place, temp: w.now.temp, unit: w.tempUnit, icon: w.now.icon, label: w.now.label,
      alert: w.alerts.find((a) => a.severity === 'Extreme' || a.severity === 'Severe')?.event ?? null,
    }, homeName) : null;
  } catch {
    return null;
  }
}

/** A plain reason a weather break didn't come through, from ffmpeg's last words (never with the key in it). */
function weatherWhy(err: string): string {
  const last = err.trim().split('\n').pop()?.replace(/key=[^&\s'"]+/g, 'key=…') ?? '';
  if (/401|403|Unauthorized|Forbidden/i.test(last)) return 'Weather Scout turned the key away. Check the app key in Settings → Weather Scout.';
  if (/404/.test(last)) return "Weather Scout's channel isn't on (CHANNEL=false), or this Weather Scout is too old to have it.";
  if (/503|Service Unavailable/i.test(last)) return 'Weather Scout is busy: it may already be playing its most channels at once (CHANNEL_MAX_STREAMS).';
  return last ? `Weather Scout's channel didn't come through: ${last.slice(0, 200)}` : "Weather Scout's channel didn't come through.";
}

/**
 * The useful part of what ffmpeg said when it gave up. Its last line is often just "Error opening input files: …";
 * the line before names the address and the actual reason (404, 401, connection refused…).
 */
export function ffmpegError(stderr: string): string | null {
  const lines = stderr.split('\n').map((l) => l.replace(/^\[[^\]]+\]\s*/, '').trim()).filter(Boolean);
  if (!lines.length) return null;
  const generic = /^(Error opening (input|output) files?|Conversion failed|Exiting normally)/i;
  const specific = lines.filter((l) => !generic.test(l));
  return (specific.length ? specific.slice(-2).join(' · ') : lines[lines.length - 1]).slice(0, 300);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
