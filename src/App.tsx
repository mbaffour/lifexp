import { Suspense, lazy, useEffect, type ComponentType, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider, useToast } from './components/Toast';
import { ensureBootstrap } from './db/lifexpDb';
import { useLifeData } from './hooks/useLifeData';
import { Landing } from './pages/Landing';
import { bring } from './sync/server';
import { fetchQuietly } from './utils/freshPages';
import { applyLook } from './utils/look';

/** Pages arrive one at a time, then the rest while nothing else is going on. */
const loaders: (() => Promise<unknown>)[] = [];
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  loaders.push(load);
  return lazy(() => load().then((module) => {
    // While pages are fetched ahead, one that fails to load comes back empty.
    if (!module) throw new Error('Load failed');
    return { default: module[name] };
  }));
}
const AppShell = page(() => import('./components/AppShell'), 'AppShell');
const Dashboard = page(() => import('./pages/Dashboard'), 'Dashboard');
const Setup = page(() => import('./pages/Setup'), 'Setup');
const Achievements = page(() => import('./pages/Achievements'), 'Achievements');
const Analytics = page(() => import('./pages/Analytics'), 'Analytics');
const BackupRestore = page(() => import('./pages/BackupRestore'), 'BackupRestore');
const Calendar = page(() => import('./pages/Calendar'), 'Calendar');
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

export default function App() {
  useEffect(() => {
    ensureBootstrap();
  }, []);

  return (
    <ErrorBoundary>
      <ToastProvider>
        <HashRouter>
          <Suspense fallback={null}>
          <Routes>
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
              <Route path="achievements" element={<Achievements />} />
              <Route path="achievements/share" element={<ShareGallery />} />
              <Route path="reports" element={<Reports />} />
              <Route path="backup" element={<BackupRestore />} />
              <Route path="settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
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
  if (joining || !data?.settings) return <main className="setup-screen"><div className="loader">Loading LifeXP...</div></main>;
  if (!data.settings.setupComplete) return <Setup />;
  return children;
}
