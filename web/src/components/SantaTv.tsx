// Settings card for Santa TV: the sleigh tracker as a live TV channel for BingeBandit, Plex, Jellyfin or VLC.
import { useEffect, useState } from 'react';
import { askConfirm } from './Dialogs.tsx';
import { api } from '../api.ts';
import { useApp, useLoad } from '../state.tsx';
import { CRAWL_SPEEDS, MAX_NEWS, NEWS_LEN, UPLOAD_EXTS, WEATHER_THEMES, uploadName, type ClipWhen, type CrawlSpeed, type SantaClip, type SantaTvSettings, type WeatherTheme } from '../../../shared/santatv.ts';

const GROUPS: { when: ClipWhen; title: string; about: string }[] = [
  { when: 'before', title: '🎄 Before Christmas Eve', about: 'Play during the countdown and the practice flights.' },
  { when: 'night', title: '🎅 On Christmas Eve', about: 'Play only while Santa is really out delivering.' },
  { when: 'any', title: '✨ Both', about: 'Play before and on Christmas Eve.' },
];

interface ClipStatus { state: 'queued' | 'downloading' | 'ready' | 'failed'; live: boolean; seconds: number | null; error: string | null }
interface SantaTvData {
  settings: SantaTvSettings;
  links: { m3u: string; guide: string; stream: string };
  clips: Record<string, ClipStatus>;
  northPoleCams?: { mode: 'hosted' | 'local' | 'off'; ready: number; total: number };
  folder: string;
  uploadMax: number;
  weatherLinked: boolean;
  channel: { running: boolean; mode?: string; clip?: string | null; radioError?: string | null; weatherError?: string | null; error?: string | null };
  tools: { ffmpeg: boolean; ytdlp: boolean };
}

/** Sends a video to the server as a new clip, reporting how much has gone up (0 to 1). */
function uploadClip(url: string, file: File, onProgress: (f: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('content-type', 'application/octet-stream');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { resolve(); return; }
      let msg = `Upload failed (${xhr.status})`;
      try { msg = (JSON.parse(xhr.responseText) as { error?: string }).error ?? msg; } catch { /* not JSON */ }
      reject(new Error(msg));
    };
    xhr.onerror = () => reject(new Error("The upload didn't get through. Check the connection and try again."));
    xhr.send(file);
  });
}

const newId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function clipState(st: ClipStatus | undefined): string {
  if (!st) return 'Saves when you press Save';
  if (st.state === 'ready') return st.live ? '🔴 Live stream: tunes in at each break' : `✅ Ready${st.seconds ? ` (${Math.floor(st.seconds / 60)}:${String(st.seconds % 60).padStart(2, '0')})` : ''}`;
  if (st.state === 'failed') return `⚠️ ${st.error ?? "Couldn't get it"}`;
  return st.state === 'downloading' ? '⏬ Fetching…' : '⏳ Waiting its turn';
}

export function SantaTvCard() {
  const { base, toast } = useApp();
  const [data, reload] = useLoad<SantaTvData>(`${base}/santa-tv`);
  const [draft, setDraft] = useState<SantaTvSettings | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const blank = { url: '', title: '', city: '' };
  const [adding, setAdding] = useState<Record<ClipWhen, typeof blank>>({ before: blank, night: blank, any: blank });
  /** A video going up: which list it's for and how far along it is. */
  const [uploading, setUploading] = useState<{ when: ClipWhen; name: string; done: number } | null>(null);
  useEffect(() => { if (data) setDraft(data.settings); }, [data]);
  // While a clip is being fetched, look again every few seconds.
  const busy = data && Object.values(data.clips).some((c) => c.state === 'queued' || c.state === 'downloading');
  useEffect(() => {
    if (!busy) return;
    const t = window.setInterval(() => void reload(), 4000);
    return () => window.clearInterval(t);
  }, [busy, reload]);
  if (!data || !draft) return null;
  const s = draft;
  const set = (patch: Partial<SantaTvSettings>) => setDraft({ ...s, ...patch });
  const setClip = (id: string, patch: Partial<SantaClip>) => set({ clips: s.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const full = (path: string) => `${location.origin}${path}`;
  const copy = (path: string) => { void navigator.clipboard?.writeText(full(path)); toast('Link copied'); };
  const save = async (next: SantaTvSettings = s) => {
    try {
      await api(`${base}/santa-tv`, { method: 'PUT', body: next });
      toast(next.on ? 'Santa TV saved 📺' : 'Santa TV is off');
      await reload();
    } catch (e) { toast((e as Error).message); }
  };
  const addClip = (when: ClipWhen) => {
    const a = adding[when];
    const url = a.url.trim();
    if (!/^https?:\/\//i.test(url)) { toast('Paste a YouTube link or a link to a video'); return; }
    const clip: SantaClip = { id: newId(), url, title: a.title.trim() || 'Santa cam', city: a.city.trim(), start: null, when };
    const next = { ...s, clips: [...s.clips, clip] };
    setAdding({ ...adding, [when]: blank });
    void save(next);
  };
  const upload = async (when: ClipWhen, file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!(UPLOAD_EXTS as readonly string[]).includes(ext)) { toast(`Pick a video file (${UPLOAD_EXTS.join(', ')})`); return; }
    if (file.size > data.uploadMax) { toast(`That video is too big: ${Math.round(data.uploadMax / 1024 / 1024)} MB at most`); return; }
    const a = adding[when];
    const title = a.title.trim() || file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 60);
    // Unsaved changes go first, so reloading after the upload doesn't lose them.
    if (JSON.stringify(s) !== JSON.stringify(data.settings)) {
      try { await api(`${base}/santa-tv`, { method: 'PUT', body: s }); } catch (e) { toast((e as Error).message); return; }
    }
    const q = new URLSearchParams({ ext, title, city: a.city.trim(), when });
    setUploading({ when, name: file.name, done: 0 });
    try {
      await uploadClip(`${base}/santa-tv/clips/upload?${q}`, file, (done) => setUploading({ when, name: file.name, done }));
      setAdding({ ...adding, [when]: blank });
      toast('Clip added 🎬');
      await reload();
    } catch (e) { toast((e as Error).message); } finally { setUploading(null); }
  };
  const remove = (id: string) => void save({ ...s, clips: s.clips.filter((c) => c.id !== id) });
  const retry = async (id: string) => { await api(`${base}/santa-tv/clips/${id}/retry`, { body: {} }); await reload(); };
  const playNow = async (id: string) => {
    try { await api(`${base}/santa-tv/clips/${id}/play`, { body: {} }); toast('Coming up on Santa TV'); } catch (e) { toast((e as Error).message); }
  };
  const playWeather = async () => {
    try { await api(`${base}/santa-tv/weather/play`, { body: {} }); toast('Over to the weather'); } catch (e) { toast((e as Error).message); }
  };
  const resetLink = async () => {
    if (!await askConfirm('Make a new link? The old one stops working, so you will need to add Santa TV to your TV app again.')) return;
    await api(`${base}/santa-tv/reset-link`, { body: {} });
    await reload();
  };
  const showPreview = (at?: string) => setPreview(`${base}/santa-tv/preview.png?${at ? `at=${encodeURIComponent(at)}&` : ''}t=${Date.now()}`);

  return (
    <div className="card stack" id="santa-tv">
      <div className="row">
        <h2 style={{ margin: 0, flex: 1 }}>📺 Santa TV</h2>
        {data.settings.on && <span className={`pill${data.channel.running ? ' ok' : ''}`}>{data.channel.running ? (data.channel.clip ? `On air: ${data.channel.clip}` : 'On air') : 'Nobody watching'}</span>}
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        The sleigh tracker as a live TV channel for BingeBandit, Plex, Jellyfin, VLC or any app that takes an M3U playlist, laid out like a
        North Pole live-cam broadcast: a big camera window that follows Santa city by city, the Santa radar, where he is now, and counters for
        the countdown, cookies and presents. Every so often a short clip plays in the camera window (and a city's own clip when Santa lands
        there), and a radio station plays as the sound. Before the big night it shows the countdown and a practice flight.
      </p>
      {!data.tools.ffmpeg && <p className="small" style={{ margin: 0, color: 'var(--danger, #d33)' }}>⚠️ This server doesn't have ffmpeg, which Santa TV needs. The Docker image has it.</p>}
      <label className="row small check-row"><input type="checkbox" checked={s.on} onChange={(e) => set({ on: e.target.checked })} /> Turn on Santa TV</label>
      {s.on && (
        <>
          <h3 style={{ margin: '6px 0 0' }}>🔗 Add it to your TV app</h3>
          {data.settings.on ? (
            <>
              <div className="row">
                <input readOnly value={full(data.links.m3u)} style={{ flex: 1, minWidth: 240 }} onFocus={(e) => e.target.select()} aria-label="M3U playlist link" />
                <button type="button" onClick={() => copy(data.links.m3u)}>Copy M3U</button>
              </div>
              <div className="row">
                <input readOnly value={full(data.links.guide)} style={{ flex: 1, minWidth: 240 }} onFocus={(e) => e.target.select()} aria-label="Guide (XMLTV) link" />
                <button type="button" className="ghost" onClick={() => copy(data.links.guide)}>Copy guide</button>
              </div>
              <p className="small muted" style={{ margin: 0 }}>
                In BingeBandit: <b>Server → Live TV → add a source</b>, paste the M3U link as the playlist and the guide link as the XMLTV guide.
                Use an address your TV app can reach (set <code>PUBLIC_URL</code> if Den Duty sits behind a proxy). Anyone with the link can watch,
                so keep it in the family. <button type="button" className="link" onClick={() => void resetLink()}>Make a new link</button>
              </p>
            </>
          ) : <p className="small muted" style={{ margin: 0 }}>Save to get the links.</p>}

          <h3 style={{ margin: '6px 0 0' }}>📻 Sound</h3>
          <label className="stack small" style={{ gap: 4 }}>Radio station link
            <input value={s.radioUrl} placeholder="http://192.168.1.10:7702/stream.mp3" onChange={(e) => set({ radioUrl: e.target.value })} />
          </label>
          <p className="small muted" style={{ margin: 0 }}>
            Any internet radio stream (MP3 or AAC). For a SUB/WAVE station it's the station's address with <code>/stream.mp3</code> on the end. Clips
            play without their own sound. Empty: no sound.
          </p>
          {data.channel.radioError && (
            <p className="small" style={{ margin: 0 }}>
              ⚠️ The radio can't be played: {data.channel.radioError}. Santa TV carries on without sound and tries again every 30 seconds. For
              SUB/WAVE use <code>http://&lt;server&gt;:7702/stream.mp3</code>; if the station is private, put the listener login in the link
              (<code>http://name:password@&lt;server&gt;:7702/stream.mp3</code>).
            </p>
          )}
          {data.channel.error && <p className="small" style={{ margin: 0 }}>⚠️ The video encoder stopped: {data.channel.error}. It restarts by itself.</p>}

          <h3 style={{ margin: '6px 0 0' }}>🌦️ Weather breaks from Weather Scout</h3>
          {data.weatherLinked ? (
            <>
              <label className="row small check-row"><input type="checkbox" checked={s.weather} onChange={(e) => set({ weather: e.target.checked })} /> Cut to Weather Scout's live channel now and then, and put the weather at home in the crawl</label>
              {s.weather && (
                <div className="row">
                  <label className="row small">Channel
                    <select value={s.weatherTheme} onChange={(e) => set({ weatherTheme: e.target.value as WeatherTheme })}>
                      {Object.entries(WEATHER_THEMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                    </select>
                  </label>
                  <label className="row small">every
                    <input type="number" min={1} max={10} value={s.weatherEvery} style={{ width: 60 }} onChange={(e) => set({ weatherEvery: Math.round(Number(e.target.value) || 3) })} />
                    breaks, for
                    <input type="number" min={10} max={60} value={s.weatherSec} style={{ width: 66 }} onChange={(e) => set({ weatherSec: Math.round(Number(e.target.value) || 20) })} />
                    seconds
                  </label>
                  {data.settings.weather && data.channel.running && <button type="button" className="ghost small" onClick={() => void playWeather()}>▶ Weather now</button>}
                </div>
              )}
              <p className="small muted" style={{ margin: 0 }}>
                Santa TV tunes in to the channel on your Weather Scout server (its forecast, radar and Rocky's Corner) with the app key from
                Settings → Weather Scout. With no clips set, every break is a weather break. Rocky's Christmas has Rocky in his Santa hat.
              </p>
              {data.channel.weatherError && <p className="small" style={{ margin: 0 }}>⚠️ {data.channel.weatherError}</p>}
            </>
          ) : (
            <p className="small muted" style={{ margin: 0 }}>
              Link your Weather Scout server in <a href="#weather">Settings → Apps → Weather Scout</a> and Santa TV can cut to its live weather
              channel (Rocky's Christmas) between clips.
            </p>
          )}

          <h3 style={{ margin: '6px 0 0' }}>📰 Elf News</h3>
          <p className="small muted" style={{ margin: 0 }}>
            Your own lines for the crawl along the bottom, shown with the elves' news (a shout-out, a reminder to go to bed early, cookies for
            Santa…).
          </p>
          {s.news.map((line, i) => (
            <div key={i} className="row">
              <input value={line} maxLength={NEWS_LEN} placeholder="Ava and Tyler: bedtime is 8 o'clock or Santa skips our house!" style={{ flex: 1, minWidth: 220 }}
                aria-label={`Elf News line ${i + 1}`} onChange={(e) => set({ news: s.news.map((l, j) => (j === i ? e.target.value : l)) })} />
              <button type="button" className="ghost small" aria-label="Remove this line" onClick={() => set({ news: s.news.filter((_, j) => j !== i) })}>✕</button>
            </div>
          ))}
          <div className="row">
            {s.news.length < MAX_NEWS && <button type="button" className="ghost small" onClick={() => set({ news: [...s.news, ''] })}>+ Add a line</button>}
            <label className="row small">Crawl speed
              <select value={s.crawlSpeed} onChange={(e) => set({ crawlSpeed: e.target.value as CrawlSpeed })}>
                {Object.entries(CRAWL_SPEEDS).map(([id, v]) => <option key={id} value={id}>{v.label}</option>)}
              </select>
            </label>
          </div>

          <h3 style={{ margin: '6px 0 0' }}>🎬 Clips</h3>
          <div className="row">
            <label className="row small">Show the tracker for
              <input type="number" min={15} max={600} value={s.every} style={{ width: 80 }} onChange={(e) => set({ every: Math.round(Number(e.target.value) || 45) })} />
              seconds, then a clip for
              <input type="number" min={5} max={30} value={s.clipSec} style={{ width: 70 }} onChange={(e) => set({ clipSec: Math.round(Number(e.target.value) || 12) })} />
              seconds
            </label>
          </div>
          <label className="row small check-row"><input type="checkbox" checked={s.practice} onChange={(e) => set({ practice: e.target.checked })} /> Before the big night, show practice flights at the real pace, dropping in on a different part of the route every 5 minutes (it says "Practice flight" on screen)</label>
          {GROUPS.filter((g) => g.when !== 'any' || s.clips.some((c) => c.when === 'any')).map((g) => {
            const list = s.clips.filter((c) => c.when === g.when);
            const add = adding[g.when];
            const setAdd = (patch: Partial<typeof add>) => setAdding({ ...adding, [g.when]: { ...add, ...patch } });
            return (
              <div key={g.when} className="stack" style={{ gap: 8, padding: 12, borderRadius: 12, border: '1px solid var(--line, rgba(127,127,127,.25))' }}>
                <div>
                  <h4 style={{ margin: 0 }}>{g.title}</h4>
                  <p className="small muted" style={{ margin: 0 }}>{g.about}</p>
                </div>
                {list.length === 0 && <p className="small muted" style={{ margin: 0 }}>No clips yet.</p>}
                {list.map((c) => {
                  const st = data.clips[c.id];
                  return (
                    <div key={c.id} className="row" style={{ alignItems: 'flex-end', borderTop: '1px solid var(--line, rgba(127,127,127,.2))', paddingTop: 8 }}>
                      <label className="stack small" style={{ gap: 4, flex: 2, minWidth: 160 }}>Name
                        <input value={c.title} maxLength={60} onChange={(e) => setClip(c.id, { title: e.target.value })} />
                      </label>
                      <label className="stack small" style={{ gap: 4, flex: 1, minWidth: 130 }}>Plays in (city)
                        <input value={c.city} maxLength={60} placeholder="Every break" onChange={(e) => setClip(c.id, { city: e.target.value })} />
                      </label>
                      <label className="stack small" style={{ gap: 4, width: 90 }}>Start (s)
                        <input type="number" min={0} value={c.start ?? ''} placeholder="Auto" onChange={(e) => setClip(c.id, { start: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value))) })} />
                      </label>
                      <label className="stack small" style={{ gap: 4, width: 130 }}>Plays
                        <select value={c.when} onChange={(e) => setClip(c.id, { when: e.target.value as ClipWhen })}>
                          <option value="before">Before</option>
                          <option value="night">Christmas Eve</option>
                          <option value="any">Both</option>
                        </select>
                      </label>
                      <div className="stack small" style={{ gap: 4, flex: 2, minWidth: 180 }}>
                        {uploadName(c.url)
                          ? <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>📁 Uploaded video</span>
                          : <a href={c.url} target="_blank" rel="noreferrer" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.url}</a>}
                        <span className="muted">{clipState(st)}</span>
                      </div>
                      {st?.state === 'failed' && <button type="button" className="ghost small" onClick={() => void retry(c.id)}>Try again</button>}
                      {st?.state === 'ready' && data.channel.running && <button type="button" className="ghost small" onClick={() => void playNow(c.id)}>▶ Play now</button>}
                      <button type="button" className="ghost small" aria-label={`Remove ${c.title}`} onClick={() => remove(c.id)}>✕</button>
                    </div>
                  );
                })}
                {g.when === 'before' && (
                  <div className="stack" style={{ gap: 4, borderTop: '1px solid var(--line, rgba(127,127,127,.2))', paddingTop: 8 }}>
                    <label className="row small check-row">
                      <input type="checkbox" checked={s.northPoleCams} onChange={(e) => set({ northPoleCams: e.target.checked })} />
                      📹 Play Holiday mode's 4 realistic North Pole cams (Reindeer Paddock, Toy Workshop, Mailroom, Bakery) during countdown breaks
                    </label>
                    {s.northPoleCams && data.northPoleCams && (
                      <span className="small muted">
                        {data.northPoleCams.mode === 'off'
                          ? 'North Pole cams are turned off in Holiday mode settings above.'
                          : data.northPoleCams.ready >= data.northPoleCams.total
                            ? `✅ ${data.northPoleCams.ready}/${data.northPoleCams.total} North Pole cams cached for this time of day`
                            : `⏳ ${data.northPoleCams.ready}/${data.northPoleCams.total} North Pole cams cached (fetched automatically when Santa TV starts)`}
                      </span>
                    )}
                  </div>
                )}
                {g.when !== 'any' && (
                  <div className="row" style={{ alignItems: 'flex-end' }}>
                    <label className="stack small" style={{ gap: 4, flex: 3, minWidth: 220 }}>YouTube link (a video or a live stream) or video link
                      <input value={add.url} placeholder="https://www.youtube.com/watch?v=…" onChange={(e) => setAdd({ url: e.target.value })} />
                    </label>
                    <label className="stack small" style={{ gap: 4, flex: 2, minWidth: 140 }}>Name
                      <input value={add.title} maxLength={60} placeholder="Santa cam" onChange={(e) => setAdd({ title: e.target.value })} />
                    </label>
                    <label className="stack small" style={{ gap: 4, flex: 1, minWidth: 130 }}>City (optional)
                      <input value={add.city} maxLength={60} placeholder="New York" onChange={(e) => setAdd({ city: e.target.value })} />
                    </label>
                    <button type="button" onClick={() => addClip(g.when)}>Add clip</button>
                    <label className="btn ghost" style={{ cursor: uploading ? 'default' : 'pointer', opacity: uploading ? 0.5 : 1 }}>
                      📁 Upload a video
                      <input type="file" accept={UPLOAD_EXTS.map((e) => `.${e}`).join(',') + ',video/*'} hidden disabled={!!uploading}
                        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(g.when, f); }} />
                    </label>
                  </div>
                )}
                {uploading?.when === g.when && (
                  <div className="stack small" style={{ gap: 4 }}>
                    <span className="muted">Uploading {uploading.name}… {Math.round(uploading.done * 100)}%{uploading.done >= 1 ? ' (checking it)' : ''}</span>
                    <progress value={uploading.done} max={1} style={{ width: '100%' }} />
                  </div>
                )}
              </div>
            );
          })}
          <p className="small muted" style={{ margin: 0 }}>
            A clip with a city plays when Santa lands in a place with that name ("New York" plays at New York City, New York); the rest take turns
            at the breaks, a different stretch each time. Videos are fetched once and kept on your server; a live stream is tuned in to at each
            break. Or upload a video from this device (up to {Math.round(data.uploadMax / 1024 / 1024)} MB): the name and city above go with it.{!data.tools.ytdlp && ' This server has no yt-dlp, so only direct links to video files work (the Docker image has it).'} You can
            also drop video files in <code>{data.folder}</code> and they join the breaks (name a file <code>*.before.mp4</code> to play it only before Christmas Eve).
          </p>
        </>
      )}
      <div className="row">
        <button className="primary" onClick={() => void save()}>Save</button>
        {s.on && <button className="ghost" onClick={() => showPreview()}>Preview now</button>}
        {s.on && <button className="ghost" onClick={() => showPreview('night')}>Preview the big night</button>}
      </div>
      {preview && (
        <div className="stack">
          <img src={preview} alt="Santa TV right now" style={{ width: '100%', borderRadius: 12, aspectRatio: '16 / 9' }} />
          <button className="ghost small" style={{ alignSelf: 'flex-end' }} onClick={() => setPreview(null)}>Close preview</button>
        </div>
      )}
    </div>
  );
}
