// The family drawing board: a full-screen finger-paint pad on the family wall. Anyone can draw a picture or leave a
// note, pick who drew it, and hang it on the wall. Strokes are kept as points (so Undo is exact) and drawn onto a white
// page; the saved picture is a JPEG no wider than 1280px so it stays small.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.ts';
import { useT } from '../i18n.tsx';
import { RaccoonAvatar } from './Raccoon.tsx';

export interface Doodle { id: string; url: string; by: { id: string; name: string; color: string } | null; createdAt: string }
interface Kid { id: string; name: string; avatar: string; color: string }
interface Stroke { color: string; size: number; points: [number, number][] }

const COLORS = ['#1f2328', '#e5484d', '#f76b15', '#ffc53d', '#46a758', '#0090ff', '#8e4ec6', '#d6409f', '#8d6e63'];
const SIZES = [4, 10, 22];
const PAPER = '#ffffff';
const MAX_W = 1280;

/** Draws strokes (in page units, 0..1 of the width) onto a canvas context of the given pixel width. */
function paint(ctx: CanvasRenderingContext2D, strokes: Stroke[], w: number, h: number) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strokes) {
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    // Sizes are relative to a 1000-unit-wide page, so a saved picture looks like the screen.
    ctx.lineWidth = (s.size * w) / 1000;
    const pts = s.points.map(([x, y]) => [x * w, y * w] as const);
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0][0], pts[0][1], ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    // Smooth through midpoints so fast finger strokes don't look jagged.
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
    ctx.stroke();
  }
}

export function DrawingBoard({ homeId, kids, onClose, onSaved }: { homeId: string; kids: Kid[]; onClose: () => void; onSaved: (d: Doodle) => void }) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const live = useRef<Stroke | null>(null);
  const [color, setColor] = useState(COLORS[1]);
  const [size, setSize] = useState(SIZES[1]);
  const [eraser, setEraser] = useState(false);
  const [artist, setArtist] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dims, setDims] = useState({ w: 0, h: 0 });

  // Fit the canvas to its box, sharp on high-density screens.
  useEffect(() => {
    const fit = () => {
      const r = box.current?.getBoundingClientRect();
      if (r) setDims({ w: Math.floor(r.width), h: Math.floor(r.height) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  const redraw = useCallback(() => {
    const c = canvas.current;
    if (!c || !dims.w) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = dims.w * dpr;
    c.height = dims.h * dpr;
    const ctx = c.getContext('2d')!;
    paint(ctx, live.current ? [...strokes, live.current] : strokes, c.width, c.height);
  }, [strokes, dims]);
  useEffect(redraw, [redraw]);

  const at = (e: React.PointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.width];
  };
  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    canvas.current?.setPointerCapture(e.pointerId);
    live.current = { color: eraser ? PAPER : color, size: eraser ? size * 2.5 : size, points: [at(e)] };
    redraw();
  };
  const move = (e: React.PointerEvent) => {
    if (!live.current) return;
    live.current.points.push(at(e));
    // Only the new bit needs drawing while the finger moves.
    const c = canvas.current!;
    const ctx = c.getContext('2d')!;
    const p = live.current.points;
    const w = c.width;
    ctx.strokeStyle = live.current.color;
    ctx.lineWidth = (live.current.size * w) / 1000;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p[p.length - 2][0] * w, p[p.length - 2][1] * w);
    ctx.lineTo(p[p.length - 1][0] * w, p[p.length - 1][1] * w);
    ctx.stroke();
  };
  const up = () => {
    if (!live.current) return;
    const s = live.current;
    live.current = null;
    setStrokes((x) => [...x, s]);
  };

  const save = async () => {
    if (!strokes.length || !dims.w) return;
    setBusy(true);
    setError(null);
    try {
      const w = Math.min(MAX_W, dims.w * (window.devicePixelRatio || 1));
      const h = Math.round((w * dims.h) / dims.w);
      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      paint(out.getContext('2d')!, strokes, w, h);
      const d = await api<Doodle>(`/api/homes/${homeId}/doodles`, { body: { image: out.toDataURL('image/jpeg', 0.85), kidId: artist ?? undefined } });
      onSaved(d);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="draw" role="dialog" aria-modal="true" aria-label={t('🎨 Drawing board')}>
      <div className="draw-bar">
        <strong className="draw-title">{t('🎨 Drawing board')}</strong>
        <div className="draw-colors" role="group" aria-label={t('Colors')}>
          {COLORS.map((c) => (
            <button key={c} type="button" className={`draw-color${!eraser && color === c ? ' on' : ''}`} style={{ background: c }}
              aria-label={c} aria-pressed={!eraser && color === c} onClick={() => { setColor(c); setEraser(false); }} />
          ))}
        </div>
        <div className="draw-sizes" role="group" aria-label={t('Brush size')}>
          {SIZES.map((s) => (
            <button key={s} type="button" className={`draw-size${size === s ? ' on' : ''}`} aria-pressed={size === s} onClick={() => setSize(s)}
              aria-label={`${s}`}><span style={{ width: s + 4, height: s + 4 }} /></button>
          ))}
        </div>
        <button type="button" className={`btn ghost${eraser ? ' on' : ''}`} aria-pressed={eraser} onClick={() => setEraser((x) => !x)}>{t('🧽 Eraser')}</button>
        <button type="button" className="btn ghost" disabled={!strokes.length} onClick={() => setStrokes((x) => x.slice(0, -1))}>{t('↩️ Undo')}</button>
        <button type="button" className="btn ghost" disabled={!strokes.length} onClick={() => setStrokes([])}>{t('🗑️ Start over')}</button>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn ghost" onClick={onClose}>{t('Close')}</button>
      </div>
      <div className="draw-page" ref={box}>
        <canvas ref={canvas} className="draw-canvas" style={{ width: dims.w, height: dims.h }}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} />
        {!strokes.length && <div className="draw-hint" aria-hidden>{t('Draw with your finger ✏️')}</div>}
      </div>
      <div className="draw-bar">
        <span className="small">{t('Who drew it?')}</span>
        <div className="draw-artists">
          {kids.map((k) => (
            <button key={k.id} type="button" className={`draw-artist${artist === k.id ? ' on' : ''}`} style={{ ['--kid' as string]: k.color }}
              aria-pressed={artist === k.id} onClick={() => setArtist((a) => (a === k.id ? null : k.id))}>
              <RaccoonAvatar variant={k.avatar} size={34} /> {k.name}
            </button>
          ))}
          <button type="button" className={`draw-artist${artist === null ? ' on' : ''}`} aria-pressed={artist === null} onClick={() => setArtist(null)}>
            {t('👪 The family')}
          </button>
        </div>
        <span style={{ flex: 1 }} />
        {error && <span className="small" style={{ color: 'var(--danger)' }}>{error}</span>}
        <button type="button" className="btn big" disabled={busy || !strokes.length} onClick={() => void save()}>{busy ? t('Saving…') : t('📌 Hang it on the wall')}</button>
      </div>
    </div>
  );
}

/** The newest drawings on the wall, one at a time. Tap to open the board. */
export function WallDoodles({ doodles, onDraw }: { doodles: Doodle[]; onDraw: () => void }) {
  const t = useT();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (doodles.length < 2) return;
    const id = window.setInterval(() => setI((x) => x + 1), 15e3);
    return () => window.clearInterval(id);
  }, [doodles.length]);
  const d = doodles.length ? doodles[i % doodles.length] : null;
  return (
    <button type="button" className="wall-day wall-doodles" onClick={onDraw}>
      <div className="wall-day-title">{t('🎨 Drawing board')}</div>
      {d ? (
        <figure className="wall-shot">
          <img key={d.id} src={d.url} alt={d.by ? t('A drawing by {name}', { name: d.by.name }) : t('A family drawing')} />
          <figcaption className="wall-sub">{d.by ? t('by {name}', { name: d.by.name }) : t('by the family')} · {t('tap to draw')}</figcaption>
        </figure>
      ) : (
        <div className="wall-line">{t('Leave a picture or a note for the family. Tap to draw!')}</div>
      )}
    </button>
  );
}
