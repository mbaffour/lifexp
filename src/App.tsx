import { Suspense, lazy, useEffect, type ComponentType, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/Toast';
import { ensureBootstrap } from './db/lifexpDb';
import { useLifeData } from './hooks/useLifeData';
import { Landing } from './pages/Landing';
import { fetchQuietly } from './utils/freshPages';
import { applyLook } from './utils/look';

/** Pages arrive one at a time, then the rest while nothing else is going on. */
const loaders: (() => Promise<unknown>)[] = [];
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  loaders.push(load);
  return lazy(() => load().then((module) => ({ default: module[name] })));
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

  if (!data) return <main className="setup-screen"><div className="loader">Loading LifeXP...</div></main>;
  if (!data.settings?.setupComplete) return <Setup />;
  return children;
}
