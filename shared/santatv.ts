// Santa TV: the sleigh tracker as a live TV channel, for BingeBandit, Plex, Jellyfin or any app that takes an M3U.
// Den Duty draws the tracker itself, breaks away to a short clip every so often (and to a city's own clip when Santa
// lands there), and plays an internet radio station (a SUB/WAVE Christmas station, say) as the sound.
// This file holds the settings and the pure parts (what's on, and when), so the server, the settings card and the
// tests agree.
import { camClips, camPeriod, sleighAt, type HolidaySettings, type SleighPosition, type SleighRoute } from './holiday.ts';

export interface SantaClip {
  id: string;
  /** A YouTube (or other yt-dlp) link, or a direct link to a video file. */
  url: string;
  title: string;
  /** Play this clip when Santa lands in a place whose name has this in it ("New York"). Empty: in the rotation. */
  city: string;
  /** Seconds into the video to start from. Null: a different stretch of it each time. */
  start: number | null;
  /** When it plays: before the big night (countdown and practice flights), on the big night itself, or any time. */
  when: ClipWhen;
}

export type ClipWhen = 'before' | 'night' | 'any';
export const CLIP_WHEN: ClipWhen[] = ['before', 'night', 'any'];

/** Does a clip for `when` play at this point: on the real big night, or not? */
export const playsNow = (when: ClipWhen, bigNight: boolean): boolean => when === 'any' || (when === 'night') === bigNight;

export interface SantaTvSettings {
  on: boolean;
  /** The secret part of the channel's links. Parents can reset it. */
  token: string;
  /** Seconds of tracker between clip breaks. */
  every: number;
  /** How long each clip break lasts, in seconds. */
  clipSec: number;
  /** The sound: an internet radio stream (Icecast, SUB/WAVE…). Empty: quiet. */
  radioUrl: string;
  /** Before the big night: a sped-up practice flight every 10 minutes, or just the countdown. */
  practice: boolean;
  clips: SantaClip[];
  /** Weather breaks: tune in to the family's Weather Scout channel (Settings → Weather Scout) now and then. */
  weather: boolean;
  /** Which Weather Scout channel (theme) to show. */
  weatherTheme: WeatherTheme;
  /** Every how-many breaks is a weather break (1: every break). */
  weatherEvery: number;
  /** How long a weather break lasts, in seconds. */
  weatherSec: number;
  /** Before the big night: include Holiday mode's 4 North Pole cams (Reindeer Paddock, Toy Workshop, Mailroom, Bakery) in breaks. */
  northPoleCams: boolean;
  /** The family's own lines for the Elf News crawl, shown with the built-in ones. */
  news: string[];
  /** How fast the Elf News crawl slides across the screen. */
  crawlSpeed: CrawlSpeed;
}

export type CrawlSpeed = 'slow' | 'normal' | 'fast';
/** Pixels the crawl moves each frame (20 a second) at each speed. */
export const CRAWL_SPEEDS: Record<CrawlSpeed, { label: string; step: number }> = {
  slow: { label: 'Slow', step: 4 }, normal: { label: 'Normal', step: 6 }, fast: { label: 'Fast', step: 9 },
};
const isCrawlSpeed = (v: unknown): v is CrawlSpeed => typeof v === 'string' && Object.hasOwn(CRAWL_SPEEDS, v);
export const MAX_NEWS = 20;
export const NEWS_LEN = 140;

/** Weather Scout's channels, one per look (its /channel/live/<id>/index.m3u8). */
export const WEATHER_THEMES = {
  christmas: "Rocky's Christmas", kids: 'Rocky Kids', winter: 'Snow Day', retro: 'Retro 90s', bluesky: 'Blue Skies 90s',
  clearday: 'Clear Day 2000s', night: 'Night', synthwave: 'Synthwave', amber: 'Amber Terminal', ocean: 'Deep Ocean',
  sunrise: 'Sunrise', teletext: 'Teletext', vhs: 'VHS Tape', groovy: 'Groovy 70s', arcade: 'Arcade',
} as const;
export type WeatherTheme = keyof typeof WEATHER_THEMES;
const isWeatherTheme = (v: unknown): v is WeatherTheme => typeof v === 'string' && Object.hasOwn(WEATHER_THEMES, v);

export const SANTA_TV_DEFAULTS: Omit<SantaTvSettings, 'token'> = {
  on: false, every: 45, clipSec: 12, radioUrl: '', practice: true, clips: [],
  weather: true, weatherTheme: 'christmas', weatherEvery: 3, weatherSec: 20,
  northPoleCams: true, news: [], crawlSpeed: 'normal',
};

export const MAX_CLIPS = 60;

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v: unknown, lo: number, hi: number, d: number): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, n)) : d;
};
const isWebUrl = (s: string): boolean => /^https?:\/\/[^\s]+$/i.test(s);

/** Video files a parent can upload as clips. */
export const UPLOAD_EXTS = ['mp4', 'm4v', 'mkv', 'webm', 'mov', 'avi', 'ts'] as const;
/** The largest video a parent can upload, in bytes. */
export const UPLOAD_MAX = 500 * 1024 * 1024;
/** An uploaded clip's "link": upload:<file name in the uploads folder>. */
export const uploadUrl = (name: string): string => `upload:${name}`;
/** The file name of an uploaded clip, or null when the link is a web link. */
export function uploadName(url: string): string | null {
  const m = /^upload:(u[a-z0-9]{6,40}\.([a-z0-9]{2,4}))$/i.exec(url);
  return m && (UPLOAD_EXTS as readonly string[]).includes(m[2].toLowerCase()) ? m[1] : null;
}

/** Settings from storage or a parent's form. Anything odd falls back to the default; links must be http(s). */
export function cleanSantaTv(raw: unknown, token: string): SantaTvSettings {
  const b = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const d = SANTA_TV_DEFAULTS;
  const seen = new Set<string>();
  const clips: SantaClip[] = [];
  for (const c of Array.isArray(b.clips) ? b.clips : []) {
    if (!c || typeof c !== 'object') continue;
    const r = c as Record<string, unknown>;
    const url = text(r.url, 500);
    if (!isWebUrl(url) && !uploadName(url)) continue;
    let id = text(r.id, 40).replace(/[^\w-]/g, '');
    if (!id || seen.has(id)) id = `c${clips.length}-${Math.abs(hash(url)).toString(36)}`;
    seen.add(id);
    const start = r.start === null || r.start === undefined || r.start === '' ? null : int(r.start, 0, 6 * 3600, 0);
    const when = CLIP_WHEN.includes(r.when as ClipWhen) ? r.when as ClipWhen : 'any';
    clips.push({ id, url, title: text(r.title, 60) || 'Santa cam', city: text(r.city, 60), start, when });
    if (clips.length >= MAX_CLIPS) break;
  }
  const radio = text(b.radioUrl, 500);
  return {
    on: typeof b.on === 'boolean' ? b.on : d.on,
    token,
    every: int(b.every, 15, 600, d.every),
    clipSec: int(b.clipSec, 5, 30, d.clipSec),
    radioUrl: isWebUrl(radio) ? radio : '',
    practice: typeof b.practice === 'boolean' ? b.practice : d.practice,
    clips,
    weather: typeof b.weather === 'boolean' ? b.weather : d.weather,
    weatherTheme: isWeatherTheme(b.weatherTheme) ? b.weatherTheme : d.weatherTheme,
    weatherEvery: int(b.weatherEvery, 1, 10, d.weatherEvery),
    weatherSec: int(b.weatherSec, 10, 60, d.weatherSec),
    northPoleCams: typeof b.northPoleCams === 'boolean' ? b.northPoleCams : d.northPoleCams,
    news: (Array.isArray(b.news) ? b.news : []).map((l) => text(l, NEWS_LEN).replace(/\s+/g, ' ')).filter(Boolean).slice(0, MAX_NEWS),
    crawlSpeed: isCrawlSpeed(b.crawlSpeed) ? b.crawlSpeed : d.crawlSpeed,
  };
}

/** Holiday mode's 4 realistic North Pole cam clips for the current time of day, played before Christmas Eve. */
export function northPoleCamClips(hs: Pick<HolidaySettings, 'cams' | 'camUrl' | 'camLabels'>, timeZone: string, now: Date): SantaClip[] {
  const urls = camClips(hs, camPeriod(localMinutes(timeZone, now)));
  return urls.map((url, i) => {
    const raw = (hs.camLabels[i] ?? '').replace(/^CAM\s*\d+\s*[–—-]\s*/i, '').trim();
    return { id: `np-cam-${i + 1}`, url, title: raw || `North Pole Cam ${i + 1}`, city: '', start: null, when: 'before' };
  });
}

function localMinutes(timeZone: string, now: Date): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return Number(map.hour) * 60 + Number(map.minute);
  } catch {
    return now.getUTCHours() * 60 + now.getUTCMinutes();
  }
}

/** A small stable hash for ids and cache names. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h | 0;
}

/** Does a clip's city match a stop's name? "New York" matches "New York City, New York"; case and accents don't matter. */
export function cityMatches(city: string, stopName: string): boolean {
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const c = norm(city);
  if (!c) return false;
  const n = ` ${norm(stopName)} `;
  return n.includes(` ${c} `);
}

// ---------- what's on ----------

/**
 * The practice flights before the big night run at the real night's pace, so what you see is what Christmas Eve will
 * look like. They can't show the whole night (it takes all of it), so the hour is cut into five-minute stretches:
 * one of countdown, then eleven drop-ins at different stops along the route, in the order he'll fly them, each
 * starting a little before he lands. Home is always one of them, and each hour visits a different set of places.
 */
export const PRACTICE_STRETCH = 300;
const PRACTICE_STRETCHES = 12;
/** How long before landing a drop-in starts, in minutes of the night. */
const PRACTICE_LEAD = 1.5;

export interface TrackerMoment {
  /** The minute of the sleigh's night being shown (real, or the practice flight's). */
  min: number;
  p: SleighPosition;
  /** A practice flight (at the real pace, at another point in the night) rather than the real thing. */
  practice: boolean;
}

/** The stops this hour's practice flights drop in on: ten spread along the route, and home. */
export function practiceStops(route: SleighRoute, hour: number): number[] {
  const R = route.stops;
  const n = R.length - 2; // leave out the North Pole at each end
  const home = R.findIndex((s) => s.home);
  const shift = (hour * 0.618034) % 1; // a different set every hour
  const picks = new Set<number>();
  for (let k = 0; k < PRACTICE_STRETCHES - 2; k++) picks.add(1 + Math.min(n - 1, Math.floor(((k + shift) * n) / (PRACTICE_STRETCHES - 2))));
  if (home > 0) picks.add(home);
  return [...picks].sort((a, b) => a - b);
}

/**
 * The moment the channel shows at `now`: the real night while Santa is out, otherwise (with practice on) a
 * practice flight at the real pace, dropping in somewhere new every five minutes, or the parked sleigh.
 */
export function trackerMoment(route: SleighRoute, now: Date, practice: boolean): TrackerMoment {
  const realMin = (now.getTime() - Date.parse(`${route.night}T00:00:00Z`)) / 60e3;
  const real = sleighAt(route, realMin);
  if (real.state !== 'parked' || !practice) return { min: realMin, p: real, practice: false };
  const s = now.getTime() / 1000;
  const stretch = Math.floor(s / PRACTICE_STRETCH);
  const k = stretch % PRACTICE_STRETCHES;
  if (k === 0) return { min: realMin, p: real, practice: false };
  const stops = practiceStops(route, Math.floor(stretch / PRACTICE_STRETCHES));
  const stop = route.stops[stops[(k - 1) % stops.length]];
  const min = stop.t - PRACTICE_LEAD + (s % PRACTICE_STRETCH) / 60;
  return { min, p: sleighAt(route, min), practice: true };
}

/** The name to show for a stop. */
export const stopLabel = (route: SleighRoute, i: number): string => {
  const s = route.stops[i];
  return s.northPole ? 'North Pole' : s.home ? route.homeName : s.name;
};

/** "1 h 23 min", "12 min", "45 s". */
export function shortDuration(min: number): string {
  if (min >= 1440) {
    const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60);
    return `${d} day${d === 1 ? '' : 's'} ${h} h`;
  }
  if (min >= 60) return `${Math.floor(min / 60)} h ${Math.floor(min % 60)} min`;
  if (min >= 1) return `${Math.ceil(min)} min`;
  return `${Math.max(0, Math.ceil(min * 60))} s`;
}

/**
 * Picks the next stretch of a clip: from its set start, or carrying on from where it stopped last time (wrapping at
 * the end), so a long video shows something new at every break.
 */
export function clipWindow(clip: Pick<SantaClip, 'start'>, duration: number, cursor: number, len: number): { from: number; next: number } {
  if (!(duration > 0)) return { from: clip.start ?? 0, next: 0 };
  if (clip.start != null) return { from: Math.min(clip.start, Math.max(0, duration - len)), next: cursor };
  let from = cursor;
  if (from + len > duration) from = 0;
  return { from, next: from + len >= duration - 1 ? 0 : from + len };
}

// ---------- Weather Scout ----------

/**
 * The live stream of one of Weather Scout's channels. The app key rides along as ?key=, which is how Weather Scout
 * takes it on its channel links (and it carries it on to every piece of the stream).
 */
export function weatherStreamUrl(base: string, key: string | null, theme: WeatherTheme): string {
  const url = `${base.replace(/\/+$/, '')}/channel/live/${theme}/index.m3u8`;
  return key ? `${url}?key=${encodeURIComponent(key)}` : url;
}

/** Is the next break a weather one? Every `every`th break is, and so is any break with no clip to show. */
export function weatherBreakDue(breaks: number, every: number, clipsToShow: number): boolean {
  return clipsToShow === 0 || breaks % Math.max(1, every) === Math.max(1, every) - 1;
}

/** The bits of the home's weather the crawl uses (from Weather Scout's summary, via the weather card). */
export interface SleighWeather { place: string | null; temp: number | null; unit: string; icon: string; label: string; alert: string | null }

/** The crawl's weather line: the weather where Santa lands at your place, said in a sleigh-pilot sort of way. */
export function sleighWeatherLine(w: SleighWeather | null, homeName: string): string | null {
  if (!w || w.temp == null) return null;
  const where = w.place || homeName;
  const what = w.label ? `${w.temp}${w.unit} and ${w.label.toLowerCase()}` : `${w.temp}${w.unit}`;
  const say: Record<string, string> = {
    snow: 'Perfect sleigh weather!', sleet: 'Slippery roofs tonight: the reindeer will tiptoe.',
    fog: "Foggy! Good thing Rudolph's nose is so bright.", rain: "Santa's packing his raincoat.",
    drizzle: "Santa's packing his raincoat.", thunder: 'The elves are watching the storm closely.',
    clear: 'Clear skies for the reindeer.', 'partly-cloudy': 'Easy flying for the reindeer.', cloudy: 'Easy flying under the clouds.',
  };
  const alert = w.alert ? ` Weather alert: ${w.alert}.` : '';
  return `Weather Scout in ${where}: ${what}. ${say[w.icon] ?? ''}${alert}`.replace(/\s+/g, ' ').trim();
}

/** The channel's M3U playlist. */
export function m3u(base: string, token: string): string {
  return [
    `#EXTM3U url-tvg="${base}/api/santa-tv/${token}.xml"`,
    `#EXTINF:-1 tvg-id="den-duty-santa-tv" tvg-name="Santa TV" tvg-logo="${base}/api/santa-tv/logo.png" group-title="Holiday",Santa TV`,
    `${base}/api/santa-tv/${token}/live.m3u8`,
    '',
  ].join('\n');
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const xmltvTime = (d: Date) => `${d.toISOString().replace(/[-:T]/g, '').slice(0, 14)} +0000`;

/** A two-day guide in hour blocks, with the big night called out. */
export function xmltv(route: SleighRoute, now: Date): string {
  const night0 = Date.parse(`${route.night}T00:00:00Z`);
  const flyFrom = night0 + (route.stops[0].t - 120) * 60e3;
  const flyTo = night0 + (route.stops[route.stops.length - 1].t + 30) * 60e3;
  const start = Math.floor(now.getTime() / 3600e3) * 3600e3;
  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<tv generator-info-name="Den Duty">',
    '  <channel id="den-duty-santa-tv"><display-name>Santa TV</display-name></channel>',
  ];
  for (let h = 0; h < 48; h++) {
    const a = start + h * 3600e3, b = a + 3600e3;
    const live = b > flyFrom && a < flyTo;
    const title = live ? 'Santa Tracker LIVE' : a >= flyTo ? 'Santa is back home' : 'Santa Tracker: countdown to takeoff';
    const desc = live ? `Follow Santa's sleigh around the world, stop by stop, until he reaches ${route.homeName}.`
      : a >= flyTo ? 'The sleigh is parked at the North Pole until next year.'
        : 'The North Pole gets ready: workshop news, a practice flight and clips from the Santa cams.';
    out.push(`  <programme start="${xmltvTime(new Date(a))}" stop="${xmltvTime(new Date(b))}" channel="den-duty-santa-tv"><title>${xml(title)}</title><desc>${xml(desc)}</desc><category>Kids</category></programme>`);
  }
  out.push('</tv>', '');
  return out.join('\n');
}
