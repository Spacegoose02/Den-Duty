// The home map: a drawing of the house with each room tied to Home Assistant. Rooms with lights on glow, rooms where a
// motion sensor sees someone get footprints walking across them, and a tap switches a room's lights. The drawing is
// made here from the room shapes (no picture needed), in one of three looks: an inked plan on old paper, a neon arcade
// screen, or a green fallout-shelter terminal.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../api.ts';

export type MapStyle = 'inked' | 'arcade' | 'bunker';
export interface HouseThing { kind: string; x: number; y: number }
export interface HouseRoom { id: string; name: string; kind: string; points: [number, number][]; things: HouseThing[]; lights: string[]; motion: string[] }
export interface HouseFloor { id: string; name: string; image: string | null; aspect: number; height: number; rooms: HouseRoom[] }
export interface HouseMapSettings { style: MapStyle; wall: boolean; kidsLights: boolean; showPhoto: boolean }
export interface HouseMapData {
  settings: HouseMapSettings;
  hass: { url: string | null; linked: boolean; tokenHint: string | null } | null;
  canSwitch: boolean;
  floors: HouseFloor[];
}
export interface RoomLive { lightsOn: number; lights: number; motion: 'now' | 'recent' | null }
export interface HouseLive { linked: boolean; ok: boolean; rooms: Record<string, RoomLive> }

export const MAP_STYLES: { id: MapStyle; label: string; about: string }[] = [
  { id: 'inked', label: '🖋️ Inked', about: 'An ink drawing on old paper' },
  { id: 'arcade', label: '🕹️ Arcade', about: 'Neon on black, like an arcade cabinet' },
  { id: 'bunker', label: '☢️ Fallout shelter', about: 'A green glowing terminal from the atomic age' },
];

export const ROOM_KINDS: { id: string; label: string }[] = [
  { id: 'living', label: 'Living room' }, { id: 'kitchen', label: 'Kitchen' }, { id: 'dining', label: 'Dining' },
  { id: 'bedroom', label: 'Bedroom' }, { id: 'bathroom', label: 'Bathroom' }, { id: 'office', label: 'Office' },
  { id: 'playroom', label: 'Playroom' }, { id: 'laundry', label: 'Laundry' }, { id: 'hall', label: 'Hall' },
  { id: 'stairs', label: 'Stairs' }, { id: 'closet', label: 'Closet' }, { id: 'garage', label: 'Garage' },
  { id: 'basement', label: 'Basement' }, { id: 'porch', label: 'Porch' }, { id: 'room', label: 'Other' },
];

export const THINGS: { id: string; label: string }[] = [
  { id: 'bed', label: 'Bed' }, { id: 'sofa', label: 'Sofa' }, { id: 'table', label: 'Table' }, { id: 'desk', label: 'Desk' },
  { id: 'tv', label: 'TV' }, { id: 'tub', label: 'Tub' }, { id: 'shower', label: 'Shower' }, { id: 'toilet', label: 'Toilet' },
  { id: 'sink', label: 'Sink' }, { id: 'stove', label: 'Stove' }, { id: 'fridge', label: 'Fridge' }, { id: 'washer', label: 'Washer' },
  { id: 'stairs', label: 'Stairs' }, { id: 'car', label: 'Car' }, { id: 'plant', label: 'Plant' }, { id: 'door', label: 'Door' },
];

interface Look {
  bg: string; wall: string; line: string; label: string; thing: string; glow: string; foot: string;
  font: string; upper: boolean; filter: 'wobble' | 'neon' | 'phosphor'; litFill: string;
}

const LOOKS: Record<MapStyle, Look> = {
  inked: {
    bg: '#f3e5c4', wall: '#3b2a17', line: '#4a3721', label: '#3b2a17', thing: '#6b5235', glow: '#ffc94d', foot: '#4a3018',
    font: "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif", upper: false, filter: 'wobble', litFill: '#ffd770',
  },
  arcade: {
    bg: '#07041a', wall: '#2be8ff', line: '#2be8ff', label: '#ff4df0', thing: '#7a6cff', glow: '#ffe14d', foot: '#39ff14',
    font: "'Courier New', ui-monospace, monospace", upper: true, filter: 'neon', litFill: '#ffe14d',
  },
  bunker: {
    bg: '#041004', wall: '#46ff86', line: '#3ad874', label: '#7dffaa', thing: '#2a9c55', glow: '#ffb000', foot: '#d9ffe3',
    font: "'Courier New', ui-monospace, monospace", upper: true, filter: 'phosphor', litFill: '#ffb000',
  },
};

// ---------- geometry ----------

export function centroid(pts: [number, number][]): [number, number] {
  // Area-weighted, so L-shaped rooms put their label inside; falls back to the corner average.
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    const f = x0 * y1 - x1 * y0;
    a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f;
  }
  if (Math.abs(a) < 1e-6) return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  return [cx / (3 * a), cy / (3 * a)];
}

export function bbox(pts: [number, number][]) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

const poly = (pts: [number, number][]) => pts.map((p) => p.join(',')).join(' ');

// ---------- furniture and fixtures, drawn as small line pictures around (0,0) ----------

function ThingGlyph({ kind }: { kind: string }) {
  switch (kind) {
    case 'bed': return <g><rect x={-18} y={-24} width={36} height={48} rx={3} /><rect x={-14} y={-21} width={12} height={8} rx={2} /><rect x={2} y={-21} width={12} height={8} rx={2} /><path d="M-18 -8 H18" /></g>;
    case 'sofa': return <g><path d="M-26 -10 V12 H26 V-10" /><rect x={-20} y={-12} width={40} height={10} rx={3} /><path d="M-20 -2 V12 M20 -2 V12" /></g>;
    case 'table': return <g><circle r={13} /><circle cx={0} cy={-21} r={4} /><circle cx={0} cy={21} r={4} /><circle cx={-21} cy={0} r={4} /><circle cx={21} cy={0} r={4} /></g>;
    case 'desk': return <g><rect x={-20} y={-10} width={40} height={14} /><circle cx={0} cy={14} r={6} /></g>;
    case 'tv': return <g><rect x={-20} y={-3} width={40} height={6} rx={1} /><path d="M-8 8 H8" /></g>;
    case 'tub': return <g><rect x={-14} y={-26} width={28} height={52} rx={3} /><rect x={-9} y={-20} width={18} height={40} rx={8} /><circle cx={0} cy={-15} r={1.6} /></g>;
    case 'shower': return <g><rect x={-15} y={-15} width={30} height={30} /><path d="M-15 -15 L15 15 M15 -15 L-15 15" /><circle r={3} /></g>;
    case 'toilet': return <g><rect x={-9} y={-14} width={18} height={7} rx={2} /><ellipse cx={0} cy={4} rx={8} ry={11} /></g>;
    case 'sink': return <g><rect x={-13} y={-9} width={26} height={18} rx={2} /><ellipse cx={0} cy={1} rx={8} ry={5} /></g>;
    case 'stove': return <g><rect x={-15} y={-15} width={30} height={30} /><circle cx={-7} cy={-7} r={4} /><circle cx={7} cy={-7} r={4} /><circle cx={-7} cy={7} r={4} /><circle cx={7} cy={7} r={4} /></g>;
    case 'fridge': return <g><rect x={-13} y={-16} width={26} height={32} /><path d="M-13 -4 H13 M8 -12 V-7 M8 0 V6" /></g>;
    case 'washer': return <g><rect x={-14} y={-14} width={28} height={28} rx={2} /><circle r={8} /></g>;
    case 'stairs': return <g><rect x={-16} y={-32} width={32} height={64} /><path d="M-16 -24 H16 M-16 -16 H16 M-16 -8 H16 M-16 0 H16 M-16 8 H16 M-16 16 H16 M-16 24 H16 M0 -28 V28" /><path d="M-4 -22 L0 -28 L4 -22" /></g>;
    case 'car': return <g><rect x={-18} y={-34} width={36} height={68} rx={10} /><path d="M-14 -14 Q0 -20 14 -14 M-14 18 Q0 24 14 18" /></g>;
    case 'plant': return <g><circle r={6} /><path d="M0 -6 Q-10 -18 -14 -8 M0 -6 Q10 -18 14 -8 M-6 0 Q-18 4 -12 12 M6 0 Q18 4 12 12" /></g>;
    case 'door': return <g><path d="M-14 14 V-14" /><path d="M-14 -14 A28 28 0 0 1 14 14" strokeDasharray="3 3" /></g>;
    default: return <circle r={6} />;
  }
}

// ---------- stairs: treads across the whole room and an arrow up the middle ----------

function Treads({ room }: { room: HouseRoom }) {
  const b = bbox(room.points);
  const along = b.h >= b.w; // treads run across the short side
  const len = along ? b.h : b.w;
  const n = Math.max(4, Math.floor(len / 18));
  const step = len / n;
  const lines = Array.from({ length: n - 1 }, (_, i) => {
    const t = (i + 1) * step;
    return along ? `M${b.x} ${b.y + t} H${b.x + b.w}` : `M${b.x + t} ${b.y} V${b.y + b.h}`;
  });
  const [cx, cy] = [b.x + b.w / 2, b.y + b.h / 2];
  const arrow = along
    ? `M${cx} ${b.y + b.h - 10} V${b.y + 14} M${cx - 9} ${b.y + 26} L${cx} ${b.y + 14} L${cx + 9} ${b.y + 26}`
    : `M${b.x + 10} ${cy} H${b.x + b.w - 14} M${b.x + b.w - 26} ${cy - 9} L${b.x + b.w - 14} ${cy} L${b.x + b.w - 26} ${cy + 9}`;
  return (
    <g clipPath={`url(#hm-clip-${room.id})`} strokeWidth={1.6} opacity={0.8}>
      <path d={lines.join(' ')} />
      <path d={arrow} strokeWidth={2.2} />
    </g>
  );
}

// ---------- footprints ----------

/** A left or right foot pointing up, about 26 units long. Arcade feet are chunky pixels. */
function Foot({ right, pixel }: { right: boolean; pixel: boolean }) {
  const s = right ? 1 : -1;
  if (pixel) {
    return <g transform={`scale(${s},1)`}><rect x={-5} y={-4} width={10} height={14} /><rect x={-5} y={-13} width={4} height={4} /><rect x={1} y={-13} width={4} height={4} /></g>;
  }
  return (
    <g transform={`scale(${s},1)`}>
      <path d="M-1 -6 C-7 -6 -8 3 -6 9 C-4 14 3 14 5 9 C7 3 6 -6 -1 -6 Z" />
      <circle cx={-5} cy={-10} r={2.1} /><circle cx={-1.2} cy={-12} r={2.3} /><circle cx={2.6} cy={-11} r={2} /><circle cx={5} cy={-8.5} r={1.7} />
    </g>
  );
}

/** A trail of steps across a room, along its longer side, left-right-left. */
function Footprints({ room, look, recent, pixel }: { room: HouseRoom; look: Look; recent: boolean; pixel: boolean }) {
  const b = bbox(room.points);
  // Across the room below its name, unless it's a tall, narrow room (a hall or stairs).
  const across = b.h <= b.w * 2;
  const len = (across ? b.w : b.h) * 0.75;
  const steps = Math.max(3, Math.min(9, Math.round(len / 34)));
  const size = Math.max(0.6, Math.min(pixel ? 1.6 : 1.3, Math.min(b.w, b.h) / (pixel ? 85 : 100)));
  const [mx, my] = centroid(room.points);
  // Walk beside the room's name, not over it.
  const cx = across ? mx : mx - b.w * 0.27;
  const cy = across ? my + b.h * 0.26 : my;
  return (
    <g className={`hm-feet${recent ? ' hm-recent' : ''}`} fill={look.foot} clipPath={`url(#hm-clip-${room.id})`}>
      {Array.from({ length: steps }, (_, i) => {
        const along = -len / 2 + (len * i) / Math.max(1, steps - 1);
        const side = i % 2 ? 7 : -7;
        const x = across ? cx + along : cx + side * size;
        const y = across ? cy + side * size : cy + along;
        return (
          <g key={i} transform={`translate(${x},${y}) rotate(${across ? 90 : 180}) scale(${size})`}>
            <g className="hm-step" style={{ animationDelay: `${i * 0.32}s`, animationDuration: `${Math.max(2.4, steps * 0.32 + 1)}s` }}>
              <Foot right={i % 2 === 1} pixel={pixel} />
            </g>
          </g>
        );
      })}
    </g>
  );
}

// ---------- the drawing ----------

export function HouseDrawing({ floor, style, live, showPhoto, onRoom, selected, dimPhoto, children, title, rooms }: {
  floor: HouseFloor; style: MapStyle; live?: HouseLive | null; showPhoto?: boolean;
  onRoom?: (room: HouseRoom) => void; selected?: string | null; dimPhoto?: boolean; children?: ReactNode; title?: string;
  /** The editor passes its unsaved rooms. */
  rooms?: HouseRoom[];
}) {
  const look = LOOKS[style];
  const H = floor.height;
  const list = rooms ?? floor.rooms;
  const id = `hm-${floor.id}`;
  const lit = list.filter((r) => (live?.rooms[r.id]?.lightsOn ?? 0) > 0);
  const moving = list.filter((r) => live?.rooms[r.id]?.motion);
  const stroke = style === 'inked' ? `url(#${id}-ink)` : `url(#${id}-glow)`;
  const label = (s: string) => (look.upper ? s.toUpperCase() : s);
  const hud = style !== 'inked';
  const pad = 24;
  return (
    <svg className={`hm hm-${style}`} viewBox={`${-pad} ${-pad - (hud ? 46 : 0)} ${1000 + pad * 2} ${H + pad * 2 + (hud ? 46 : 0)}`}
      role="img" aria-label={title ?? `Map of ${floor.name}`} style={{ background: look.bg }}>
      <defs>
        {/* Ink: a little turbulence so lines wobble like a pen; neon and phosphor: a soft glow. */}
        <filter id={`${id}-ink`} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" />
          <feDisplacementMap in="SourceGraphic" scale="3.2" />
        </filter>
        <filter id={`${id}-glow`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={style === 'arcade' ? 3.2 : 2.4} result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <filter id={`${id}-inv`}>
          <feColorMatrix type="matrix" values="-0.33 -0.33 -0.33 0 1  -0.33 -0.33 -0.33 0 1  -0.33 -0.33 -0.33 0 1  0 0 0 1 0" />
        </filter>
        <filter id={`${id}-text`} x="-10%" y="-30%" width="120%" height="160%">
          <feGaussianBlur stdDeviation="1.3" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <filter id={`${id}-paper`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="3" />
          <feColorMatrix values="0 0 0 0 0.45  0 0 0 0 0.33  0 0 0 0 0.18  0 0 0 0.10 0" />
        </filter>
        <radialGradient id={`${id}-lit`}>
          <stop offset="0%" stopColor={look.glow} stopOpacity={style === 'inked' ? 0.85 : 0.6} />
          <stop offset="55%" stopColor={look.glow} stopOpacity={style === 'inked' ? 0.4 : 0.25} />
          <stop offset="100%" stopColor={look.glow} stopOpacity={0.06} />
        </radialGradient>
        <pattern id={`${id}-grid`} width="50" height="50" patternUnits="userSpaceOnUse">
          <path d="M50 0 H0 V50" fill="none" stroke={style === 'arcade' ? '#ff4df0' : '#46ff86'} strokeOpacity={style === 'arcade' ? 0.13 : 0.08} strokeWidth="1" />
        </pattern>
        <pattern id={`${id}-scan`} width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="3" fill="#000" fillOpacity="0.28" />
        </pattern>
        <pattern id={`${id}-hatch`} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0 V10" stroke={look.line} strokeOpacity="0.18" strokeWidth="2" />
        </pattern>
        {list.map((r) => <clipPath key={r.id} id={`hm-clip-${r.id}`}><polygon points={poly(r.points)} /></clipPath>)}
      </defs>

      {/* The ground: paper, a neon grid, or a terminal grid. */}
      <rect x={-pad} y={-pad - (hud ? 46 : 0)} width={1000 + pad * 2} height={H + pad * 2 + (hud ? 46 : 0)} fill={look.bg} />
      {style === 'inked' && <rect x={-pad} y={-pad} width={1000 + pad * 2} height={H + pad * 2} filter={`url(#${id}-paper)`} />}
      {style !== 'inked' && <rect x={-pad} y={-pad} width={1000 + pad * 2} height={H + pad * 2} fill={`url(#${id}-grid)`} />}
      {floor.image && showPhoto && (
        <image href={floor.image} x={0} y={0} width={1000} height={H} preserveAspectRatio="none" opacity={dimPhoto ? 0.45 : style === 'inked' ? 0.25 : 0.18}
          filter={style === 'inked' ? undefined : `url(#${id}-inv)`} style={{ mixBlendMode: style === 'inked' ? 'multiply' : 'screen' }} />
      )}

      {/* Lights: a warm glow inside each lit room. */}
      {lit.map((r) => {
        const b = bbox(r.points);
        const [cx, cy] = centroid(r.points);
        const on = live!.rooms[r.id];
        return (
          <g key={r.id} clipPath={`url(#hm-clip-${r.id})`} className="hm-lit">
            {style !== 'inked' && <polygon points={poly(r.points)} fill={look.litFill} fillOpacity={0.12 + 0.12 * (on.lightsOn / Math.max(1, on.lights))} />}
            <ellipse cx={cx} cy={cy} rx={b.w * 0.75} ry={b.h * 0.75} fill={`url(#${id}-lit)`} />
          </g>
        );
      })}

      {/* Rooms: walls, a light hatch on closets and stairs, the furniture, and the name. */}
      <g fill="none" stroke={look.line} strokeLinejoin="round" strokeLinecap="round" filter={stroke}>
        {list.map((r) => (
          <g key={r.id}>
            {r.kind === 'closet' && <polygon points={poly(r.points)} fill={`url(#${id}-hatch)`} stroke="none" />}
            {r.kind === 'stairs' && <Treads room={r} />}
            <polygon points={poly(r.points)} strokeWidth={style === 'inked' ? 5 : 3} stroke={look.wall} />
            {style === 'inked' && <polygon points={poly(r.points)} strokeWidth={1.2} stroke={look.wall} transform="translate(2.5,2)" opacity={0.5} />}
            <g stroke={look.thing} strokeWidth={style === 'inked' ? 2 : 1.8}>
              {r.things.map((t, i) => <g key={i} transform={`translate(${t.x},${t.y})`}><ThingGlyph kind={t.kind} /></g>)}
            </g>
          </g>
        ))}
      </g>

      {/* Footprints, walking while someone is in the room and fading for a bit after. */}
      {moving.map((r) => <Footprints key={r.id} room={r} look={look} recent={live!.rooms[r.id].motion === 'recent'} pixel={style === 'arcade'} />)}

      {/* Names, kept off the wobble filter so they stay crisp. */}
      {list.map((r) => {
        const [cx, cy] = centroid(r.points);
        const b = bbox(r.points);
        const text = label(r.name);
        const size = Math.max(9, Math.min(r.kind === 'stairs' ? 17 : 32, (b.w * 0.85) / Math.max(4, text.length * (look.upper ? 0.68 : 0.55)), b.h * 0.3));
        const on = live?.rooms[r.id];
        return (
          <g key={r.id} className="hm-label" fontFamily={look.font} textAnchor="middle" fill={look.label}
            filter={style === 'inked' ? undefined : `url(#${id}-text)`}>
            <text x={cx} y={cy} fontSize={size} fontWeight={style === 'inked' ? 600 : 700} fontStyle={style === 'inked' ? 'italic' : undefined}
              letterSpacing={look.upper ? 1.5 : 0}>{text}</text>
            {on && on.lights > 0 && (
              <text x={cx} y={cy + size * 0.95} fontSize={Math.max(11, size * 0.5)} fill={on.lightsOn ? (style === 'inked' ? '#9a5b12' : look.glow) : look.thing} letterSpacing={look.upper ? 1 : 0}>
                {style === 'inked' ? (on.lightsOn ? '☀ lights on' : 'lights off') : on.lightsOn ? `■ ON ${on.lightsOn}/${on.lights}` : '□ OFF'}
              </text>
            )}
          </g>
        );
      })}

      {/* The arcade and shelter screens get a status line along the top. */}
      {hud && (
        <g fontFamily={look.font} fontWeight={700} fontSize={22} letterSpacing={2} filter={`url(#${id}-text)`}>
          <text x={0} y={-pad - 10} fill={look.label}>
            {style === 'arcade' ? `1UP  ${floor.name.toUpperCase()}` : `☢ SHELTER STATUS · ${floor.name.toUpperCase()}`}
          </text>
          <text x={1000} y={-pad - 10} textAnchor="end" fill={look.wall}>
            {style === 'arcade'
              ? `LIGHTS ${String(lit.length).padStart(2, '0')}  MOTION ${String(moving.filter((r) => live?.rooms[r.id]?.motion === 'now').length).padStart(2, '0')}`
              : `POWER ${lit.length ? 'ON' : 'LOW'} · LIFE SIGNS ${moving.filter((r) => live?.rooms[r.id]?.motion === 'now').length}`}
          </text>
        </g>
      )}
      {live && live.linked && !live.ok && (
        <text x={1000} y={H + pad - 6} textAnchor="end" fontSize={16} fontFamily={look.font} fill={look.label} opacity={0.75}>
          {style === 'inked' ? "Can't reach the house right now" : 'NO SIGNAL FROM HOUSE'}
        </text>
      )}

      {/* Tap targets on top of everything. */}
      {onRoom && list.map((r) => (
        <polygon key={r.id} points={poly(r.points)} className={`hm-hit${selected === r.id ? ' on' : ''}`} fill="transparent"
          stroke={selected === r.id ? look.label : 'none'} strokeWidth={selected === r.id ? 6 : 0} strokeDasharray="14 8"
          onClick={() => onRoom(r)} role="button" aria-label={r.name} tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onRoom(r); } }} />
      ))}
      {children}

      {/* CRT scanlines last, so they sit over everything. */}
      {style !== 'inked' && <rect x={-pad} y={-pad - 46} width={1000 + pad * 2} height={H + pad * 2 + 46} fill={`url(#${id}-scan)`} pointerEvents="none" />}
    </svg>
  );
}

// ---------- loading and polling ----------

export const LIVE_MS = 4000;

/** The map for a home, and live lights / footprints refreshed every few seconds while it's on screen. */
export function useHouseMap(homeId: string | null) {
  const [data, setData] = useState<HouseMapData | null>(null);
  const [live, setLive] = useState<HouseLive | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useMemo(() => async () => {
    if (!homeId) return;
    try { setData(await api<HouseMapData>(`/api/homes/${homeId}/house`)); setError(null); } catch (e) { setError((e as Error).message); }
  }, [homeId]);
  const poll = useMemo(() => async () => {
    if (!homeId || document.hidden) return;
    try { setLive(await api<HouseLive>(`/api/homes/${homeId}/house/live`)); } catch { /* keep the last picture */ }
  }, [homeId]);
  useEffect(() => { void load(); void poll(); }, [load, poll]);
  useEffect(() => {
    const t = window.setInterval(() => void poll(), LIVE_MS);
    return () => window.clearInterval(t);
  }, [poll]);
  /** Flips a room's lights, showing the change straight away. */
  const toggle = async (room: HouseRoom) => {
    if (!homeId) return;
    const cur = live?.rooms[room.id];
    const res = await api<{ on: boolean }>(`/api/homes/${homeId}/house/rooms/${room.id}/lights`, { method: 'POST', body: {} });
    if (cur) setLive((l) => (l ? { ...l, rooms: { ...l.rooms, [room.id]: { ...cur, lightsOn: res.on ? cur.lights : 0 } } } : l));
    window.setTimeout(() => void poll(), 900);
    return res.on;
  };
  return { data, live, error, reload: load, poll, toggle, setData };
}

// ---------- on the family wall ----------

/** The full-screen map on the wall: every floor, big, with lights to tap when kids may switch them. */
export function HouseMapScreen({ homeId, onClose, t }: { homeId: string; onClose: () => void; t: (k: string, v?: Record<string, string | number>) => string }) {
  const { data, live, toggle } = useHouseMap(homeId);
  const [floorId, setFloorId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const floor = data?.floors.find((f) => f.id === floorId) ?? data?.floors[0] ?? null;
  useEffect(() => {
    if (!note) return;
    const id = window.setTimeout(() => setNote(null), 2500);
    return () => window.clearTimeout(id);
  }, [note]);
  const tap = async (r: HouseRoom) => {
    if (!data?.canSwitch || !r.lights.length) return;
    try { const on = await toggle(r); setNote(on ? t('💡 {room}: lights on', { room: r.name }) : t('🌙 {room}: lights off', { room: r.name })); } catch (e) { setNote((e as Error).message); }
  };
  return (
    <div className={`draw hm-screen hm-screen-${data?.settings.style ?? 'inked'}`} role="dialog" aria-modal="true" aria-label={t('🏠 Our house')}>
      <div className="draw-bar">
        <strong className="draw-title">{t('🏠 Our house')}</strong>
        {(data?.floors.length ?? 0) > 1 && data!.floors.map((f) => (
          <button key={f.id} type="button" className={`btn ghost${f.id === floor?.id ? ' on' : ''}`} onClick={() => setFloorId(f.id)}>{f.name}</button>
        ))}
        <span style={{ flex: 1 }} />
        {data?.canSwitch && <span className="small muted">{t('Tap a room to switch its lights')}</span>}
        <button type="button" className="btn" onClick={onClose}>{t('Done')}</button>
      </div>
      <div className="hm-screen-map">
        {floor && data && <HouseDrawing floor={floor} style={data.settings.style} live={live} showPhoto={data.settings.showPhoto} onRoom={data.canSwitch ? (r) => void tap(r) : undefined} />}
      </div>
      {note && <div className="hm-note" role="status">{note}</div>}
    </div>
  );
}

/** A small live map tile for the wall's bottom strip. */
export function WallHouse({ homeId, onOpen, t }: { homeId: string; onOpen: () => void; t: (k: string, v?: Record<string, string | number>) => string }) {
  const { data, live } = useHouseMap(homeId);
  const floor = data?.floors.find((f) => f.rooms.length) ?? data?.floors[0];
  if (!data || !floor) return null;
  const rooms = data.floors.flatMap((f) => f.rooms);
  const lit = rooms.filter((r) => (live?.rooms[r.id]?.lightsOn ?? 0) > 0).length;
  const moving = rooms.filter((r) => live?.rooms[r.id]?.motion === 'now').length;
  return (
    <button type="button" className="wall-day wall-house" onClick={onOpen}>
      <div className="wall-day-title">{t('🏠 Our house')} <span className="wall-sub">{t('{lit} lit · {moving} busy', { lit, moving })}</span></div>
      <HouseDrawing floor={floor} style={data.settings.style} live={live} showPhoto={data.settings.showPhoto} />
    </button>
  );
}
