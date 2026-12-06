import { ListsPage } from './components/Lists.tsx';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useApp } from './state.tsx';
import { RaccoonAvatar } from './components/Raccoon.tsx';
import type { KidPage } from '../../shared/pages.ts';
import { Login } from './pages/Login.tsx';
import { HomeSetup } from './pages/HomeSetup.tsx';
import { Dashboard } from './pages/Dashboard.tsx';
import { Week } from './pages/Week.tsx';
import { Chores } from './pages/Chores.tsx';
import { Kids } from './pages/Kids.tsx';
import { Settings } from './pages/Settings.tsx';
import { Rewards } from './pages/Rewards.tsx';
import { Stats } from './pages/Stats.tsx';
import { Doctors } from './pages/Doctors.tsx';
import { ParentDuty } from './pages/ParentDuty.tsx';
import { KidPicker } from './pages/KidPicker.tsx';
import { FamilyWall } from './pages/FamilyWall.tsx';
import { Reminders } from './pages/Reminders.tsx';
import { KidBoard, ParentKidBoard } from './pages/KidBoard.tsx';
import { ApiDocs } from './pages/ApiDocs.tsx';
import { DownloadsPage } from './pages/Downloads.tsx';
import { SharePage } from './pages/SharePage.tsx';
import { VisitSummaryPage } from './pages/doctors/Summary.tsx';
import { Recap } from './pages/Recap.tsx';
import { Meeting } from './pages/Meeting.tsx';
import { AllowancePage } from './components/Money.tsx';
import { Ask } from './pages/Ask.tsx';
import { HouseMapPage } from './pages/HouseMap.tsx';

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

function Nav({ className }: { className: string }) {
  const { who, home } = useApp();
  const kids = home?.kids ?? [];
  const caregiver = home?.access === 'caregiver';
  const shown = NAV.filter((n) => (!caregiver || CAREGIVER_NAV.has(n.to))
    && (!NAV_PAGE[n.to] || !kids.length || kids.some((k) => !k.pagesOff?.includes(NAV_PAGE[n.to]))));
  return (
    <nav className={className} aria-label="Main">
      {className === 'rail' && (
        <div className="brand" title="Den Duty">
          <RaccoonAvatar variant={who?.user?.avatar} size={56} />
        </div>
      )}
      {shown.map((n) => (
        <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
          <span className="ico" aria-hidden>{n.ico}</span>
          {n.label}
        </NavLink>
      ))}
    </nav>
  );
}

export function App() {
  const { who, loading, homeId } = useApp();
  const loc = useLocation();

  // A link a parent shared with a therapist or doctor: open to whoever holds it.
  if (loc.pathname.startsWith('/share/')) return <SharePage token={loc.pathname.slice('/share/'.length)} />;
  if (loading) {
    return <div className="center-screen"><RaccoonAvatar variant="ninja" size={96} title="Loading" /></div>;
  }
  // The API reference is open to anyone (it describes the API, it doesn't use it).
  if (loc.pathname === '/api-docs') return <ApiDocs />;
  // The app download page is open to anyone, signed in or not.
  if (loc.pathname === '/download') return <DownloadsPage />;

  // A family tablet with no parent signed in: kids pick their avatar. Parents can still sign in on top.
  if (!who?.user && who?.device) {
    if (loc.pathname === '/login') return <Login onTablet />;
    if (who.kid) return <KidBoard />;
    // The family wall is the tablet's home page (a parent can switch it back to the picker); the picker stays at /picker.
    return loc.pathname === '/picker' ? <KidPicker wallLink /> : <FamilyWall />;
  }
  if (!who?.user) return <Login />;
  if (!homeId) return <HomeSetup />;

  return (
    <div className="layout">
      <Nav className="rail" />
      <main className="main">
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
      </main>
      <Nav className="bottom-bar" />
    </div>
  );
}
