import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Bell, Coffee, Pause, Play, Square, X } from 'lucide-react';
import { uuid } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { useToast } from '../components/Toast';
import { ProgressRing } from '../components/ProgressRing';
import { saveFocus } from '../utils/actions';
import { dateKey, todayKey } from '../utils/dates';
import { plural } from '../utils/format';
import { clock, clockNow, focusLeft, getStopwatch, setFocus, spell, useFocus } from '../utils/timer';
import { plainCategory } from '../utils/todos';

const PRESETS = [15, 25, 50, 90];
const canAsk = () => 'Notification' in window && Notification.permission === 'default';

/** A focus session. It lives outside this page (see utils/timer), and TimerBar ends it on time. */
export function FocusMode() {
  const data = useLifeData();
  const toast = useToast();
  const wanted = (useLocation().state ?? {}) as { title?: string; categoryId?: string };
  const focus = useFocus();
  const [length, setLength] = useState('25');
  const [rest, setRest] = useState('5');
  const [title, setTitle] = useState(wanted.title ?? '');
  const [picked, setPicked] = useState(wanted.categoryId ?? '');
  const [now, setNow] = useState(() => Date.now());
  const [askable, setAskable] = useState(canAsk);
  const ticking = Boolean(focus && focus.phase !== 'paused');

  useEffect(() => {
    if (!ticking) return undefined;
    const interval = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [ticking]);

  if (!data) return null;
  const sessions = data.timeEntries.filter((entry) => entry.mode === 'focus' || entry.mode === 'pomodoro'), last = [...sessions].sort((a, b) => b.startTime.localeCompare(a.startTime))[0];
  const today = sessions.filter((entry) => dateKey(entry.startTime) === todayKey()), xpOn = data.settings?.xpEnabled !== false;
  const minutes = Math.min(600, Math.max(1, Math.round(Number(length)) || 25)), breakMinutes = Math.min(120, Math.max(0, Math.round(Number(rest)) || 0));
  const category = focus?.categoryId ?? (picked || last?.categoryId || plainCategory(data.categories));
  const phase = focus?.phase ?? 'idle';
  const left = focus ? focusLeft(focus, Math.max(now, focus.phase === 'paused' ? 0 : now)) : minutes * 60;
  const whole = (focus ? (phase === 'break' ? focus.breakMinutes : focus.minutes) : minutes) * 60, remaining = Math.min(left, whole);

  const start = () => {
    if (getStopwatch()) return toast('A timer is running. Stop it first.', 'warning');
    const at = clockNow();
    setNow(at);
    setFocus({ id: uuid('time_'), title: title.trim() || last?.title || 'Deep focus', categoryId: category, minutes, breakMinutes, phase: 'focus', startedAt: new Date(at).toISOString(), endAt: at + minutes * 60000, left: minutes * 60 });
  };
  const pause = () => focus && setFocus({ ...focus, phase: 'paused', left: focusLeft(focus, Date.now()) });
  const resume = () => { if (!focus) return; const at = Date.now(); setNow(at); setFocus({ ...focus, phase: 'focus', endAt: at + focus.left * 1000 }); };
  const finish = async () => {
    if (!focus) return;
    const saved = await saveFocus(focus);
    setFocus(null);
    toast(saved ? `${spell(saved.minutes)} of focus saved. +${saved.xp} XP` : 'Under a minute, so nothing was saved.', saved ? 'success' : 'info');
  };
  const discard = () => { if (whole - remaining < 60 || window.confirm('Discard this session without saving?')) setFocus(null); };

  return (
    <main className="page focus-page">
      <section className={`card focus-card phase-${phase}`}>
        {focus ? <h2 className="focus-name">{focus.title}</h2> : (
          <div className="focus-top">
            <input className="focus-title" value={title} list="focus-titles" onChange={(e) => setTitle(e.target.value)} placeholder={last?.title ?? 'Deep focus'} aria-label="What are you focusing on?" />
            <datalist id="focus-titles">{[...new Set([...data.todoItems.filter((todo) => todo.status === 'open').map((todo) => todo.title), ...sessions.map((entry) => entry.title)])].slice(0, 30).map((name) => <option key={name} value={name} />)}</datalist>
            <select value={category} onChange={(e) => setPicked(e.target.value)} aria-label="Category">{data.categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          </div>
        )}

        <ProgressRing value={whole ? ((whole - remaining) / whole) * 100 : 0} size={280} stroke={14} color={phase === 'break' ? 'var(--success)' : 'var(--accent)'} label={`${clock(remaining)} left`}>
          <strong className="focus-time">{clock(remaining)}</strong>
          <span>{phase === 'break' ? 'Break' : phase === 'focus' ? 'Stay with it' : phase === 'paused' ? 'Paused' : `${minutes}-minute session`}</span>
          {phase !== 'break' && xpOn ? <em className="xp-chip">+{Math.max(10, focus?.minutes ?? minutes)} XP</em> : null}
        </ProgressRing>

        {!focus ? (
          <div className="seg" role="group" aria-label="Focus length">
            {PRESETS.map((preset) => <button key={preset} className={minutes === preset ? 'on' : ''} aria-pressed={minutes === preset} onClick={() => setLength(String(preset))}>{preset} min</button>)}
          </div>
        ) : null}

        <div className="focus-actions">
          {phase === 'idle' ? <button className="btn primary lg" onClick={start}><Play size={18} /> Start focus</button> : null}
          {phase === 'focus' ? <button className="btn lg" onClick={pause}><Pause size={18} /> Pause</button> : null}
          {phase === 'paused' ? <button className="btn primary lg" onClick={resume}><Play size={18} /> Resume</button> : null}
          {phase === 'break' ? <button className="btn lg" onClick={() => setFocus(null)}><Coffee size={18} /> End break</button> : null}
          {phase === 'focus' || phase === 'paused' ? (
            <>
              <button className="btn lg" onClick={() => void finish()}><Square size={16} /> Finish now</button>
              <button className="icon-btn lg" onClick={discard} aria-label="Discard session" title="Discard without saving"><X size={18} /></button>
            </>
          ) : null}
        </div>

        {!focus ? (
          <details className="focus-settings">
            <summary>Other lengths</summary>
            <div className="settings-row">
              <label>Focus minutes<input inputMode="numeric" value={length} onChange={(e) => setLength(e.target.value.replace(/\D/g, ''))} /></label>
              <label>Break minutes<input inputMode="numeric" value={rest} onChange={(e) => setRest(e.target.value.replace(/\D/g, ''))} /></label>
            </div>
          </details>
        ) : phase !== 'break' ? <p className="note">You can leave this page. The session keeps going.</p> : null}
        {askable ? <button className="btn small ghost" onClick={() => void Notification.requestPermission().then((answer) => { setAskable(canAsk()); toast(answer === 'granted' ? 'You will get a notification while LifeXP is open in a tab.' : 'No notifications, then.', 'info'); })}><Bell size={15} /> Notify me when time is up</button> : null}

        <p className="focus-foot">{today.length ? <><b>{plural(today.length, 'session')}</b> today, <b>{spell(today.reduce((sum, entry) => sum + entry.durationMinutes, 0))}</b> in all</> : 'No sessions yet today'}</p>
      </section>
    </main>
  );
}
