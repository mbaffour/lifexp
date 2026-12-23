import { useEffect, useState, type FormEvent } from 'react';
import { Copy, Pause, Play, Plus, Square, Trash2 } from 'lucide-react';
import { db, addXP, updateStats, uuid } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { useToast } from '../components/Toast';
import { RowMenu } from '../components/RowMenu';
import { categoryColor, sumTimeByCategory } from '../utils/analytics';
import { dateKey, prettyDate, prettyTime, todayKey } from '../utils/dates';
import type { TimerMode } from '../types';

type ActiveTimer = { id: string; title: string; categoryId: string; start: string; elapsed: number; running: boolean; mode: TimerMode };
const TIMER_KEY = 'lifexp.activeTimer.v1';

function loadTimer(): ActiveTimer | null {
  try {
    const raw = localStorage.getItem(TIMER_KEY);
    return raw ? (JSON.parse(raw) as ActiveTimer) : null;
  } catch {
    return null;
  }
}

export function TimeTracker() {
  const data = useLifeData();
  const toast = useToast();
  // A running timer survives leaving the page or closing the tab.
  const [active, setActiveState] = useState<ActiveTimer | null>(loadTimer);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [timerTitle, setTimerTitle] = useState('');
  const [timerCategory, setTimerCategory] = useState('');
  const [manual, setManual] = useState({ title: '', categoryId: '', date: todayKey(), minutes: 30, tags: '', notes: '' });
  const [showManual, setShowManual] = useState(false);

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  const setActive = (next: ActiveTimer | null) => {
    setActiveState(next);
    try {
      if (next) localStorage.setItem(TIMER_KEY, JSON.stringify(next));
      else localStorage.removeItem(TIMER_KEY);
    } catch {
      /* private mode: the timer simply won't persist */
    }
  };

  if (!data) return null;
  const firstCategory = data.categories[0]?.id || '';
  const elapsed = active ? active.elapsed + (active.running ? Math.max(0, Math.floor((nowMs - new Date(active.start).getTime()) / 1000)) : 0) : 0;
  const today = todayKey();
  const todayEntries = data.timeEntries.filter((e) => dateKey(e.startTime) === today);
  const todayMinutes = todayEntries.reduce((s, e) => s + e.durationMinutes, 0);
  const categoryTotals = sumTimeByCategory(data.timeEntries.slice(0, 200), data.categories);

  const startTimer = (mode: TimerMode = 'stopwatch') => {
    if (active) return toast('A timer is already running. Stop it first.', 'warning');
    setActive({ id: uuid('timer_'), title: timerTitle || (mode === 'pomodoro' ? 'Pomodoro' : 'Focus session'), categoryId: timerCategory || firstCategory, start: new Date().toISOString(), elapsed: 0, running: true, mode });
  };

  const togglePause = () => {
    if (!active) return;
    if (active.running) setActive({ ...active, running: false, elapsed });
    else setActive({ ...active, running: true, start: new Date().toISOString() });
  };

  const stopTimer = async () => {
    if (!active) return;
    const end = new Date();
    const durationMinutes = Math.max(1, Math.round(elapsed / 60));
    const saved = await saveEntry({
      title: active.title,
      categoryId: active.categoryId,
      startTime: new Date(end.getTime() - elapsed * 1000).toISOString(),
      endTime: end.toISOString(),
      durationMinutes,
      mode: active.mode,
      tags: active.mode === 'pomodoro' ? ['pomodoro'] : ['timer'],
      notes: '',
    });
    if (saved) setActive(null);
  };

  const saveManual = async (event: FormEvent) => {
    event.preventDefault();
    const start = new Date(`${manual.date}T09:00:00`);
    const end = new Date(start.getTime() + Number(manual.minutes) * 60000);
    const saved = await saveEntry({
      title: manual.title || 'Manual entry',
      categoryId: manual.categoryId || firstCategory,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      durationMinutes: Number(manual.minutes),
      mode: 'manual',
      tags: manual.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
      notes: manual.notes,
    });
    if (saved) {
      setManual((current) => ({ ...current, title: '', notes: '', tags: '' }));
      setShowManual(false);
    }
  };

  const saveEntry = async (entry: { title: string; categoryId: string; startTime: string; endTime: string; durationMinutes: number; mode: TimerMode; tags: string[]; notes: string }) => {
    const overlaps = data.timeEntries.some((existing) => new Date(entry.startTime) < new Date(existing.endTime) && new Date(entry.endTime) > new Date(existing.startTime));
    if (overlaps && !window.confirm('This overlaps an existing time entry. Save anyway?')) return false;
    const id = uuid('time_');
    await db.timeEntries.add({
      id,
      title: entry.title,
      categoryId: entry.categoryId,
      tags: entry.tags,
      startTime: entry.startTime,
      endTime: entry.endTime,
      durationMinutes: entry.durationMinutes,
      timerMode: entry.mode,
      mode: entry.mode,
      notes: entry.notes,
      focusScore: entry.mode === 'manual' ? undefined : 8,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const xp = Math.max(5, Math.round(entry.durationMinutes / 5));
    await addXP(xp, 'time', id, `Tracked ${entry.title}`);
    const stats = await db.userStats.get('stats');
    await updateStats({ timeMinutesTracked: (stats?.timeMinutesTracked ?? 0) + entry.durationMinutes });
    toast(`Saved ${entry.durationMinutes} minutes. +${xp} XP`);
    return true;
  };

  const duplicate = async (id: string) => {
    const entry = data.timeEntries.find((item) => item.id === id);
    if (!entry) return;
    await db.timeEntries.add({ ...entry, id: uuid('time_'), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    toast('Time entry duplicated.');
  };

  const activeCategory = data.categories.find((c) => c.id === active?.categoryId);

  return (
    <main className="page">
      <section className={`card timer-card ${active?.running ? 'running' : ''}`}>
        <div className="timer-left">
          {active ? (
            <p className="timer-label"><span className="dot" style={{ background: activeCategory?.color }} /> {active.title} · {activeCategory?.name}</p>
          ) : (
            <div className="timer-inputs">
              <input value={timerTitle} onChange={(e) => setTimerTitle(e.target.value)} placeholder="What are you working on?" aria-label="Timer title" />
              <select value={timerCategory || firstCategory} onChange={(e) => setTimerCategory(e.target.value)} aria-label="Category">
                {data.categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
              </select>
            </div>
          )}
          <div className="timer-display" aria-live="polite">{formatElapsed(elapsed)}</div>
          <p className="faint">{Math.floor(todayMinutes / 60)}h {todayMinutes % 60}m tracked today · {todayEntries.length} entries</p>
        </div>
        <div className="timer-actions">
          {!active ? (
            <>
              <button className="btn primary lg" onClick={() => startTimer('stopwatch')}><Play size={18} /> Start</button>
              <button className="btn lg" onClick={() => startTimer('pomodoro')}><Play size={18} /> Pomodoro</button>
            </>
          ) : (
            <>
              <button className="btn lg" onClick={togglePause}>{active.running ? <><Pause size={18} /> Pause</> : <><Play size={18} /> Resume</>}</button>
              <button className="btn primary lg" onClick={stopTimer}><Square size={16} /> Stop and save</button>
            </>
          )}
        </div>
      </section>

      <div className="two-col">
        <section className="card">
          <header className="card-head">
            <h2>Recent entries</h2>
            <button className="btn small" onClick={() => setShowManual((v) => !v)} aria-expanded={showManual}><Plus size={15} /> Add manually</button>
          </header>
          {showManual ? (
            <form className="form-grid inset" onSubmit={saveManual}>
              <label className="span-3">Title<input autoFocus value={manual.title} onChange={(e) => setManual({ ...manual, title: e.target.value })} placeholder="Research block" /></label>
              <label>Category<select value={manual.categoryId || firstCategory} onChange={(e) => setManual({ ...manual, categoryId: e.target.value })}>{data.categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}</select></label>
              <label>Date<input type="date" value={manual.date} onChange={(e) => setManual({ ...manual, date: e.target.value })} /></label>
              <label>Minutes<input type="number" min="1" value={manual.minutes} onChange={(e) => setManual({ ...manual, minutes: Number(e.target.value) })} /></label>
              <label className="span-2">Tags<input value={manual.tags} onChange={(e) => setManual({ ...manual, tags: e.target.value })} placeholder="deep-work, writing" /></label>
              <label>Notes<input value={manual.notes} onChange={(e) => setManual({ ...manual, notes: e.target.value })} placeholder="Optional" /></label>
              <div className="form-actions span-3">
                <button type="button" className="btn ghost" onClick={() => setShowManual(false)}>Cancel</button>
                <button className="btn primary"><Plus size={16} /> Save entry</button>
              </div>
            </form>
          ) : null}
          <ul className="list">
            {data.timeEntries.slice(0, 30).map((entry) => (
              <li key={entry.id} className="row">
                <span className="dot lg" style={{ background: categoryColor(data.categories, entry.categoryId) }} />
                <span className="row-main">
                  <strong>{entry.title}</strong>
                  <small>{prettyDate(entry.startTime)} · {prettyTime(entry.startTime)} to {prettyTime(entry.endTime)}{entry.tags.length ? ` · ${entry.tags.join(', ')}` : ''}</small>
                </span>
                <span className="row-num">{entry.durationMinutes}<small> min</small></span>
                <RowMenu
                  items={[
                    { label: 'Duplicate', icon: <Copy size={16} />, onSelect: () => void duplicate(entry.id) },
                    { label: 'Delete', icon: <Trash2 size={16} />, danger: true, onSelect: () => window.confirm('Delete this time entry?') && db.timeEntries.delete(entry.id).then(() => toast('Time entry deleted.')) },
                  ]}
                />
              </li>
            ))}
          </ul>
          {!data.timeEntries.length ? <div className="empty"><p>No tracked time yet. Start with ten honest minutes.</p></div> : null}
        </section>

        <section className="card">
          <header className="card-head"><h2>By category</h2><span className="count">Recent entries</span></header>
          <div className="summary-bars">
            {categoryTotals.slice(0, 8).map((item) => (
              <div key={item.id}>
                <span>{item.name}</span>
                <div><span style={{ width: `${Math.min(100, (item.minutes / Math.max(1, categoryTotals[0]?.minutes ?? 1)) * 100)}%`, background: item.color }} /></div>
                <strong>{item.hours}h</strong>
              </div>
            ))}
          </div>
          {!categoryTotals.length ? <div className="empty"><p>Your split by category shows up after the first entry.</p></div> : null}
        </section>
      </div>
    </main>
  );
}

function formatElapsed(seconds: number) {
  const hours = Math.floor(seconds / 3600).toString().padStart(2, '0');
  const minutes = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
  const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${hours}:${minutes}:${secs}`;
}
