import { askConfirm, askText } from '../components/Dialogs.tsx';
import { CalendarSyncCard } from '../components/Events.tsx';
import { HolidaySettingsCard } from '../components/Holiday.tsx';
import { SantaTvCard } from '../components/SantaTv.tsx';
import { ScreenTimeCard } from '../components/ScreenTime.tsx';
import { AccessControls, CaregiverControls } from '../components/Caregivers.tsx';
import { useEffect, useState, type ReactNode } from 'react';
import { PushSettings } from '../components/Push.tsx';
import { Link, Navigate, NavLink, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.ts';
import { useApp, useLoad } from '../state.tsx';
import { AvatarPicker, RaccoonAvatar } from '../components/Raccoon.tsx';
import { AdminSignIn, AdminSsoLink, AdminUserActions, SecurityCard } from './Security.tsx';
import { POINT_ICONS } from '../../../shared/catalog.ts';
import { ThemePicker } from '../components/ThemePicker.tsx';
import { CalendarsCard } from './Calendars.tsx';
import { AiCard } from '../components/Ideas.tsx';
import { BackupsCard } from '../components/Backups.tsx';
import { SsoProviderCard } from '../components/SsoProvider.tsx';
import { PhotoFrameCard } from '../components/PhotoFrame.tsx';
import { LANGUAGES } from '../../../shared/languages.ts';
import { TradeModeCard } from '../components/Trades.tsx';
import { ReadAloudVoiceCard } from '../components/ReadAloudVoice.tsx';
import { MAP_STYLES, type HouseMapData } from '../components/HouseMap.tsx';

function Profile() {
  const { who, home, refresh, toast } = useApp();
  const user = who!.user!;
  const [name, setName] = useState(user.name);
  const [pair, setPair] = useState<string | null>(null);
  const update = async (body: object) => { await api('/api/me', { method: 'PATCH', body }); await refresh(); };

  return (
    <div className="card stack" id="profile">
      <h2>🙂 You</h2>
      <form className="row" onSubmit={async (e) => { e.preventDefault(); await update({ name }); toast('Saved'); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} style={{ flex: 1 }} />
        <button>Save name</button>
      </form>
      {user.email && <p className="small muted" style={{ margin: 0 }}>Signed in with Google as {user.email}</p>}
      <h3>Your avatar</h3>
      <AvatarPicker value={user.avatar} onPick={(avatar) => void update({ avatar })} />
      <h3>Your theme</h3>
      <ThemePicker value={user.theme === 'home' ? null : user.theme} onPick={(t) => void update({ theme: t ?? 'home' })}
        inherit={{ label: 'Same as the home', theme: home?.theme ?? 'sunny' }} />
      <h3>Your phone or tablet</h3>
      <p className="small muted" style={{ margin: 0 }}>Sign yourself in on another device without typing your password: get a code here, then choose “I have a pairing code” there.</p>
      <div className="row">
        <button onClick={async () => setPair((await api<{ code: string }>('/api/auth/pair-code', { body: {} })).code)}>📱 Pair a device</button>
        {pair && <span className="pair-code">{pair}</span>}
        {pair && <span className="small muted">valid for 10 minutes</span>}
      </div>
      <div className="row">
        <span className="spacer" />
        <button className="danger" onClick={async () => { await api('/api/auth/logout', { body: {} }); location.href = '/'; }}>Sign out</button>
      </div>
    </div>
  );
}

function FamilyTablets() {
  const { base, homeId, who, refresh, toast } = useApp();
  const [devices, reload] = useLoad<{ id: string; name: string; lastSeenAt: string | null; current: boolean }[]>(`${base}/devices`);
  const [code, setCode] = useState<string | null>(null);
  return (
    <div className="card stack" id="tablets">
      <h2 style={{ margin: 0 }}>📟 Family tablets</h2>
      <p className="small muted" style={{ margin: 0 }}>
        A family tablet shows every kid's raccoon. Kids tap theirs (and type their PIN if they have one) to see and tick off their chores.
        It never signs in as you, so kids can't approve their own chores.
      </p>
      <div className="row">
        <button className="primary" onClick={async () => setCode((await api<{ code: string }>('/api/auth/pair-code', { body: { kind: 'device', homeId } })).code)}>
          📟 Get a tablet code
        </button>
        {code && <span className="pair-code">{code}</span>}
        {code && <span className="small muted">On the tablet, open this site, choose “I have a pairing code” and type it. Valid 10 minutes.</span>}
        <a href="/download" className="btn ghost">📲 Get the apps</a>
      </div>
      {!who?.device && (
        <button style={{ alignSelf: 'flex-start' }} onClick={async () => {
          if (!await askConfirm('Turn this device into the family tablet? You will be signed out here, and it will show the kids\' screen.')) return;
          await api(`${base}/devices`, { body: { name: 'Family tablet' } });
          await api('/api/auth/logout', { body: {} });
          location.href = '/';
        }}>Make this device the family tablet</button>
      )}
      {devices?.map((d) => (
        <div key={d.id} className="row">
          <span style={{ flex: 1 }}>📟 {d.name} {d.current && <span className="pill ok">this device</span>} <span className="small muted">{d.lastSeenAt ? `last used ${d.lastSeenAt}` : 'never used'}</span></span>
          <button className="ghost danger" onClick={async () => {
            if (!await askConfirm(`Unpair ${d.name}? Kids on it get signed out.`)) return;
            await api(`${base}/devices/${d.id}`, { method: 'DELETE' });
            toast('Tablet unpaired');
            await Promise.all([reload(), refresh()]);
          }}>Unpair</button>
        </div>
      ))}
    </div>
  );
}

/** Saves a change to the home and refreshes everything that shows it. */
function usePatchHome() {
  const { base, refresh, refreshHome, toast } = useApp();
  return async (body: object, msg = 'Saved') => {
    try { await api(base, { method: 'PATCH', body }); toast(msg); } catch (e) { toast((e as Error).message); }
    await Promise.all([refreshHome(), refresh()]);
  };
}

/** A card title with a one-line hint under it. */
function CardHead({ title, hint }: { title: string; hint?: string }) {
  return (
    <>
      <h2 style={{ margin: 0 }}>{title}</h2>
      {hint && <p className="small muted" style={{ margin: 0 }}>{hint}</p>}
    </>
  );
}

/** The home's name, what points are called, language and calendar basics. */
function HomeBasicsCard() {
  const { who, home, homeId, setHome } = useApp();
  const patch = usePatchHome();
  if (!home) return null;
  return (
    <div className="card stack" id="basics">
      <div className="row">
        <h2 style={{ flex: 1, margin: 0 }}>🏠 Your home</h2>
        {who!.homes.length > 1 && (
          <select value={homeId ?? ''} onChange={(e) => setHome(e.target.value)} style={{ width: 'auto' }} aria-label="Switch home">
            {who!.homes.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        )}
        <Link className="btn" to="/home/new">＋ Add or join a home</Link>
      </div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void patch({ name: (e.currentTarget.elements.namedItem('hn') as HTMLInputElement).value }, 'Renamed'); }}>
        <input name="hn" defaultValue={home.name} key={home.name} style={{ flex: 1 }} aria-label="Home name" />
        <button>Rename</button>
      </form>

      <h3 id="points-name">Points</h3>
      <p className="small muted" style={{ margin: 0 }}>Call them whatever your family likes: Shinies, Acorns, Stars, Bucks…</p>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void patch({ pointsName: (e.currentTarget.elements.namedItem('pn') as HTMLInputElement).value }); }}>
        <input name="pn" defaultValue={home.pointsName} key={home.pointsName} style={{ flex: 1, maxWidth: 260 }} aria-label="What points are called" />
        <button>Save name</button>
      </form>
      <div className="chips">
        {POINT_ICONS.map((i) => <button key={i} className={`chip icon-chip${home.pointsIcon === i ? ' on' : ''}`} onClick={() => void patch({ pointsIcon: i })}>{i}</button>)}
      </div>

      <h3 id="language">Language</h3>
      <div className="row">
        <span>Kid screens and the family wall</span>
        <div className="chips">
          {LANGUAGES.map((l) => (
            <button key={l.id} className={`chip${(home.language ?? 'en') === l.id ? ' on' : ''}`} onClick={() => void patch({ language: l.id }, `Kid screens: ${l.name}`)}>{l.name}</button>
          ))}
        </div>
      </div>
      <p className="small muted" style={{ margin: 0 }}>Boards, the kid picker, the wall and read-aloud use it. Each kid can have their own in Kids → Edit. The parent app stays in English.</p>

      <h3 id="week">Week and time zone</h3>
      <div className="row">
        <span>Weeks start on</span>
        <div className="chips">
          {[[0, 'Sunday'], [1, 'Monday']].map(([v, l]) => (
            <button key={v} className={`chip${home.weekStart === v ? ' on' : ''}`} onClick={() => void patch({ weekStart: v })}>{l}</button>
          ))}
        </div>
      </div>
      <div className="row">
        <span>Time zone: <strong>{home.timezone}</strong></span>
        {home.timezone !== Intl.DateTimeFormat().resolvedOptions().timeZone && (
          <button onClick={() => void patch({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })}>Use {Intl.DateTimeFormat().resolvedOptions().timeZone}</button>
        )}
      </div>
    </div>
  );
}

function HomeThemeCard() {
  const { home } = useApp();
  const patch = usePatchHome();
  if (!home) return null;
  return (
    <div className="card stack" id="theme">
      <CardHead title="🎨 Home theme" hint="Used on the family tablet and by anyone who hasn't picked their own. Each kid can have their own in Kids → Edit." />
      <ThemePicker value={home.theme} onPick={(t) => t && void patch({ theme: t }, 'Theme changed')} />
    </div>
  );
}

function DangerZoneCard() {
  const { home, base, refresh } = useApp();
  if (!home) return null;
  return (
    <div className="card stack" id="danger">
      <CardHead title="⚠️ Danger zone" hint="Deleting the home removes every kid, chore and point, forever." />
      <button className="danger" style={{ alignSelf: 'flex-start' }} onClick={async () => {
        if (await askText(`This deletes the home with every kid, chore and point, forever. Type the home name to confirm: ${home.name}`, { ok: 'Delete', danger: true, placeholder: home.name }) !== home.name) return;
        await api(base, { method: 'DELETE' });
        await refresh();
      }}>Delete home</button>
    </div>
  );
}

/** How points behave day to day: penalties, surprise bonuses and how many asks kids can have open. */
function PointsRulesCard() {
  const { home } = useApp();
  const patch = usePatchHome();
  if (!home) return null;
  return (
    <div className="card stack" id="rules">
      <h2 style={{ margin: 0 }}>{home.pointsIcon ?? '⭐'} Point rules</h2>

      <h3 id="negative">Taking points away</h3>
      <label className="row" style={{ fontWeight: 600 }}>
        <input type="checkbox" checked={!!home.allowNegative} onChange={(e) => void patch({ allowNegative: e.target.checked })} style={{ width: 24, minHeight: 24 }} />
        Let balances go below zero
      </label>
      <p className="small muted" style={{ margin: 0 }}>Off by default: a penalty takes what's there and stops at zero.</p>

      <h3 id="surprise">🎁 Surprise bonus</h3>
      <div className="chips">
        {([['off', 'Off'], ['sometimes', 'Sometimes'], ['often', 'Often'], ['daily', 'Every day']] as const).map(([v, label]) => (
          <button key={v} className={`chip${(home.surprise ?? 'off') === v ? ' on' : ''}`} onClick={() => void patch({ surprise: v })}>{label}</button>
        ))}
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        On surprise days a kid finds a gift box on their board. Opening it picks one of today's bonus chores for them, worth double. Needs at least one bonus chore.
      </p>

      <h3 id="helpdesk">🛎️ Helpdesk</h3>
      <p style={{ fontWeight: 600, margin: 0 }}>Requests each kid can have waiting at once</p>
      <div className="chips">
        {[...new Set([3, 5, 10, 20, home.helpdeskMaxOpen ?? 10, 0])].sort((a, b) => (a || Infinity) - (b || Infinity)).map((n) => (
          <button key={n} className={`chip${(home.helpdeskMaxOpen ?? 10) === n ? ' on' : ''}`} onClick={() => void patch({ helpdeskMaxOpen: n })}>{n === 0 ? 'No limit' : n}</button>
        ))}
      </div>
      <p className="small muted" style={{ margin: 0 }}>Keeps the asks to a manageable number. Once a kid hits it, they can ask again when you answer one.</p>
    </div>
  );
}

/** Who else runs the home: other parents, caregivers, and kids who live in two homes. */
function ParentsCard() {
  const { who, home, base, refresh, refreshHome, toast } = useApp();
  const patch = usePatchHome();
  if (!home) return null;
  const me = who!.user!;
  return (
    <div className="card stack" id="parents">
      <h2 style={{ margin: 0 }}>👪 Parents and caregivers</h2>
      <div className="row">
        <span>Join code for another parent:</span>
        <strong className="pair-code" style={{ fontSize: '1.4rem' }}>{home.joinCode}</strong>
        <button onClick={async () => { await api(`${base}/join-code`, { body: {} }); await refreshHome(); }}>New code</button>
      </div>
      <CaregiverControls home={home} />
      <div className="list">
        {home.parents?.map((p) => (
          <div key={p.id} className="list-item">
            <RaccoonAvatar variant={p.avatar} size={40} />
            <span style={{ flex: 1 }}>{p.name}{p.userId === me.id && ' (you)'}</span>
            {p.userId !== me.id && <AccessControls p={p} />}
            <button className="ghost danger" onClick={async () => {
              const self = p.userId === me.id;
              if (!await askConfirm(self ? 'Leave this home?' : `Remove ${p.name}?`)) return;
              try { await api(`${base}/parents/${p.id}`, { method: 'DELETE' }); } catch (err) { toast((err as Error).message); return; }
              if (self) await refresh(); else await refreshHome();
            }}>{p.userId === me.id ? 'Leave' : 'Remove'}</button>
          </div>
        ))}
      </div>

      <h3 id="two-homes">🏠🏠 Two homes</h3>
      <label className="row" style={{ fontWeight: 600 }}>
        <input type="checkbox" checked={!!home.twoHomes} onChange={(e) => void patch({ twoHomes: e.target.checked }, e.target.checked ? 'Two homes on' : 'Two homes off')} style={{ width: 24, minHeight: 24 }} />
        Some kids live in two homes
      </label>
      <p className="small muted" style={{ margin: 0 }}>
        On: each kid on the Kids page gets a schedule for days at the other home, when no chores are due here. Off: it's hidden and every day counts as here. Schedules you set are kept for next time.
      </p>
    </div>
  );
}

/** Home Assistant sensors, API tokens and the event webhook. */
function ApiTokensCard() {
  const { home, base } = useApp();
  const patch = usePatchHome();
  const [tokens, reloadTokens] = useLoad<{ id: string; name: string; scope: string; last_used_at: string | null }[]>(`${base}/tokens`);
  const [newToken, setNewToken] = useState<string | null>(null);
  if (!home) return null;
  return (
    <AppSection id="api" title="🔌 Home Assistant and the API" pitch="Sensors, tokens and a webhook for your own automations."
      status={tokens?.length ? `${tokens.length} token${tokens.length === 1 ? '' : 's'}` : null}>
      <p className="small muted" style={{ margin: 0 }}>
        Home Assistant reads <code>{base}/ha/summary</code> for per-kid sensors ({home.pointsName}, chores left, waiting for review, streak, level).
        A <strong>read</strong> token can only look. A <strong>control</strong> token can also mark chores done, approve them, and give or take points.
        See <code>docs/home-assistant.md</code> for ready-to-paste YAML.
        The same tokens work with the <a href="/api-docs">Den Duty API</a> (<code>/api/v1</code>) for your own apps and scripts.
      </p>
      <p className="small" style={{ margin: 0 }}>Home ID: <code>{home.id}</code></p>
      <form className="row" onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const el = form.elements.namedItem('tn') as HTMLInputElement;
        const scope = (form.elements.namedItem('ts') as HTMLSelectElement).value;
        setNewToken((await api<{ token: string }>(`${base}/tokens`, { body: { name: el.value, scope } })).token);
        el.value = '';
        await reloadTokens();
      }}>
        <input name="tn" placeholder="Token name, e.g. Home Assistant" style={{ flex: 1, minWidth: 200 }} required />
        <select name="ts" defaultValue="read" style={{ width: 'auto' }} aria-label="What the token may do">
          <option value="read">Read only</option>
          <option value="control">Read and control</option>
        </select>
        <button>Create token</button>
      </form>
      {newToken && <div className="card" style={{ background: 'var(--surface-2)' }}><strong>Copy this now, it won't be shown again:</strong><br /><code style={{ wordBreak: 'break-all' }}>{newToken}</code></div>}
      {tokens?.map((t) => (
        <div key={t.id} className="row">
          <span style={{ flex: 1 }}>{t.name} <span className="pill">{t.scope === 'control' ? 'read + control' : 'read only'}</span> <span className="small muted">{t.last_used_at ? `last used ${t.last_used_at}` : 'never used'}</span></span>
          <button className="ghost danger" onClick={async () => { await api(`${base}/tokens/${t.id}`, { method: 'DELETE' }); await reloadTokens(); }}>Revoke</button>
        </div>
      ))}
      <h3 style={{ margin: 0 }}>Webhook</h3>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void patch({ haWebhookUrl: (e.currentTarget.elements.namedItem('wh') as HTMLInputElement).value }, 'Webhook saved'); }}>
        <input name="wh" defaultValue={home.haWebhookUrl ?? ''} key={home.haWebhookUrl ?? ''} placeholder="e.g. http://homeassistant.local:8123/api/webhook/den-duty" style={{ flex: 1, minWidth: 260 }} aria-label="Webhook address" />
        <button>Save webhook</button>
      </form>
      <p className="small muted" style={{ margin: 0 }}>Optional. Den Duty POSTs an event there when a chore is marked done or approved, points change, or a goal is reached or redeemed.</p>
    </AppSection>
  );
}

/**
 * One linked app on the Apps tab, folded to a single line until you open it, so the tab reads as a list.
 * It starts open when it's the card a link points at.
 */
function AppSection({ id, title, pitch, status, warn, children }: {
  id: string; title: string; pitch: string; status: string | null; warn?: boolean; children: ReactNode;
}) {
  const { hash } = useLocation();
  const [open, setOpen] = useState(hash === `#${id}`);
  useEffect(() => { if (hash === `#${id}`) setOpen(true); }, [hash, id]);
  return (
    <details className="card app-section" id={id} open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <span className="app-section-title">
          <strong>{title}</strong>
          <span className="small muted">{pitch}</span>
        </span>
        <span className={`pill${status ? (warn ? ' warn' : ' ok') : ''}`}>{status ?? 'Not set up'}</span>
      </summary>
      <div className="stack" style={{ marginTop: 12 }}>{children}</div>
    </details>
  );
}

interface Overview {
  users: { id: string; name: string; username: string | null; email: string | null; is_admin: number; disabled: number; totp_enabled: number; has_password: number; has_google: number; has_oidc: number; has_proxy: number; oidc_link_hint: string | null; passkeys: number; homes: number }[];
  homes: { id: string; name: string; parents: number; kids: number; chores: number }[];
}

function Admin() {
  const { who, toast } = useApp();
  const [data, reload] = useLoad<Overview>('/api/admin/overview');
  const [sso] = useLoad<{ provider: { name: string } | null }>('/api/admin/sso');
  if (!data) return null;
  const ssoName = sso?.provider?.name ?? null;
  const me = who!.user!;
  return (
    <div className="card stack" id="people">
      <h2>Server admin</h2>
      <AdminSignIn />
      <h3>People</h3>
      <div style={{ overflowX: 'auto' }}>
        <table>
          <thead><tr><th>Person</th><th>Sign-in</th><th>Homes</th><th>Admin</th><th /></tr></thead>
          <tbody>
            {data.users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}{!!u.disabled && <span className="pill bad"> off</span>}<div className="small muted">{u.username ?? u.email}</div></td>
                <td className="small">{[u.has_password && 'password', u.has_google && 'Google', u.has_oidc && (ssoName ?? 'single sign-on'), u.has_proxy && 'proxy', u.passkeys && 'passkey', u.totp_enabled && '2FA'].filter(Boolean).join(', ') || 'quick only'}
                  {u.oidc_link_hint && <div className="small muted">links to {ssoName ?? 'SSO'} user “{u.oidc_link_hint}” on their next sign-in</div>}</td>
                <td>{u.homes}</td>
                <td>
                  <input type="checkbox" checked={!!u.is_admin} disabled={u.id === me.id} style={{ width: 24, minHeight: 24 }}
                    onChange={async (e) => { await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { isAdmin: e.target.checked } }); await reload(); }} />
                </td>
                <td>
                  <span className="row" style={{ gap: 4 }}>
                    {ssoName && <AdminSsoLink user={u} provider={ssoName} onChange={() => void reload()} />}
                    {u.id !== me.id && <AdminUserActions user={u} onChange={() => void reload()} />}
                    {u.id !== me.id && <button className="ghost danger" onClick={async () => { if (await askConfirm(`Delete ${u.name}'s account?`)) { await api(`/api/admin/users/${u.id}`, { method: 'DELETE' }); await reload(); toast('Deleted'); } }}>Delete</button>}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Homes on this server</h3>
      <ul>{data.homes.map((h) => <li key={h.id}>{h.name} <span className="muted small">{h.parents} parents · {h.kids} kids · {h.chores} chores</span></li>)}</ul>
    </div>
  );
}

interface WallSettings {
  landing: 'wall' | 'picker'; dim: { on: boolean; from: string; to: string }; show: { doctors: boolean; penalties: boolean; timeouts: boolean };
  draw: boolean; screensaver: { on: boolean; minutes: number };
}
interface WallDoodle { id: string; url: string; by: { name: string } | null; createdAt: string }

/** The drawing board's pictures, so a parent can take one down. */
function WallDoodleList() {
  const { base, toast } = useApp();
  const [list, reload] = useLoad<WallDoodle[]>(`${base}/doodles`);
  if (!list?.length) return <p className="small muted" style={{ margin: 0 }}>No drawings yet. The newest 40 are kept.</p>;
  const drop = async (id: string) => {
    try { await api(`${base}/doodles/${id}`, { method: 'DELETE' }); await reload(); toast('Drawing taken down'); } catch (e) { toast((e as Error).message); }
  };
  return (
    <div className="doodle-grid">
      {list.map((d) => (
        <figure key={d.id} className="doodle-card">
          <img src={d.url} alt={d.by ? `By ${d.by.name}` : 'A family drawing'} loading="lazy" />
          <figcaption className="small">
            {d.by ? d.by.name : 'The family'} · {new Date(d.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
            <button type="button" className="btn ghost small" onClick={() => void drop(d.id)} aria-label="Take this drawing down">🗑️</button>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

/** What the family tablet opens to, night dimming, and what the shared family wall may show. */
function FamilyWallCard() {
  const { base, toast } = useApp();
  const [s, reload] = useLoad<WallSettings>(`${base}/wall`);
  if (!s) return null;
  const save = async (patch: Partial<WallSettings>) => {
    try { await api(`${base}/wall`, { method: 'PATCH', body: patch }); await reload(); toast('Family wall updated'); } catch (e) { toast((e as Error).message); }
  };
  const Switch = ({ on, label, hint, onFlip }: { on: boolean; label: string; hint: string; onFlip: () => void }) => (
    <button type="button" className={`switch${on ? ' on' : ''}`} aria-pressed={on} onClick={onFlip}>
      <span className="switch-knob" aria-hidden />
      <span><strong>{label}</strong><br /><span className="small muted">{hint}</span></span>
    </button>
  );
  return (
    <div className="card stack" id="family-wall">
      <h2 style={{ margin: 0 }}>🖼️ Family wall</h2>
      <p className="small muted" style={{ margin: 0 }}>
        The family tablet's home page: every kid at once with a clock, today's chores, points, goals and streaks, the den message,
        today and tomorrow, school lunch and reward votes. Kids tap their card to sign in.
      </p>
      <div className="row">
        <span>The tablet opens to</span>
        <div className="seg" role="group" aria-label="Tablet landing page">
          <button className={s.landing === 'wall' ? 'on' : ''} onClick={() => void save({ landing: 'wall' })}>Family wall</button>
          <button className={s.landing === 'picker' ? 'on' : ''} onClick={() => void save({ landing: 'picker' })}>Raccoon picker</button>
        </div>
      </div>
      <div className="switch-grid">
        <Switch on={s.dim.on} label="🌙 Dim at night" hint={`From ${s.dim.from} to ${s.dim.to}, on the tablet's clock`} onFlip={() => void save({ dim: { ...s.dim, on: !s.dim.on } })} />
        <Switch on={s.screensaver.on} label="📰 Screensaver: The Den Daily" hint={`After ${s.screensaver.minutes} idle minute${s.screensaver.minutes === 1 ? '' : 's'}: a family front page with moving photos and today's news`}
          onFlip={() => void save({ screensaver: { ...s.screensaver, on: !s.screensaver.on } })} />
        <Switch on={s.draw} label="🎨 Drawing board" hint="A Draw button on the wall for pictures and notes, with the newest on show"
          onFlip={() => void save({ draw: !s.draw })} />
      </div>
      {s.screensaver.on && (
        <div className="row small">
          Start the screensaver after
          <select value={s.screensaver.minutes} onChange={(e) => void save({ screensaver: { ...s.screensaver, minutes: Number(e.target.value) } })} style={{ maxWidth: 140 }}>
            {[...new Set([2, 5, 10, 15, 30, 60, s.screensaver.minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m} minute{m === 1 ? '' : 's'}</option>)}
          </select>
          with nobody touching the wall. Pictures come from the photo frame and the drawing board.
        </div>
      )}
      {s.dim.on && (
        <div className="row small">
          Dim from <input type="time" value={s.dim.from} onChange={(e) => e.target.value && void save({ dim: { ...s.dim, from: e.target.value } })} style={{ maxWidth: 140 }} />
          to <input type="time" value={s.dim.to} onChange={(e) => e.target.value && void save({ dim: { ...s.dim, to: e.target.value } })} style={{ maxWidth: 140 }} />
        </div>
      )}
      <strong className="small">Show on the family wall (off by default, since anyone walking by can see it)</strong>
      <div className="switch-grid">
        <Switch on={s.show.timeouts} label="⏳ Time-outs" hint="What's paused and the countdown" onFlip={() => void save({ show: { ...s.show, timeouts: !s.show.timeouts } })} />
        <Switch on={s.show.penalties} label="🌱 Today's take-aways" hint="The reasons, worded gently" onFlip={() => void save({ show: { ...s.show, penalties: !s.show.penalties } })} />
        <Switch on={s.show.doctors} label="🌈 Doctors goals and practices" hint="Only for kids you share Doctors with; notes never show" onFlip={() => void save({ show: { ...s.show, doctors: !s.show.doctors } })} />
      </div>
      <p className="small muted" style={{ margin: 0 }}>Appointments show only for kids you share Doctors with, under their own name. Parent Duty never shows.</p>
      {s.draw && (
        <details>
          <summary><strong className="small">🎨 Drawings on the wall</strong></summary>
          <WallDoodleList />
        </details>
      )}
    </div>
  );
}

/** LootDen, the family's game library: what the family wall shows from it, and the address and token to get it. */
function LootDenCard() {
  const { base, toast } = useApp();
  const [s, reload] = useLoad<{ url: string; hasToken: boolean; wall: unknown | null }>(`${base}/lootden`);
  const [url, setUrl] = useState<string | null>(null);
  const [token, setToken] = useState('');
  if (!s) return null;
  const save = async (body: { url: string; token?: string | null }) => {
    try {
      const r = await api<{ reachable: boolean }>(`${base}/lootden`, { method: 'PUT', body });
      toast(!body.url ? 'LootDen unlinked' : r.reachable ? 'LootDen linked: the family wall shows it now' : "Saved, but LootDen didn't answer. Check the address and token.");
      setToken('');
      setUrl(null);
      await reload();
    } catch (e) { toast((e as Error).message); }
  };
  return (
    <AppSection id="lootden" title="🎮 LootDen" pitch="The family's game library on the family wall."
      status={s.url ? (s.wall ? 'Linked' : 'Not answering') : null} warn={!!s.url && !s.wall}>
      <p className="small muted" style={{ margin: 0 }}>
        Link LootDen, the family's game library, to show who's playing what, the next game night and the family's screenshots on the family wall.
        In LootDen, sign in as a <strong>kid profile</strong>, open Profile, Devices and tokens and make a token, so only kid-safe games and pictures show here.
        LootDen links back on its side (Settings, Den Duty) for time-outs that lock games, chores first and game time from the shop.
      </p>
      <div className="row">
        <input placeholder="http://192.168.1.10:8080" value={url ?? s.url} onChange={(e) => setUrl(e.target.value)} style={{ flex: 2, minWidth: 220 }} aria-label="LootDen's address" />
        <input type="password" placeholder={s.hasToken ? 'Token saved' : 'LootDen token'} value={token} onChange={(e) => setToken(e.target.value)} style={{ flex: 1, minWidth: 160 }} aria-label="LootDen token" autoComplete="off" />
        <button className="primary" onClick={() => void save({ url: (url ?? s.url).trim(), ...(token.trim() ? { token: token.trim() } : {}) })}>Save</button>
        {s.url && <button className="ghost" onClick={() => void save({ url: '' })}>Unlink</button>}
      </div>
      {s.url && <p className="small" style={{ margin: 0 }}>{s.wall ? '✅ LootDen answers. It shows on the family wall.' : "⚠️ LootDen isn't answering right now."}</p>}
    </AppSection>
  );
}

/** BookBandit, the family's book library: its reading counts toward a kid's Reading practice; finished books can pay a bonus. */
function BookBanditCard() {
  const { base, toast, home } = useApp();
  const [s, reload] = useLoad<{ points: number; needsOk: boolean }>(`${base}/bookbandit`);
  if (!s) return null;
  const save = async (body: { points?: number; needsOk?: boolean }) => {
    try { await api(`${base}/bookbandit`, { method: 'PUT', body }); await reload(); toast('Saved'); } catch (e) { toast((e as Error).message); }
  };
  return (
    <AppSection id="bookbandit" title="📚 BookBandit" pitch="Reading counts toward a kid's Reading practice."
      status={s.points > 0 ? `${s.points} ${home?.pointsIcon ?? '✨'} per book` : null}>
      <p className="small muted" style={{ margin: 0 }}>
        BookBandit, the family's book library, can count each kid's reading toward their Reading practice. Give each kid a practice (on their board),
        make a <strong>control</strong> token under Home Assistant and the API below, and pick each kid's practice in BookBandit (Settings, Den Duty).
      </p>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void save({ points: Number((e.currentTarget.elements.namedItem('bb') as HTMLInputElement).value) || 0 }); }}>
        <label htmlFor="bb-points" style={{ fontWeight: 600 }}>Finished a book bonus</label>
        <input id="bb-points" name="bb" type="number" min={0} max={1000} defaultValue={s.points} key={s.points} style={{ width: 100 }} />
        <span>{home?.pointsIcon ?? '✨'} (0 = off)</span>
        <button>Save</button>
      </form>
      <label className="row" style={{ fontWeight: 600 }}>
        <input type="checkbox" checked={s.needsOk} onChange={(e) => void save({ needsOk: e.target.checked })} style={{ width: 24, minHeight: 24 }} />
        A grown-up checks finished books first
      </label>
      <p className="small muted" style={{ margin: 0 }}>Each book pays once. Books waiting for an OK show with practice to check on Home.</p>
    </AppSection>
  );
}

/** Nighttime Ninja, the family's kitchen app: where kids' grocery requests go for a yes or no. */
function NinjaCard() {
  const { base, toast } = useApp();
  const [s, reload] = useLoad<{ url: string; hasToken: boolean; linked: boolean }>(`${base}/ninja`);
  const [url, setUrl] = useState<string | null>(null);
  const [token, setToken] = useState('');
  if (!s) return null;
  const save = async (body: { url: string; token?: string }) => {
    try {
      const r = await api<{ home?: string }>(`${base}/ninja`, { method: 'PUT', body });
      toast(!body.url ? 'Nighttime Ninja unlinked' : `Linked to ${r.home ?? 'Nighttime Ninja'}. Turn on requests for a list under Lists.`);
      setToken('');
      setUrl(null);
      await reload();
    } catch (e) { toast((e as Error).message); }
  };
  return (
    <AppSection id="ninja" title="🦝 Nighttime Ninja" pitch="Kids' grocery picks become requests in the kitchen app."
      status={s.linked ? 'Linked' : null}>
      <p className="small muted" style={{ margin: 0 }}>
        Link Nighttime Ninja, the family's kitchen app, so the groceries kids pick on a list become <strong>requests</strong>.
        You say yes or no on its Shopping page, Requests tab, and yes puts it on the shopping list you choose. Kids see the answer here.
        In Nighttime Ninja, open Settings, Home, API tokens and make a token for Den Duty.
      </p>
      <div className="row">
        <input placeholder="http://192.168.1.10:8081" value={url ?? s.url} onChange={(e) => setUrl(e.target.value)} style={{ flex: 2, minWidth: 220 }} aria-label="Nighttime Ninja's address" />
        <input type="password" placeholder={s.hasToken ? 'Token saved' : 'Nighttime Ninja token (nnk_…)'} value={token} onChange={(e) => setToken(e.target.value)} style={{ flex: 1, minWidth: 160 }} aria-label="Nighttime Ninja token" autoComplete="off" />
        <button className="primary" onClick={() => void save({ url: (url ?? s.url).trim(), ...(token.trim() ? { token: token.trim() } : {}) })}>Save</button>
        {s.url && <button className="ghost" onClick={() => void save({ url: '' })}>Unlink</button>}
      </div>
      {s.linked && <p className="small" style={{ margin: 0 }}>✅ Linked. Pick which lists send requests under <a href="/lists">Lists</a> (⚙️ on a list).</p>}
    </AppSection>
  );
}

/** Wishes, the family's wishlist app: where a kid's Helpdesk "Add to my wishlist" goes. */
function WishesCard() {
  const { base, toast } = useApp();
  const [s, reload] = useLoad<{ url: string; hasToken: boolean; linked: boolean; reachable: boolean | null;
    wishKids: { profileId: number; name: string; isKid: boolean }[]; kids: { id: string; name: string; profileId: number | null }[] }>(`${base}/wishes`);
  const [url, setUrl] = useState<string | null>(null);
  const [token, setToken] = useState('');
  if (!s) return null;
  const save = async (body: { url: string; token?: string }) => {
    try {
      const r = await api<{ user?: string | null }>(`${base}/wishes`, { method: 'PUT', body });
      toast(!body.url ? 'Wishes unlinked' : `Linked to Wishes${r.user ? ` as ${r.user}` : ''}`);
      setToken('');
      setUrl(null);
      await reload();
    } catch (e) { toast((e as Error).message); }
  };
  const match = async (memberId: string, profileId: number | null) => {
    try { await api(`${base}/kids/${memberId}/wishes`, { method: 'PUT', body: { profileId } }); await reload(); } catch (e) { toast((e as Error).message); }
  };
  return (
    <AppSection id="wishes" title="🎁 Wishes" pitch="Helpdesk wishes go onto each kid's wishlist."
      status={s.linked ? (s.reachable === false ? 'Not answering' : 'Linked') : null} warn={s.linked && s.reachable === false}>
      <p className="small muted" style={{ margin: 0 }}>
        Link Wishes, the family's wishlist app, so a kid's Helpdesk <strong>Add to my wishlist</strong> goes straight onto their Wishes list.
        It waits there for a grown-up's OK, like kid mode. In Wishes, open Settings, Sign-in &amp; 2FA, Connected apps and make a key for Den Duty.
      </p>
      <div className="row">
        <input placeholder="https://wishes.example.com" value={url ?? s.url} onChange={(e) => setUrl(e.target.value)} style={{ flex: 2, minWidth: 220 }} aria-label="Wishes' address" />
        <input type="password" placeholder={s.hasToken ? 'Key saved' : 'Wishes API key (wsh_…)'} value={token} onChange={(e) => setToken(e.target.value)} style={{ flex: 1, minWidth: 160 }} aria-label="Wishes API key" autoComplete="off" />
        <button className="primary" onClick={() => void save({ url: (url ?? s.url).trim(), ...(token.trim() ? { token: token.trim() } : {}) })}>Save</button>
        {s.url && <button className="ghost" onClick={() => void save({ url: '' })}>Unlink</button>}
      </div>
      {s.linked && s.reachable === false && <p className="small" style={{ margin: 0 }}>⚠️ Wishes isn't answering right now. Asks wait here and go when it's back.</p>}
      {s.linked && s.reachable && s.kids.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <p className="small" style={{ margin: 0 }}>✅ Linked. Which Wishes kid is each kid here?</p>
          {s.kids.map((k) => (
            <label key={k.id} className="row" style={{ gap: 8 }}>
              <span style={{ minWidth: 120 }}>{k.name}</span>
              <select value={k.profileId ?? ''} onChange={(e) => void match(k.id, e.target.value ? Number(e.target.value) : null)} aria-label={`${k.name} in Wishes`}>
                <option value="">Match by name</option>
                {s.wishKids.map((w) => <option key={w.profileId} value={w.profileId}>{w.name}{w.isKid ? '' : ' (you)'}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}
    </AppSection>
  );
}

/** The family's sports tracker: its address, and each kid's private key so their followed teams show on their board. */
function SportsCard() {
  const { base, toast } = useApp();
  const [s, reload] = useLoad<{ url: string; kids: { id: string; name: string; hasKey: boolean }[] }>(`${base}/sports`);
  const [url, setUrl] = useState<string | null>(null);
  const [keys, setKeys] = useState<Record<string, string>>({});
  if (!s) return null;
  const saveUrl = async (value: string) => {
    try {
      await api(`${base}/sports`, { method: 'PUT', body: { url: value } });
      toast(value ? 'Sports tracker saved' : 'Sports tracker unlinked');
      setUrl(null);
      await reload();
    } catch (e) { toast((e as Error).message); }
  };
  const saveKey = async (kid: { id: string; name: string }, key: string | null) => {
    try {
      const r = await api<{ hasKey: boolean; check: { ok: true; teams: number } | { ok: false; reason: string } | null }>(`${base}/kids/${kid.id}/sports`, { method: 'PUT', body: { key } });
      toast(!r.hasKey ? `${kid.name}'s teams are off their board`
        : !r.check ? `Key saved for ${kid.name}. Add the tracker's address to show their teams.`
          : r.check.ok ? `${kid.name}'s ${r.check.teams} team${r.check.teams === 1 ? '' : 's'} now show on their board 🏟️`
            : `Saved, but: ${r.check.reason}`);
      setKeys((k) => ({ ...k, [kid.id]: '' }));
      await reload();
    } catch (e) { toast((e as Error).message); }
  };
  return (
    <AppSection id="sports" title="🏟️ Sports tracker" pitch="Each kid's favorite teams and live scores."
      status={s.url ? `${s.kids.filter((k) => k.hasKey).length} of ${s.kids.length} kids` : null}>
      <p className="small muted" style={{ margin: 0 }}>
        Show each kid's favorite teams on their board and the family wall: live scores, a countdown to the next game and the last result.
        Give each kid an account on your sports tracker and follow their teams there, then copy the private key from
        their <strong>Account</strong> page (<strong>Connect other apps</strong>) into their row below.
      </p>
      <div className="row">
        <input placeholder="https://sports.example.com" value={url ?? s.url} onChange={(e) => setUrl(e.target.value)} style={{ flex: 2, minWidth: 220 }} aria-label="Sports tracker's address" />
        <button className="primary" onClick={() => void saveUrl((url ?? s.url).trim())}>Save</button>
        {s.url && <button className="ghost" onClick={() => void saveUrl('')}>Unlink</button>}
      </div>
      {s.kids.map((k) => (
        <div key={k.id} className="row">
          <strong style={{ minWidth: 110 }}>{k.name}</strong>
          <input type="password" placeholder={k.hasKey ? 'Key saved' : 'Their tracker key'} value={keys[k.id] ?? ''} onChange={(e) => setKeys((all) => ({ ...all, [k.id]: e.target.value }))}
            style={{ flex: 1, minWidth: 160 }} aria-label={`${k.name}'s sports tracker key`} autoComplete="off" />
          <button disabled={!(keys[k.id] ?? '').trim()} onClick={() => void saveKey(k, (keys[k.id] ?? '').trim())}>Save key</button>
          {k.hasKey && <button className="ghost" onClick={() => void saveKey(k, null)}>Remove</button>}
        </div>
      ))}
      {!s.kids.length && <p className="small muted" style={{ margin: 0 }}>Add your kids first (Kids → Add a kid).</p>}
    </AppSection>
  );
}

/** Weather Scout, the family's weather server: its address and an app key, so today's weather shows on boards and the wall. */
function WeatherCard() {
  const { base, toast } = useApp();
  const [s, reload] = useLoad<{ url: string; hasKey: boolean }>(`${base}/weather-link`);
  const [url, setUrl] = useState<string | null>(null);
  const [key, setKey] = useState('');
  if (!s) return null;
  const save = async (body: { url: string; key?: string }) => {
    try {
      const r = await api<{ url: string; hasKey: boolean; check: { ok: true; place: string | null; temp: number | null } | { ok: false; reason: string } | null }>(
        `${base}/weather-link`, { method: 'PUT', body });
      toast(!r.url ? 'Weather Scout unlinked'
        : !r.check ? 'Address saved. Add an app key to show the weather.'
          : r.check.ok ? `Weather now shows on boards and the wall 🌦️ (${r.check.temp ?? '?'}°${r.check.place ? ` in ${r.check.place}` : ''})`
            : `Saved, but: ${r.check.reason}`);
      setUrl(null);
      setKey('');
      await reload();
    } catch (e) { toast((e as Error).message); }
  };
  return (
    <AppSection id="weather" title="🌦️ Weather Scout" pitch="Today's weather and what to wear on boards and the wall."
      status={s.url && s.hasKey ? 'Linked' : s.url ? 'Needs a key' : null} warn={!!s.url && !s.hasKey}>
      <p className="small muted" style={{ margin: 0 }}>
        Show today's weather on every kid's board and the family wall: what to wear, a recess traffic light and weather alerts in kid words.
        In Weather Scout, open <strong>Family &amp; settings → Connected apps</strong>, make a key, and paste it here with Weather Scout's address.
      </p>
      <div className="row">
        <input placeholder="http://192.168.1.10:8080" value={url ?? s.url} onChange={(e) => setUrl(e.target.value)} style={{ flex: 2, minWidth: 220 }} aria-label="Weather Scout's address" />
        <input type="password" placeholder={s.hasKey ? 'Key saved' : 'wsk_… app key'} value={key} onChange={(e) => setKey(e.target.value)} style={{ flex: 1, minWidth: 160 }} aria-label="Weather Scout app key" autoComplete="off" />
        <button className="primary" onClick={() => void save({ url: (url ?? s.url).trim(), ...(key.trim() ? { key: key.trim() } : {}) })}>Save</button>
        {s.url && <button className="ghost" onClick={() => void save({ url: '' })}>Unlink</button>}
      </div>
    </AppSection>
  );
}


/** Home Assistant for the home map: its address and a long-lived token, and how the map shows on the wall. */
function HomeMapCard() {
  const { base, toast } = useApp();
  const [m, reload] = useLoad<HouseMapData>(`${base}/house`);
  const [url, setUrl] = useState<string | null>(null);
  const [token, setToken] = useState('');
  const [check, setCheck] = useState<string | null>(null);
  if (!m?.hass) return null;
  const s = m.settings;
  const link = async (body: { url: string | null; token?: string }) => {
    try {
      await api(`${base}/house/hass`, { method: 'PUT', body });
      setUrl(null); setToken(''); await reload();
      if (body.url) await test(); else { setCheck(null); toast('Home Assistant unlinked'); }
    } catch (e) { toast((e as Error).message); }
  };
  const test = async () => {
    try {
      const r = await api<{ name: string | null; version: string | null; lights: number; sensors: number }>(`${base}/house/hass/test`, { method: 'POST', body: {} });
      setCheck(`✅ Connected to ${r.name ?? 'Home Assistant'}${r.version ? ` (${r.version})` : ''}: ${r.lights} lights and switches, ${r.sensors} binary sensors.`);
    } catch (e) { setCheck(`⚠️ ${(e as Error).message}`); }
  };
  const save = async (patch: Partial<HouseMapData['settings']>) => {
    try { await api(`${base}/house/settings`, { method: 'PUT', body: patch }); await reload(); } catch (e) { toast((e as Error).message); }
  };
  const Switch = ({ on, label, hint, onFlip }: { on: boolean; label: string; hint: string; onFlip: () => void }) => (
    <button type="button" className={`switch${on ? ' on' : ''}`} aria-pressed={on} onClick={onFlip}>
      <span className="switch-knob" aria-hidden />
      <span><strong>{label}</strong><br /><span className="small muted">{hint}</span></span>
    </button>
  );
  const rooms = m.floors.reduce((n, f) => n + f.rooms.length, 0);
  return (
    <AppSection id="home-map" title="🗺️ Home map" pitch="Your house drawn floor by floor, with Home Assistant lights and motion."
      status={m.hass.linked ? (rooms ? 'Linked' : 'Linked, no rooms yet') : m.hass.url ? 'Needs a token' : null} warn={!!m.hass.url && !m.hass.linked}>
      <p className="small muted" style={{ margin: 0 }}>
        Draw your house on the <Link to="/map">Home map</Link> page (a floor-plan photo or sketch can be traced by Claude), then tie each room to its
        lights and motion sensors. Lit rooms glow, tapping a room switches its lights, and footprints walk through rooms where someone is moving.
        In Home Assistant, open your profile, then <strong>Security → Long-lived access tokens</strong>, make one, and paste it here with Home Assistant's address.
        The token stays on the Den Duty server.
      </p>
      <div className="row">
        <input placeholder="http://homeassistant.local:8123" value={url ?? m.hass.url ?? ''} onChange={(e) => setUrl(e.target.value)} style={{ flex: 2, minWidth: 220 }} aria-label="Home Assistant's address" />
        <input type="password" placeholder={m.hass.tokenHint ? `Token saved (${m.hass.tokenHint})` : 'Long-lived access token'} value={token} onChange={(e) => setToken(e.target.value)}
          style={{ flex: 1, minWidth: 180 }} aria-label="Home Assistant access token" autoComplete="off" />
        <button className="primary" onClick={() => void link({ url: (url ?? m.hass!.url ?? '').trim(), ...(token.trim() ? { token: token.trim() } : {}) })}>Save</button>
        {m.hass.linked && <button className="ghost" onClick={() => void test()}>Test</button>}
        {m.hass.url && <button className="ghost" onClick={() => void link({ url: null })}>Unlink</button>}
      </div>
      {check && <p className="small" style={{ margin: 0 }}>{check}</p>}
      <div className="row">
        <span>Look</span>
        <div className="seg" role="group" aria-label="Map look">
          {MAP_STYLES.map((x) => <button key={x.id} className={s.style === x.id ? 'on' : ''} title={x.about} onClick={() => void save({ style: x.id })}>{x.label}</button>)}
        </div>
      </div>
      <div className="switch-grid">
        <Switch on={s.wall} label="🖼️ On the family wall" hint="A House tile on the wall that opens the full map" onFlip={() => void save({ wall: !s.wall })} />
        <Switch on={s.kidsLights} label="💡 Kids can switch lights" hint="From the wall's map. Parents always can." onFlip={() => void save({ kidsLights: !s.kidsLights })} />
        <Switch on={s.showPhoto} label="🖼️ Show the floor-plan picture" hint="Faintly, under the drawing" onFlip={() => void save({ showPhoto: !s.showPhoto })} />
      </div>
    </AppSection>
  );
}

type TabId = 'home' | 'points' | 'holiday' | 'family' | 'calendars' | 'apps' | 'account' | 'server';
const TABS: { id: TabId; label: string; about: string; adminOnly?: boolean }[] = [
  { id: 'home', label: '🏠 Home', about: 'Name, points, language, theme and the week.' },
  { id: 'points', label: '⭐ Points and fun', about: 'How points work, chore trades and screen time.' },
  { id: 'holiday', label: '🎄 Holiday', about: 'Holiday mode (countdown, elf of the day, nice list, sleigh tracker, North Pole cams) and Santa TV.' },
  { id: 'family', label: '👪 Family and tablets', about: 'Other parents and caregivers, the family tablet, the family wall, its screensaver and drawing board, and the photo frame.' },
  { id: 'calendars', label: '📅 Calendars', about: 'Chores in Google Calendar, other calendars on the week, and two-way sync.' },
  { id: 'apps', label: '🧩 Apps and AI', about: 'AI ideas, the other family apps Den Duty can talk to, and the home map. Tap one to set it up.' },
  { id: 'account', label: '🙂 You', about: 'Your name, avatar and theme, notifications on this device, and how you sign in.' },
  { id: 'server', label: '🛠️ Server', about: 'Everyone on this server, how they sign in, and backups.', adminOnly: true },
];

/**
 * Where each card lives, by its id. Old links pointed at a card on the one long page (/settings#ninja) or on the tab it used to be on,
 * so a link to a card on the wrong tab moves to the right one.
 */
const CARD_TAB: Record<string, TabId> = {
  basics: 'home', 'points-name': 'home', language: 'home', week: 'home', theme: 'home', 'read-aloud': 'home', danger: 'home',
  rules: 'points', negative: 'points', surprise: 'points', helpdesk: 'points', trades: 'points', 'screen-time': 'points', holiday: 'holiday', 'santa-tv': 'holiday',
  parents: 'family', 'two-homes': 'family', tablets: 'family', 'family-wall': 'family', 'photo-frame': 'family',
  calendars: 'calendars', 'calendar-sync': 'calendars',
  ai: 'apps', lootden: 'apps', bookbandit: 'apps', ninja: 'apps', wishes: 'apps', sports: 'apps', weather: 'apps', 'home-map': 'apps', api: 'apps',
  profile: 'account', notifications: 'account', security: 'account',
  people: 'server', 'sign-in-provider': 'server', backups: 'server',
};

/** What "Find a setting" knows about: a name, extra words people might type, and the card it opens. */
const FINDABLE: { label: string; words: string; card: string }[] = [
  { label: 'Home name', words: 'rename', card: 'basics' },
  { label: 'Add or join another home', words: 'new home switch', card: 'basics' },
  { label: 'What points are called and their icon', words: 'shinies acorns stars bucks emoji', card: 'points-name' },
  { label: 'Language on kid screens', words: 'english spanish translate', card: 'language' },
  { label: 'Week start and time zone', words: 'sunday monday timezone clock', card: 'week' },
  { label: 'Home theme', words: 'colors look dark', card: 'theme' },
  { label: 'Read-aloud voice', words: 'speech speak kokoro tts', card: 'read-aloud' },
  { label: 'Delete this home', words: 'remove danger', card: 'danger' },
  { label: 'Let balances go below zero', words: 'negative penalty take away', card: 'negative' },
  { label: 'Surprise bonus', words: 'gift box double', card: 'surprise' },
  { label: 'Helpdesk request limit', words: 'asks requests', card: 'helpdesk' },
  { label: 'Chore trades', words: 'swap trading', card: 'trades' },
  { label: 'Screen-time bank', words: 'minutes tv games', card: 'screen-time' },
  { label: 'Holiday mode', words: 'christmas santa elf nice list sleigh snow', card: 'holiday' },
  { label: 'Santa TV', words: 'christmas santa tv channel m3u iptv bingebandit plex jellyfin radio subwave clips youtube', card: 'santa-tv' },
  { label: 'Invite another parent', words: 'join code partner remove leave', card: 'parents' },
  { label: 'Caregivers', words: 'grandparents sitter babysitter nanny', card: 'parents' },
  { label: 'Two homes', words: 'divorce custody away other home', card: 'two-homes' },
  { label: 'Family tablet', words: 'pair device kiosk unpair ipad', card: 'tablets' },
  { label: 'Family wall', words: 'night dim landing picker show time-outs', card: 'family-wall' },
  { label: 'Wall screensaver (The Den Daily)', words: 'screensaver idle newspaper front page moving photos', card: 'family-wall' },
  { label: 'Drawing board', words: 'draw doodle paint notes pictures whiteboard', card: 'family-wall' },
  { label: 'Photo frame', words: 'pictures slideshow immich', card: 'photo-frame' },
  { label: 'Chores in Google Calendar', words: 'ical feed link subscribe', card: 'calendars' },
  { label: 'Two-way calendar sync', words: 'caldav google outlook', card: 'calendar-sync' },
  { label: 'AI ideas', words: 'anthropic claude key judge doctor coach', card: 'ai' },
  { label: 'LootDen', words: 'games library', card: 'lootden' },
  { label: 'BookBandit', words: 'books reading', card: 'bookbandit' },
  { label: 'Nighttime Ninja', words: 'groceries shopping kitchen', card: 'ninja' },
  { label: 'Wishes', words: 'wishlist', card: 'wishes' },
  { label: 'Sports tracker', words: 'teams scores', card: 'sports' },
  { label: 'Weather Scout', words: 'forecast', card: 'weather' },
  { label: 'Home map and Home Assistant lights', words: 'floor plan house rooms lights motion footprints ha arcade retro fallout', card: 'home-map' },
  { label: 'Home Assistant, API tokens and webhook', words: 'automation ha token key webhook api', card: 'api' },
  { label: 'Your name, avatar and theme', words: 'profile raccoon', card: 'profile' },
  { label: 'Pair your phone', words: 'device code sign out logout', card: 'profile' },
  { label: 'Notifications', words: 'push buzz alerts', card: 'notifications' },
  { label: 'Password, two-factor and passkeys', words: 'security 2fa totp sign-in login', card: 'security' },
  { label: 'People on this server', words: 'admin users accounts', card: 'people' },
  { label: 'Single sign-on provider', words: 'sso oidc authentik tinyauth', card: 'sign-in-provider' },
  { label: 'Backups', words: 'export restore', card: 'backups' },
];

function FindSetting({ tabs }: { tabs: { id: TabId; label: string }[] }) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = terms.length
    ? FINDABLE.filter((f) => tabs.some((t) => t.id === CARD_TAB[f.card]))
      .filter((f) => terms.every((w) => `${f.label} ${f.words}`.toLowerCase().includes(w))).slice(0, 8)
    : [];
  const go = (card: string) => { setQ(''); nav(`/settings/${CARD_TAB[card]}#${card}`); };
  return (
    <div className="settings-find">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔎 Find a setting" aria-label="Find a setting"
        onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) go(hits[0].card); if (e.key === 'Escape') setQ(''); }} />
      {terms.length > 0 && (
        <div className="settings-find-results card" role="listbox">
          {hits.map((h) => (
            <button key={h.label} type="button" role="option" aria-selected={false} className="ghost" onClick={() => go(h.card)}>
              <span>{h.label}</span>
              <span className="small muted">{tabs.find((t) => t.id === CARD_TAB[h.card])?.label}</span>
            </button>
          ))}
          {!hits.length && <p className="small muted" style={{ margin: 0, padding: '6px 10px' }}>Nothing matches “{q}”.</p>}
        </div>
      )}
    </div>
  );
}

export function Settings() {
  const { who, home, base, toast, refresh } = useApp();
  const { tab: tabParam } = useParams();
  const loc = useLocation();
  const isAdmin = !!who?.user?.isAdmin;
  // Links like /settings/apps#ai jump to that card once it has loaded.
  useEffect(() => {
    if (!loc.hash) return;
    const t = window.setTimeout(() => document.querySelector(loc.hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 400);
    return () => window.clearTimeout(t);
  }, [loc.pathname, loc.hash]);
  // Wait for the home so a caregiver never loads the parents' cards.
  if (!home) return null;
  if (home.access === 'caregiver') return (
    <div className="stack" style={{ maxWidth: 960 }}>
      <div className="topbar"><h1>Settings</h1></div>
      <div className="card stack">
        <h2 style={{ margin: 0 }}>🧡 You're a caregiver in {home.name}</h2>
        <p className="small muted" style={{ margin: 0 }}>You can check off and approve chores, answer the Helpdesk, run time-outs, give quick rewards and use the lists. A parent looks after the rest.</p>
        <div className="row"><button className="ghost danger" onClick={async () => {
          if (!await askConfirm(`Leave ${home.name}?`)) return;
          try { await api(`${base}/parents/me`, { method: 'DELETE' }); } catch (e) { toast((e as Error).message); return; }
          await refresh();
        }}>Leave this home</button></div>
      </div>
      <PushSettings />
      <Profile />
      <SecurityCard />
    </div>
  );
  const tabs = TABS.filter((t) => !t.adminOnly || isAdmin);
  const tab = tabs.find((t) => t.id === tabParam);
  const hashTab = CARD_TAB[loc.hash.slice(1)];
  if (!tab || (hashTab && hashTab !== tab.id && tabs.some((t) => t.id === hashTab))) {
    // /settings, an old /settings#card link, a card that moved tabs, or a tab this person can't see: pick the right tab and keep the rest.
    const to = hashTab && tabs.some((t) => t.id === hashTab) ? hashTab : 'home';
    return <Navigate to={`/settings/${to}${loc.search}${loc.hash}`} replace />;
  }
  return (
    <div className="stack" style={{ maxWidth: 960 }}>
      <div className="topbar">
        <h1>Settings</h1>
        <FindSetting tabs={tabs} />
      </div>
      <nav className="chips settings-tabs" role="tablist" aria-label="Settings sections">
        {tabs.map((t) => (
          <NavLink key={t.id} to={`/settings/${t.id}`} role="tab" aria-selected={t.id === tab.id} className={`chip${t.id === tab.id ? ' on' : ''}`}>{t.label}</NavLink>
        ))}
      </nav>
      <p className="muted" style={{ margin: 0 }}>{tab.about}</p>
      {tab.id === 'home' && (
        <>
          <HomeBasicsCard />
          <HomeThemeCard />
          <ReadAloudVoiceCard />
          <DangerZoneCard />
        </>
      )}
      {tab.id === 'points' && (
        <>
          <PointsRulesCard />
          <TradeModeCard />
          <ScreenTimeCard />
        </>
      )}
      {tab.id === 'holiday' && (
        <>
          <HolidaySettingsCard />
          <SantaTvCard />
        </>
      )}
      {tab.id === 'family' && (
        <>
          <ParentsCard />
          <FamilyTablets />
          <FamilyWallCard />
          <PhotoFrameCard />
        </>
      )}
      {tab.id === 'calendars' && (
        <>
          <CalendarsCard />
          <CalendarSyncCard />
        </>
      )}
      {tab.id === 'apps' && (
        <>
          <AiCard />
          <h2 style={{ margin: '8px 0 0' }}>Family apps</h2>
          <LootDenCard />
          <BookBanditCard />
          <NinjaCard />
          <WishesCard />
          <SportsCard />
          <WeatherCard />
          <HomeMapCard />
          <ApiTokensCard />
        </>
      )}
      {tab.id === 'account' && (
        <>
          <Profile />
          <PushSettings />
          <SecurityCard />
        </>
      )}
      {tab.id === 'server' && isAdmin && (
        <>
          <Admin />
          <SsoProviderCard />
          <BackupsCard />
          <p className="small muted">Den Duty is open source under the MIT license.</p>
        </>
      )}
    </div>
  );
}
