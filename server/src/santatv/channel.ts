// Santa TV's live stream for one home. While someone is watching, Den Duty draws the tracker 10 times a second,
// breaks away to a clip every so often (or to a city's clip when Santa lands there), and pipes the pictures into
// ffmpeg, which adds the radio and writes a rolling HLS playlist. Nobody watching for a minute: it stops.
import { spawn, type ChildProcessByStdio, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { homeInfo, homeToday } from '../chores.ts';
import { holidaySettings } from '../routes/holiday.ts';
import { sleighRoute, type SleighRoute } from '../../../shared/holiday.ts';
import { isLang, type Lang } from '../../../shared/languages.ts';
import { cityMatches, clipWindow, playsNow, stopLabel, type SantaTvSettings } from '../../../shared/santatv.ts';
import { H, W, scene, type FrameInput } from './frames.ts';
import { Picture, over } from './picture.ts';
import type { ClipStore, Playable } from './clips.ts';

export const FPS = 20;
const FRAME = W * H * 4;
/** Seconds without a viewer before the stream stops. */
const IDLE = 60;
/** A clip that hasn't sent a picture after this long is skipped. */
const CLIP_WAIT = 15_000;

interface Ctx { route: SleighRoute; timeZone: string; lang: Lang; s: SantaTvSettings }

export class Channel {
  readonly dir: string;
  lastSeen = Date.now();
  /** Why the radio isn't playing, if it isn't. */
  radioError: string | null = null;
  error: string | null = null;
  private enc: ChildProcessByStdio<Writable, null, Readable> | null = null;
  private running = false;
  private t0 = 0;
  private written = 0;
  private last: Buffer = Buffer.alloc(FRAME);
  private picture = new Picture();
  private ctx: Ctx | null = null;
  private ctxAt = 0;
  private radioUrl = '';
  private silentUntil = 0;
  // What's on.
  private mode: 'tracker' | 'clip' = 'tracker';
  private segEnd = 0;
  private rotation = 0;
  private cursors = new Map<string, number>();
  private fired = new Set<string>();
  private queued: Playable[] = [];
  private clip: { p: Playable; dec: ChildProcessWithoutNullStreams; frames: Buffer[]; partial: Buffer[]; partialLen: number; started: number; first: number | null; done: boolean } | null = null;
  /** Ask for one clip next, from the settings card's "Play now". */
  playNext: string | null = null;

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
    this.ctx = { route, timeZone: home.timezone, lang, s: this.load(this.homeId) };
    this.ctxAt = Date.now();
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
    const enc = this.enc;
    this.enc = null;
    if (enc) { enc.stdin.destroy(); enc.kill('SIGTERM'); setTimeout(() => enc.kill('SIGKILL'), 3000).unref(); }
    fs.rmSync(this.dir, { recursive: true, force: true });
  }

  private spawnEncoder(): void {
    const ctx = this.context();
    this.radioUrl = Date.now() < this.silentUntil ? '' : ctx.s.radioUrl;
    const audio = this.radioUrl
      ? ['-thread_queue_size', '1024', '-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_on_network_error', '1', '-reconnect_delay_max', '10', '-rw_timeout', '15000000', '-i', this.radioUrl]
      : ['-re', '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000'];
    const args = [
      '-hide_banner', '-loglevel', 'error',
      '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-framerate', String(FPS), '-thread_queue_size', '64', '-i', 'pipe:0',
      ...audio,
      '-map', '0:v', '-map', '1:a',
      '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-profile:v', 'main', '-pix_fmt', 'yuv420p',
      '-g', String(FPS * 2), '-keyint_min', String(FPS * 2), '-sc_threshold', '0', '-b:v', '2500k', '-maxrate', '3000k', '-bufsize', '6000k',
      '-af', 'aresample=async=1000', '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2',
      '-f', 'hls', '-hls_time', '2', '-hls_list_size', '10',
      '-hls_flags', 'delete_segments+independent_segments+omit_endlist+temp_file',
      '-hls_segment_filename', path.join(this.dir, 'seg_%06d.ts'), this.playlist,
    ];
    let err = '';
    const enc = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'pipe'] });
    this.enc = enc;
    this.t0 = Date.now();
    this.written = 0;
    enc.stderr.on('data', (d) => { if (err.length < 4000) err += d; });
    enc.stdin.on('error', () => { /* the encoder went away; 'close' deals with it */ });
    enc.on('error', (e) => { this.error = (e as NodeJS.ErrnoException).code === 'ENOENT' ? "ffmpeg isn't installed" : e.message; });
    enc.on('close', (code) => {
      if (this.enc !== enc) return;
      this.enc = null;
      if (!this.running) return;
      const why = err.trim().split('\n').pop() ?? `ffmpeg stopped (${code})`;
      if (this.radioUrl) {
        // Most likely the radio: carry on quietly and try the radio again in two minutes.
        this.radioError = why;
        this.silentUntil = Date.now() + 120_000;
      } else this.error = why;
      if (this.error === "ffmpeg isn't installed") { this.running = false; return; }
      setTimeout(() => { if (this.running && !this.enc) this.spawnEncoder(); }, 1000);
    });
  }

  /** Writes a frame, waiting (briefly) when ffmpeg is behind. */
  private async write(frame: Buffer): Promise<void> {
    const enc = this.enc;
    if (!enc || enc.stdin.destroyed) return;
    if (!enc.stdin.write(frame)) {
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, 1000);
        enc.stdin.once('drain', () => { clearTimeout(t); resolve(); });
      });
    }
    this.written++;
  }

  private async loop(): Promise<void> {
    while (this.running) {
      if (Date.now() - this.lastSeen > IDLE * 1000) { this.stop(); return; }
      if (!this.enc) { await sleep(200); continue; }
      // The radio was changed in Settings, or it's time to try it again after it failed: start over with it.
      const wantRadio = Date.now() < this.silentUntil ? '' : this.context().s.radioUrl;
      if (wantRadio !== this.radioUrl) {
        if (wantRadio) this.radioError = null;
        const enc = this.enc;
        this.enc = null;
        enc.stdin.destroy(); enc.kill('SIGTERM');
        this.spawnEncoder();
        continue;
      }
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
    return { route: ctx.route, now, timeZone: ctx.timeZone, lang: ctx.lang, practice: ctx.s.practice };
  }

  /** The next picture: a clip's, or the tracker's (drawn at 10 a second, so every other frame repeats). */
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
        c.first ??= nowMs;
        if (c.frames.length < 10) c.dec.stdout.resume();
        const strip = await this.picture.stripLayer(f, sec, { title: c.p.title, city: c.p.city || undefined });
        over(pic, strip.pixels);
        return pic;
      }
      // Still waiting for the clip's first picture: keep the tracker going.
      if (c.first != null) return this.last;
    }
    if (this.written % 2 === 1) return this.last;
    return this.picture.tracker(f, sec);
  }

  /** Decides what's on: the tracker, the next clip in the rotation, or a city's clip when Santa lands there. */
  private async schedule(ctx: Ctx, f: FrameInput, nowMs: number): Promise<void> {
    const clips = await this.clips.playable(ctx.s.clips);
    if (this.mode === 'clip') {
      const c = this.clip;
      const finished = !c || (c.first == null ? nowMs - c.started > CLIP_WAIT : nowMs - c.first > ctx.s.clipSec * 1000) || (c.done && c.frames.length === 0 && c.first != null);
      if (!finished) return;
      this.endClip();
      this.mode = 'tracker';
      this.segEnd = nowMs + ctx.s.every * 1000;
    }
    // Clips for the big night play only on the real night; the "before" ones during the countdown and practice flights.
    const sc = scene(f);
    const bigNight = sc.live && !sc.m.practice;
    const onNow = clips.filter((c) => playsNow(c.when, bigNight));
    // A city's clip: when Santa lands somewhere a clip is set for (once per place each night, or each practice loop).
    if (sc.live && sc.p.landed && sc.p.state === 'fly') {
      const name = stopLabel(ctx.route, sc.p.i);
      const key = `${ctx.route.night}|${sc.m.practice ? Math.floor(nowMs / 600_000) : 'real'}|${sc.p.i}`;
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
    if (!pool.length) { this.segEnd = nowMs + ctx.s.every * 1000; return; }
    this.startClip(pool[this.rotation++ % pool.length], ctx);
  }

  private startClip(p: Playable, ctx: Ctx): void {
    this.endClip();
    this.mode = 'clip';
    const len = ctx.s.clipSec;
    const started = Date.now();
    const frames: Buffer[] = [];
    const state = { p, dec: null as unknown as ChildProcessWithoutNullStreams, frames, partial: [] as Buffer[], partialLen: 0, started, first: null as number | null, done: false };
    this.clip = state;
    const go = (input: string[]) => {
      if (this.clip !== state) return;
      const dec = spawn('ffmpeg', [
        '-hide_banner', '-loglevel', 'error', ...input, '-t', String(len), '-an',
        '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${FPS},format=rgba`,
        '-f', 'rawvideo', 'pipe:1',
      ], { stdio: ['ignore', 'pipe', 'ignore'] }) as unknown as ChildProcessWithoutNullStreams;
      state.dec = dec;
      dec.on('error', () => { state.done = true; });
      dec.stdout.on('data', (d: Buffer) => {
        state.partial.push(d);
        state.partialLen += d.length;
        while (state.partialLen >= FRAME) {
          const all = Buffer.concat(state.partial);
          state.frames.push(all.subarray(0, FRAME));
          const rest = all.subarray(FRAME);
          state.partial = rest.length ? [Buffer.from(rest)] : [];
          state.partialLen = rest.length;
        }
        // Keep a second's worth ready and no more: a frame is 3.7 MB.
        if (state.frames.length > FPS) dec.stdout.pause();
      });
      dec.on('close', () => { state.done = true; });
    };
    if (p.live) {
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
    return { running: this.running, mode: this.mode, clip: this.clip?.p.title ?? null, radioError: this.radioError, error: this.error };
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
