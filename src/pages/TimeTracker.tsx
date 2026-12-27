import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Brain, Pause, Pencil, Play, Plus, Square, Trash2, X } from 'lucide-react';
import { format } from 'date-fns';
import { uuid } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { useToast } from '../components/Toast';
import { Glide } from '../components/Glide';
import { RowMenu } from '../components/RowMenu';
import { TimeSheet } from '../components/TimeSheet';
import type { TimeEntry } from '../types';
import { deleteTime, saveTime, type TimeDraft } from '../utils/actions';
import { categoryColor, sumTimeByCategory } from '../utils/analytics';
import { addDaysToKey, dateKey, prettyTime, todayKey } from '../utils/dates';
import { plural } from '../utils/format';
import { LONG, clock, clockNow, getFocus, setStopwatch, spell, stopwatchSeconds, useStopwatch } from '../utils/timer';
import { dayWord, plainCategory } from '../utils/todos';

type Editing = { entry?: TimeEntry; draft: TimeDraft; hint?: string; fromTimer?: boolean };

export function TimeTracker() {
  const data = useLifeData();
  const toast = useToast();
  const navigate = useNavigate();
  const active = useStopwatch();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [title, setTitle] = useState('');
  const [picked, setPicked] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [showing, setShowing] = useState(14);
  const running = Boolean(active?.running);

  useEffect(() => {
    if (!running) return undefined;
    const interval = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(interval);
  }, [running]);

  const days = useMemo(() => {
    const map = new Map<string, TimeEntry[]>();
    // They come newest first.
    (data?.timeEntries ?? []).forEach((entry) => { const day = dateKey(entry.startTime), own = map.get(day); if (own) own.push(entry); else map.set(day, [entry]); });
    return [...map];
  }, [data?.timeEntries]);

  if (!data) return null;
  const today = todayKey(), entries = data.timeEntries, latest = days[0]?.[1][0];
  const category = picked || entries.find((entry) => entry.title === title.trim())?.categoryId || latest?.categoryId || plainCategory(data.categories);
  const elapsed = active ? stopwatchSeconds(active, Math.max(nowMs, Date.parse(active.start))) : 0, forgotten = running && elapsed > LONG;
  const total = (list: TimeEntry[]) => list.reduce((sum, entry) => sum + entry.durationMinutes, 0);
  const month = entries.filter((entry) => dateKey(entry.startTime) > addDaysToKey(today, -30)), split = sumTimeByCategory(month, data.categories).filter((item) => item.minutes > 0);

  const start = (name = title.trim(), categoryId = category) => {
    if (active) return toast('A timer is already running. Stop it first.', 'warning');
    if (getFocus()) return toast('A focus session is running. Finish it first.', 'warning');
    setNowMs(clockNow());
    setStopwatch({ id: uuid('time_'), title: name || 'Tracked time', categoryId, start: new Date().toISOString(), elapsed: 0, running: true, mode: 'stopwatch' });
    window.scrollTo({ top: 0 });
  };
  const pause = () => active && setStopwatch(active.running ? { ...active, running: false, elapsed: stopwatchSeconds(active, Date.now()), pausedAt: new Date().toISOString() } : { ...active, running: true, start: new Date().toISOString(), pausedAt: undefined });
  /** Forgot to press start: move it back to when it really began. */
  const startedAt = (time: string) => {
    if (!active || !time) return;
    const moment = new Date(`${format(new Date(), 'yyyy-MM-dd')}T${time}`);
    if (moment.getTime() > Date.now()) moment.setDate(moment.getDate() - 1);
    setStopwatch({ ...active, start: moment.toISOString() });
    setNowMs(Date.now());
  };
  const stop = async () => {
    if (!active) return;
    // Paused an hour ago and stopped now, it ended an hour ago.
    const now = active.running || !active.pausedAt ? Date.now() : Date.parse(active.pausedAt), seconds = stopwatchSeconds(active, now);
    const draft: TimeDraft = { title: active.title, categoryId: active.categoryId, startTime: new Date(now - seconds * 1000).toISOString(), endTime: new Date(now).toISOString(), durationMinutes: Math.max(1, Math.round(seconds / 60)), mode: 'stopwatch', tags: [], notes: '' };
    if (seconds > LONG) return setEditing({ draft, fromTimer: true, hint: `This timer ran for ${spell(draft.durationMinutes)}. If you finished earlier, change the end.` });
    const xp = await saveTime(draft, { id: active.id });
    setStopwatch(null);
    setTitle('');
    toast(`${spell(draft.durationMinutes)} saved.${xp ? ` +${xp} XP` : ''}`);
  };
  const add = () => {
    // Pick up where the last entry ended, if that was not long ago.
    const now = new Date(), last = latest ? new Date(latest.endTime) : null, gap = last ? now.getTime() - last.getTime() : Infinity;
    const from = last && gap > 60000 && gap < 4 * 3600000 ? last : new Date(now.getTime() - 30 * 60000);
    setEditing({ draft: { title: '', categoryId: category, startTime: from.toISOString(), endTime: now.toISOString(), durationMinutes: Math.round((now.getTime() - from.getTime()) / 60000), mode: 'manual', tags: [], notes: '' } });
  };

  return (
    <main className="page">
      <section className={`card timer-card ${running ? 'running' : ''}`}>
        <div className="timer-left">
          {active ? (
            <p className="timer-label"><span className="dot" style={{ background: categoryColor(data.categories, active.categoryId) }} /> {active.title} · {data.categories.find((item) => item.id === active.categoryId)?.name}</p>
          ) : (
            <div className="timer-inputs">
              <input value={title} list="timer-titles" onChange={(e) => { setTitle(e.target.value); setPicked(''); }} onKeyDown={(e) => { if (e.key === 'Enter') start(); }} placeholder="What are you working on?" aria-label="What are you working on?" />
              <datalist id="timer-titles">{[...new Set(entries.map((entry) => entry.title))].slice(0, 30).map((name) => <option key={name} value={name} />)}</datalist>
              <select value={category} onChange={(e) => setPicked(e.target.value)} aria-label="Category">{data.categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
            </div>
          )}
          <div className="timer-display" role="timer">{clock(elapsed)}</div>
          {active && active.elapsed === 0 ? <label className="timer-start">Started at <input type="time" value={format(new Date(active.start), 'HH:mm')} onChange={(e) => startedAt(e.target.value)} /></label> : null}
          {forgotten ? <p className="note">Still going? Stop it and you can set when you really finished.</p> : null}
        </div>
        <div className="timer-actions">
          {!active ? (
            <>
              <button className="btn primary lg" onClick={() => start()}><Play size={18} /> Start</button>
              <button className="btn lg" onClick={() => navigate('/app/focus', { state: { title: title.trim(), categoryId: category } })}><Brain size={18} /> Focus timer</button>
            </>
          ) : (
            <>
              <button className="btn lg" onClick={pause}>{active.running ? <><Pause size={18} /> Pause</> : <><Play size={18} /> Resume</>}</button>
              <button className="btn primary lg" onClick={() => void stop()}><Square size={16} /> Stop and save</button>
              <button className="icon-btn lg" aria-label="Discard timer" title="Discard timer" onClick={() => { if (elapsed < 60 || window.confirm(`Discard ${spell(Math.round(elapsed / 60))} without saving?`)) setStopwatch(null); }}><X size={18} /></button>
            </>
          )}
        </div>
      </section>

      <div className="two-col">
        <section className="card">
          <header className="card-head"><h2>Your time</h2><button className="btn small push" onClick={add}><Plus size={15} /> Add time</button></header>
          {days.slice(0, showing).map(([day, list]) => (
            <div key={day} className="day-list">
              <h3>{dayWord(day, today)} <span>{spell(total(list))}</span></h3>
              <Glide className="list">
                {list.map((entry) => (
                  <li key={entry.id} className="row">
                    <button className="row-hit" aria-label={`Edit ${entry.title}, ${prettyTime(entry.startTime)}`} onClick={() => setEditing({ entry, draft: entry })}>
                      <span className="dot lg" style={{ background: categoryColor(data.categories, entry.categoryId) }} />
                      <span className="row-main"><strong>{entry.title}</strong><small>{prettyTime(entry.startTime)} to {prettyTime(entry.endTime)}{entry.tags.filter((tag) => tag !== 'focus').length ? ` · ${entry.tags.filter((tag) => tag !== 'focus').join(', ')}` : ''}</small></span>
                      <span className="row-num">{spell(entry.durationMinutes)}</span>
                    </button>
                    <RowMenu label={`More for ${entry.title}`} items={[
                      { label: 'Start again', icon: <Play size={16} />, onSelect: () => void start(entry.title, entry.categoryId) },
                      { label: 'Edit', icon: <Pencil size={16} />, onSelect: () => setEditing({ entry, draft: entry }) },
                      { label: 'Delete', icon: <Trash2 size={16} />, danger: true, onSelect: () => { if (window.confirm('Delete this time?')) void deleteTime(entry).then(() => toast('Time deleted.', 'info')); } },
                    ]} />
                  </li>
                ))}
              </Glide>
            </div>
          ))}
          {days.length > showing ? <button className="btn small" onClick={() => setShowing(showing + 30)}>Show earlier days</button> : null}
          {!days.length ? <div className="empty"><p>No tracked time yet. Start the timer, or add time you already spent.</p></div> : null}
        </section>

        <section className="card">
          <header className="card-head"><h2>By category</h2><span className="count">Last 30 days</span></header>
          <div className="summary-bars">
            {split.slice(0, 8).map((item) => (
              <div key={item.id}>
                <span>{item.name}</span>
                <div><span style={{ width: `${(item.minutes / split[0].minutes) * 100}%`, background: item.color }} /></div>
                <strong>{spell(item.minutes)}</strong>
              </div>
            ))}
          </div>
          {split.length ? <p className="note">{spell(total(month))} over {plural(new Set(month.map((entry) => dateKey(entry.startTime))).size, 'day')}.</p> : <div className="empty"><p>Your split by category shows up after the first entry.</p></div>}
        </section>
      </div>
      {editing ? <TimeSheet key={editing.entry?.id ?? 'new'} {...editing} entries={entries} categories={data.categories} onSaved={() => { if (editing.fromTimer) { setStopwatch(null); setTitle(''); } }} onClose={() => setEditing(null)} /> : null}
    </main>
  );
}
