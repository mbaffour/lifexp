import { useEffect, useRef, useState } from 'react';
import { Coffee, Pause, Play, RotateCcw, Square } from 'lucide-react';
import { db, addXP, updateStats, uuid } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { useToast } from '../components/Toast';
import { ProgressRing } from '../components/ProgressRing';
import { playChime, buzz } from '../utils/sound';
import { dateKey, todayKey } from '../utils/dates';

type Phase = 'idle' | 'focus' | 'paused' | 'break';
const PRESETS = [15, 25, 50, 90];

export function FocusMode() {
  const data = useLifeData();
  const toast = useToast();
  const [minutes, setMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [title, setTitle] = useState('Deep focus');
  const [categoryId, setCategoryId] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [endAt, setEndAt] = useState<number | null>(null);
  const [left, setLeft] = useState(25 * 60);
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const onZero = useRef<() => void>(() => undefined);

  // Time is read from the clock, not counted, so a backgrounded tab stays accurate.
  useEffect(() => {
    if (phase !== 'focus' && phase !== 'break') return undefined;
    const timer = window.setInterval(() => {
      setTick(Date.now());
      if (endAt && Date.now() >= endAt) {
        window.clearInterval(timer);
        onZero.current();
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [phase, endAt]);

  useEffect(() => {
    const running = phase === 'focus' || phase === 'break';
    const remaining = running && endAt ? Math.max(0, Math.ceil((endAt - (tick || endAt)) / 1000)) : left;
    document.title = running ? `${format(remaining)} · ${phase === 'break' ? 'Break' : title}` : 'Focus · LifeXP';
  }, [tick, phase, endAt, left, title]);

  const categories = data?.categories ?? [];
  const category = categoryId || categories.find((c) => c.name === 'Research')?.id || categories[0]?.id || '';
  const running = phase === 'focus' || phase === 'break';
  const remaining = running && endAt ? Math.max(0, Math.ceil((endAt - tick) / 1000)) : left;
  const total = (phase === 'break' ? breakMinutes : minutes) * 60;
  const pct = total ? ((total - remaining) / total) * 100 : 0;
  const today = todayKey();
  const sessionsToday = (data?.timeEntries ?? []).filter((e) => dateKey(e.startTime) === today && (e.mode === 'focus' || e.mode === 'pomodoro'));
  const focusMinutesToday = sessionsToday.reduce((s, e) => s + e.durationMinutes, 0);

  const save = async (finished: boolean) => {
    const elapsedSeconds = minutes * 60 - remaining;
    const durationMinutes = Math.max(1, Math.round(elapsedSeconds / 60));
    const startTime = startedAt ?? new Date(Date.now() - durationMinutes * 60000).toISOString();
    const id = uuid('time_');
    await db.timeEntries.add({
      id,
      title,
      categoryId: category,
      tags: ['focus'],
      startTime,
      endTime: new Date().toISOString(),
      durationMinutes,
      timerMode: 'focus',
      mode: 'focus',
      notes: `Break target: ${breakMinutes} min.`,
      focusScore: finished ? 8 : 6,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const xp = Math.max(10, durationMinutes);
    await addXP(xp, 'focus', id, `Completed ${title}`);
    const stats = await db.userStats.get('stats');
    await updateStats({ timeMinutesTracked: (stats?.timeMinutesTracked ?? 0) + durationMinutes });
    if (data?.settings?.soundEnabled) playChime('quest');
    buzz([20, 80, 20]);
    toast(`${durationMinutes} minutes of focus saved. +${xp} XP`);
  };

  const handleZero = () => {
    if (phase === 'focus') {
      void save(true).then(() => {
        setPhase('break');
        setEndAt(Date.now() + breakMinutes * 60000);
        setStartedAt(null);
      });
    } else if (phase === 'break') {
      setPhase('idle');
      setEndAt(null);
      setLeft(minutes * 60);
      if (data?.settings?.soundEnabled) playChime('award');
      toast('Break over. Ready for another round?', 'info');
    }
  };

  useEffect(() => {
    onZero.current = handleZero;
  });

  const start = () => {
    const seconds = phase === 'paused' ? left : minutes * 60;
    if (phase !== 'paused') setStartedAt(new Date().toISOString());
    setEndAt(Date.now() + seconds * 1000);
    setTick(Date.now());
    setPhase('focus');
  };
  const pause = () => {
    setLeft(remaining);
    setEndAt(null);
    setPhase('paused');
  };
  const reset = () => {
    setPhase('idle');
    setEndAt(null);
    setStartedAt(null);
    setLeft(minutes * 60);
  };
  const saveEarly = async () => {
    if (phase === 'idle' || phase === 'break') return toast('Start a focus block first.', 'info');
    await save(false);
    reset();
  };
  const setLength = (next: number) => {
    setMinutes(next);
    if (phase === 'idle') setLeft(next * 60);
  };

  if (!data) return null;

  return (
    <main className="page focus-page">
      <section className={`card focus-card phase-${phase}`}>
        <div className="focus-top">
          <input className="focus-title" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="What are you focusing on?" disabled={phase !== 'idle'} />
          <select value={category} onChange={(e) => setCategoryId(e.target.value)} aria-label="Category" disabled={phase !== 'idle'}>
            {categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
          </select>
        </div>

        <ProgressRing value={pct} size={280} stroke={14} color={phase === 'break' ? 'var(--success)' : 'var(--accent)'} label={`${format(remaining)} left`}>
          <strong className="focus-time">{format(remaining)}</strong>
          <span>{phase === 'break' ? 'Break' : phase === 'focus' ? 'Stay with it' : phase === 'paused' ? 'Paused' : `${minutes} minute block`}</span>
          {phase !== 'break' ? <em className="xp-chip">+{Math.max(10, minutes)} XP</em> : null}
        </ProgressRing>

        {phase === 'idle' ? (
          <div className="seg" role="group" aria-label="Focus length">
            {PRESETS.map((p) => <button key={p} className={minutes === p ? 'on' : ''} aria-pressed={minutes === p} onClick={() => setLength(p)}>{p} min</button>)}
          </div>
        ) : null}

        <div className="focus-actions">
          {phase === 'focus' ? (
            <button className="btn lg" onClick={pause}><Pause size={18} /> Pause</button>
          ) : phase === 'break' ? (
            <button className="btn lg" onClick={reset}><Coffee size={18} /> End break</button>
          ) : (
            <button className="btn primary lg" onClick={start}><Play size={18} /> {phase === 'paused' ? 'Resume' : 'Start focus'}</button>
          )}
          {phase === 'focus' || phase === 'paused' ? (
            <>
              <button className="btn lg" onClick={saveEarly}><Square size={16} /> Finish now</button>
              <button className="icon-btn lg" onClick={reset} aria-label="Reset" title="Reset without saving"><RotateCcw size={18} /></button>
            </>
          ) : null}
        </div>

        <details className="focus-settings">
          <summary>Custom lengths</summary>
          <div className="settings-row">
            <label>Focus minutes<input type="number" min="1" value={minutes} disabled={phase !== 'idle'} onChange={(e) => setLength(Math.max(1, Number(e.target.value)))} /></label>
            <label>Break minutes<input type="number" min="1" value={breakMinutes} onChange={(e) => setBreakMinutes(Math.max(1, Number(e.target.value)))} /></label>
          </div>
        </details>

        <p className="focus-foot">
          <b>{sessionsToday.length}</b> session{sessionsToday.length === 1 ? '' : 's'} today · <b>{focusMinutesToday}</b> minutes of focus
        </p>
      </section>
    </main>
  );
}

function format(seconds: number) {
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;
}
