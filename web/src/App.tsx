import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useApp } from './state.tsx';
import { RaccoonAvatar } from './components/Raccoon.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Modal } from './components/Bits.tsx';
import type { KidPage } from '../../shared/pages.ts';
import { Login } from './pages/Login.tsx';
import { HomeSetup } from './pages/HomeSetup.tsx';

/**
 * Pages are fetched the first time they're opened, so a parent's phone never downloads the family wall and the tablet
 * never downloads Settings. The tablet's own pages are fetched as soon as it starts (see Screen), so they're saved for
 * when the Wi-Fi drops.
 */
const loadWall = () => import('./pages/FamilyWall.tsx');
const loadKidBoard = () => import('./pages/KidBoard.tsx');
const loadPicker = () => import('./pages/KidPicker.tsx');
const FamilyWall = lazy(() => loadWall().then((m) => ({ default: m.FamilyWall })));
const KidBoard = lazy(() => loadKidBoard().then((m) => ({ default: m.KidBoard })));
const KidPicker = lazy(() => loadPicker().then((m) => ({ default: m.KidPicker })));
const Dashboard = lazy(() => import('./pages/Dashboard.tsx').then((m) => ({ default: m.Dashboard })));
const Week = lazy(() => import('./pages/Week.tsx').then((m) => ({ default: m.Week })));
const Chores = lazy(() => import('./pages/Chores.tsx').then((m) => ({ default: m.Chores })));
const Kids = lazy(() => import('./pages/Kids.tsx').then((m) => ({ default: m.Kids })));
const Settings = lazy(() => import('./pages/Settings.tsx').then((m) => ({ default: m.Settings })));
const Rewards = lazy(() => import('./pages/Rewards.tsx').then((m) => ({ default: m.Rewards })));
const Stats = lazy(() => import('./pages/Stats.tsx').then((m) => ({ default: m.Stats })));
const Doctors = lazy(() => import('./pages/Doctors.tsx').then((m) => ({ default: m.Doctors })));
const ParentDuty = lazy(() => import('./pages/ParentDuty.tsx').then((m) => ({ default: m.ParentDuty })));
const Reminders = lazy(() => import('./pages/Reminders.tsx').then((m) => ({ default: m.Reminders })));
const ParentKidBoard = lazy(() => loadKidBoard().then((m) => ({ default: m.ParentKidBoard })));
const ApiDocs = lazy(() => import('./pages/ApiDocs.tsx').then((m) => ({ default: m.ApiDocs })));
const DownloadsPage = lazy(() => import('./pages/Downloads.tsx').then((m) => ({ default: m.DownloadsPage })));
const SharePage = lazy(() => import('./pages/SharePage.tsx').then((m) => ({ default: m.SharePage })));
const VisitSummaryPage = lazy(() => import('./pages/doctors/Summary.tsx').then((m) => ({ default: m.VisitSummaryPage })));
const Recap = lazy(() => import('./pages/Recap.tsx').then((m) => ({ default: m.Recap })));
const Meeting = lazy(() => import('./pages/Meeting.tsx').then((m) => ({ default: m.Meeting })));
const AllowancePage = lazy(() => import('./components/Money.tsx').then((m) => ({ default: m.AllowancePage })));
const Ask = lazy(() => import('./pages/Ask.tsx').then((m) => ({ default: m.Ask })));
const HouseMapPage = lazy(() => import('./pages/HouseMap.tsx').then((m) => ({ default: m.HouseMapPage })));
const ListsPage = lazy(() => import('./components/Lists.tsx').then((m) => ({ default: m.ListsPage })));

const Loading = () => <div className="center-screen"><RaccoonAvatar variant="ninja" size={96} title="Loading" /></div>;
const PageLoading = () => <div className="page-loading" aria-busy="true"><RaccoonAvatar variant="ninja" size={64} title="Loading" /></div>;

const NAV = [
  { to: '/', ico: '🏠', label: 'Home', end: true },
  { to: '/calendar', ico: '📅', label: 'Calendar' },
  { to: '/chores', ico: '🧹', label: 'Chores' },
  { to: '/kids', ico: '🦝', label: 'Kids' },
  { to: '/rewards', ico: '🎁', label: 'Rewards' },
  { to: '/allowance', ico: '💰', label: 'Allowance' },
  { to: '/stats', ico: '📊', label: 'Stats' },
  { to: '/doctors', ico: '🩺', label: 'Doctors' },
  { to: '/parent-duty', ico: '📝', label: 'Parent Duty' },
  { to: '/ask', ico: '⚖️', label: 'Ask' },
  { to: '/lists', ico: '🛒', label: 'Lists' },
  { to: '/map', ico: '🗺️', label: 'Home map' },
  { to: '/reminders', ico: '🔔', label: 'Reminders' },
  { to: '/settings', ico: '⚙️', label: 'Settings' },
];

/** Caregivers get the day-to-day pages only. */
const CAREGIVER_NAV = new Set(['/', '/calendar', '/kids', '/lists', '/settings']);

/** Which per-kid page each nav entry belongs to (see shared/pages.ts). */
const NAV_PAGE: Record<string, KidPage> = { '/chores': 'chores', '/parent-duty': 'parentduty', '/rewards': 'goals', '/allowance': 'goals', '/stats': 'stats', '/doctors': 'doctors' };

/** The nav entries this parent sees: caregivers get the day-to-day ones, and pages every kid has off are hidden. */
function useNav() {
  const { home } = useApp();
  const kids = home?.kids ?? [];
  const caregiver = home?.access === 'caregiver';
  return NAV.filter((n) => (!caregiver || CAREGIVER_NAV.has(n.to))
    && (!NAV_PAGE[n.to] || !kids.length || kids.some((k) => !k.pagesOff?.includes(NAV_PAGE[n.to]))));
}

const NavItem = ({ n, onClick }: { n: (typeof NAV)[number]; onClick?: () => void }) => (
  <NavLink to={n.to} end={n.end} onClick={onClick} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
    <span className="ico" aria-hidden>{n.ico}</span>
    {n.label}
  </NavLink>
);

/** The side rail on tablets and computers: every page. */
function Rail() {
  const { who } = useApp();
  const shown = useNav();
  return (
    <nav className="rail" aria-label="Main">
      <div className="brand" title="Den Duty">
        <RaccoonAvatar variant={who?.user?.avatar} size={56} />
      </div>
      {shown.map((n) => <NavItem key={n.to} n={n} />)}
    </nav>
  );
}

/** How many pages fit along the bottom of a phone before the rest go behind "More". */
const PHONE_TABS = 4;

/** The bottom bar on phones: the first few pages, and a "More" sheet with the rest (Settings included). */
function BottomBar() {
  const shown = useNav();
  const loc = useLocation();
  const [more, setMore] = useState(false);
  const fits = shown.length <= PHONE_TABS + 1;
  const tabs = fits ? shown : shown.slice(0, PHONE_TABS);
  const rest = fits ? [] : shown.slice(PHONE_TABS);
  const inRest = rest.some((n) => loc.pathname === n.to || loc.pathname.startsWith(`${n.to}/`));
  return (
    <>
      <nav className="bottom-bar" aria-label="Main">
        {tabs.map((n) => <NavItem key={n.to} n={n} />)}
        {!!rest.length && (
          <button type="button" className={`nav-link${inRest ? ' active' : ''}`} onClick={() => setMore(true)} aria-haspopup="dialog" aria-expanded={more}>
            <span className="ico" aria-hidden>☰</span>
            More
          </button>
        )}
      </nav>
      {/* Outside the bar: its blurred background would otherwise trap the sheet inside it. */}
      {more && (
        <Modal onClose={() => setMore(false)}>
          <h2 style={{ marginTop: 0 }}>More</h2>
          <nav className="more-grid" aria-label="More pages">
            {rest.map((n) => <NavItem key={n.to} n={n} onClick={() => setMore(false)} />)}
          </nav>
        </Modal>
      )}
    </>
  );
}

/** "Chores · Den Duty" in the browser tab and history. */
function usePageTitle(path: string) {
  useEffect(() => {
    const n = [...NAV].reverse().find((x) => (x.end ? path === x.to : path === x.to || path.startsWith(`${x.to}/`)));
    const extra: Record<string, string> = { '/recap': 'Weekly recap', '/meeting': 'Family meeting', '/api-docs': 'API', '/download': 'Download' };
    const name = n?.label ?? extra[path];
    document.title = name && path !== '/' ? `${name} · Den Duty` : 'Den Duty';
  }, [path]);
}

export function App() {
  const loc = useLocation();
  usePageTitle(loc.pathname);
  // Moving to another page clears a crash on the last one.
  return (
    <ErrorBoundary key={loc.pathname}>
      <Suspense fallback={<Loading />}>
        <Screen />
      </Suspense>
    </ErrorBoundary>
  );
}

function Screen() {
  const { who, loading, homeId } = useApp();
  const loc = useLocation();
  const tablet = !who?.user && !!who?.device;
  useEffect(() => {
    if (tablet) void Promise.all([loadWall(), loadKidBoard(), loadPicker()]).catch(() => undefined);
  }, [tablet]);

  // A link a parent shared with a therapist or doctor: open to whoever holds it.
  if (loc.pathname.startsWith('/share/')) return <SharePage token={loc.pathname.slice('/share/'.length)} />;
  if (loading) return <Loading />;
  // The API reference is open to anyone (it describes the API, it doesn't use it).
  if (loc.pathname === '/api-docs') return <ApiDocs />;
  // The app download page is open to anyone, signed in or not.
  if (loc.pathname === '/download') return <DownloadsPage />;

  // A family tablet with no parent signed in: kids pick their avatar. Parents can still sign in on top.
  if (tablet && who?.device) {
    if (loc.pathname === '/login') return <Login onTablet />;
    if (who.kid) return <KidBoard />;
    // The family wall is the tablet's home page (a parent can switch it back to the picker); the picker stays at /picker.
    return loc.pathname === '/picker' ? <KidPicker wallLink /> : <FamilyWall />;
  }
  if (!who?.user) return <Login />;
  if (!homeId) return <HomeSetup />;

  return (
    <div className="layout">
      <Rail />
      <main className="main">
        <ErrorBoundary key={loc.pathname}>
        <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/calendar" element={<Week />} />
          <Route path="/reminders" element={<Reminders />} />
          <Route path="/lists" element={<ListsPage />} />
          <Route path="/map" element={<HouseMapPage />} />
          <Route path="/week" element={<Navigate to="/calendar" replace />} />
          <Route path="/chores" element={<Chores />} />
          <Route path="/kids" element={<Kids />} />
          <Route path="/kids/:memberId" element={<ParentKidBoard />} />
          <Route path="/rewards" element={<Rewards />} />
          <Route path="/allowance" element={<AllowancePage />} />
          <Route path="/recap" element={<Recap />} />
          <Route path="/meeting" element={<Meeting />} />
          <Route path="/stats" element={<Stats />} />
          <Route path="/doctors" element={<Doctors />} />
          <Route path="/doctors/summary/:memberId" element={<VisitSummaryPage />} />
          <Route path="/therapy" element={<Navigate to="/doctors" replace />} />
          <Route path="/parent-duty" element={<ParentDuty />} />
          <Route path="/ask" element={<Ask />} />
          <Route path="/judge" element={<Navigate to="/ask?tab=judge" replace />} />
          <Route path="/den" element={<Navigate to="/parent-duty" replace />} />
          <Route path="/honeydo" element={<Navigate to="/parent-duty" replace />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/settings/:tab" element={<Settings />} />
          <Route path="/home/new" element={<HomeSetup inline />} />
          <Route path="*" element={<div className="card">That page wandered off. <NavLink to="/">Go home</NavLink></div>} />
        </Routes>
        </Suspense>
        </ErrorBoundary>
      </main>
      <BottomBar />
    </div>
  );
}
