import { showBadge } from '../utils/badge';
import { allMarks, contextOf, waitingOn } from '../utils/habits';
import { dueOf } from '../utils/todos';
import { useCallback, Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Brain,
  CalendarDays,
  DatabaseBackup,
  Flag, Flame,
  House,
  LineChart,
  ListChecks,
  Menu,
  NotebookText,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  Snowflake,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import { undoLastAction, unlockAchievements } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { useProgress } from '../hooks/useProgress';
import { useSheet } from '../hooks/useSheet';
import { longDay, todayKey } from '../utils/dates';
import { QuickBox } from './QuickBox';
import { plural } from '../utils/format';
import { fill } from '../utils/motion';
import { newlyEarned } from '../utils/progression';
import { clearOffers, flipLast } from '../utils/undo';
import { useToast } from './Toast';
import { UndoSheet } from './UndoSheet';
import { RankCrest } from './RankCrest';
import { TimerBar } from './TimerBar';
import { Celebrations } from './Celebrations';

type NavItem = { to: string; label: string; icon: typeof House; end?: boolean };

const groups: { label?: string; items: NavItem[] }[] = [
  {
    items: [
      { to: '/app', label: 'Today', icon: House, end: true },
      { to: '/app/planner', label: 'Planner', icon: ListChecks },
      { to: '/app/habits', label: 'Habits', icon: Flame },
      { to: '/app/challenges', label: 'Challenges', icon: Flag },
    ],
  },
  {
    label: 'Track',
    items: [
      { to: '/app/time', label: 'Time', icon: Timer },
      { to: '/app/focus', label: 'Focus', icon: Brain },
      { to: '/app/metrics', label: 'Metrics', icon: LineChart },
      { to: '/app/calendar', label: 'Calendar', icon: CalendarDays },
    ],
  },
  {
    label: 'Look back',
    items: [
      { to: '/app/achievements', label: 'Progress', icon: Trophy },
      { to: '/app/analytics', label: 'Analytics', icon: BarChart3 },
      { to: '/app/reports', label: 'Review', icon: NotebookText },
    ],
  },
  {
    label: 'Data',
    items: [
      { to: '/app/backup', label: 'Backup', icon: DatabaseBackup },
      { to: '/app/settings', label: 'Settings', icon: Settings },
    ],
  },
];

const nav = groups.flatMap((g) => g.items);
const mobilePrimary = ['/app', '/app/planner', '/app/habits', '/app/time'];

function greeting(hour: number) {
  if (hour < 5) return 'Still up';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function AppShell() {
  const data = useLifeData();
  const progress = useProgress(data);
  const toast = useToast();
  const navigate = useNavigate();
  const { ref: menu, open: openMenu, close: closeMenu, sheet, grip } = useSheet({ auto: false });
  const location = useLocation();
  const [undoing, setUndoing] = useState(false), [quick, setQuick] = useState(false), linked = location.search.includes('quick');
  useEffect(() => {
    const open = (event: KeyboardEvent) => {
      const typing = (event.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]');
      if (!((event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) || (event.key === '/' && !typing)) || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      setQuick(true);
    };
    document.addEventListener('keydown', open);
    return () => document.removeEventListener('keydown', open);
  }, []);
  const profile = data?.profile;
  const stats = data?.stats;

  // A single day belongs to the calendar.
  const current = location.pathname.startsWith('/app/day') ? nav.find((item) => item.to === '/app/calendar')! : nav.find((item) => (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to))) ?? nav[0];
  const isToday = current.to === '/app';
  const firstName = profile?.displayName && profile.displayName !== 'Life Adventurer' ? profile.displayName.split(' ')[0] : '';
  const title = isToday ? `${greeting(new Date().getHours())}${firstName ? `, ${firstName}` : ''}` : current.label;

  // Unlock any stored award the logs now earn. Runs after every change to the data.
  const earnedIds = progress && data ? newlyEarned(data.achievements, progress.ctx).map((a) => a.id).join(',') : '';
  useEffect(() => {
    if (!earnedIds) return;
    void unlockAchievements(earnedIds.split(','));
  }, [earnedIds]);

  // What is left today, for the number on the app's icon.
  const today = todayKey(), left = data?.settings?.setupComplete ? waitingOn(data.habits, allMarks(data.habits, data.habitCompletions), today, contextOf(data)) + data.todoItems.filter((todo) => dueOf(todo) === today && (todo.status === 'open' || todo.status === 'inProgress')).length : 0;
  useEffect(() => showBadge(left), [left]);

  const undo = useCallback(async function back(redo = false): Promise<void> {
    const step = await flipLast(redo);
    if (step) return step.why ? toast(`${step.say}: ${step.why.charAt(0).toLowerCase()}${step.why.slice(1)}.`, 'warning') : toast(`${redo ? 'Put back' : 'Undone'}: ${step.say}`, 'info', () => back(!redo), redo ? 'Undo' : 'Put back');
    if (redo) return toast('There is nothing to put back.', 'info');
    // What was logged before the list began.
    const result = await undoLastAction();
    toast(result.message, result.undone ? 'info' : 'warning');
  }, [toast]);
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'z' || !(event.metaKey || event.ctrlKey) || event.altKey || (event.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      void undo(event.shiftKey);
    };
    document.addEventListener('keydown', keys);
    return () => document.removeEventListener('keydown', keys);
  }, [undo]);

  const streak = progress?.streak;
  const level = progress?.level;
  const primary = nav.filter((item) => mobilePrimary.includes(item.to));
  const secondary = nav.filter((item) => !mobilePrimary.includes(item.to));

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Sidebar">
        <button className="brand-block" onClick={() => navigate('/')} aria-label="XP LifeXP, front page">
          <span className="brand-mark">XP</span>
          <strong>LifeXP</strong>
        </button>
        <nav className="desktop-nav" aria-label="LifeXP navigation">
          {groups.map((group, index) => (
            <div key={group.label ?? index} className="nav-group">
              {group.label ? <p className="nav-label">{group.label}</p> : null}
              {group.items.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? 'active' : '')}>
                  <item.icon size={18} />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        {stats && level ? (
          <NavLink to="/app/achievements" className="profile-card" title="Open progress">
            {progress?.xpEnabled ? <RankCrest level={level.level} size={40} /> : null}
            <span className="profile-text">
              <strong>{profile?.displayName ?? '\u00a0'}</strong>
              <small>{progress?.xpEnabled ? `${level.currentRank} · ${plural(stats.coins, 'coin')}` : `${plural(progress?.streak.current ?? 0, 'day')} in a row`}</small>
              {progress?.xpEnabled ? <span className="bar"><span style={fill(level.progress)} /></span> : null}
            </span>
          </NavLink>
        ) : null}
        <PrivacyChip />
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-title">
            {isToday ? <p className="topbar-date">{longDay(todayKey())}</p> : null}
            <h1>{isToday && !profile ? '\u00a0' : title}</h1>
          </div>
          <div className="topbar-actions">
            {streak ? (
              <NavLink
                to="/app/achievements"
                className={`streak-chip flame-${progress?.flame.id} ${streak.activeToday ? 'lit' : streak.atRisk ? 'at-risk' : ''}`}
                title={`${streak.current}-day streak, ${progress?.flame.name}${streak.freezes ? `, ${streak.freezes} freeze${streak.freezes > 1 ? 's' : ''} banked` : ''}`}
                aria-label={`${streak.current} day streak${streak.atRisk ? ', log something today to keep it' : ''}`}
              >
                <Flame size={16} />
                <b>{streak.current}</b>
                {streak.freezes ? <span className="freeze"><Snowflake size={12} />{streak.freezes}</span> : null}
              </NavLink>
            ) : null}
            {level && progress?.xpEnabled ? (
              <NavLink to="/app/achievements" className="level-chip" aria-label={`Level ${level.level}, ${Math.round(level.progress)} percent to next level`}>
                <RankCrest level={level.level} size={22} />
                <span className="level-chip-bar"><span style={fill(level.progress)} /></span>
              </NavLink>
            ) : null}
            <button className="quick-open" onClick={() => setQuick(true)} aria-label="Quick add" aria-keyshortcuts="Control+K Meta+K" title="Quick add"><Plus size={18} /><span>Quick add</span><kbd>{/Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K'}</kbd></button>
            <button className="icon-btn undo-btn" onClick={() => { clearOffers(); setUndoing(true); }} title="Undo" aria-label="Undo" aria-haspopup="dialog">
              <RotateCcw size={17} />
            </button>
          </div>
        </header>
        <TimerBar settings={data?.settings} title={isToday ? 'LifeXP' : `${current.label} · LifeXP`} />
        <Suspense fallback={<main className="page" />}><Outlet /></Suspense>
      </div>

      <nav className="mobile-nav" aria-label="Main sections">
        {primary.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} aria-label={item.label}>
            <item.icon size={21} />
            <span>{item.label}</span>
          </NavLink>
        ))}
        <button
          className={secondary.some((item) => location.pathname.startsWith(item.to)) ? 'active' : ''}
          aria-label="More sections"
          aria-haspopup="dialog"
          onClick={openMenu}
        >
          <Menu size={21} />
          <span>More</span>
        </button>
      </nav>
      <dialog ref={menu} className="tools-sheet" aria-labelledby="tools-title" {...sheet}>
        <div className="sheet-content">
          <header {...grip}>
            <h2 id="tools-title">More</h2>
            <button className="icon-btn" aria-label="Close" onClick={closeMenu}><X size={18} /></button>
          </header>
          <nav className="tools-grid" aria-label="More sections">
            {secondary.map((item) => (
              <NavLink key={item.to} to={item.to} onClick={closeMenu}>
                <item.icon size={20} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
          <PrivacyChip />
        </div>
      </dialog>

      {undoing ? <UndoSheet onClose={() => setUndoing(false)} /> : null}
      {(quick || linked) && data ? <QuickBox data={data} places={nav.map(({ to, label }) => ({ to, label }))} onUndo={() => void undo()} onClose={() => { setQuick(false); if (linked && window.location.hash.includes('quick')) navigate(location.pathname, { replace: true }); }} /> : null}
      {progress && data?.settings ? <Celebrations progress={progress} achievements={data.achievements} settings={data.settings} /> : null}
    </div>
  );
}

/** Where the records are, in a few words. */
function PrivacyChip() {
  return <p className="privacy-chip"><ShieldCheck size={14} /> Stored only on this device</p>;
}
