// Santa TV's pictures, drawn as SVG and turned into pixels with resvg: the tracker screen, and the strip that sits
// over a clip break. Everything is worked out from the route and the time, so a frame is just a function of "now".
import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { WORLD_LAND } from '../../../shared/holiday-data.ts';
import { holidayText, mapXY, routePath, type SleighRoute } from '../../../shared/holiday.ts';
import { shortDuration, stopLabel, trackerMoment, type TrackerMoment } from '../../../shared/santatv.ts';
import type { Lang } from '../../../shared/languages.ts';

export const W = 1280;
export const H = 720;

// ---------- the screen's layout ----------
//
// Laid out like a North Pole "live cam" broadcast: a big camera window on the left (the sleigh cam, or a clip), the
// Santa radar and a "where is Santa now" panel on the right, three counters along the bottom (the countdown, the
// cookies and the presents), and the Elf News crawl under them.

type Box = { x: number; y: number; w: number; h: number };
/** The big camera window: the close-up map that follows the sleigh, or a clip. */
export const CAM: Box = { x: 24, y: 58, w: 788, h: 446 };
/** The world radar, top right. */
export const RADAR: Box = { x: 826, y: 58, w: 430, h: 228 };
const WHERE: Box = { x: 826, y: 296, w: 430, h: 208 };
const ROW_Y = 514, ROW_H = 154;
const COUNT: Box = { x: 24, y: ROW_Y, w: 388, h: ROW_H };
const COOKIES: Box = { x: 424, y: ROW_Y, w: 388, h: ROW_H };
const GIFTS_BOX: Box = { x: 826, y: ROW_Y, w: 430, h: ROW_H };
/** The crawl's top row and height. */
export const CRAWL_Y = 678;
export const CRAWL_H = 34;

const GOLD = '#d9b26a';
const PANEL = '#0b1830';
const MONO = 'DejaVu Sans Mono, monospace';
const SERIF = 'DejaVu Serif, serif';

// ---------- fonts ----------

let fontOpts: { loadSystemFonts: boolean; fontFiles?: string[]; defaultFontFamily: string } | null = null;
/** DejaVu (Sans, Sans Mono for the counters, Serif for the name) where it's installed (the Docker image has it), otherwise whatever the system has. */
export function fontOptions() {
  if (fontOpts) return fontOpts;
  const dirs = ['/usr/share/fonts/dejavu', '/usr/share/fonts/truetype/dejavu', '/usr/share/fonts/TTF', '/Library/Fonts', 'C:\\Windows\\Fonts'];
  const files: string[] = [];
  for (const d of dirs) {
    for (const f of ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf', 'DejaVuSansMono-Bold.ttf', 'DejaVuSerif-Bold.ttf']) {
      const p = path.join(d, f);
      if (fs.existsSync(p)) files.push(p);
    }
    if (files.length) break;
  }
  fontOpts = files.length
    ? { loadSystemFonts: false, fontFiles: files, defaultFontFamily: 'DejaVu Sans' }
    : { loadSystemFonts: true, defaultFontFamily: 'Arial' };
  return fontOpts;
}

export function png(svg: string): Buffer {
  return new Resvg(svg, { font: fontOptions() }).render().asPng();
}

// ---------- helpers ----------

export const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Emoji don't draw without a colour emoji font, so they're left out of the TV's text. */
export const plain = (s: string): string => s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}]/gu, '').replace(/\s{2,}/g, ' ').trim();
const fit = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const t2 = (sec: number, period: number) => (sec % period) / period;

/** Three-layer parallax snow falling in the camera window. */
function snow(sec: number, n = 60): string {
  let out = '';
  for (let i = 0; i < n; i++) {
    const seed = Math.sin(i * 91.7) * 10000;
    const r = seed - Math.floor(seed);
    const layer = i % 3; // 0: far, 1: mid, 2: near
    const speed = (layer === 0 ? 22 : layer === 1 ? 42 : 68) + r * 26;
    const sway = (layer === 0 ? 6 : layer === 1 ? 13 : 22);
    const wind = sec * (layer === 2 ? 18 : layer === 1 ? 10 : 4);
    const x = CAM.x + (((i * 211.3 + wind) % CAM.w) + CAM.w) % CAM.w + Math.sin(sec * (0.7 + layer * 0.3) + i) * sway;
    const y = CAM.y + ((r * CAM.h + sec * speed) % (CAM.h + 20)) - 10;
    const rad = layer === 0 ? 1.0 + r * 0.8 : layer === 1 ? 1.5 + r * 1.3 : 2.3 + r * 1.8;
    const op = layer === 0 ? 0.22 + r * 0.2 : layer === 1 ? 0.35 + r * 0.3 : 0.5 + r * 0.35;
    out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rad.toFixed(1)}" fill="#fff" fill-opacity="${op.toFixed(2)}"/>`;
  }
  return out;
}

const DEFS = `<defs>
<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14100e"/><stop offset="1" stop-color="#07080c"/></linearGradient>
<linearGradient id="panel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e1d38"/><stop offset="1" stop-color="${PANEL}"/></linearGradient>
<linearGradient id="bar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2fbf8a"/><stop offset="1" stop-color="#5fe3b0"/></linearGradient>
<linearGradient id="top" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a3101c"/><stop offset=".6" stop-color="#d6202f"/><stop offset="1" stop-color="#7d0c16"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#ff3b4a" stop-opacity=".68"/><stop offset=".55" stop-color="#ffd878" stop-opacity=".18"/><stop offset="1" stop-color="#ff3b4a" stop-opacity="0"/></radialGradient>
<radialGradient id="nose"><stop offset="0" stop-color="#ff7a7a"/><stop offset=".5" stop-color="#ff2a2a" stop-opacity=".45"/><stop offset="1" stop-color="#ff2020" stop-opacity="0"/></radialGradient>
<linearGradient id="beam" x1="1" y1="0.5" x2="0" y2="0.5"><stop offset="0" stop-color="#ff4848" stop-opacity=".42"/><stop offset=".5" stop-color="#ffd878" stop-opacity=".14"/><stop offset="1" stop-color="#ffd878" stop-opacity="0"/></linearGradient>
<linearGradient id="auroraG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#38f5b5" stop-opacity="0"/><stop offset=".5" stop-color="#38f5b5" stop-opacity=".28"/><stop offset="1" stop-color="#7d6cff" stop-opacity="0"/></linearGradient>
<linearGradient id="auroraV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7c6cff" stop-opacity="0"/><stop offset=".5" stop-color="#56e0ff" stop-opacity=".22"/><stop offset="1" stop-color="#38f5b5" stop-opacity="0"/></linearGradient>
<clipPath id="cam"><rect x="${CAM.x}" y="${CAM.y}" width="${CAM.w}" height="${CAM.h}"/></clipPath>
<clipPath id="radar"><rect x="${RADAR.x}" y="${RADAR.y}" width="${RADAR.w}" height="${RADAR.h}"/></clipPath>
</defs>`;

function reindeer(x: number, y: number, sec: number, delay: number, flying: boolean, rudolph = false, shade = false): string {
  const phase = (sec + delay) * Math.PI * (flying ? 5.2 : 1.4);
  const g = flying ? Math.sin(phase) * 0.55 : Math.sin(phase) * 0.12;
  const stride = flying ? Math.sin(phase) : 0.15;
  const stride2 = flying ? Math.cos(phase) : -0.1;
  const f1x = (-2.1 - stride * 1.4).toFixed(2), f1y = (2.3 + Math.max(0, -stride) * 0.7).toFixed(2);
  const f2x = (-1.1 - stride2 * 1.2).toFixed(2), f2y = (2.6 + Math.max(0, stride2) * 0.6).toFixed(2);
  const b1x = (1.8 + stride * 1.5).toFixed(2), b1y = (2.4 + Math.max(0, stride) * 0.7).toFixed(2);
  const b2x = (2.5 + stride2 * 1.3).toFixed(2), b2y = (2.1 + Math.max(0, -stride2) * 0.6).toFixed(2);
  const coat = shade ? '#8a5523' : '#a86c32';
  const leg = shade ? '#643a15' : '#7a4a1e';
  const tailX = (3.4 + Math.sin(phase * 0.7) * 0.3).toFixed(2);
  return `<g transform="translate(${x.toFixed(2)},${(y + g).toFixed(2)})">
${rudolph && flying ? `<polygon points="-4.3,-2.5 -16,-5.8 -16,0.8" fill="url(#beam)"/>` : ''}
<path d="M-1.5,-3 l-.5,-1.8 l-.8,-.3 M-2,-4.8 l.2,-.8 M-0.8,-3 l.3,-1.9 l-.5,-.6 M-.5,-4.9 l.7,-.4" stroke="#e8c38a" stroke-width=".42" stroke-linecap="round" fill="none"/>
<path d="M2.6,.2 L${tailX},-.6 M-2.1,.8 L${f1x},${f1y} M-1.3,1.0 L${f2x},${f2y} M1.5,1.0 L${b1x},${b1y} M2.2,.8 L${b2x},${b2y}" stroke="${leg}" stroke-width=".58" stroke-linecap="round" fill="none"/>
<ellipse rx="2.9" ry="1.35" fill="${coat}"/>
<path d="M-2.1,-.5 L-2.5,-2.3" stroke="${coat}" stroke-width="1.05" stroke-linecap="round"/>
<ellipse cx="-3.0" cy="-2.6" rx="1.2" ry=".85" fill="${coat}"/>
<circle cx="-3.15" cy="-2.85" r=".2" fill="#111"/>
${rudolph ? `<circle cx="-4.2" cy="-2.4" r="${(1.8 + Math.sin(sec * 7) * 0.45).toFixed(2)}" fill="url(#nose)"/>` : ''}
<circle cx="-4.2" cy="-2.4" r="${rudolph ? 0.56 : 0.32}" fill="${rudolph ? '#ff2a2a' : '#111'}"/>
</g>`;
}

const GIFTS = ['#ff3b4a', '#2ecc71', '#4aa8ff', '#ffd878'];

/** 4-point sparkle star centered at (0,0). */
function starPath(r: number): string {
  const k = r * 0.28;
  return `M0,${-r} L${k},${-k} L${r},0 L${k},${k} L0,${r} L${-k},${k} L${-r},0 L${-k},${-k} Z`;
}

/** Santa in his sleigh behind the full 9-reindeer team (Rudolph + 4 pairs), drawn around (0,0) in sleigh units. */
function sleigh(sec: number, east: boolean, landed: boolean, flying: boolean, scale: number, pitch = 0, fullTeam = true): string {
  const bob = Math.sin(sec * Math.PI * (landed ? 2.6 : 1.5)) * (flying ? 0.55 : 0.15);
  let gifts = '';
  let wake = '';
  if (flying) {
    GIFTS.forEach((c, i) => {
      const u = t2(sec + i * (landed ? 0.35 : 0.6), landed ? 1.3 : 2.3);
      const o = (1 - u).toFixed(2);
      gifts += `<g transform="translate(${4 + i * 2.2},${(4 + u * 14).toFixed(2)}) rotate(${(u * 160).toFixed(0)})"><rect x="-1.1" y="-1.1" width="2.2" height="2.2" rx=".3" fill="${c}" fill-opacity="${o}"/><path d="M0,-1.1 V1.1 M-1.1,0 H1.1" stroke="#fff" stroke-opacity="${o}" stroke-width=".35"/></g>`;
    });
    if (!landed) {
      for (let i = 0; i < 9; i++) {
        const u = t2(sec + i * 0.19, 1.5);
        const sx = 15 + u * 26;
        const sy = 1.5 + Math.sin(u * 8 + i * 1.7) * 2.4 + u * 2.2;
        const r = (1 - u) * (i % 2 === 0 ? 1.45 : 0.95);
        const op = ((1 - u) * 0.85).toFixed(2);
        const col = i % 3 === 0 ? '#ffd878' : i % 3 === 1 ? '#fff' : '#7ef9ff';
        wake += `<path d="${starPath(Number(r.toFixed(2)))}" transform="translate(${sx.toFixed(1)},${sy.toFixed(1)}) rotate(${(u * 90).toFixed(0)})" fill="${col}" fill-opacity="${op}"/>`;
      }
    }
  }
  const team = fullTeam
    ? `${reindeer(-6.5, -1.6, sec, 0.05, flying, false, true)}${reindeer(-13.5, -1.6, sec, 0.22, flying, false, true)}${reindeer(-20.5, -1.6, sec, 0.39, flying, false, true)}${reindeer(-27.5, -1.6, sec, 0.56, flying, false, true)}
<path d="M-1,2 L-34,0.2 M-1,2 L-27,-1.2 M-1,2 L-27,2.4" stroke="#ffd878" stroke-width=".26" fill="none" stroke-opacity=".7"/>
${reindeer(-6.5, 1.7, sec, 0.13, flying)}${reindeer(-13.5, 1.7, sec, 0.3, flying)}${reindeer(-20.5, 1.7, sec, 0.47, flying)}${reindeer(-27.5, 1.7, sec, 0.64, flying)}
${reindeer(-34.8, 0.1, sec, 0.8, flying, true)}`
    : `<path d="M-1,2 L-6,.4 M-1,2 L-15,.4 M-1,2 L-24,.4" stroke="#ffd878" stroke-width=".3" fill="none" stroke-opacity=".8"/>
${reindeer(-8.5, 0, sec, 0, flying)}${reindeer(-17.5, 0, sec, 0.2, flying)}${reindeer(-26.5, 0, sec, 0.4, flying, true)}`;
  const rot = flying && !landed ? ` rotate(${pitch.toFixed(1)})` : '';
  return `<g transform="scale(${east ? -scale : scale},${scale})${rot}">${wake}${gifts}<g transform="translate(0,${bob.toFixed(2)})">
${team}
<circle cx="12.6" cy="-3.4" r="2.4" fill="#8a5a2b"/>
<path d="M11.4,-5.6 l1.2,-1.1 l1,1.1" stroke="#5a3a1a" stroke-width=".5" fill="none"/>
<rect x="6.6" y="-4.6" width="4" height="4.4" rx="1.6" fill="#e0202e"/>
<rect x="6.6" y="-2.2" width="4" height=".7" fill="#222"/>
<circle cx="8.1" cy="-6.4" r="1.35" fill="#f6c9a8"/>
<path d="M6.6,-6.3 Q6.3,-3.6 8.2,-3.4 Q9.6,-3.8 9.5,-6 Q8.1,-5.2 6.6,-6.3 Z" fill="#fff"/>
<path d="M6.7,-7.1 L9.6,-7.1 L11.4,-9.6 Z" fill="#e0202e"/>
<rect x="6.5" y="-7.6" width="3.3" height=".8" rx=".4" fill="#fff"/>
<circle cx="11.5" cy="-9.7" r=".6" fill="#fff"/>
<path d="M0,2.8 Q0,-.5 2.5,-.5 L5.5,-.5 L6.5,-2.6 L15,-2.6 L15,1.2 Q15,3.4 12.5,3.4 L1.2,3.4 Q0,3.4 0,2.8 Z" fill="#d6202f" stroke="#ffd878" stroke-width=".45"/>
<path d="M-2.2,3.6 Q-3.4,5.2 -1.6,5.2 L14,5.2 Q15.8,5.2 15.6,3.8 M2,3.4 L2,5.2 M12,3.4 L12,5.2" stroke="#ffd878" stroke-width=".7" fill="none" stroke-linecap="round"/>
</g></g>`;
}

/** The little hat-and-name mark, top left. */
function logo(x: number, y: number, size: number): string {
  return `<g transform="translate(${x},${y})">
<path d="M0,${size * 0.1} L${size * 0.55},${-size * 0.62} L${size * 0.9},${size * 0.1} Z" fill="#fff" opacity=".95"/>
<path d="M${size * 0.06},${size * 0.06} L${size * 0.55},${-size * 0.55} L${size * 0.84},${size * 0.06} Z" fill="#d6202f"/>
<rect x="${-size * 0.06}" y="${size * 0.04}" width="${size * 1.02}" height="${size * 0.2}" rx="${size * 0.1}" fill="#fff"/>
<circle cx="${size * 0.55}" cy="${-size * 0.6}" r="${size * 0.12}" fill="#fff"/>
<text x="${size * 1.15}" y="${size * 0.22}" font-family="${SERIF}" font-size="${size * 0.78}" font-weight="bold" fill="${GOLD}" letter-spacing="1">SANTA<tspan dx="${size * 0.25}">TV</tspan></text>
</g>`;
}

const blink = (sec: number) => (0.45 + 0.55 * Math.abs(Math.cos(sec * Math.PI))).toFixed(2);

/** A small "● LIVE" style tag: `size` is its height. Returns the markup and its width. */
function pill(x: number, y: number, label: string, color: string, sec: number, size = 26, anchorRight = false): { svg: string; w: number } {
  const fs = Math.round(size * 0.52);
  const w = Math.round(size * 1.1 + label.length * fs * 0.74);
  const x0 = anchorRight ? x - w : x;
  return {
    w,
    svg: `<rect x="${x0}" y="${y}" width="${w}" height="${size}" rx="${size * 0.22}" fill="${color}"/><circle cx="${x0 + size * 0.45}" cy="${y + size / 2}" r="${size * 0.17}" fill="#fff" fill-opacity="${blink(sec)}"/><text x="${x0 + size * 0.78}" y="${y + size / 2 + fs * 0.36}" font-size="${fs}" font-weight="bold" fill="#fff">${esc(label)}</text>`,
  };
}

export interface FrameInput {
  route: SleighRoute;
  /** Real time now. */
  now: Date;
  timeZone: string;
  lang: Lang;
  practice: boolean;
  /** The weather line for the crawl (from Weather Scout), when the home has it linked. */
  weather?: string | null;
  /** The family's own Elf News lines. */
  news?: string[];
}

/** What the screen is showing right now, worked out once and shared by the tracker and the clip strip. */
export function scene(f: FrameInput) {
  const { route } = f;
  const m: TrackerMoment = trackerMoment(route, f.now, f.practice);
  const { p } = m;
  const R = route.stops;
  const live = p.state === 'pre' || p.state === 'fly' || p.state === 'done';
  const places = R.length - 2;
  const visited = !live || p.state === 'pre' ? 0 : p.state === 'done' ? places : Math.min(places, p.i);
  const where = p.state === 'pre' ? 'The sleigh is being loaded at the North Pole'
    : p.state === 'done' ? 'Santa is back at the North Pole. Good night!'
      : R[p.i]?.home && p.landed ? `Santa is at ${route.homeName} right now!`
        : p.landed ? `Dropping off presents in ${stopLabel(route, p.i)}`
          : p.f > 0.85 ? `Landing in ${stopLabel(route, p.i + 1)}`
            : `Flying to ${stopLabel(route, p.i + 1)}`;
  // While practising, the countdown is to the real night.
  const realMin = (f.now.getTime() - Date.parse(`${route.night}T00:00:00Z`)) / 60e3;
  const toTakeoff = R[0].t - realMin;
  const toHome = m.practice ? route.homeT - m.min : p.toHome;
  const tag = m.practice ? 'PRACTICE FLIGHT' : live ? 'LIVE' : p.state === 'after' ? 'SEE YOU NEXT YEAR' : 'COUNTDOWN';
  return { m, p, live: live || m.practice, visited, places, where, toTakeoff, toHome, tag };
}
export type Scene = ReturnType<typeof scene>;

function clock(now: Date, timeZone: string, lang: Lang) {
  return {
    time: now.toLocaleTimeString(lang, { hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone }),
    zone: now.toLocaleTimeString('en', { timeZoneName: 'short', timeZone }).split(' ').pop() ?? '',
    date: now.toLocaleDateString(lang, { weekday: 'short', month: 'short', day: 'numeric', timeZone }),
  };
}

// ---------- the tracker screen, in layers ----------
//
// Drawing the whole screen every frame is too slow (the world's coastline alone is most of it), so it's built from:
// - two map pictures drawn once: the close-up for the camera window, cropped to follow the sleigh, and the radar,
// - a slow layer redrawn every second (the top bar, the panels and their counters, the labels over the windows),
// - the crawl, drawn once as a long strip and slid along,
// - a fast layer for every frame, with no text (the sleigh, the snow, the path he has flown, the radar's blip).

/** Map units (mapXY) to pixels, for the camera's close-up and the radar. */
const K_CAM = 9;
const K_RADAR = RADAR.w / 360;
/** The radar shows the whole world, a little ocean above and below. */
const RADAR_Y0 = -(RADAR.h / K_RADAR - 180) / 2;

export interface Camera { follow: boolean; /** Pixel offset of the map picture's (0,0) on screen: screen = map*k + off. */ ox: number; oy: number }

export type MapKind = 'cam' | 'radar';

/** The map picture for the camera window or the radar: ocean, grid, land, the dashed route and every stop. Drawn once per route. */
export function mapSvg(route: SleighRoute, kind: MapKind): string {
  const radar = kind === 'radar';
  const k = radar ? K_RADAR : K_CAM;
  const vy = radar ? RADAR_Y0 : 0, vh = radar ? RADAR.h / K_RADAR : 180;
  const w = Math.round(360 * k), h = Math.round(vh * k);
  const sw = (px: number) => (px / k).toFixed(3);
  const R = route.stops;
  const c = radar
    ? { sea: '#082436', grid: '#5fd0e0', gridO: '.16', land: '#123f4c', coast: '#6fe0ee', coastO: '.55', route: '#ffd878', routeO: '.18', dot: '#ffe9a8', dotO: '.75', dotR: 1.3 }
    : { sea: '#0a1a3a', grid: '#78aaff', gridO: '.12', land: '#16402f', coast: '#6fe3a0', coastO: '.45', route: '#ffd878', routeO: '.3', dot: '#fff', dotO: '.5', dotR: 3 };
  let grid = '';
  const step = radar ? 20 : 30;
  for (let x = 0; x <= 360; x += step) grid += `<line x1="${x}" y1="${vy}" x2="${x}" y2="${vy + vh}" stroke="${c.grid}" stroke-opacity="${c.gridO}" stroke-width="${sw(1)}"/>`;
  for (let y = 0; y <= 180; y += step) grid += `<line x1="0" y1="${y}" x2="360" y2="${y}" stroke="${c.grid}" stroke-opacity="${c.gridO}" stroke-width="${sw(1)}"/>`;
  if (radar) {
    for (const r of [42, 84, 126, 168]) {
      grid += `<circle cx="180" cy="90" r="${r}" fill="none" stroke="#5fe3b0" stroke-opacity=".13" stroke-width="${sw(0.9)}" stroke-dasharray="${sw(3)} ${sw(4)}"/>`;
    }
    grid += `<line x1="180" y1="${vy}" x2="180" y2="${vy + vh}" stroke="#5fe3b0" stroke-opacity=".16" stroke-width="${sw(0.9)}"/>`;
    grid += `<line x1="0" y1="90" x2="360" y2="90" stroke="#5fe3b0" stroke-opacity=".16" stroke-width="${sw(0.9)}"/>`;
  }
  let stops = '';
  R.forEach((s) => {
    if (s.northPole || s.home) return;
    const [x, y] = mapXY(s.lat, s.lon);
    stops += `<circle cx="${x}" cy="${y}" r="${sw(c.dotR)}" fill="${c.dot}" fill-opacity="${c.dotO}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 ${vy} 360 ${vh}">
<rect y="${vy}" width="360" height="${vh}" fill="${c.sea}"/>${grid}
<path d="${WORLD_LAND}" fill="${c.land}" stroke="${c.coast}" stroke-opacity="${c.coastO}" stroke-width="${sw(radar ? 0.8 : 1.2)}" stroke-linejoin="round"/>
${radar ? '' : `<path d="${routePath(R.map((s) => [s.lat, s.lon]))}" fill="none" stroke="${c.route}" stroke-opacity="${c.routeO}" stroke-width="${sw(1.6)}" stroke-dasharray="${sw(5)} ${sw(5)}"/>`}
${stops}</svg>`;
}

/** Where the camera points: close behind the sleigh while he flies, otherwise over the Arctic above home. */
export function camera(f: FrameInput, sc: Scene): Camera {
  const { p } = sc;
  const follow = sc.live && p.state === 'fly';
  const home = f.route.stops.find((s) => s.home)!;
  const [sx, sy] = follow ? mapXY(p.lat, p.lon) : mapXY(70, home.lon);
  const half = CAM.h / K_CAM / 2;
  const cy = Math.max(half, Math.min(180 - half, sy));
  return { follow, ox: Math.round(CAM.x + CAM.w / 2 - sx * K_CAM), oy: Math.round(CAM.y + CAM.h / 2 - cy * K_CAM) };
}

/** Where the parked sleigh waits in the camera window: at the North Pole, the top of the map. */
const parkedAt = (cam: Camera): [number, number] => [CAM.x + CAM.w / 2 + 40, cam.oy + 9 * K_CAM];

const inCam = (x: number, y: number, pad = 0) => x > CAM.x - pad && x < CAM.x + CAM.w + pad && y > CAM.y - pad && y < CAM.y + CAM.h + pad;

/** Names in the camera window: home always, and while Santa flies the places just behind and ahead of him. */
function placeLabels(f: FrameInput, sc: Scene, cam: Camera): string {
  const { route } = f;
  const R = route.stops;
  const { p } = sc;
  const tiles = [-360, 0, 360];
  const labels: string[] = [];
  const placed: [number, number, number][] = [];
  // A name that would sit on top of one already placed is left out.
  const free = (x: number, y: number, w: number) => placed.every(([px, py, pw]) => Math.abs(py - y) > 22 || x + w < px || px + pw < x);
  const label = (name: string, lat: number, lon: number, size: number, color: string, below = false) => {
    const text = fit(name, 34);
    const w = text.length * size * 0.62;
    for (const off of tiles) {
      const [mx, my] = mapXY(lat, lon);
      const px = (mx + off) * K_CAM + cam.ox, py = my * K_CAM + cam.oy;
      if (!inCam(px, py, 40)) continue;
      // The place Santa is at goes under the sleigh, so the sleigh doesn't hide it.
      const x = below ? px - w / 2 : px + 10, y = below ? py + 58 : py - 8;
      if (!free(x, y, w)) continue;
      placed.push([x, y, w]);
      labels.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" font-weight="bold" fill="${color}" stroke="#081024" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${esc(text)}</text>`);
    }
  };
  // Most important first: home, where he is (or is landing), then the places around.
  const home = R.find((s) => s.home)!;
  label(route.homeName, home.lat, home.lon, 22, '#ffd878');
  if (cam.follow) {
    const here = p.landed || p.f < 0.5 ? p.i : p.i + 1;
    const order = [here, p.i + 1, p.i, p.i + 2, p.i - 1, p.i + 3, p.i - 2];
    for (const i of [...new Set(order)]) {
      if (i < 1 || i > R.length - 2 || R[i].home) continue;
      label(stopLabel(route, i), R[i].lat, R[i].lon, i === here ? 24 : 16, i === here ? '#fff' : '#cfe3ff', i === here);
    }
  } else {
    const [x, y] = parkedAt(cam);
    labels.push(`<text x="${x}" y="${y + 52}" font-size="20" font-weight="bold" fill="#fff" text-anchor="middle" stroke="#081024" stroke-width="4" stroke-linejoin="round" paint-order="stroke">North Pole</text>`);
  }
  return labels.join('');
}

/** The crawl along the bottom as one long strip, drawn once per text and slid along. */
export function crawlSvg(text: string): { svg: string; width: number } {
  const width = Math.min(16000, Math.round(text.length * 10) + W);
  return {
    width,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${CRAWL_H}"><rect width="${width}" height="${CRAWL_H}" fill="#0a1426"/><text x="${W}" y="${CRAWL_H / 2 + 6}" font-size="17" font-weight="bold" fill="#e8f0ff">${esc(text)}</text></svg>`,
  };
}

const tagColor = (tag: string) => (tag === 'LIVE' ? '#d6202f' : tag === 'PRACTICE FLIGHT' ? '#c77700' : '#1f6f4a');

// ---------- the numbers on the panels ----------

const kmBetween = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number => {
  const r = Math.PI / 180;
  const c = Math.sin(a.lat * r) * Math.sin(b.lat * r) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.cos((a.lon - b.lon) * r);
  return Math.acos(Math.max(-1, Math.min(1, c))) * 6371;
};

/** The North Pole's weather for the camera's caption: made up, the same all hour. */
export function northPoleWeather(now: Date): string {
  const h = Math.floor(now.getTime() / 3600e3);
  const r = (n: number) => { const x = Math.sin(h * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };
  const c = -32 + Math.round(r(1) * 20);
  const sky = ['LIGHT SNOW', 'CLEAR SKIES', 'BLOWING SNOW', 'AURORA OVERHEAD', 'FLURRIES', 'STARRY NIGHT'][Math.floor(r(2) * 6)];
  return `${c}°C / ${Math.round((c * 9) / 5 + 32)}°F · ${sky}`;
}

/** The counters on the panels, worked out from the moment shown. */
export function counters(f: FrameInput, sc: Scene) {
  const { route } = f;
  const R = route.stops;
  const { p, m } = sc;
  // How ready the workshop is, over the 53 days before the night (the sleigh is loaded as the presents get wrapped).
  const ready = Math.max(0.03, Math.min(0.995, 1 - Math.max(0, route.homeT - m.min) / (53 * 1440)));
  // How much of the night's delivering is done.
  const done = p.state === 'after' || p.state === 'done' ? 1
    : sc.live ? Math.max(0, Math.min(1, (m.min - R[1].t) / Math.max(1, R[R.length - 2].t - R[1].t))) : 0;
  const total = 2.4e9;
  // The sleigh's speed on this leg, from its length and the time in the air.
  let speed = 0;
  if (sc.live && p.state === 'fly' && !p.landed && p.i < R.length - 1) {
    const a = R[p.i], b = R[p.i + 1];
    const air = Math.max(0.5, (b.t - a.t) * (a.northPole ? 1 : 2 / 3));
    speed = Math.round((kmBetween(a, b) / air) * 60 * 0.621371 / 10) * 10;
  }
  const t = f.now.getTime() / 1000;
  return {
    ready,
    done,
    presents: Math.floor(total * (sc.live || p.state === 'after' ? done : ready)),
    cookies: sc.live || p.state === 'after' ? Math.floor(total * done * 0.13) : Math.floor(320e6 * ready),
    speed,
    /** Feet up, gently rising and falling. */
    altitude: Math.round((27000 + Math.sin(t / 37) * 4000 + Math.sin(t / 11) * 600) / 10) * 10,
  };
}

/** Days, hours, minutes and seconds in `min` minutes (none when it's past). */
function dhms(min: number): [number, number, number, number] {
  const s = Math.max(0, Math.floor(min * 60));
  return [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60];
}

// ---------- the pieces of the slow layer ----------

/** A panel: dark, with a gold edge and a gold bar along the top. */
function panel(b: Box, title?: string): string {
  return `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="8" fill="url(#panel)" stroke="${GOLD}" stroke-opacity=".75" stroke-width="2"/>
<rect x="${b.x + 10}" y="${b.y + 5}" width="${b.w - 20}" height="3" rx="1.5" fill="${GOLD}" fill-opacity=".85"/>
${title ? `<text x="${b.x + b.w / 2}" y="${b.y + 29}" font-size="15" font-weight="bold" fill="${GOLD}" text-anchor="middle" letter-spacing=".5">${esc(fit(title, Math.floor(b.w / 10.5)))}</text>` : ''}`;
}

/** The frame around a window (the camera or the radar), drawn over the picture inside it. */
function windowFrame(b: Box): string {
  return `<rect x="${b.x - 1}" y="${b.y - 1}" width="${b.w + 2}" height="${b.h + 2}" rx="6" fill="none" stroke="${GOLD}" stroke-opacity=".8" stroke-width="2.5"/>`;
}

/** The camera's corner brackets. */
function brackets(b: Box): string {
  const i = 10, l = 26;
  const x0 = b.x + i, y0 = b.y + i, x1 = b.x + b.w - i, y1 = b.y + b.h - i;
  return `<path d="M${x0},${y0 + l}V${y0}H${x0 + l} M${x1 - l},${y0}H${x1}V${y0 + l} M${x0},${y1 - l}V${y1}H${x0 + l} M${x1 - l},${y1}H${x1}V${y1 - l}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2"/>`;
}

/** A dark caption box over a window, in the camera's typewriter letters. */
function caption(x: number, y: number, text: string, size = 14, anchorRight = false): { svg: string; w: number } {
  const w = Math.round(text.length * size * 0.61 + 20);
  const x0 = anchorRight ? x - w : x;
  return {
    w,
    svg: `<rect x="${x0}" y="${y}" width="${w}" height="${size + 12}" rx="4" fill="#050b16" fill-opacity=".78" stroke="#fff" stroke-opacity=".18"/><text x="${x0 + 10}" y="${y + size + 3}" xml:space="preserve" font-family="${MONO}" font-size="${size}" font-weight="bold" fill="#fff">${esc(text)}</text>`,
  };
}

/** What a clip break is showing in the camera window. */
export interface CamClip { title: string; city?: string }

/** The camera number for a clip, steady for each title. */
const camNo = (title: string) => String(2 + (Math.abs([...title].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7)) % 23)).padStart(2, '0');

/** The labels over the camera window: what it's showing, the North Pole's weather, and the recording line. */
function camOverlay(f: FrameInput, sec: number, sc: Scene, cam: Camera, n: ReturnType<typeof counters>, clip?: CamClip): string {
  const { p } = sc;
  const live = pill(CAM.x + 14, CAM.y + 14, 'LIVE', '#d6202f', sec, 26);
  const name = clip ? `CAM ${camNo(clip.title)} · ${plain(clip.title).toUpperCase()}`
    : cam.follow ? 'CAM 01 · SANTA SLEIGH CAM' : 'CAM 01 · NORTH POLE SLEIGH DOCK';
  const title = caption(CAM.x + 22 + live.w, CAM.y + 14, fit(name, 44), 13);
  const wx = caption(CAM.x + CAM.w - 14, CAM.y + 14, fit(`NORTH POLE · ${northPoleWeather(f.now)}`, 46), 11, true);
  const rec = clip ? (clip.city ? `NOW IN ${clip.city.toUpperCase()}` : 'SANTA CAM')
    : !cam.follow ? (p.state === 'pre' ? 'SLEIGH LAUNCH RUNWAY · PRE-FLIGHT CHECKS' : 'SLEIGH DOCK · NORTH POLE VILLAGE')
      : p.landed ? `ROOFTOP LANDING · ${stopLabel(f.route, p.i).toUpperCase()}`
        : `ALT ${n.altitude.toLocaleString('en')} FT · ${n.speed.toLocaleString('en')} MPH`;
  const recBox = caption(CAM.x + 14, CAM.y + CAM.h - 38, `    REC · ${fit(rec, 50)}`, 11);
  return `${brackets(CAM)}${live.svg}${title.svg}${wx.svg}${recBox.svg}
<circle cx="${CAM.x + 31}" cy="${CAM.y + CAM.h - 25}" r="4.5" fill="#ff3b4a" fill-opacity="${blink(sec)}"/>`;
}

/** The radar's labels: what it is, and where the blip is. */
function radarOverlay(f: FrameInput, sc: Scene): string {
  const { p } = sc;
  const at = !sc.live || p.state === 'pre' || p.state === 'done' ? 'NORTH POLE HQ' : stopLabel(f.route, p.landed || p.f < 0.5 ? p.i : p.i + 1).toUpperCase();
  const left = `<rect x="${RADAR.x + 10}" y="${RADAR.y + 10}" width="176" height="22" rx="4" fill="#050b16" fill-opacity=".8"/><circle cx="${RADAR.x + 21}" cy="${RADAR.y + 21}" r="3.5" fill="#5fe3b0"/><text x="${RADAR.x + 30}" y="${RADAR.y + 25}" font-size="11" font-weight="bold" fill="#fff" letter-spacing=".5">LIVE SANTA RADAR</text>`;
  const right = caption(RADAR.x + RADAR.w - 10, RADAR.y + 10, fit(at, 26), 11, true);
  return `${left}${right.svg.replace('fill="#fff">', `fill="${GOLD}">`)}`;
}

/** The "Where is Santa now" panel. */
function wherePanel(f: FrameInput, sc: Scene): string {
  const { route } = f;
  const R = route.stops;
  const { p } = sc;
  const b = WHERE;
  const text = holidayText(f.lang);
  const homeEta = new Date(Date.parse(`${route.night}T00:00:00Z`) + route.homeT * 60e3)
    .toLocaleString(f.lang, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: f.timeZone });
  let headline: string, rows: [string, string, string][];
  if (!sc.live) {
    const after = p.state === 'after';
    headline = after ? 'North Pole · Santa is sleeping in' : 'North Pole HQ · Loading the sleigh';
    // The workshop's jobs take turns as the sleigh's status, with how far along each one is.
    const i = Math.floor(f.now.getTime() / 6000) % text.rows.length;
    const pct = Math.round(Math.min(99, (20 + i * 11) + 79 * counters(f, sc).ready) % 100);
    rows = [
      ['NEXT STOP', after ? 'Next Christmas Eve' : `${stopLabel(route, 1)} · first stop`, '#fff'],
      ['SLEIGH STATUS', after ? 'Parked for the year' : `${plain(text.rows[i])} ${Math.max(pct, 12)}%`, '#5fe3b0'],
      [`ARRIVES AT ${route.homeName.toUpperCase()}`, homeEta, GOLD],
    ];
  } else {
    headline = sc.where;
    const next = p.state === 'fly' && p.i < R.length - 1 ? stopLabel(route, p.i + 1) : '';
    const last = sc.visited > 0 ? stopLabel(route, Math.min(sc.visited, R.length - 2)) : 'North Pole';
    const nextIn = p.state === 'fly' && p.i < R.length - 1 ? (R[p.i + 1].t - sc.m.min) : 0;
    rows = [
      ['NEXT STOP', next ? `${next}${nextIn > 0 ? ` · ${shortDuration(nextIn)}` : ''}` : 'Home to the North Pole', '#fff'],
      ['SLEIGH STATUS', sc.m.practice ? 'Practice flight' : p.state === 'pre' ? 'Pre-flight checks' : p.state === 'done' ? 'Back in the stable' : p.landed ? 'On a rooftop' : 'In flight · all 9 reindeer', '#5fe3b0'],
      ['LAST STOP', last, '#cfe3ff'],
    ];
  }
  let out = panel(b);
  out += `<rect x="${b.x + 16}" y="${b.y + 18}" width="168" height="22" rx="3" fill="#c0262d"/><text x="${b.x + 100}" y="${b.y + 33}" font-size="11.5" font-weight="bold" fill="#fff" text-anchor="middle" letter-spacing=".6">WHERE IS SANTA NOW</text>
<text x="${b.x + 16}" y="${b.y + 70}" font-size="18" font-weight="bold" fill="#fff">${esc(fit(headline.toUpperCase(), 32))}</text>
<line x1="${b.x + 16}" y1="${b.y + 86}" x2="${b.x + b.w - 16}" y2="${b.y + 86}" stroke="${GOLD}" stroke-opacity=".3"/>`;
  rows.forEach(([label, value, color], i) => {
    const y = b.y + 100 + i * 35;
    const lw = Math.max(92, Math.round(label.length * 6.9 + 18));
    out += `<rect x="${b.x + 16}" y="${y}" width="${lw}" height="22" rx="3" fill="#13284a" stroke="#4d6a99" stroke-opacity=".5"/><text x="${b.x + 16 + lw / 2}" y="${y + 15}" font-size="10" font-weight="bold" fill="#cfe3ff" text-anchor="middle" letter-spacing=".5">${esc(label)}</text>
<text x="${b.x + 28 + lw}" y="${y + 16}" font-size="14.5" font-weight="bold" fill="${color}">${esc(fit(value, Math.floor((b.w - lw - 44) / 8.6)))}</text>`;
  });
  return out;
}

/** The countdown panel: to takeoff before the night, to home during it. */
function countdownPanel(f: FrameInput, sc: Scene): string {
  const { route } = f;
  const { p } = sc;
  const b = COUNT;
  const takeoff = new Date(Date.parse(`${route.night}T00:00:00Z`) + route.stops[0].t * 60e3);
  const fmt = (d: Date) => d.toLocaleString(f.lang, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: f.timeZone }).toUpperCase();
  const zone = clock(f.now, f.timeZone, f.lang).zone;
  let title: string, min: number, note: string;
  if (p.state === 'after') { title = 'SEE YOU NEXT YEAR'; min = 0; note = 'SANTA IS BACK HOME, SLEEPING IN'; }
  else if (!sc.live) { title = 'CHRISTMAS EVE COUNTDOWN'; min = sc.toTakeoff; note = `TAKEOFF ${fmt(takeoff)} ${zone}`; }
  else {
    title = fit(`ARRIVES AT ${route.homeName.toUpperCase()}`, 34);
    min = sc.toHome;
    const eta = new Date(Date.parse(`${route.night}T00:00:00Z`) + route.homeT * 60e3);
    note = sc.toHome > 0 ? `ETA ${fmt(eta)} ${zone}` : sc.toHome > -10 ? 'SANTA IS HERE! LIGHTS OUT!' : 'SANTA HAS BEEN! GOOD NIGHT!';
  }
  const parts = dhms(min);
  const labels = ['DAYS', 'HOURS', 'MINS', 'SECS'];
  const bw = 78, gap = 12, x0 = b.x + (b.w - (bw * 4 + gap * 3)) / 2;
  let out = panel(b, title);
  parts.forEach((v, i) => {
    const x = x0 + i * (bw + gap);
    out += `<rect x="${x}" y="${b.y + 42}" width="${bw}" height="70" rx="5" fill="#06101f" stroke="#7d93bb" stroke-opacity=".45"/>
<text x="${x + bw / 2}" y="${b.y + 87}" font-family="${MONO}" font-size="34" font-weight="bold" fill="#fff" text-anchor="middle">${String(Math.min(99, v)).padStart(2, '0')}</text>
<text x="${x + bw / 2}" y="${b.y + 105}" font-size="9.5" font-weight="bold" fill="#9fb4d8" text-anchor="middle" letter-spacing=".8">${labels[i]}</text>`;
  });
  out += `<text x="${b.x + b.w / 2}" y="${b.y + 136}" font-size="11.5" fill="#cfd8ea" text-anchor="middle">${esc(fit(note, 52))}</text>`;
  return out;
}

/** The cookies panel: baked before the night, eaten during it, with the sleigh's speed and the reindeer. */
function cookiesPanel(sc: Scene, n: ReturnType<typeof counters>): string {
  const { p } = sc;
  const b = COOKIES;
  const night = sc.live || p.state === 'after';
  const speed = !sc.live ? 'WORKSHOP BAY · STANDBY'
    : p.state === 'pre' ? 'LAUNCH PAD · WARMING UP'
      : p.state === 'done' ? 'PARKED · 0 MPH'
        : p.landed ? 'ROOFTOP · 0 MPH' : `${sc.m.practice ? 'PRACTICE · ' : ''}${n.speed.toLocaleString('en')} MPH`;
  const team = p.state === 'after' ? '9/9 Resting · Rudolph OFF' : sc.live ? '9/9 Flying · Rudolph ON' : '9/9 Ready · Rudolph ON';
  return `${panel(b, night ? 'COOKIES EATEN BY SANTA' : 'COOKIES BAKED FOR SANTA')}
<text x="${b.x + b.w / 2}" y="${b.y + 76}" font-family="${MONO}" font-size="36" font-weight="bold" fill="#fff" text-anchor="middle">${n.cookies.toLocaleString('en')}</text>
<line x1="${b.x + 16}" y1="${b.y + 96}" x2="${b.x + b.w - 16}" y2="${b.y + 96}" stroke="${GOLD}" stroke-opacity=".3"/>
<text x="${b.x + 18}" y="${b.y + 117}" font-size="9.5" font-weight="bold" fill="${GOLD}" letter-spacing=".6">SLEIGH SPEED</text>
<text x="${b.x + 18}" y="${b.y + 137}" font-size="12" font-weight="bold" fill="#fff">${esc(fit(speed, 22))}</text>
<text x="${b.x + 206}" y="${b.y + 117}" font-size="9.5" font-weight="bold" fill="${GOLD}" letter-spacing=".6">REINDEER TEAM</text>
<text x="${b.x + 206}" y="${b.y + 137}" font-size="12" font-weight="bold" fill="#5fe3b0">${esc(team)}</text>`;
}

/** The presents panel: loaded onto the sleigh before the night, delivered during it, with a bar. */
function presentsPanel(sc: Scene, n: ReturnType<typeof counters>): string {
  const { p } = sc;
  const b = GIFTS_BOX;
  const night = sc.live || p.state === 'after';
  const frac = night ? n.done : n.ready;
  const note = night ? `${(frac * 100).toFixed(2)}% DELIVERED · ${sc.visited} OF ${sc.places} STOPS` : `${(frac * 100).toFixed(2)}% LOADED FOR CHRISTMAS EVE TAKEOFF`;
  const bw = b.w - 60;
  return `${panel(b, night ? 'PRESENTS DELIVERED' : 'PRESENTS LOADED ON SLEIGH')}
<text x="${b.x + b.w / 2}" y="${b.y + 76}" font-family="${MONO}" font-size="38" font-weight="bold" fill="#fff" text-anchor="middle">${n.presents.toLocaleString('en')}</text>
<rect x="${b.x + 30}" y="${b.y + 96}" width="${bw}" height="12" rx="6" fill="#fff" fill-opacity=".12"/>
<rect x="${b.x + 30}" y="${b.y + 96}" width="${Math.max(12, bw * frac).toFixed(1)}" height="12" rx="6" fill="url(#bar)"/>
<text x="${b.x + b.w / 2}" y="${b.y + 134}" font-size="11.5" fill="#cfd8ea" text-anchor="middle">${esc(note)}</text>`;
}

/**
 * The top bar, the panels, and the labels over the camera and radar windows: what changes about once a second.
 * Transparent over the windows, so the map (or the clip) shows through.
 */
export function slowSvg(f: FrameInput, sec: number, sc: Scene, cam: Camera, clip?: CamClip): string {
  const c = clock(f.now, f.timeZone, f.lang);
  const n = counters(f, sc);
  const tag = pill(0, 13, sc.tag, tagColor(sc.tag), sec, 28);
  const clockText = `${c.date} · ${c.time} ${c.zone}`;
  const cw = Math.round(clockText.length * 9.1 + 26);
  const tagX = W - 24 - cw - 12 - tag.w;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${DEFS}
${logo(30, 34, 30)}
<text x="226" y="33" font-size="14" font-weight="bold" fill="#e8e2d4" letter-spacing=".6">•  NORTH POLE LIVE CAM &amp; SANTA TRACKER</text>
<g transform="translate(${tagX},0)">${tag.svg}</g>
<rect x="${W - 24 - cw}" y="13" width="${cw}" height="28" rx="5" fill="#0b1830" stroke="${GOLD}" stroke-opacity=".6"/>
<text x="${W - 24 - cw / 2}" y="32" font-family="${MONO}" font-size="14.5" font-weight="bold" fill="#fff" text-anchor="middle">${esc(clockText)}</text>
${clip ? '' : `<g clip-path="url(#cam)">${placeLabels(f, sc, cam)}</g>`}
${camOverlay(f, sec, sc, cam, n, clip)}
${windowFrame(CAM)}
${radarOverlay(f, sc)}
${windowFrame(RADAR)}
${wherePanel(f, sc)}
${countdownPanel(f, sc)}
${cookiesPanel(sc, n)}
${presentsPanel(sc, n)}
<rect x="0" y="${CRAWL_Y}" width="24" height="${CRAWL_H}" fill="#0c0b0d"/><rect x="${W - 24}" y="${CRAWL_Y}" width="24" height="${CRAWL_H}" fill="#0c0b0d"/>
<rect x="23" y="${CRAWL_Y - 1}" width="${W - 46}" height="${CRAWL_H + 2}" rx="6" fill="none" stroke="${GOLD}" stroke-opacity=".7" stroke-width="2"/>
<rect x="24" y="${CRAWL_Y}" width="150" height="${CRAWL_H}" rx="5" fill="#c0262d"/><rect x="150" y="${CRAWL_Y}" width="24" height="${CRAWL_H}" fill="#c0262d"/>
<text x="38" y="${CRAWL_Y + 22}" font-size="14" font-weight="bold" fill="#ffd878">★</text><text x="60" y="${CRAWL_Y + 22}" font-size="14" font-weight="bold" fill="#fff" letter-spacing=".6">ELF NEWS</text>
</svg>`;
}

/** The crawl's text, which only changes when Santa reaches a place or the hour turns. */
export function crawlText(f: FrameInput, sc: Scene): string {
  const R = f.route.stops;
  const recent = sc.live ? R.slice(1, sc.visited + 1).filter((s) => !s.home).slice(-5).reverse().map((s) => s.name) : [];
  const text = holidayText(f.lang);
  const hourly = text.news[Math.floor(f.now.getTime() / 3600e3) % text.news.length];
  const eta = new Date(Date.parse(`${f.route.night}T00:00:00Z`) + f.route.homeT * 60e3).toLocaleTimeString(f.lang, { hour: 'numeric', minute: '2-digit', timeZone: f.timeZone });
  return [
    ...(recent.length ? [`Just visited: ${recent.join(', ')}`] : []),
    plain(hourly),
    ...(f.news ?? []).map(plain),
    ...(f.weather ? [plain(f.weather)] : []),
    `North Pole weather: ${northPoleWeather(f.now)}`,
    sc.tag === 'PRACTICE FLIGHT' ? 'This is a practice flight. The real one is on the night before Christmas!' : 'All 9 reindeer ready · Rudolph shining bright',
    `${R.length - 2} places tonight, each one around ${eta} local time`,
  ].join('\u00a0\u00a0\u00a0\u00a0•\u00a0\u00a0\u00a0\u00a0');
}

/** The path flown so far, in screen space, through `scr`, only the legs inside `box`. */
function flownPath(sc: Scene, R: SleighRoute['stops'], scr: (lat: number, lon: number, off?: number) => [number, number], box: Box, tiles: number[], wrap: boolean): string {
  const { p } = sc;
  const done: [number, number][] = [...R.slice(0, p.i + 1).map((s) => [s.lat, s.lon] as [number, number]), ...(p.state === 'fly' ? [[p.lat, p.lon] as [number, number]] : [])];
  let d = '';
  for (const off of tiles) {
    let pen = false;
    for (let i = 1; i < done.length; i++) {
      let [ala, alo] = done[i - 1];
      const [bla, blo] = done[i];
      if (Math.abs(blo - alo) > 180) {
        if (!wrap) { pen = false; continue; }
        alo += blo > alo ? 360 : -360; // across the date line: draw it as the short way round
      }
      const [ax, ay] = scr(ala, alo, off), [bx, by] = scr(bla, blo, off);
      const vis = Math.max(ax, bx) > box.x - 20 && Math.min(ax, bx) < box.x + box.w + 20 && Math.max(ay, by) > box.y - 20 && Math.min(ay, by) < box.y + box.h + 20;
      if (!vis) { pen = false; continue; }
      d += `${pen ? '' : `M${ax.toFixed(1)},${ay.toFixed(1)}`}L${bx.toFixed(1)},${by.toFixed(1)}`;
      pen = true;
    }
  }
  return d;
}

/** Solar declination and subsolar longitude for UTC `now`. */
function sunPos(now: Date): { declRad: number; sunLon: number } {
  const start = Date.UTC(now.getUTCFullYear(), 0, 1);
  const day = Math.floor((now.getTime() - start) / 86400e3);
  const declRad = (-23.44 * Math.PI / 180) * Math.cos((2 * Math.PI / 365) * (day + 10));
  const hrs = now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600;
  return { declRad, sunLon: (12 - hrs) * 15 };
}

/** Equirectangular night-side shadow polygon + twilight edge in screen space. */
function nightTerminator(now: Date, scr: (lat: number, lon: number, off?: number) => [number, number], tiles: number[]): { shadow: string; edge: string } {
  const { declRad, sunLon } = sunPos(now);
  const tanD = Math.abs(Math.tan(declRad)) < 0.02 ? (declRad >= 0 ? 0.02 : -0.02) : Math.tan(declRad);
  const poleLat = declRad < 0 ? 90 : -90;
  let shadow = '', edge = '';
  for (const off of tiles) {
    const pts: [number, number][] = [];
    for (let lon = -180; lon <= 180; lon += 6) {
      const termLat = Math.atan(-Math.cos(((lon - sunLon) * Math.PI) / 180) / tanD) * (180 / Math.PI);
      pts.push(scr(termLat, lon, off));
    }
    const [p0x, p0y] = scr(poleLat, -180, off);
    const [p1x, p1y] = scr(poleLat, 180, off);
    const curve = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
    edge += curve;
    shadow += `${curve}L${p1x.toFixed(1)},${p1y.toFixed(1)}L${p0x.toFixed(1)},${p0y.toFixed(1)}Z`;
  }
  return { shadow, edge };
}

/** Next `limit` upcoming legs on the radar in dashed cyan. */
function upcomingPath(sc: Scene, R: SleighRoute['stops'], rscr: (lat: number, lon: number) => [number, number], limit = 10): string {
  const { p } = sc;
  if (!sc.live || p.state === 'done' || p.state === 'after') return '';
  const startIdx = p.state === 'pre' ? 0 : Math.min(R.length - 2, p.i);
  const pts: [number, number][] = p.state === 'fly'
    ? [[p.lat, p.lon], ...R.slice(startIdx + 1, startIdx + 1 + limit).map((s) => [s.lat, s.lon] as [number, number])]
    : R.slice(0, Math.min(R.length, limit)).map((s) => [s.lat, s.lon] as [number, number]);
  let d = '', pen = false;
  for (let i = 1; i < pts.length; i++) {
    const [ala, alo] = pts[i - 1], [bla, blo] = pts[i];
    if (Math.abs(blo - alo) > 180) { pen = false; continue; }
    const [ax, ay] = rscr(ala, alo), [bx, by] = rscr(bla, blo);
    d += `${pen ? '' : `M${ax.toFixed(1)},${ay.toFixed(1)}`}L${bx.toFixed(1)},${by.toFixed(1)}`;
    pen = true;
  }
  return d;
}

/** Rotating phosphor radar sweep beam + signal bars for the radar window. */
function radarSweep(sec: number): string {
  const cx = RADAR.x + RADAR.w / 2, cy = RADAR.y + RADAR.h / 2;
  const radius = 250;
  const angle = t2(sec, 4.5) * Math.PI * 2;
  const wedge = (spanDeg: number, op: string) => {
    const a1 = angle;
    const a0 = angle - (spanDeg * Math.PI) / 180;
    const x0 = cx + Math.cos(a0) * radius, y0 = cy + Math.sin(a0) * radius;
    const x1 = cx + Math.cos(a1) * radius, y1 = cy + Math.sin(a1) * radius;
    return `<path d="M${cx},${cy}L${x0.toFixed(1)},${y0.toFixed(1)}A${radius},${radius} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)}Z" fill="#5fe3b0" fill-opacity="${op}"/>`;
  };
  const lx = cx + Math.cos(angle) * radius, ly = cy + Math.sin(angle) * radius;
  // 4-bar live radar telemetry meter next to LIVE SANTA RADAR pill
  let bars = '';
  for (let b = 0; b < 4; b++) {
    const h = 4 + b * 3;
    const on = (Math.floor(sec * 3) + b) % 5 !== 0;
    bars += `<rect x="${RADAR.x + 191 + b * 4}" y="${RADAR.y + 27 - h}" width="2.5" height="${h}" rx="1" fill="#5fe3b0" fill-opacity="${on ? '.85' : '.25'}"/>`;
  }
  return `${wedge(42, '.05')}${wedge(24, '.09')}${wedge(10, '.16')}<line x1="${cx}" y1="${cy}" x2="${lx.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="#7ef9d0" stroke-opacity=".7" stroke-width="1.5"/>${bars}`;
}

/** Animated Aurora Borealis ribbons, launchpad lights, beacon tower, and bustling elves at the North Pole dock. */
function northPoleScene(sec: number, cam: Camera): string {
  const [sx, sy] = parkedAt(cam);
  // Aurora ribbons near top of CAM
  const wave = (y0: number, amp: number, phase: number, thick: number, fill: string) => {
    let top = '', bot = '';
    for (let x = CAM.x; x <= CAM.x + CAM.w; x += 28) {
      const u = (x - CAM.x) / CAM.w;
      const y = y0 + Math.sin(u * Math.PI * 3 + sec * 0.7 + phase) * amp + Math.cos(u * Math.PI * 5 - sec * 0.45) * (amp * 0.45);
      top += `${x === CAM.x ? 'M' : 'L'}${x},${y.toFixed(1)}`;
      bot = `L${x},${(y + thick + Math.sin(u * 9 + sec) * 8).toFixed(1)}` + bot;
    }
    return `<path d="${top}${bot}Z" fill="${fill}"/>`;
  };
  let out = wave(CAM.y + 58, 14, 0, 38, 'url(#auroraG)') + wave(CAM.y + 78, 11, 2.1, 30, 'url(#auroraV)');
  // Launchpad deck & chasing runway lights under the sleigh
  const rx0 = sx - 170, rx1 = sx + 100, ry = sy + 20;
  out += `<rect x="${rx0}" y="${ry}" width="${rx1 - rx0}" height="10" rx="5" fill="#0d1b33" fill-opacity=".85" stroke="#5fe3b0" stroke-opacity=".45" stroke-width="1.2"/>`;
  const lights = 10;
  const active = Math.floor(sec * 7) % lights;
  for (let i = 0; i < lights; i++) {
    const lx = rx0 + 14 + (i * (rx1 - rx0 - 28)) / (lights - 1);
    const bright = i === active || i === (active + 1) % lights;
    out += `<circle cx="${lx.toFixed(1)}" cy="${ry + 5}" r="${bright ? 3.2 : 2}" fill="${bright ? '#ffd878' : '#5fe3b0'}" fill-opacity="${bright ? '.95' : '.4'}"/>`;
  }
  // Candy-cane beacon tower right of the sleigh
  const bx = sx + 74, by = ry;
  out += `<rect x="${bx - 3}" y="${by - 42}" width="6" height="42" rx="2" fill="#fff"/><path d="M${bx - 3},${by - 36} L${bx + 3},${by - 30} M${bx - 3},${by - 24} L${bx + 3},${by - 18} M${bx - 3},${by - 12} L${bx + 3},${by - 6}" stroke="#d6202f" stroke-width="3.2"/>
<circle cx="${bx}" cy="${by - 45}" r="${(4 + Math.sin(sec * 6) * 1.5).toFixed(1)}" fill="#ff3b4a" fill-opacity="${(0.55 + 0.45 * Math.sin(sec * 6)).toFixed(2)}"/>`;
  // Scurrying tiny elf helpers carrying gift boxes onto the sleigh
  for (let e = 0; e < 3; e++) {
    const u = t2(sec + e * 0.33, 2.2);
    const dir = u < 0.5 ? 1 : -1;
    const p = u < 0.5 ? u * 2 : (1 - u) * 2;
    const ex = sx + 54 - p * 44;
    const ey = ry - 2 + Math.abs(Math.sin(sec * 14 + e * 2)) * -3;
    const col = e === 1 ? '#d6202f' : '#2ecc71';
    out += `<g transform="translate(${ex.toFixed(1)},${ey.toFixed(1)}) scale(${dir},1)">
<rect x="-2.5" y="-10" width="5" height="7" rx="1.5" fill="${col}"/>
<circle cx="0" cy="-12.5" r="2.5" fill="#f6c9a8"/>
<path d="M-2.5,-14 L0,-19 L2.5,-14 Z" fill="${col}"/>
<circle cx="0" cy="-19.5" r="1" fill="#fff"/>
${dir > 0 ? `<rect x="2.5" y="-10" width="5" height="5" rx=".8" fill="${GIFTS[e]}"/><path d="M5,-10 V-5 M2.5,-7.5 H7.5" stroke="#fff" stroke-width=".7"/>` : ''}
</g>`;
  }
  return out;
}

/**
 * The sleigh, the snow and the path flown in the camera window, and the radar's path and blip: drawn for every frame.
 * With `camera` false (a clip is in the window) only the radar's part.
 */
export function fastSvg(f: FrameInput, sec: number, sc: Scene, cam: Camera, withCamera = true): string {
  const { route } = f;
  const R = route.stops;
  const { p } = sc;
  const flying = cam.follow;
  const flown = sc.live && p.state !== 'pre';
  const home = R.find((s) => s.home)!;
  let out = '';
  if (withCamera) {
    const scr = (lat: number, lon: number, off = 0): [number, number] => {
      const [x, y] = mapXY(lat, lon);
      return [(x + off) * K_CAM + cam.ox, y * K_CAM + cam.oy];
    };
    const tiles = [-360, 0, 360];
    const term = nightTerminator(f.now, scr, tiles);
    let inner = `<path d="${term.shadow}" fill="#020714" fill-opacity=".30"/><path d="${term.edge}" fill="none" stroke="#ffb86c" stroke-opacity=".18" stroke-width="1.5"/>`;
    if (flown) {
      const d = flownPath(sc, R, scr, CAM, tiles, true);
      if (d) inner += `<path d="${d}" fill="none" stroke="#ffd878" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
      for (let i = 1; i <= sc.visited && i < R.length - 1; i++) {
        if (R[i].home) continue;
        for (const off of tiles) {
          const [x, y] = scr(R[i].lat, R[i].lon, off);
          if (inCam(x, y, 6)) inner += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#ffd878"/>`;
        }
      }
    }
    for (const off of tiles) {
      const [x, y] = scr(home.lat, home.lon, off);
      if (inCam(x, y, 10)) inner += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(8 + Math.sin(sec * 3) * 1.5).toFixed(1)}" fill="#ff3b4a" stroke="#ffd878" stroke-width="2.5"/>`;
    }
    if (!flying) inner += northPoleScene(sec, cam);
    // The sleigh, the same size at any zoom. Parked, he waits at the North Pole.
    const at = flying ? scr(p.lat, p.lon) : parkedAt(cam);
    if (flying && p.landed) {
      const lu = t2(sec, 1.4);
      inner += `<circle cx="${at[0].toFixed(1)}" cy="${at[1].toFixed(1)}" r="${(10 + lu * 36).toFixed(1)}" fill="none" stroke="#ffd878" stroke-opacity="${(1 - lu).toFixed(2)}" stroke-width="2.2"/>`;
    }
    let dlon = sc.live && p.i < R.length - 1 ? R[p.i + 1].lon - R[p.i].lon : -1;
    if (dlon > 180) dlon -= 360;
    if (dlon < -180) dlon += 360;
    const dlat = sc.live && p.i < R.length - 1 ? R[p.i + 1].lat - R[p.i].lat : 0;
    const pitch = flying && !p.landed ? Math.max(-14, Math.min(14, (dlat / Math.max(8, Math.abs(dlon))) * 14)) : 0;
    inner += `<g transform="translate(${at[0].toFixed(1)},${at[1].toFixed(1)})"><circle r="${(46 + Math.sin(sec * 4) * 6).toFixed(1)}" fill="url(#glow)"/>${sleigh(sec, dlon > 3, sc.live && p.landed, flying, flying ? 3.0 : 2.55, pitch, true)}</g>`;
    out += `<g clip-path="url(#cam)">${inner}${snow(sec)}</g>`;
  }
  // The radar: day/night terminator, sweep beam, flown & upcoming routes, home, and Santa's locked blip.
  const rscr = (lat: number, lon: number): [number, number] => {
    const [x, y] = mapXY(lat, lon);
    return [RADAR.x + x * K_RADAR, RADAR.y + (y - RADAR_Y0) * K_RADAR];
  };
  const rTerm = nightTerminator(f.now, (la, lo) => rscr(la, lo), [0]);
  let radar = `<path d="${rTerm.shadow}" fill="#020816" fill-opacity=".42"/><path d="${rTerm.edge}" fill="none" stroke="#ffb86c" stroke-opacity=".22" stroke-width="1"/>`;
  radar += radarSweep(sec);
  const up = upcomingPath(sc, R, rscr);
  if (up) radar += `<path d="${up}" fill="none" stroke="#5fe3b0" stroke-opacity=".45" stroke-width="1.1" stroke-dasharray="3 3"/>`;
  if (flown) {
    const d = flownPath(sc, R, (la, lo) => rscr(la, lo), RADAR, [0], false);
    if (d) radar += `<path d="${d}" fill="none" stroke="#ffd878" stroke-opacity=".75" stroke-width="1.3" stroke-linejoin="round"/>`;
    for (let i = 1; i <= sc.visited && i < R.length - 1; i++) {
      if (R[i].home) continue;
      const [vx, vy] = rscr(R[i].lat, R[i].lon);
      radar += `<circle cx="${vx.toFixed(1)}" cy="${vy.toFixed(1)}" r="1.5" fill="#ffd878" fill-opacity=".9"/>`;
    }
  }
  if (sc.live && p.i < R.length - 1) {
    const [nx, ny] = rscr(R[p.i + 1].lat, R[p.i + 1].lon);
    radar += `<circle cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" r="${(3 + Math.sin(sec * 5) * 1.2).toFixed(1)}" fill="none" stroke="#5fe3b0" stroke-opacity=".85" stroke-width="1.2"/>`;
  }
  const [hx, hy] = rscr(home.lat, home.lon);
  radar += `<circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="3.5" fill="#ffd878" stroke="#fff" stroke-width="1"/>`;
  const [bx, by] = sc.live ? rscr(p.lat, p.lon) : rscr(88, home.lon);
  const u1 = t2(sec, 1.8), u2 = t2(sec + 0.9, 1.8);
  const lockR = sc.live && (p.landed || p.f > 0.85) ? 9 + Math.sin(sec * 8) * 1.5 : 12;
  const retCol = sc.live && (p.landed || p.f > 0.85) ? '#ffd878' : '#5fe3b0';
  radar += `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${(4 + u1 * 18).toFixed(1)}" fill="none" stroke="#ff3b4a" stroke-opacity="${(1 - u1).toFixed(2)}" stroke-width="1.8"/>
<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${(4 + u2 * 18).toFixed(1)}" fill="none" stroke="#5fe3b0" stroke-opacity="${((1 - u2) * 0.7).toFixed(2)}" stroke-width="1.2"/>
<path d="M${(bx - lockR).toFixed(1)},${(by - lockR + 4).toFixed(1)}V${(by - lockR).toFixed(1)}H${(bx - lockR + 4).toFixed(1)} M${(bx + lockR - 4).toFixed(1)},${(by - lockR).toFixed(1)}H${(bx + lockR).toFixed(1)}V${(by - lockR + 4).toFixed(1)} M${(bx - lockR).toFixed(1)},${(by + lockR - 4).toFixed(1)}V${(by + lockR).toFixed(1)}H${(bx - lockR + 4).toFixed(1)} M${(bx + lockR - 4).toFixed(1)},${(by + lockR).toFixed(1)}H${(bx + lockR).toFixed(1)}V${(by + lockR - 4).toFixed(1)}" fill="none" stroke="${retCol}" stroke-opacity=".9" stroke-width="1.4"/>
<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="4.8" fill="#ff3b4a" stroke="#fff" stroke-width="1.5"/>`;
  out += `<g clip-path="url(#radar)">${radar}</g>`;
  // Text is left to the slow layer and the crawl strip: every <text> makes resvg load the fonts again.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${DEFS}${out}</svg>`;
}

/** The screen behind everything: nearly black, like the broadcast's. */
export const backgroundSvg = (): string => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${DEFS}<rect width="${W}" height="${H}" fill="url(#bg)"/></svg>`;

/**
 * The little bug over a weather break: Weather Scout's channel has its own header and crawl, so Santa TV only adds a
 * small tag just above that crawl (its mark and where Santa is), and leaves the forecast in view.
 */
export function weatherStripSvg(f: FrameInput, sec: number, sc: Scene = scene(f)): string {
  const info = sc.live ? `${sc.where}  ·  ${f.route.homeName} in ${sc.toHome > 1 ? shortDuration(sc.toHome) : 'moments'}`
    : sc.m.p.state === 'after' ? 'Santa is back home, sleeping in' : `Santa takes off in ${shortDuration(Math.max(0, sc.toTakeoff))}`;
  const text = fit(info, 70);
  const w = Math.min(W - 48, 200 + text.length * 10.6);
  const x = W - 24 - w, y = 574;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${DEFS}
<rect x="${x}" y="${y}" width="${w}" height="46" rx="23" fill="#081024" fill-opacity=".86" stroke="#ffd878" stroke-opacity=".5"/>
${logo(x + 18, y + 30, 22)}
<circle cx="${x + 172}" cy="${y + 23}" r="5" fill="${tagColor(sc.tag)}" fill-opacity="${blink(sec)}"/>
<text x="${x + 184}" y="${y + 30}" font-size="19" fill="#fff">${esc(text)}</text>
</svg>`;
}

/** The channel logo for guides: 512×512. */
export function logoSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${DEFS}
<rect width="512" height="512" rx="96" fill="url(#top)"/>
<g transform="translate(256,250) scale(9)">${sleigh(0.3, false, false, false, 1, 0, false).replace('<g transform="scale(1,1)">', '<g transform="translate(5,0)">')}</g>
<text x="256" y="440" font-size="96" font-weight="bold" fill="#fff" text-anchor="middle">SANTA<tspan fill="#ffd878" dx="24">TV</tspan></text>
</svg>`;
}
