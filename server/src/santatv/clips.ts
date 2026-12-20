// Santa TV's clips: links a parent adds (fetched once with yt-dlp, or ffmpeg for a plain video link, and kept in
// <data>/santa-tv/cache; a live stream is tuned in to at each break instead) and any video files dropped in <data>/santa-tv/clips. Each one is measured with ffprobe so a
// break can pick a stretch of it.
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hash, type ClipWhen, type SantaClip } from '../../../shared/santatv.ts';

export type ClipState = 'queued' | 'downloading' | 'ready' | 'failed';
export interface ClipFile { state: ClipState; file?: string; duration?: number; error?: string; /** A live stream: tuned in for each break, never saved. */ live?: boolean }
/** A clip ready to play: a saved file, or (live) a page whose stream is looked up each time. */
export interface Playable {
  id: string; title: string; city: string; start: number | null; file: string; duration: number; live?: boolean; when: ClipWhen;
  /** A weather break: `file` is Weather Scout's HLS stream, opened by ffmpeg as it is, and it plays for `sec` seconds. */
  weather?: { sec: number };
}

const VIDEO = /\.(mp4|m4v|mkv|webm|mov|avi|ts)$/i;
const MAX_SECONDS = 20 * 60;

function run(cmd: string, args: string[], timeoutMs: number): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve) => {
    let out = '', err = '';
    let p;
    try {
      p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      resolve({ code: -1, out: '', err: (e as Error).message });
      return;
    }
    const t = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { if (err.length < 4000) err += d; });
    p.on('error', (e) => { clearTimeout(t); resolve({ code: -1, out, err: (e as NodeJS.ErrnoException).code === 'ENOENT' ? `${cmd} isn't installed` : e.message }); });
    p.on('close', (code) => { clearTimeout(t); resolve({ code, out, err }); });
  });
}

let ytdlp: Promise<boolean> | null = null;
const hasYtdlp = () => (ytdlp ??= new Promise((r) => execFile('yt-dlp', ['--version'], (e) => r(!e))));

export async function probeSeconds(file: string): Promise<number> {
  const r = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], 20_000);
  const n = Number(r.out.trim());
  return Number.isFinite(n) ? n : 0;
}

/** A direct link to a video file (rather than a page yt-dlp has to read). */
const directVideo = (url: string) => VIDEO.test(new URL(url).pathname);

export class ClipStore {
  readonly cacheDir: string;
  readonly dropDir: string;
  private files = new Map<string, ClipFile>();
  private queue: string[] = [];
  private busy = false;
  private dropped: { at: number; list: Playable[] } = { at: 0, list: [] };
  private durations = new Map<string, { mtime: number; seconds: number }>();

  constructor(dataDir: string) {
    this.cacheDir = path.join(dataDir, 'santa-tv', 'cache');
    this.dropDir = path.join(dataDir, 'santa-tv', 'clips');
    fs.mkdirSync(this.cacheDir, { recursive: true });
    fs.mkdirSync(this.dropDir, { recursive: true });
  }

  private base = (url: string) => `v${(hash(url) >>> 0).toString(36)}${(hash(`${url}#`) >>> 0).toString(36)}`;

  /** What's known about a link, starting its download if it's new. */
  status(url: string): ClipFile {
    const known = this.files.get(url);
    if (known) return known;
    const base = this.base(url);
    const hit = fs.readdirSync(this.cacheDir).find((f) => f.startsWith(`${base}.`) && VIDEO.test(f));
    if (hit) {
      const st: ClipFile = { state: 'ready', file: path.join(this.cacheDir, hit) };
      this.files.set(url, st);
      void probeSeconds(st.file!).then((s) => { st.duration = s; });
      return st;
    }
    const st: ClipFile = { state: 'queued' };
    this.files.set(url, st);
    this.queue.push(url);
    void this.pump();
    return st;
  }

  /** Try a failed link again. */
  retry(url: string): void {
    if (this.files.get(url)?.state === 'failed') this.files.delete(url);
    this.status(url);
  }

  private async pump(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.queue.length) {
        const url = this.queue.shift()!;
        const st = this.files.get(url);
        if (!st || st.state !== 'queued') continue;
        st.state = 'downloading';
        try {
          if (await this.isLive(url)) {
            st.live = true;
            st.state = 'ready';
            continue;
          }
          st.file = await this.download(url);
          st.duration = await probeSeconds(st.file);
          if (!(st.duration > 0)) throw new Error("ffprobe couldn't read the video");
          st.state = 'ready';
        } catch (e) {
          st.state = 'failed';
          st.error = (e as Error).message.slice(0, 300);
          // Don't leave half a video behind to be taken for a good one later.
          const base = `${this.base(url)}.`;
          for (const f of fs.readdirSync(this.cacheDir)) if (f.startsWith(base)) fs.rmSync(path.join(this.cacheDir, f), { force: true });
          st.file = undefined;
        }
      }
    } finally {
      this.busy = false;
    }
  }

  /** Is this link a live stream right now (a YouTube channel's live, say)? */
  private async isLive(url: string): Promise<boolean> {
    if (directVideo(url) || !(await hasYtdlp())) return false;
    const r = await run('yt-dlp', ['--no-playlist', '--skip-download', '--no-warnings', '--print', '%(is_live)s', url], 90_000);
    return r.out.trim().split('\n')[0] === 'True';
  }

  private streams = new Map<string, { at: number; url: string }>();
  /** The address of a live stream's video right now (good for a while, so it's kept 20 minutes). */
  async liveSource(url: string): Promise<string> {
    const hit = this.streams.get(url);
    if (hit && Date.now() - hit.at < 20 * 60_000) return hit.url;
    const r = await run('yt-dlp', ['--no-playlist', '--no-warnings', '-g', '-f', 'b[height<=720]/bv*[height<=720]/b', url], 90_000);
    const src = r.out.trim().split('\n')[0];
    if (!/^https?:\/\//.test(src)) {
      this.streams.delete(url);
      throw new Error(r.err.trim().split('\n').pop() || 'The stream is off the air');
    }
    this.streams.set(url, { at: Date.now(), url: src });
    return src;
  }

  /** Forget a live stream's address (it stopped working). */
  dropSource(url: string): void { this.streams.delete(url); }

  private async download(url: string): Promise<string> {
    const base = path.join(this.cacheDir, this.base(url));
    if (await hasYtdlp()) {
      // Video only (the channel plays the radio), 720p at most, one video even when the link is in a playlist.
      const r = await run('yt-dlp', [
        '--no-playlist', '--no-part', '--quiet', '--no-warnings', '--max-filesize', '400M',
        '-f', 'bv*[height<=720][ext=mp4]/bv*[height<=720]/b[height<=720]/bv*/b',
        '-o', `${base}.%(ext)s`, url,
      ], 10 * 60_000);
      const hit = fs.readdirSync(this.cacheDir).find((f) => f.startsWith(`${path.basename(base)}.`) && VIDEO.test(f));
      if (hit) return path.join(this.cacheDir, hit);
      throw new Error(r.err.trim().split('\n').pop() || "yt-dlp couldn't get this video");
    }
    if (!directVideo(url)) throw new Error("yt-dlp isn't installed, so only direct links to video files work");
    const out = `${base}.mp4`;
    const r = await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', url, '-t', String(MAX_SECONDS), '-an', '-c:v', 'copy', out], 10 * 60_000);
    if (r.code !== 0 || !fs.existsSync(out)) {
      fs.rmSync(out, { force: true });
      throw new Error(r.err.trim().split('\n').pop() || "ffmpeg couldn't fetch this video");
    }
    return out;
  }

  /** Video files dropped in the clips folder, looked at again every 30 seconds. */
  async droppedClips(): Promise<Playable[]> {
    if (Date.now() - this.dropped.at < 30_000) return this.dropped.list;
    this.dropped.at = Date.now();
    const list: Playable[] = [];
    let names: string[] = [];
    try { names = fs.readdirSync(this.dropDir).filter((f) => VIDEO.test(f)).sort(); } catch { /* gone */ }
    for (const name of names.slice(0, 200)) {
      const file = path.join(this.dropDir, name);
      const mtime = fs.statSync(file).mtimeMs;
      let d = this.durations.get(file);
      if (!d || d.mtime !== mtime) {
        d = { mtime, seconds: await probeSeconds(file) };
        this.durations.set(file, d);
      }
      if (d.seconds > 0) list.push({ id: `file:${name}`, title: name.replace(VIDEO, '').replace(/[-_]+/g, ' '), city: '', start: null, file, duration: d.seconds, when: 'any' });
    }
    this.dropped.list = list;
    return list;
  }

  /** Every clip that can play right now: the links that are downloaded, then the dropped files. */
  async playable(clips: SantaClip[]): Promise<Playable[]> {
    const out: Playable[] = [];
    for (const c of clips) {
      const st = this.status(c.url);
      if (st.state === 'ready' && st.live) out.push({ id: c.id, title: c.title, city: c.city, start: null, file: c.url, duration: 0, live: true, when: c.when });
      else if (st.state === 'ready' && st.file && st.duration) out.push({ id: c.id, title: c.title, city: c.city, start: c.start, file: st.file, duration: st.duration, when: c.when });
    }
    return [...out, ...(await this.droppedClips())];
  }
}
