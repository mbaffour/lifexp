import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Check, Minus, Plus, Trash2 } from 'lucide-react';
import type { Habit } from '../types';
import { clearHabitDay, logHabit, logSlip } from '../utils/actions';
import { isRealDay, longDay, todayKey } from '../utils/dates';
import { asksAmount, isTally, tallied, type DayMark } from '../utils/habits';
import { closeSheet } from '../utils/dom';
import { num, unitFor } from '../utils/format';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { buzz } from '../utils/sound';
import { useToast } from './Toast';

/** Held this long, in milliseconds, a check fills up. The ring in the styles takes as long. */
const HOLD = 650;
/** Told once, on the first tap that shows there are more to come. */
const hint = () => {
  try {
    if (localStorage.getItem('lifexp.holdHint.v1')) return '';
    localStorage.setItem('lifexp.holdHint.v1', '1');
    return ' Hold to fill it.';
  } catch { return ''; }
};

/**
 * The check for one habit on one day. Tap to do it, tap again to take it back. With a target
 * such as 8 cups each tap adds one, and the ring fills until the day is done. Holding it fills
 * the rest at once. Everything a hold does can also be done with taps or from the row's menu.
 */
export function HabitCheck({ habit, mark, date = todayKey(), disabled = false }: { habit: Habit; mark?: DayMark; date?: string; disabled?: boolean }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  // The tap shows at once and is saved behind it. When the record changes, the record speaks again.
  const [mine, setMine] = useState<{ mark?: DayMark; count: number; done: boolean } | null>(null), last = useRef(0);
  const now = mine && mine.mark === mark ? mine : { count: mark?.count ?? 0, done: Boolean(mark?.done) };
  const { count, done } = now, tally = isTally(habit), many = tally || habit.targetCount > 1, part = many && !done;

  // Holding: the ring fills under the finger, and only a full one counts. Moving away lets go of it.
  const [holding, setHolding] = useState(false), timer = useRef(0), held = useRef(false), from = useRef({ x: 0, y: 0 });
  const letGo = () => { window.clearTimeout(timer.current); setHolding(false); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const fillUp = async () => {
    letGo();
    held.current = true;
    buzz(14);
    setMine({ mark, count: habit.targetCount, done: true });
    try {
      const result = await logHabit(habit, { date });
      toast(result.xp ? `${habit.name} done. +${result.xp} XP` : `${habit.name} done.`, 'logged');
    } finally {
      window.setTimeout(() => setMine((known) => (known?.done ? null : known)), 500);
    }
  };
  const press = (event: PointerEvent) => {
    held.current = false;
    if (!many || disabled || event.button) return;
    from.current = { x: event.clientX, y: event.clientY };
    window.clearTimeout(timer.current);
    setHolding(true);
    // Once the goal is met there is nothing to fill, so a hold opens the amounts: add more, or clear the day.
    timer.current = window.setTimeout(() => { if (!done && !tally) return void fillUp(); letGo(); held.current = true; setOpen(true); }, HOLD);
  };
  const move = (event: PointerEvent) => { if (holding && Math.hypot(event.clientX - from.current.x, event.clientY - from.current.y) > 12) letGo(); };

  const tap = async () => {
    letGo();
    // The click that ends a hold is not another tap.
    if (held.current) { held.current = false; return; }
    const at = performance.now(), quick = at - last.current < 350;
    last.current = at;
    // A double tap is one tick, not a tick and an untick.
    if (quick && done && !tally && (!many || count <= habit.targetCount)) return;
    if (many && asksAmount(habit)) return setOpen(true);
    // A goal is not a limit: the ninth cup of eight counts too.
    const next = done && !many ? 0 : count + 1;
    setMine({ mark, count: next, done: next > 0 && (done || next >= habit.targetCount) });
    try {
      if (done && !many) {
        await clearHabitDay(habit, date);
        return toast(`${habit.name} unticked.`, 'info');
      }
      const result = await logHabit(habit, { date, count: many ? 1 : undefined });
      if (tally) toast(tallied(habit, result, date), 'logged');
      else if (done) toast(`${habit.name}: ${result.count} ${unitFor(result.count, habit.unit)}, past your goal of ${habit.targetCount}.`, 'logged');
      else if (result.done) toast(result.xp ? `${habit.name} done. +${result.xp} XP` : `${habit.name} done.`, 'logged');
      else toast(`${habit.name}: ${result.count} of ${habit.targetCount} ${unitFor(habit.targetCount, habit.unit)}.${hint()}`, 'logged');
    } finally {
      window.setTimeout(() => setMine((known) => (known && known.count === next ? null : known)), 500);
    }
  };
  const say = tally ? `${habit.name}, ${num(count)} ${unitFor(count, habit.unit)}. ${asksAmount(habit) ? 'Log some' : 'Add one, or hold to change it'}` : done ? `${habit.name}, done${many ? `, ${count} ${unitFor(count, habit.unit)}` : ''}. ${!many ? 'Untick' : asksAmount(habit) ? 'Change it' : 'Add one more, or hold to change it'}` : many ? `${habit.name}, ${count} of ${habit.targetCount} ${unitFor(habit.targetCount, habit.unit)}. ${asksAmount(habit) ? 'Log some' : 'Add one, or hold to fill it'}` : `Complete ${habit.name}`;
  return (
    <>
      <button className={`check ${done ? 'on' : ''} ${part ? 'part' : ''} ${holding ? 'holding' : ''}`} style={part ? { background: `conic-gradient(var(--success) ${(count / habit.targetCount) * 360}deg, var(--border-strong) 0)` } : undefined} disabled={disabled} aria-pressed={done} aria-label={say} title={say} onPointerDown={press} onPointerMove={move} onPointerUp={letGo} onPointerCancel={letGo} onPointerLeave={letGo} onContextMenu={(event) => { if (many) event.preventDefault(); }} onClick={tap}>
        {holding ? <svg className="hold-ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20" pathLength="1" /></svg> : null}
        {part ? <span>{count || <Plus size={16} strokeWidth={2.5} />}</span> : many && done && (tally || count > habit.targetCount) ? <span className="over">{num(count)}</span> : <Check size={18} strokeWidth={3} />}
      </button>
      {open ? <AmountSheet habit={habit} count={count} date={date} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** How many, for a habit counted in more than taps. */
export function AmountSheet({ habit, count, date = todayKey(), onClose }: { habit: Habit; count: number; date?: string; onClose: () => void }) {
  const toast = useToast(), tally = isTally(habit);
  const [value, setValue] = useState(String(tally ? (/^min/i.test(habit.unit) ? 10 : 1) : Math.max(1, habit.targetCount - count)));
  const [error, setError] = useState('');
  const step = habit.targetCount >= 30 || (tally && /^min/i.test(habit.unit)) ? 5 : 1;
  const nudge = (by: number) => setValue((now) => String(Math.max(0, (Number(now) || 0) + by * step)));
  const save = async () => {
    const amount = Number(value.replace(',', '.'));
    if (!(amount > 0)) { setError('Enter a number above 0.'); return false; }
    const result = await logHabit(habit, { date, count: amount });
    toast(tally ? tallied(habit, result, date) : result.xp ? `${habit.name} done. +${result.xp} XP` : result.done ? `${habit.name} done.` : `${result.count} of ${habit.targetCount} ${unitFor(habit.targetCount, habit.unit)}.`, 'logged');
  };
  return (
    <Sheet title={habit.name} icon={<Icon name={habit.icon} size={20} style={{ color: habit.color }} />} onClose={onClose} onSubmit={save}>
          <p className="note centre">{count ? `${tally ? `${num(count)} ${unitFor(count, habit.unit)}` : `${count} of ${habit.targetCount} ${unitFor(habit.targetCount, habit.unit)}`} ${date === todayKey() ? 'today' : `on ${longDay(date)}`}. Add more?` : date === todayKey() ? 'How much today?' : `How much on ${longDay(date)}?`}</p>
          <div className="stepper">
            <button type="button" aria-label="Less" onClick={() => nudge(-1)}><Minus size={20} /></button>
            <label><span className="sr-only">{habit.unit}</span><input data-focus inputMode="decimal" value={value} onFocus={(e) => e.target.select()} onChange={(e) => { setValue(e.target.value); setError(''); }} /><span aria-hidden="true">{unitFor(Number(value), habit.unit)}</span></label>
            <button type="button" aria-label="More" onClick={() => nudge(1)}><Plus size={20} /></button>
          </div>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <div className="sheet-actions">
            {count ? <button type="button" className="btn danger lg" onClick={async (e) => { const button = e.currentTarget; await clearHabitDay(habit, date); toast('Cleared.', 'info'); closeSheet(button); }}><Trash2 size={16} /> Clear</button> : null}
            <button className="btn primary lg">Add</button>
          </div>
    </Sheet>
  );
}

/** Writing down a slip. It never scolds, and says what is not lost. */
export function SlipSheet({ habit, best, date = todayKey(), onClose }: { habit: Habit; best: number; date?: string; onClose: () => void }) {
  const toast = useToast();
  const [note, setNote] = useState('');
  const [day, setDay] = useState(date);
  return (
    <Sheet title={habit.name} icon={<Icon name={habit.icon} size={20} style={{ color: habit.color }} />} onClose={onClose} onSubmit={async () => { if (day && (!isRealDay(day) || day > todayKey())) { toast('Check the day. It cannot be in the future.', 'warning'); return false; } await logSlip(habit, { date: day || date, note: note.trim() }); toast('Written down. The count starts again from here.', 'info'); return true; }}>
          <p className="note">It happens. Writing it down is how you find out what sets it off.{best ? ` Your best run of ${best} ${unitFor(best, 'days')} stays.` : ''}</p>
          <div className="log-extra">
            <label>Day<input type="date" value={day} max={todayKey()} onChange={(e) => setDay(e.target.value)} /></label>
            <label>What set it off?<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></label>
          </div>
          <div className="sheet-actions"><button className="btn primary lg">Log a slip</button></div>
    </Sheet>
  );
}
