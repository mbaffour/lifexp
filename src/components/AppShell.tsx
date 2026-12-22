import { useRef } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  BarChart3,
  CalendarDays,
  DatabaseBackup,
  Flame,
  Gauge,
  ListChecks,
  LineChart,
  NotebookText,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Timer,
  Trophy,
  Menu,
  X,
} from 'lucide-react';
import { undoLastAction } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { useToast } from './Toast';
import { XPBar } from './XPBar';

const nav = [
  { to: '/app', label: 'Dashboard', icon: Gauge, end: true },
  { to: '/app/planner', label: 'Planner', icon: ListChecks },
  { to: '/app/habits', label: 'Habits', icon: Flame },
  { to: '/app/time', label: 'Time', icon: Timer },
  { to: '/app/focus', label: 'Focus', icon: Sparkles },
  { to: '/app/metrics', label: 'Metrics', icon: LineChart },
  { to: '/app/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/app/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/app/achievements', label: 'Awards', icon: Trophy },
  { to: '/app/reports', label: 'Reports', icon: NotebookText },
  { to: '/app/backup', label: 'Backup', icon: DatabaseBackup },
  { to: '/app/settings', label: 'Settings', icon: Settings },
];

export function AppShell() {
  const data = useLifeData();
  const toast = useToast();
  const navigate = useNavigate();
  const menu = useRef<HTMLDialogElement>(null);
  const location = useLocation();
  const primary = nav.slice(0, 4);
  const secondary = nav.slice(4);
  const profile = data?.profile;
  const stats = data?.stats;

  const undo = async () => {
    const result = await undoLastAction();
    toast(result.message, result.undone ? 'info' : 'warning');
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand-block" onClick={() => navigate('/')} aria-label="Go to LifeXP landing page">
          <span className="brand-mark">XP</span>
          <span>
            <strong>LifeXP</strong>
            <small>Track your life. Level it up.</small>
          </span>
        </button>
        <nav className="desktop-nav" aria-label="LifeXP navigation">
          {nav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? 'active' : '')}>
              <item.icon size={18} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          {stats ? <XPBar totalXP={stats.totalXP} /> : null}
          <div className="privacy-chip">
            <ShieldCheck size={16} />
            <span>Local only</span>
          </div>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div>
            <p className="micro">Every tiny action counts.</p>
            <h1>Welcome back{profile?.displayName ? `, ${profile.displayName}` : ''}</h1>
          </div>
          <div className="topbar-actions">
            <button className="btn small ghost" onClick={undo} title="Undo last tracked action">
              <RotateCcw size={15} />
              Undo
            </button>
          <div className="profile-pill">
            <span>{profile?.avatar ?? '🧭'}</span>
            <div>
              <strong>{stats?.currentRank ?? 'Newcomer'}</strong>
              <small>{stats?.coins ?? 0} coins</small>
            </div>
          </div>
          </div>
        </header>
        <Outlet />
      </div>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {primary.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} aria-label={item.label}>
            <item.icon size={20} />
            <span>{item.end ? 'Today' : item.label}</span>
          </NavLink>
        ))}
        <button className={secondary.some(item => item.to === location.pathname) ? 'active' : ''} aria-label="More tools" aria-haspopup="dialog" onClick={() => menu.current?.showModal()}><Menu size={21} /><span>More</span></button>
      </nav>
      <dialog ref={menu} className="tools-sheet" aria-labelledby="tools-title">
        <div className="sheet-content">
          <header><div><p className="micro">LifeXP</p><h2 id="tools-title">Your tools</h2></div><button className="btn" aria-label="Close tools" onClick={() => menu.current?.close()}><X size={20}/></button></header>
          <nav className="tools-grid" aria-label="Additional tools">
            {secondary.map(item => <NavLink key={item.to} to={item.to} onClick={() => menu.current?.close()}><item.icon size={22}/><span>{item.label}</span></NavLink>)}
          </nav>
          <p className="privacy-chip"><ShieldCheck size={16}/> Stored on this device</p>
        </div>
      </dialog>
    </div>
  );
}
