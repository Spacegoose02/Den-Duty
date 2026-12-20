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
const MAP_Y = 76;
const MAP_H = 512;

// ---------- fonts ----------

let fontOpts: { loadSystemFonts: boolean; fontFiles?: string[]; defaultFontFamily: string } | null = null;
/** DejaVu Sans where it's installed (the Docker image has it), otherwise whatever the system has. */
export function fontOptions() {
  if (fontOpts) return fontOpts;
  const dirs = ['/usr/share/fonts/dejavu', '/usr/share/fonts/truetype/dejavu', '/usr/share/fonts/TTF', '/Library/Fonts', 'C:\\Windows\\Fonts'];
  const files: string[] = [];
  for (const d of dirs) {
    for (const f of ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf']) {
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

function snow(sec: number, n = 60): string {
  let out = '';
  for (let i = 0; i < n; i++) {
    const seed = Math.sin(i * 91.7) * 10000;
    const r = seed - Math.floor(seed);
    const speed = 30 + r * 50;
    const x = ((i * 211.3) % W) + Math.sin(sec * 0.8 + i) * 12;
    const y = ((r * H + sec * speed) % (H + 20)) - 10;
    out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(1.2 + r * 2.2).toFixed(1)}" fill="#fff" fill-opacity="${(0.35 + r * 0.45).toFixed(2)}"/>`;
  }
  return out;
}

const DEFS = `<defs>
<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d2147"/><stop offset="1" stop-color="#060d1f"/></linearGradient>
<linearGradient id="top" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a3101c"/><stop offset=".6" stop-color="#d6202f"/><stop offset="1" stop-color="#7d0c16"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#ff3b4a" stop-opacity=".7"/><stop offset="1" stop-color="#ff3b4a" stop-opacity="0"/></radialGradient>
<radialGradient id="nose"><stop offset="0" stop-color="#ff6060"/><stop offset="1" stop-color="#ff2020" stop-opacity="0"/></radialGradient>
<clipPath id="map"><rect x="0" y="${MAP_Y}" width="${W}" height="${MAP_H}"/></clipPath>
</defs>`;

function reindeer(x: number, sec: number, delay: number, rudolph = false): string {
  const g = Math.sin((sec + delay) * Math.PI * 4) * 0.5;
  return `<g transform="translate(${x},${g.toFixed(2)})">
<path d="M-1.6,-3 l-.5,-1.8 l-.8,-.3 M-2.1,-4.8 l.2,-.8 M-0.9,-3 l.3,-1.9 l-.5,-.6 M-.6,-4.9 l.7,-.4" stroke="#e8c38a" stroke-width=".45" stroke-linecap="round" fill="none"/>
<path d="M2.6,.4 L3.9,-.6 M-2.1,.9 l-1.8,1.5 M-1.3,1.1 l-1.2,2 M1.6,1.1 l1.9,1.2 M2.3,.9 l2.2,.5" stroke="#7a4a1e" stroke-width=".6" stroke-linecap="round" fill="none"/>
<ellipse rx="3.1" ry="1.45" fill="#a0662d"/>
<path d="M-2.2,-.6 L-2.6,-2.4" stroke="#a0662d" stroke-width="1.1" stroke-linecap="round"/>
<ellipse cx="-3.1" cy="-2.7" rx="1.25" ry=".9" fill="#a0662d"/>
<circle cx="-3.2" cy="-3" r=".22" fill="#111"/>
${rudolph ? `<circle cx="-4.35" cy="-2.5" r="${(1.4 + Math.sin(sec * 6) * 0.4).toFixed(2)}" fill="url(#nose)"/>` : ''}
<circle cx="-4.35" cy="-2.5" r="${rudolph ? 0.55 : 0.35}" fill="${rudolph ? '#ff2a2a' : '#111'}"/>
</g>`;
}

const GIFTS = ['#ff3b4a', '#2ecc71', '#4aa8ff', '#ffd878'];

/** Santa in his sleigh behind three reindeer, facing west (or east), drawn around (0,0) in sleigh units. */
function sleigh(sec: number, east: boolean, landed: boolean, flying: boolean, scale: number): string {
  const bob = Math.sin(sec * Math.PI * (landed ? 2.8 : 1.4)) * 0.6;
  let gifts = '';
  if (flying) {
    GIFTS.forEach((c, i) => {
      const u = t2(sec + i * (landed ? 0.35 : 0.6), landed ? 1.4 : 2.4);
      // Opacity goes on the shapes, not the group: resvg can't make a layer for a group that ends up off the canvas.
      const o = (1 - u).toFixed(2);
      gifts += `<g transform="translate(${4 + i * 2.2},${(4 + u * 14).toFixed(2)}) rotate(${(u * 160).toFixed(0)})"><rect x="-1.2" y="-1.2" width="2.4" height="2.4" rx=".3" fill="${c}" fill-opacity="${o}"/><path d="M0,-1.2 V1.2 M-1.2,0 H1.2" stroke="#fff" stroke-opacity="${o}" stroke-width=".4"/></g>`;
    });
  }
  return `<g transform="scale(${east ? -scale : scale},${scale})">${gifts}<g transform="translate(0,${bob.toFixed(2)})">
<path d="M-1,2 L-6,.4 M-1,2 L-15,.4 M-1,2 L-24,.4" stroke="#ffd878" stroke-width=".3" fill="none" stroke-opacity=".8"/>
${reindeer(-8.5, sec, 0)}${reindeer(-17.5, sec, 0.2)}${reindeer(-26.5, sec, 0.4, true)}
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
<text x="${size * 1.15}" y="${size * 0.22}" font-size="${size * 0.78}" font-weight="bold" fill="#fff" letter-spacing="1">SANTA<tspan fill="#ffd878" dx="${size * 0.25}">TV</tspan></text>
</g>`;
}

function pill(x: number, y: number, label: string, color: string, sec: number, anchorRight = false): string {
  const w = 44 + label.length * 14.5;
  const x0 = anchorRight ? x - w : x;
  const blink = 0.45 + 0.55 * Math.abs(Math.cos(sec * Math.PI));
  return `<g><rect x="${x0}" y="${y}" width="${w}" height="34" rx="17" fill="${color}"/><circle cx="${x0 + 18}" cy="${y + 17}" r="6" fill="#fff" fill-opacity="${blink.toFixed(2)}"/><text x="${x0 + 30}" y="${y + 24}" font-size="19" font-weight="bold" fill="#fff">${esc(label)}</text></g>`;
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
    time: now.toLocaleTimeString(lang, { hour: 'numeric', minute: '2-digit', timeZone }),
    date: now.toLocaleDateString(lang, { weekday: 'short', month: 'short', day: 'numeric', timeZone }),
  };
}

// ---------- the tracker screen, in layers ----------
//
// Drawing the whole screen every frame is too slow (the world's coastline alone is most of it), so it's built from:
// - a map picture drawn once and cropped to where the camera points (the world, or a close-up that follows Santa),
// - a slow layer redrawn every second or so (the top bar, the panels, the workshop bars, the place names),
// - the crawl, drawn once as a long strip and slid along,
// - a fast layer for every frame, with no text (the sleigh, the snow, the path he has flown).

/** Map units (mapXY) to pixels, for the world view and the close-up. */
const K_WORLD = W / 360;
const K_FOLLOW = 9;
/** The world view shows map y 6..150 (84°N to 60°S). */
const WORLD_Y0 = 6;

export interface Camera { follow: boolean; k: number; /** Pixel offset of the map picture's (0,0) on screen: screen = map*k + off. */ ox: number; oy: number }

/** The map picture for a view: ocean, grid, land, the dashed route and every stop. Drawn once per route. */
export function mapSvg(route: SleighRoute, follow: boolean): string {
  const k = follow ? K_FOLLOW : K_WORLD;
  const vy = follow ? 0 : WORLD_Y0, vh = follow ? 180 : MAP_H / K_WORLD;
  const w = Math.round(360 * k), h = Math.round(vh * k);
  const sw = (px: number) => (px / k).toFixed(3);
  const R = route.stops;
  let grid = '';
  for (let x = 0; x <= 360; x += 30) grid += `<line x1="${x}" y1="0" x2="${x}" y2="180" stroke="#78aaff" stroke-opacity=".12" stroke-width="${sw(1)}"/>`;
  for (let y = 0; y <= 180; y += 30) grid += `<line x1="0" y1="${y}" x2="360" y2="${y}" stroke="#78aaff" stroke-opacity=".12" stroke-width="${sw(1)}"/>`;
  let stops = '';
  R.forEach((s) => {
    if (s.northPole || s.home) return;
    const [x, y] = mapXY(s.lat, s.lon);
    stops += `<circle cx="${x}" cy="${y}" r="${sw(3)}" fill="#fff" fill-opacity=".5"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 ${vy} 360 ${vh}">
<rect y="${vy}" width="360" height="${vh}" fill="#0a1a3a"/>${grid}
<path d="${WORLD_LAND}" fill="#16402f" stroke="#6fe3a0" stroke-opacity=".45" stroke-width="${sw(1.2)}" stroke-linejoin="round"/>
<path d="${routePath(R.map((s) => [s.lat, s.lon]))}" fill="none" stroke="#ffd878" stroke-opacity=".3" stroke-width="${sw(1.6)}" stroke-dasharray="${sw(5)} ${sw(5)}"/>
${stops}</svg>`;
}

/** Where the camera points: the whole world while parked, close behind the sleigh while he flies. */
export function camera(sc: Scene): Camera {
  const { p } = sc;
  const follow = sc.live && p.state === 'fly';
  if (!follow) return { follow, k: K_WORLD, ox: 0, oy: MAP_Y - WORLD_Y0 * K_WORLD };
  const [sx, sy] = mapXY(p.lat, p.lon);
  const half = MAP_H / K_FOLLOW / 2;
  const cy = Math.max(half, Math.min(180 - half, sy));
  return { follow, k: K_FOLLOW, ox: Math.round(W / 2 - sx * K_FOLLOW), oy: Math.round(MAP_Y + MAP_H / 2 - cy * K_FOLLOW) };
}

/** Where the parked sleigh waits, over the Arctic. */
const PARKED: [number, number] = [W / 2 + 40, MAP_Y + 48];

/** Names on the map: home always, and while Santa flies the places just behind and ahead of him. */
function placeLabels(f: FrameInput, sc: Scene, cam: Camera): string {
  const { route } = f;
  const R = route.stops;
  const { p } = sc;
  const tiles = cam.follow ? [-360, 0, 360] : [0];
  const labels: string[] = [];
  const placed: [number, number, number][] = [];
  // A name that would sit on top of one already placed is left out.
  const free = (x: number, y: number, w: number) => placed.every(([px, py, pw]) => Math.abs(py - y) > 22 || x + w < px || px + pw < x);
  const label = (name: string, lat: number, lon: number, size: number, color: string, below = false) => {
    const text = fit(name, 34);
    const w = text.length * size * 0.62;
    for (const off of tiles) {
      const [mx, my] = mapXY(lat, lon);
      const px = (mx + off) * cam.k + cam.ox, py = my * cam.k + cam.oy;
      if (px < -40 || px > W + 40 || py < MAP_Y - 40 || py > MAP_Y + MAP_H + 40) continue;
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
  }
  if (!sc.live) labels.push(`<text x="${PARKED[0] + 70}" y="${PARKED[1] + 8}" font-size="18" font-weight="bold" fill="#fff" stroke="#081024" stroke-width="4" stroke-linejoin="round" paint-order="stroke">North Pole</text>`);
  return labels.join('');
}

/** The crawl along the bottom as one long strip (36 px high), drawn once per text and slid along. */
export function crawlSvg(text: string): { svg: string; width: number } {
  const width = Math.min(16000, Math.round(text.length * 10.5) + W);
  return {
    width,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="36"><rect width="${width}" height="36" fill="#081024"/><text x="${W}" y="24" font-size="18" fill="#e8f0ff">${esc(text)}</text></svg>`,
  };
}

const tagColor = (tag: string) => (tag === 'LIVE' ? '#d6202f' : tag === 'PRACTICE FLIGHT' ? '#c77700' : '#1f6f4a');

/** The top bar, the panels, the workshop bars and the place names: what changes about once a second. Transparent elsewhere. */
export function slowSvg(f: FrameInput, sec: number, sc: Scene, cam: Camera): string {
  const { route } = f;
  const { p, m } = sc;
  const c = clock(f.now, f.timeZone, f.lang);
  const text = holidayText(f.lang);
  const R = route.stops;
  let panels = '';
  if (sc.live) {
    const next = p.state === 'fly' && p.i < R.length - 1 ? stopLabel(route, p.i + 1) : '';
    const sub = `${p.presents.toLocaleString('en')} million presents  ·  ${sc.visited} of ${sc.places} stops${p.landed && next ? `  ·  Next: ${next}` : ''}`;
    const eta = sc.toHome > 1 ? shortDuration(sc.toHome) : sc.toHome > -10 ? 'NOW!' : 'Been here!';
    panels += `<rect x="24" y="598" width="866" height="76" rx="16" fill="#0e6e3a" fill-opacity=".9" stroke="#7ef0a8" stroke-opacity=".6"/>
<text x="46" y="633" font-size="29" font-weight="bold" fill="#fff">${esc(fit(sc.where, 52))}</text>
<text x="46" y="662" font-size="18" fill="#d6ffe6">${esc(fit(sub, 84))}</text>
<rect x="906" y="598" width="350" height="76" rx="16" fill="#b0101e" fill-opacity=".92" stroke="#ff8a8a" stroke-opacity=".6"/>
<text x="928" y="626" font-size="16" font-weight="bold" fill="#ffd0d0" letter-spacing="1">${esc(fit(`ARRIVES AT ${route.homeName.toUpperCase()}`, 30))}</text>
<text x="928" y="660" font-size="30" font-weight="bold" fill="#ffd878">${esc(eta)}</text>`;
  } else {
    const after = p.state === 'after';
    const big = after ? 'Santa is back home, sleeping in. See you next year!' : `Santa takes off in ${shortDuration(Math.max(0, sc.toTakeoff))}`;
    const eta = new Date(Date.parse(`${route.night}T00:00:00Z`) + route.homeT * 60e3).toLocaleTimeString(f.lang, { hour: 'numeric', minute: '2-digit', timeZone: f.timeZone });
    const sub = after ? 'The sleigh is parked at the North Pole.' : `The sleigh is parked at the North Pole. It should reach ${route.homeName} around ${eta}.`;
    panels += `<rect x="24" y="598" width="1232" height="76" rx="16" fill="#0e6e3a" fill-opacity=".9" stroke="#7ef0a8" stroke-opacity=".6"/>
<text x="46" y="633" font-size="30" font-weight="bold" fill="#fff">${esc(fit(big, 70))}</text>
<text x="46" y="662" font-size="18" fill="#d6ffe6">${esc(fit(sub, 110))}</text>`;
    if (!after) {
      // The workshop status bars, over the southern ocean.
      const q = Math.max(0.03, Math.min(0.995, 1 - Math.max(0, route.homeT - m.min) / (53 * 1440)));
      const values = [20 + 79 * q, 35 + 64 * Math.min(1, q * 1.2), 50 + 49 * q, 10 + 88 * q * q, 5 + 94 * q, 45 + 54 * q].map(Math.round);
      panels += `<rect x="24" y="${MAP_Y + 258}" width="430" height="238" rx="16" fill="#081024" fill-opacity=".82" stroke="#ffd878" stroke-opacity=".35"/>
<text x="44" y="${MAP_Y + 290}" font-size="18" font-weight="bold" fill="#ffd878" letter-spacing="1">NORTH POLE WORKSHOP</text>`;
      text.rows.forEach((r, i) => {
        const y = MAP_Y + 318 + i * 32;
        panels += `<text x="44" y="${y + 5}" font-size="16" fill="#fff">${esc(plain(r))}</text>
<rect x="250" y="${y - 7}" width="140" height="12" rx="6" fill="#fff" fill-opacity=".15"/><rect x="250" y="${y - 7}" width="${(1.4 * values[i]).toFixed(1)}" height="12" rx="6" fill="#ffd878"/>
<text x="434" y="${y + 5}" font-size="15" font-weight="bold" fill="#fff" text-anchor="end">${values[i]}%</text>`;
      });
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${DEFS}
<rect width="${W}" height="${MAP_Y}" fill="url(#top)"/>
${logo(30, 46, 44)}
${pill(310, 21, sc.tag, tagColor(sc.tag), sec)}
<text x="${W - 30}" y="38" font-size="26" font-weight="bold" fill="#fff" text-anchor="end">${esc(c.time)}</text>
<text x="${W - 30}" y="62" font-size="15" fill="#ffd0d0" text-anchor="end">${esc(c.date)}</text>
${panels}
<g clip-path="url(#map)">${placeLabels(f, sc, cam)}</g>
<rect x="0" y="684" width="96" height="36" fill="#ffd878"/><text x="48" y="708" font-size="17" font-weight="bold" fill="#7d0c16" text-anchor="middle">ELF NEWS</text>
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
    sc.tag === 'PRACTICE FLIGHT' ? 'This is a practice flight. The real one is on the night before Christmas!' : 'Rudolph: shining bright',
    `${R.length - 2} places tonight, each one around ${eta} local time`,
  ].join('     ★     ');
}

/** The sleigh, the snow and the path flown: drawn for every frame. */
export function fastSvg(f: FrameInput, sec: number, sc: Scene, cam: Camera): string {
  const { route } = f;
  const R = route.stops;
  const { p } = sc;
  const flying = cam.follow;
  const scr = (lat: number, lon: number, off = 0): [number, number] => {
    const [x, y] = mapXY(lat, lon);
    return [(x + off) * cam.k + cam.ox, y * cam.k + cam.oy];
  };
  const tiles = flying ? [-360, 0, 360] : [0];
  const inMap = (x: number, y: number, pad = 0) => x > -pad && x < W + pad && y > MAP_Y - pad && y < MAP_Y + MAP_H + pad;
  let out = '';
  // The path flown so far and the places reached, gold.
  if (sc.live && p.state !== 'pre') {
    const done: [number, number][] = [...R.slice(0, p.i + 1).map((s) => [s.lat, s.lon] as [number, number]), ...(p.state === 'fly' ? [[p.lat, p.lon] as [number, number]] : [])];
    // In screen space, and only the legs on screen: stroking the whole night's path at close-up zoom is slow.
    let d = '';
    for (const off of tiles) {
      let pen = false;
      for (let i = 1; i < done.length; i++) {
        let [ala, alo] = done[i - 1];
        const [bla, blo] = done[i];
        if (Math.abs(blo - alo) > 180) alo += blo > alo ? 360 : -360; // across the date line: draw it as the short way round
        const [ax, ay] = scr(ala, alo, off), [bx, by] = scr(bla, blo, off);
        const vis = Math.max(ax, bx) > -20 && Math.min(ax, bx) < W + 20 && Math.max(ay, by) > MAP_Y - 20 && Math.min(ay, by) < MAP_Y + MAP_H + 20;
        if (!vis) { pen = false; continue; }
        d += `${pen ? '' : `M${ax.toFixed(1)},${ay.toFixed(1)}`}L${bx.toFixed(1)},${by.toFixed(1)}`;
        pen = true;
      }
    }
    if (d) out += `<path d="${d}" fill="none" stroke="#ffd878" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
    for (let i = 1; i <= sc.visited && i < R.length - 1; i++) {
      if (R[i].home) continue;
      for (const off of tiles) {
        const [x, y] = scr(R[i].lat, R[i].lon, off);
        if (inMap(x, y, 6)) out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#ffd878"/>`;
      }
    }
  }
  // Home, always.
  const home = R.find((s) => s.home)!;
  for (const off of tiles) {
    const [x, y] = scr(home.lat, home.lon, off);
    if (inMap(x, y, 10)) out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(8 + Math.sin(sec * 3) * 1.5).toFixed(1)}" fill="#ff3b4a" stroke="#ffd878" stroke-width="2.5"/>`;
  }
  // The sleigh, the same size at any zoom. Parked, he waits over the Arctic with a North Pole sign.
  let at: [number, number];
  if (sc.live) at = scr(p.lat, p.lon);
  else at = PARKED;
  let heading = sc.live && p.i < R.length - 1 ? R[p.i + 1].lon - R[p.i].lon : -1;
  if (heading > 180) heading -= 360;
  if (heading < -180) heading += 360;
  out += `<g transform="translate(${at[0].toFixed(1)},${at[1].toFixed(1)})"><circle r="${(44 + Math.sin(sec * 4) * 6).toFixed(1)}" fill="url(#glow)"/>${sleigh(sec, heading > 3, sc.live && p.landed, flying, flying ? 3.4 : 2.4)}</g>`;
  // Text is left to the slow layer and the crawl strip: every <text> makes resvg load the fonts again.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${DEFS}
<g clip-path="url(#map)">${out}</g>
${snow(sec)}
</svg>`;
}

/** The screen outside the map: the dark blue background. */
export const backgroundSvg = (): string => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${DEFS}<rect width="${W}" height="${H}" fill="url(#bg)"/></svg>`;

/** The strip over a clip break: the channel's mark, what the clip is, and where Santa is. Transparent elsewhere. */
export function clipStripSvg(f: FrameInput, sec: number, clip: { title: string; city?: string }, sc: Scene = scene(f)): string {
  const kicker = clip.city ? `NOW IN ${clip.city.toUpperCase()}` : 'SANTA CAM';
  const info = sc.live ? `${sc.where}  ·  ${f.route.homeName} in ${sc.toHome > 1 ? shortDuration(sc.toHome) : 'moments'}`
    : sc.m.p.state === 'after' ? 'Santa is back home, sleeping in' : `Santa takes off in ${shortDuration(Math.max(0, sc.toTakeoff))}`;
  const kw = 36 + kicker.length * 14.2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${DEFS}
<rect x="18" y="14" width="236" height="56" rx="14" fill="#081024" fill-opacity=".6"/>
${logo(32, 48, 36)}
${pill(W - 24, 24, sc.tag, tagColor(sc.tag), sec, true)}
<rect x="24" y="590" width="${W - 48}" height="92" rx="16" fill="#081024" fill-opacity=".82" stroke="#ffd878" stroke-opacity=".4"/>
<rect x="24" y="590" width="${kw}" height="36" rx="16" fill="#d6202f"/><rect x="24" y="608" width="${kw}" height="18" fill="#d6202f"/>
<text x="42" y="615" font-size="19" font-weight="bold" fill="#fff" letter-spacing="1">${esc(kicker)}</text>
<text x="${kw + 42}" y="616" font-size="24" font-weight="bold" fill="#ffd878">${esc(fit(plain(clip.title), 60))}</text>
<text x="44" y="664" font-size="22" fill="#fff">${esc(fit(info, 96))}</text>
</svg>`;
}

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
<circle cx="${x + 172}" cy="${y + 23}" r="5" fill="${tagColor(sc.tag)}" fill-opacity="${(0.45 + 0.55 * Math.abs(Math.cos(sec * Math.PI))).toFixed(2)}"/>
<text x="${x + 184}" y="${y + 30}" font-size="19" fill="#fff">${esc(text)}</text>
</svg>`;
}

/** The channel logo for guides: 512×512. */
export function logoSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${DEFS}
<rect width="512" height="512" rx="96" fill="url(#top)"/>
<g transform="translate(256,250) scale(9)">${sleigh(0.3, false, false, false, 1).replace('<g transform="scale(1,1)">', '<g transform="translate(5,0)">')}</g>
<text x="256" y="440" font-size="96" font-weight="bold" fill="#fff" text-anchor="middle">SANTA<tspan fill="#ffd878" dx="24">TV</tspan></text>
</svg>`;
}
