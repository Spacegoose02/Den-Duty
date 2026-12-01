// The wall's screensaver: after a few idle minutes the family wall turns into "The Den Daily", a full-screen family
// front page. A big moving picture (the photo frame's pictures and the drawing board's, slowly panning and zooming),
// a clock, and headlines written from today's wall: who finished everything, streaks, badges, goals, what's on today.
// Any tap wakes the wall. Everything drifts a little, like the wall does, so the screen doesn't burn in.
import { useEffect, useMemo, useState } from 'react';
import { useT, type T } from '../i18n.tsx';
import { RaccoonAvatar } from './Raccoon.tsx';

export interface SaverKid {
  id: string; name: string; avatar: string; color: string;
  chores: { done: number; total: number } | null;
  goal: { title: string; percent: number; reached: boolean } | null;
  streak: number | null; badgesToday: { id: string; icon: string; title: string }[];
  away?: { label: string } | null;
}
/** drawing: a drawing-board picture, shown whole on white rather than cropped to fill. */
export interface SaverPicture { url: string; caption: string | null; drawing?: boolean }
export interface SaverData {
  homeName: string;
  kids: SaverKid[];
  events: { id: string; title: string; time: string | null; kidIds: string[] }[];
  lunch: { title: string }[];
  teamGoals: { id: string; icon: string; title: string; percent: number; reached: boolean }[];
  pictures: SaverPicture[];
  seconds: number;
  weather: { icon: string; temp: string; label: string } | null;
}

export interface Headline { key: string; icon: string; text: string; color?: string }

/** Today's headlines, most newsworthy first. Exported for the tests. */
export function headlines(d: SaverData, t: T): Headline[] {
  const out: Headline[] = [];
  for (const k of d.kids) {
    if (k.chores && k.chores.total > 0 && k.chores.done === k.chores.total) {
      out.push({ key: `done-${k.id}`, icon: '🎉', text: t('{name} finished every chore today!', { name: k.name }), color: k.color });
    }
  }
  for (const k of d.kids) {
    if (k.goal?.reached) out.push({ key: `goal-${k.id}`, icon: '🏆', text: t('{name} reached a goal: {goal}', { name: k.name, goal: k.goal.title }), color: k.color });
    for (const b of k.badgesToday) out.push({ key: `badge-${k.id}-${b.id}`, icon: b.icon, text: t('{name} earned a badge: {badge}', { name: k.name, badge: b.title }), color: k.color });
  }
  for (const g of d.teamGoals) {
    out.push(g.reached
      ? { key: `team-${g.id}`, icon: '🤝', text: t('The family made it: {goal}!', { goal: `${g.icon} ${g.title}` }) }
      : { key: `team-${g.id}`, icon: '🤝', text: t('{goal} is {n}% there', { goal: `${g.icon} ${g.title}`, n: g.percent }) });
  }
  for (const k of d.kids) {
    if (k.streak != null && k.streak >= 3) out.push({ key: `streak-${k.id}`, icon: '🔥', text: t('{name} is on a {n}-day streak', { name: k.name, n: k.streak }), color: k.color });
  }
  for (const k of d.kids) {
    if (k.goal && !k.goal.reached && k.goal.percent >= 75) out.push({ key: `close-${k.id}`, icon: '🎯', text: t('{name} is almost at {goal}', { name: k.name, goal: k.goal.title }), color: k.color });
  }
  const names = new Map(d.kids.map((k) => [k.id, k]));
  for (const e of d.events) {
    const who = e.kidIds.map((id) => names.get(id)?.name).filter(Boolean).join(' & ');
    out.push({ key: `ev-${e.id}`, icon: '📌', text: `${e.time ? `${e.time} · ` : ''}${who ? `${who}: ` : ''}${e.title}`, color: e.kidIds.length === 1 ? names.get(e.kidIds[0])?.color : undefined });
  }
  for (const k of d.kids) if (k.away) out.push({ key: `away-${k.id}`, icon: '🚗', text: `${k.name}: ${k.away.label}`, color: k.color });
  if (d.lunch.length) out.push({ key: 'lunch', icon: '🍎', text: t('Lunch today: {food}', { food: d.lunch.map((l) => l.title).join(', ') }) });
  return out;
}

/** One picture, slowly panning and zooming, crossfading to the next. */
function MovingPicture({ pictures, seconds }: { pictures: SaverPicture[]; seconds: number }) {
  const [i, setI] = useState(0);
  const [broken, setBroken] = useState<Set<string>>(new Set());
  const list = pictures.filter((p) => !broken.has(p.url));
  useEffect(() => {
    if (list.length < 2) return;
    const id = window.setInterval(() => setI((x) => x + 1), Math.max(seconds, 8) * 1000);
    return () => window.clearInterval(id);
  }, [list.length, seconds]);
  if (!list.length) return null;
  const p = list[i % list.length];
  const next = list[(i + 1) % list.length];
  return (
    <figure className="daily-photo">
      {/* Four pan directions take turns so it never looks like a loop. */}
      <img key={`${p.url}-${i}`} src={p.url} alt={p.caption ?? ''} className={`kb kb-${i % 4}${p.drawing ? ' drawing' : ''}`} style={{ animationDuration: `${Math.max(seconds, 8) + 2}s` }}
        onError={() => setBroken((b) => new Set(b).add(p.url))} />
      {next !== p && <link rel="prefetch" href={next.url} />}
      {p.caption && <figcaption>{p.caption}</figcaption>}
    </figure>
  );
}

export function Screensaver({ data, now, clock, date, onWake }: { data: SaverData; now: Date; clock: string; date: string; onWake: () => void }) {
  const t = useT();
  const news = useMemo(() => headlines(data, t), [data, t]);
  // Six headlines at a time; page through the rest every 12 seconds.
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(news.length / 6));
  useEffect(() => {
    if (pages < 2) return;
    const id = window.setInterval(() => setPage((x) => x + 1), 12e3);
    return () => window.clearInterval(id);
  }, [pages]);
  const shown = news.slice((page % pages) * 6, (page % pages) * 6 + 6);
  // A slow drift, bigger than the wall's, since this sits still for hours.
  const step = Math.floor(now.getTime() / 120e3) % 8;
  const drift = [[0, 0], [6, 2], [10, 6], [6, 10], [0, 12], [-6, 10], [-10, 6], [-6, 2]][step];
  const hasPictures = data.pictures.length > 0;

  return (
    <div className="daily" role="button" tabIndex={0} aria-label={t('Tap to wake the wall')} onClick={onWake} onKeyDown={onWake}>
      <div className="daily-inner" style={{ transform: `translate(${drift[0]}px, ${drift[1]}px)` }}>
        <header className="daily-mast">
          <div className="daily-clock">{clock}</div>
          <div className="daily-name">
            <div className="daily-title">{t('🦝 The Den Daily')}</div>
            <div className="daily-sub">{date} · {data.homeName}{data.weather ? ` · ${data.weather.icon} ${data.weather.temp} ${data.weather.label}` : ''}</div>
          </div>
        </header>
        <div className={`daily-body${hasPictures ? '' : ' no-photo'}`}>
          {hasPictures ? <MovingPicture pictures={data.pictures} seconds={data.seconds} /> : (
            <div className="daily-parade" aria-hidden>
              {data.kids.map((k, i) => (
                <span key={k.id} className="daily-parade-kid" style={{ animationDelay: `${i * 0.7}s`, ['--kid' as string]: k.color }}>
                  <RaccoonAvatar variant={k.avatar} size={150} />
                  <span className="daily-parade-name">{k.name}</span>
                </span>
              ))}
            </div>
          )}
          <section className="daily-news">
            <h2 className="daily-head">{t("Today's news")}</h2>
            {shown.length ? shown.map((h) => (
              <div key={h.key} className="daily-item" style={h.color ? { borderLeftColor: h.color } : undefined}>
                <span className="daily-icon" aria-hidden>{h.icon}</span><span>{h.text}</span>
              </div>
            )) : <div className="daily-item"><span className="daily-icon" aria-hidden>🌤️</span><span>{t('A quiet day in the den so far.')}</span></div>}
            <div className="daily-kids">
              {data.kids.filter((k) => k.chores && k.chores.total > 0).map((k) => (
                <div key={k.id} className="daily-kid" style={{ ['--kid' as string]: k.color }}>
                  <RaccoonAvatar variant={k.avatar} size={40} />
                  <span className="daily-kid-name">{k.name}</span>
                  <span className="daily-bar"><span style={{ width: `${Math.round((k.chores!.done / k.chores!.total) * 100)}%` }} /></span>
                  <span className="daily-kid-num">{k.chores!.done}/{k.chores!.total}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
        <div className="daily-foot">{t('Tap anywhere to wake the wall')}</div>
      </div>
    </div>
  );
}
