import { askConfirm, askText } from '../components/Dialogs.tsx';
// The home map page (parents): the house drawn floor by floor with live lights and footprints from Home Assistant,
// a tap to switch a room's lights, and an editor to draw the rooms over a floor-plan picture.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.ts';
import { useApp } from '../state.tsx';
import { pickPhoto } from '../components/Photo.tsx';
import {
  HouseDrawing, MAP_STYLES, ROOM_KINDS, THINGS, bbox, centroid, useHouseMap,
  type HouseFloor, type HouseRoom, type MapStyle,
} from '../components/HouseMap.tsx';

interface Entity { id: string; name: string; state: string; deviceClass: string | null }
interface Entities { linked: boolean; lights: Entity[]; sensors: Entity[] }

const SNAP = 5;
const snap = (n: number) => Math.round(n / SNAP) * SNAP;

/** A ready-made one-floor plan (living, kitchen, dining, hall, three bedrooms and a bath) to drag into shape. */
export function starterRooms(height: number): HouseRoom[] {
  const k = height / 700;
  const r = (name: string, kind: string, x0: number, y0: number, x1: number, y1: number, things: [string, number, number][] = []): HouseRoom => ({
    id: `new-${Math.random().toString(36).slice(2)}`, name, kind, lights: [], motion: [],
    points: [[x0, Math.round(y0 * k)], [x1, Math.round(y0 * k)], [x1, Math.round(y1 * k)], [x0, Math.round(y1 * k)]],
    things: things.map(([t, x, y]) => ({ kind: t, x, y: Math.round(y * k) })),
  });
  return [
    r('Living room', 'living', 0, 0, 420, 420, [['sofa', 200, 330], ['tv', 200, 40], ['plant', 380, 380]]),
    r('Kitchen', 'kitchen', 420, 0, 720, 300, [['stove', 470, 40], ['fridge', 680, 40], ['sink', 570, 30]]),
    r('Dining', 'dining', 720, 0, 1000, 300, [['table', 860, 150]]),
    r('Hall', 'hall', 420, 300, 1000, 420, [['door', 960, 360]]),
    r('Bedroom 1', 'bedroom', 0, 420, 340, 700, [['bed', 170, 560]]),
    r('Bathroom', 'bathroom', 340, 420, 520, 700, [['tub', 380, 560], ['toilet', 480, 660], ['sink', 480, 460]]),
    r('Bedroom 2', 'bedroom', 520, 420, 760, 700, [['bed', 640, 560]]),
    r('Bedroom 3', 'bedroom', 760, 420, 1000, 700, [['bed', 880, 560], ['desk', 950, 470]]),
  ];
}

/** The natural shape (height / width) of a picture. */
function aspectOf(url: string): Promise<number> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth ? img.naturalHeight / img.naturalWidth : 0.7);
    img.onerror = () => resolve(0.7);
    img.src = url;
  });
}

type Drag = { kind: 'corner'; room: string; i: number } | { kind: 'room'; room: string; from: [number, number]; orig: HouseRoom } | { kind: 'thing'; room: string; i: number };

function FloorEditor({ floor, style, entities, onDone, onFloor }: {
  floor: HouseFloor; style: MapStyle; entities: Entities | null; onDone: (saved: boolean) => void; onFloor: (f: HouseFloor) => void;
}) {
  const { base, toast } = useApp();
  const [rooms, setRooms] = useState<HouseRoom[]>(floor.rooms);
  const [sel, setSel] = useState<string | null>(floor.rooms[0]?.id ?? null);
  const [corner, setCorner] = useState<number | null>(null);
  const [thing, setThing] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const drag = useRef<Drag | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const room = rooms.find((r) => r.id === sel) ?? null;
  const H = floor.height;

  useEffect(() => { setRooms(floor.rooms); setDirty(false); }, [floor.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (id: string, f: (r: HouseRoom) => HouseRoom) => { setRooms((rs) => rs.map((r) => (r.id === id ? f(r) : r))); setDirty(true); };
  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const svg = wrap.current?.querySelector('svg');
    const m = svg?.getScreenCTM();
    if (!svg || !m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [Math.min(1000, Math.max(0, p.x)), Math.min(H, Math.max(0, p.y))];
  };
  const down = (e: RPointerEvent, d: Drag) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = d;
    setSel(d.room);
    if (d.kind === 'corner') { setCorner(d.i); setThing(null); }
    if (d.kind === 'thing') { setThing(d.i); setCorner(null); }
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = at(e);
    if (d.kind === 'corner') change(d.room, (r) => ({ ...r, points: r.points.map((p, i) => (i === d.i ? [snap(x), snap(y)] : p)) }));
    if (d.kind === 'thing') change(d.room, (r) => ({ ...r, things: r.things.map((t, i) => (i === d.i ? { ...t, x: Math.round(x), y: Math.round(y) } : t)) }));
    if (d.kind === 'room') {
      const dx = snap(x - d.from[0]);
      const dy = snap(y - d.from[1]);
      const b = bbox(d.orig.points);
      const cx = Math.min(1000 - b.x - b.w, Math.max(-b.x, dx));
      const cy = Math.min(H - b.y - b.h, Math.max(-b.y, dy));
      change(d.room, () => ({
        ...d.orig, points: d.orig.points.map(([px, py]) => [px + cx, py + cy] as [number, number]),
        things: d.orig.things.map((t) => ({ ...t, x: t.x + cx, y: t.y + cy })),
      }));
    }
  };
  const up = () => { drag.current = null; };

  const addRoom = () => {
    const n = rooms.length;
    const x = 380 + (n % 4) * 20, y = Math.round(H / 2 - 90) + (n % 4) * 20;
    const r: HouseRoom = { id: `new-${Math.random().toString(36).slice(2)}`, name: `Room ${n + 1}`, kind: 'room', things: [], lights: [], motion: [],
      points: [[x, y], [x + 240, y], [x + 240, y + 180], [x, y + 180]] };
    setRooms((rs) => [...rs, r]); setSel(r.id); setDirty(true);
  };
  /** Adds a corner in the middle of the longest wall, so a box can become an L. */
  const addCorner = () => {
    if (!room) return;
    let best = 0, len = -1;
    room.points.forEach((p, i) => {
      const q = room.points[(i + 1) % room.points.length];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l > len) { len = l; best = i; }
    });
    const p = room.points[best], q = room.points[(best + 1) % room.points.length];
    const mid: [number, number] = [snap((p[0] + q[0]) / 2), snap((p[1] + q[1]) / 2)];
    change(room.id, (r) => ({ ...r, points: [...r.points.slice(0, best + 1), mid, ...r.points.slice(best + 1)] }));
    setCorner(best + 1);
  };
  const toggleId = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const save = async () => {
    setBusy('save');
    try {
      const f = await api<HouseFloor>(`${base}/house/floors/${floor.id}/rooms`, { method: 'PUT', body: { rooms } });
      onFloor(f); setDirty(false); toast('Map saved'); onDone(true);
    } catch (e) { toast((e as Error).message); } finally { setBusy(null); }
  };
  const picture = async () => {
    let url: string | null;
    try { url = await pickPhoto(); } catch (e) { toast((e as Error).message); return; }
    if (!url) return;
    setBusy('pic');
    try {
      const f = await api<HouseFloor>(`${base}/house/floors/${floor.id}`, { method: 'PATCH', body: { image: url, aspect: await aspectOf(url) } });
      onFloor(f); setRooms(f.rooms); toast('Picture added. Trace it, or draw the rooms over it.');
    } catch (e) { toast((e as Error).message); } finally { setBusy(null); }
  };
  const trace = async () => {
    if (rooms.length && !await askConfirm('Replace the rooms on this floor with Claude\'s tracing? Nothing is saved until you tap Save.')) return;
    setBusy('trace');
    try {
      const res = await api<{ rooms: Omit<HouseRoom, 'id'>[] }>(`${base}/house/floors/${floor.id}/trace`, { method: 'POST', body: {} });
      const rs = res.rooms.map((r) => ({ ...r, id: `new-${Math.random().toString(36).slice(2)}` }));
      setRooms(rs); setSel(rs[0]?.id ?? null); setDirty(true);
      toast(`Traced ${rs.length} rooms. Check the corners, pick lights and sensors, then Save.`);
    } catch (e) { toast((e as Error).message); } finally { setBusy(null); }
  };

  const editingFloor = { ...floor, rooms };
  return (
    <div className="stack">
      <div className="card stack hm-tools">
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="ghost" onClick={() => void picture()} disabled={!!busy}>{busy === 'pic' ? 'Uploading…' : floor.image ? '🖼️ New floor-plan picture' : '🖼️ Add a floor-plan picture'}</button>
          {floor.image && <button type="button" className="ghost" onClick={() => void trace()} disabled={!!busy}>{busy === 'trace' ? '✨ Tracing… (about a minute)' : '✨ Trace it with Claude'}</button>}
          {!rooms.length && <button type="button" className="ghost" onClick={() => { const rs = starterRooms(H); setRooms(rs); setSel(rs[0].id); setDirty(true); }}>🧱 Start from a simple plan</button>}
          <button type="button" className="ghost" onClick={addRoom}>➕ Room</button>
          <span style={{ flex: 1 }} />
          <button type="button" className="ghost" onClick={async () => { if (!dirty || await askConfirm('Leave without saving?')) onDone(false); }}>Cancel</button>
          <button type="button" onClick={() => void save()} disabled={!!busy || !dirty}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          Drag a room to move it, drag its corners to shape it, and drag furniture into place. A photo of a listing floor plan or a sketch on paper both work: Claude traces it into rooms when AI ideas are on (only the picture is sent).
        </p>
      </div>
      <div className="hm-edit-grid">
        <div ref={wrap} className="hm-canvas hm-editing" onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <HouseDrawing floor={editingFloor} rooms={rooms} style={style} showPhoto dimPhoto selected={sel}>
            {rooms.map((r) => (
              <polygon key={r.id} points={r.points.map((p) => p.join(',')).join(' ')} fill={r.id === sel ? 'rgba(80,160,255,0.12)' : 'transparent'}
                stroke={r.id === sel ? '#3d8bff' : 'none'} strokeWidth={4} strokeDasharray="12 8" style={{ cursor: 'move' }}
                onPointerDown={(e) => { setCorner(null); setThing(null); down(e, { kind: 'room', room: r.id, from: at(e), orig: r }); }} />
            ))}
            {room?.things.map((t, i) => (
              <circle key={`t${i}`} cx={t.x} cy={t.y} r={22} fill={thing === i ? 'rgba(255,140,0,0.3)' : 'rgba(255,140,0,0.12)'} stroke="#ff8c00" strokeWidth={2}
                style={{ cursor: 'grab' }} onPointerDown={(e) => down(e, { kind: 'thing', room: room.id, i })} />
            ))}
            {room?.points.map((p, i) => (
              <circle key={`c${i}`} cx={p[0]} cy={p[1]} r={corner === i ? 16 : 13} fill={corner === i ? '#3d8bff' : '#fff'} stroke="#3d8bff" strokeWidth={4}
                style={{ cursor: 'crosshair' }} onPointerDown={(e) => down(e, { kind: 'corner', room: room.id, i })} />
            ))}
          </HouseDrawing>
        </div>
        <div className="card stack hm-side">
          {!room && <p className="muted" style={{ margin: 0 }}>{rooms.length ? 'Tap a room to edit it.' : 'Add a picture, start from a simple plan, or add a room.'}</p>}
          {room && (
            <>
              <label className="stack" style={{ gap: 4 }}>
                <span className="small muted">Room name</span>
                <input value={room.name} maxLength={40} onChange={(e) => change(room.id, (r) => ({ ...r, name: e.target.value }))} />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="small muted">Kind</span>
                <select value={room.kind} onChange={(e) => change(room.id, (r) => ({ ...r, kind: e.target.value }))}>
                  {ROOM_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
                </select>
              </label>
              <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                <button type="button" className="ghost small" onClick={addCorner}>➕ Corner</button>
                <button type="button" className="ghost small" disabled={corner == null || room.points.length <= 3}
                  onClick={() => { change(room.id, (r) => ({ ...r, points: r.points.filter((_, i) => i !== corner) })); setCorner(null); }}>➖ Corner</button>
                <button type="button" className="ghost small danger" onClick={() => { setRooms((rs) => rs.filter((r) => r.id !== room.id)); setSel(null); setDirty(true); }}>🗑️ Room</button>
              </div>

              <div className="stack" style={{ gap: 4 }}>
                <span className="small muted">Furniture (tap to add, then drag)</span>
                <div className="hm-things">
                  {THINGS.map((t) => (
                    <button key={t.id} type="button" className="chip" onClick={() => {
                      const [cx, cy] = centroid(room.points);
                      change(room.id, (r) => ({ ...r, things: [...r.things, { kind: t.id, x: Math.round(cx), y: Math.round(cy + 30) }] }));
                      setThing(room.things.length);
                    }}>{t.label}</button>
                  ))}
                </div>
                {thing != null && room.things[thing] && (
                  <button type="button" className="ghost small danger" onClick={() => { change(room.id, (r) => ({ ...r, things: r.things.filter((_, i) => i !== thing) })); setThing(null); }}>
                    Remove the {THINGS.find((t) => t.id === room.things[thing].kind)?.label.toLowerCase()}
                  </button>
                )}
              </div>

              <EntityPicker title="💡 Lights in this room" hint="Tapping the room switches all of these together." items={entities?.lights ?? []} linked={!!entities?.linked}
                chosen={room.lights} onToggle={(id) => change(room.id, (r) => ({ ...r, lights: toggleId(r.lights, id) }))} />
              <EntityPicker title="👣 Motion sensors" hint="Footprints walk across the room while one of these sees someone." items={entities?.sensors ?? []} linked={!!entities?.linked}
                chosen={room.motion} onToggle={(id) => change(room.id, (r) => ({ ...r, motion: toggleId(r.motion, id) }))} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function EntityPicker({ title, hint, items, chosen, linked, onToggle }: {
  title: string; hint: string; items: Entity[]; chosen: string[]; linked: boolean; onToggle: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const shown = items.filter((e) => chosen.includes(e.id) || !q || `${e.id} ${e.name}`.toLowerCase().includes(q.toLowerCase())).slice(0, 60);
  return (
    <details className="hm-picker" open={chosen.length > 0}>
      <summary><strong>{title}</strong> <span className="pill">{chosen.length || 'none'}</span></summary>
      <p className="small muted" style={{ margin: '4px 0' }}>{hint}</p>
      {!linked && <p className="small" style={{ margin: 0 }}>Link Home Assistant in <Link to="/settings/apps#home-map">Settings → Apps</Link> to pick these.</p>}
      {linked && (
        <>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label={`Search ${title}`} />
          <div className="hm-picker-list">
            {shown.map((e) => (
              <label key={e.id} className="row" style={{ gap: 8 }}>
                <input type="checkbox" checked={chosen.includes(e.id)} onChange={() => onToggle(e.id)} style={{ width: 22, minHeight: 22 }} />
                <span><span>{e.name}</span> <span className="small muted">{e.id}{e.deviceClass ? ` · ${e.deviceClass}` : ''}</span></span>
              </label>
            ))}
            {!shown.length && <p className="small muted" style={{ margin: 0 }}>Nothing matches.</p>}
          </div>
        </>
      )}
    </details>
  );
}

export function HouseMapPage() {
  const { homeId, base, toast } = useApp();
  const { data, live, error, reload, toggle } = useHouseMap(homeId);
  const [floorId, setFloorId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [entities, setEntities] = useState<Entities | null>(null);
  const floors = data?.floors ?? [];
  const floor = floors.find((f) => f.id === floorId) ?? floors[0] ?? null;

  useEffect(() => {
    if (!editing || entities) return;
    api<Entities>(`${base}/house/entities`).then(setEntities, (e: Error) => { toast(e.message); setEntities({ linked: false, lights: [], sensors: [] }); });
  }, [editing, entities, base, toast]);

  if (error) return <div className="card">{error}</div>;
  if (!data) return null;
  const style = data.settings.style;
  const setStyle = async (s: MapStyle) => { await api(`${base}/house/settings`, { method: 'PUT', body: { style: s } }); await reload(); };
  const addFloor = async () => {
    const name = await askText('Name this floor', floors.length ? (floors.length === 1 ? 'Upstairs' : `Floor ${floors.length + 1}`) : 'Main floor');
    if (name === null) return;
    try {
      const f = await api<HouseFloor>(`${base}/house/floors`, { method: 'POST', body: { name } });
      await reload(); setFloorId(f.id); setEditing(true);
    } catch (e) { toast((e as Error).message); }
  };
  const importMap = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      let body: { floors?: unknown };
      try { body = JSON.parse(await file.text()); } catch { toast("That file isn't a home map"); return; }
      const replace = floors.length > 0 && await askConfirm('Replace the floors you have now with the ones in this file?', { ok: 'Replace them', cancel: 'Add as new floors', danger: true });
      try {
        const res = await api<{ floors: HouseFloor[] }>(`${base}/house/import`, { method: 'POST', body: { ...body, replace } });
        await reload(); setFloorId(null); toast(`Map loaded: ${res.floors.length} floor${res.floors.length === 1 ? '' : 's'}. Tap ✏️ Edit to pick each room's lights.`);
      } catch (e) { toast((e as Error).message); }
    };
    input.click();
  };
  const exportMap = async () => {
    try {
      const data = await api(`${base}/house/export`);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      a.download = 'home-map.json';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { toast((e as Error).message); }
  };
  const tap = async (r: HouseRoom) => {
    if (!r.lights.length) { toast(`${r.name} has no lights on the map yet. Tap ✏️ Edit to add some.`); return; }
    try { const on = await toggle(r); toast(`${r.name}: lights ${on ? 'on' : 'off'}`); } catch (e) { toast((e as Error).message); }
  };

  const litRooms = floor ? floor.rooms.filter((r) => r.lights.length) : [];
  return (
    <div className="stack" style={{ maxWidth: 1280 }}>
      <div className="topbar">
        <h1>🗺️ Home map</h1>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div className="seg" role="group" aria-label="Map look">
            {MAP_STYLES.map((s) => (
              <button key={s.id} type="button" className={style === s.id ? 'on' : ''} aria-pressed={style === s.id} title={s.about} onClick={() => void setStyle(s.id)}>{s.label}</button>
            ))}
          </div>
          {!editing && <button type="button" className="ghost" onClick={importMap} title="Load a home map file">⬆️ Import</button>}
          {floor && !editing && <button type="button" className="ghost" onClick={() => void exportMap()} title="Save this map as a file">⬇️ Export</button>}
          {floor && !editing && <button type="button" className="ghost" onClick={() => setEditing(true)}>✏️ Edit</button>}
        </div>
      </div>
      {!data.hass?.linked && (
        <div className="card small">
          🔌 Link Home Assistant in <Link to="/settings/apps#home-map">Settings → Apps → Home map</Link> to light up rooms and see footprints. You can draw the map first.
        </div>
      )}
      <nav className="chips" aria-label="Floors">
        {floors.map((f) => (
          <button key={f.id} type="button" className={`chip${f.id === floor?.id ? ' on' : ''}`} onClick={() => { if (!editing) setFloorId(f.id); }}>{f.name}</button>
        ))}
        {!editing && <button type="button" className="chip" onClick={() => void addFloor()}>➕ Floor</button>}
        {floor && editing && (
          <>
            <button type="button" className="chip" onClick={async () => {
              const name = await askText('Rename this floor', floor.name);
              if (name) { await api(`${base}/house/floors/${floor.id}`, { method: 'PATCH', body: { name } }); await reload(); }
            }}>✏️ Rename floor</button>
            <button type="button" className="chip danger" onClick={async () => {
              if (!await askConfirm(`Delete ${floor.name} and its rooms?`)) return;
              await api(`${base}/house/floors/${floor.id}`, { method: 'DELETE' }); setEditing(false); setFloorId(null); await reload();
            }}>🗑️ Delete floor</button>
          </>
        )}
      </nav>

      {!floor && (
        <div className="card stack" style={{ alignItems: 'flex-start' }}>
          <h2 style={{ margin: 0 }}>Draw your house</h2>
          <p className="muted" style={{ margin: 0 }}>
            Add a floor, then snap a photo of its floor plan (a listing plan or a sketch on paper). Claude can trace it into rooms, or you can start from a simple plan and drag it into shape.
            Then pick each room's lights and motion sensors from Home Assistant: lit rooms glow, and footprints walk through rooms where someone is moving.
          </p>
          <div className="row">
            <button type="button" onClick={() => void addFloor()}>➕ Add the first floor</button>
            <button type="button" className="ghost" onClick={importMap}>⬆️ Import a map file</button>
          </div>
        </div>
      )}

      {floor && editing && (
        <FloorEditor floor={floor} style={style} entities={entities} onDone={() => setEditing(false)} onFloor={() => void reload()} />
      )}

      {floor && !editing && (
        <>
          <div className="hm-canvas">
            <HouseDrawing floor={floor} style={style} live={live} showPhoto={data.settings.showPhoto} onRoom={(r) => void tap(r)} />
          </div>
          {!floor.rooms.length && <div className="card">No rooms on {floor.name} yet. Tap ✏️ Edit to draw them.</div>}
          {litRooms.length > 0 && (
            <div className="hm-switches">
              {litRooms.map((r) => {
                const on = live?.rooms[r.id];
                return (
                  <button key={r.id} type="button" className={`card hm-switch${on?.lightsOn ? ' on' : ''}`} onClick={() => void tap(r)}>
                    <span className="hm-bulb" aria-hidden>{on?.lightsOn ? '💡' : '🌑'}</span>
                    <span><strong>{r.name}</strong><span className="small muted"> {on ? `${on.lightsOn} of ${on.lights} on` : `${r.lights.length} lights`}{on?.motion === 'now' ? ' · 👣 someone here' : ''}</span></span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
