import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { flushSync } from 'react-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider, useToast } from './components/Toast';
import { ensureBootstrap } from './db/lifexpDb';
import { useLifeData } from './hooks/useLifeData';
import { Landing } from './pages/Landing';
import { bring } from './sync/server';
import { fetchQuietly } from './utils/freshPages';
import { applyLook } from './utils/look';
import { turnOf, turnPage } from './utils/motion';

/** Pages arrive one at a time, then the rest while nothing else is going on. */
const loaders: (() => Promise<unknown>)[] = [];
type Page<P> = ComponentType<P> & { load: () => Promise<unknown> };
function page<K extends string, P extends object = object>(load: () => Promise<Record<K, ComponentType<P>>>, name: K): Page<P> {
  let Here: ComponentType<P> | undefined;
  const get = () => load().then((module) => {
    // While pages are fetched ahead, one that fails to load comes back empty.
    if (!module) throw new Error('Load failed');
    return { default: (Here = module[name]) };
  });
  const Later = lazy(get);
  loaders.push(get);
  // A page that is already here is drawn at once. `lazy` alone would leave a blank moment even then.
  const Shown = (props: P) => { const [Content] = useState<ComponentType<P>>(() => Here ?? (Later as unknown as ComponentType<P>)); return <Content {...props} />; };
  return Object.assign(Shown, { load: get });
}
const AppShell = page(() => import('./components/AppShell'), 'AppShell');
const Dashboard = page(() => import('./pages/Dashboard'), 'Dashboard');
const Setup = page(() => import('./pages/Setup'), 'Setup');
const Achievements = page(() => import('./pages/Achievements'), 'Achievements');
const Analytics = page(() => import('./pages/Analytics'), 'Analytics');
const BackupRestore = page(() => import('./pages/BackupRestore'), 'BackupRestore');
const Calendar = page(() => import('./pages/Calendar'), 'Calendar');
const Challenges = page(() => import('./pages/Challenges'), 'Challenges');
const DayPage = page(() => import('./pages/DayPage'), 'DayPage');
const Feedback = page(() => import('./pages/Feedback'), 'Feedback');
const FocusMode = page(() => import('./pages/FocusMode'), 'FocusMode');
const Guide = page(() => import('./pages/Guide'), 'Guide');
const Habits = page(() => import('./pages/Habits'), 'Habits');
const LifeMetrics = page(() => import('./pages/LifeMetrics'), 'LifeMetrics');
const Planner = page(() => import('./pages/Planner'), 'Planner');
const Reports = page(() => import('./pages/Reports'), 'Reports');
const Settings = page(() => import('./pages/Settings'), 'Settings');
const SubjectPage = page(() => import('./pages/SubjectPage'), 'SubjectPage');
const ShareGallery = page(() => import('./pages/ShareGallery'), 'ShareGallery');
const TimeTracker = page(() => import('./pages/TimeTracker'), 'TimeTracker');

/** The page an address opens, so it can be fetched before anything on screen changes. */
const PAGES: Record<string, Page<object>> = { '': Dashboard, planner: Planner, habits: Habits, challenges: Challenges, time: TimeTracker, focus: FocusMode, metrics: LifeMetrics, calendar: Calendar, day: DayPage, analytics: Analytics, achievements: Achievements, reports: Reports, backup: BackupRestore, settings: Settings };
const pageAt = (path: string): Page<object> | undefined => {
  const [, first, second = '', third] = path.split('/');
  return first === 'guide' ? Guide : first === 'feedback' ? Feedback : first !== 'app' ? undefined : third && (second === 'habits' || second === 'metrics') ? SubjectPage : PAGES[second];
};
// The first page and the frame around it, while the records are being read.
const opened = window.location.hash.slice(1).split('?')[0];
if (opened.startsWith('/app')) { void AppShell.load().catch(() => undefined); void pageAt(opened)?.load().catch(() => undefined); }

/** Where each page was left, by its place in the browser's history. */
const left = new Map<string, number>();
/** The name of this place in the history. An address typed by hand has none, so it gets one. */
function placeName(): string {
  const state = window.history.state as { key?: string; place?: string } | null, known = state?.key ?? state?.place;
  if (known) return known;
  const place = Math.random().toString(36).slice(2);
  window.history.replaceState({ ...state, place }, '');
  return place;
}

/**
 * Shows the address a moment after it changes: once the next page is here, so there is never a blank
 * one in between. Going Back returns to where that page was left. A new page starts at the top.
 */
function Pages({ children }: { children: ReactNode }) {
  const location = useLocation(), kind = useNavigationType();
  const [shown, setShown] = useState(location), here = useRef('');
  // The same page with something else to show, such as a sheet or a filter, changes at once.
  if (location !== shown && location.pathname === shown.pathname) setShown(location);

  useLayoutEffect(() => {
    const name = placeName();
    if (location.pathname === shown.pathname) { here.current = name; return undefined; }
    let wanted = true;
    const next = pageAt(location.pathname), from = pageAt(shown.pathname);
    const change = () => {
      left.set(here.current, window.scrollY);
      here.current = name;
      const stay = kind === 'REPLACE' && next === from ? window.scrollY : 0;
      setShown(location);
      return () => window.scrollTo(0, left.get(name) ?? stay);
    };
    void (next?.load() ?? Promise.resolve()).catch(() => undefined).then(() => {
      if (!wanted) return;
      if (next === from) { flushSync(change)(); return; }
      let place = () => {};
      turnPage(turnOf(shown.pathname, location.pathname), () => { place = change(); }, () => place());
    });
    return () => { wanted = false; };
  }, [location, shown, kind]);

  return <Routes location={shown}>{children}</Routes>;
}

export default function App() {
  useEffect(() => {
    ensureBootstrap();
  }, []);

  return (
    <ErrorBoundary>
      <ToastProvider>
        <HashRouter>
          <Suspense fallback={null}>
          <Pages>
            <Route path="/" element={<Landing />} />
            <Route path="/guide" element={<Guide />} />
            <Route path="/feedback" element={<Feedback />} />
            <Route path="/app" element={<RequireSetup><AppShell /></RequireSetup>}>
              <Route index element={<Dashboard />} />
              <Route path="planner" element={<Planner />} />
              <Route path="habits" element={<Habits />} />
              <Route path="habits/:id" element={<SubjectPage />} />
              <Route path="metrics/:id" element={<SubjectPage />} />
              <Route path="time" element={<TimeTracker />} />
              <Route path="focus" element={<FocusMode />} />
              <Route path="metrics" element={<LifeMetrics />} />
              <Route path="calendar" element={<Calendar />} />
              <Route path="day/:date" element={<DayPage />} />
              <Route path="analytics" element={<Analytics />} />
              <Route path="challenges" element={<Challenges />} />
              <Route path="achievements" element={<Achievements />} />
              <Route path="achievements/share" element={<ShareGallery />} />
              <Route path="reports" element={<Reports />} />
              <Route path="backup" element={<BackupRestore />} />
              <Route path="settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Pages>
          </Suspense>
        </HashRouter>
      </ToastProvider>
    </ErrorBoundary>
  );
}

function RequireSetup({ children }: { children: ReactNode }) {
  const data = useLifeData();
  const theme = data?.settings?.theme, accent = data?.settings?.accentColor;
  useEffect(() => (theme && accent ? applyLook(theme, accent) : undefined), [theme, accent]);
  useEffect(() => {
    const later = window.setTimeout(() => void fetchQuietly(loaders), 1500);
    return () => window.clearTimeout(later);
  }, []);

  const { search } = useLocation(), navigate = useNavigate(), toast = useToast(), settings = data?.settings;
  // A link from another device brings a sync code. Take it out of the address before anything else.
  const joining = search.includes('join='), ready = settings ? Boolean(settings.setupComplete) : undefined;
  useEffect(() => {
    if (joining && ready !== undefined && bring(search)) navigate(ready ? '/app/settings#sync' : '/app', { replace: true });
  }, [joining, ready, search, navigate]);
  // "Try it with sample data" on the front page, pressed by someone who has records of their own.
  const keep = search.includes('sample') && settings?.setupComplete && !settings.demo;
  useEffect(() => {
    if (!keep) return;
    navigate('/app', { replace: true });
    toast('You have your own records here, so the sample was not opened.', 'info');
  }, [keep, navigate, toast]);

  // Until the records have been read nobody knows whether this person is new. Setup must wait for that:
  // it replaces everything, so showing it a moment too early once cost people their records.
  if (joining || !data?.settings) return <main className="setup-screen"><div className="loader" role="status">Loading LifeXP...</div></main>;
  if (!data.settings.setupComplete) return <Setup />;
  return children;
}
