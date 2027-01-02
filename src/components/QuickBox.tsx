import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerDownLeft, RotateCcw, Search } from 'lucide-react';
import type { useLifeData } from '../hooks/useLifeData';
import type { Habit, MetricDefinition } from '../types';
import { uuid } from '../db/lifexpDb';
import { beginHabit, deleteMetricLog, editMetricLog, startCounting, logHabit, logMetric, oddReading, quickMetrics, saveDayNote, saveTime, saveTodo, trackMetric } from '../utils/actions';
import { dayWords, momentOn, todayKey } from '../utils/dates';
import { num, plural, unitFor } from '../utils/format';
import { allMarks, contextOf, quitInfo } from '../utils/habits';
import type { Library } from '../utils/answers';
import { amount, isCounter, subjectsOf } from '../utils/insights';
import { getNight, setNight } from '../utils/night';
import { MORE_PLACES, long, quickList, type Moment, type Place, type Quick } from '../utils/quick';
import { clockNow, getFocus, getStopwatch, setFocus, setStopwatch } from '../utils/timer';
import { undoLastAction } from '../db/lifexpDb';
import { leave } from '../utils/motion';
import { forDay, plainCategory, readingOf } from '../utils/todos';
import { SlipSheet } from './HabitCheck';
import { Icon } from './Icon';
import { LogSheet, type Doubt } from './LogSheet';
import { useToast } from './Toast';

type Next = { kind: 'slip'; habit: Habit } | { kind: 'open'; metric: MetricDefinition; when?: Moment; doubt?: Doubt };
const momentOf = (when?: Moment) => (when ? (when.time ? new Date(`${when.date}T${when.time}`) : momentOn(when.date)) : undefined);

/** One box for everything: log, tick, plan, time, write or go somewhere, by typing it. */
export function QuickBox({ data, places, onUndo, onClose }: { data: NonNullable<ReturnType<typeof useLifeData>>; places: Place[]; onUndo: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), toast = useToast(), navigate = useNavigate(), today = todayKey();
  const [night] = useState(getNight);
  const [text, setText] = useState(''), [at, setAt] = useState(0), [queue, setQueue] = useState<Next[]>([]), next = queue[0], setNext = (item: Next) => { setText(''); setQueue([item]); };
  const typing = !next;
  useEffect(() => { if (!typing || !ref.current || ref.current.open) return; ref.current.showModal(); ref.current.querySelector('input')?.focus(); }, [typing]);
  // After a sheet: the next one that was asked for, then what is still in the box.
  const after = () => { if (queue.length === 1 && !text) return onClose(); setQueue(queue.slice(1)); };
  const marks = useMemo(() => allMarks(data.habits, data.habitCompletions), [data.habits, data.habitCompletions]);
  // Only worked out once a question is typed.
  const library = useMemo(() => { let made: Library | undefined; return () => (made ??= { subjects: subjectsOf(data, today), notes: data.dayNotes, todos: data.todoItems, time: data.timeEntries }); }, [data, today]);
  const list = quickList(text, { library, habits: data.habits, metrics: data.metricDefinitions, marks, ctx: contextOf(data, today), places: [...places, ...MORE_PLACES], read: readingOf(data.settings), night }, quickMetrics(data.metricDefinitions, data.metricLogs, 4));
  const here = Math.min(at, list.length - 1);
  useEffect(() => { ref.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [here]);

  const busy = useRef(false);
  const run = async (item: Quick) => {
    if (busy.current) return;
    busy.current = true;
    try { await act(item); } finally { busy.current = false; }
  };
  const leaveWith = (then: () => void) => { leave(ref.current); then(); };
  const act = async (item: Quick) => {
    if (item.kind === 'slip' || item.kind === 'open') return setNext(item);
    const say = (words: string, xp = 0) => toast(xp ? `${words} +${xp} XP` : words, ['habit', 'log', 'track', 'new'].includes(item.kind) ? 'logged' : 'success');
    const category = (title: string) => data.timeEntries.find((entry) => entry.title.toLowerCase() === title.toLowerCase())?.categoryId ?? plainCategory(data.categories);
    const said = (value: number | boolean | string, metric: MetricDefinition) => (typeof value === 'number' ? amount(value, metric.unit) : typeof value === 'string' ? value : value ? 'yes' : 'no');
    const at = momentOf(item.when), back = item.when && item.when.date !== today, on = back ? ` for ${dayWords(item.when!.date, today)}` : '';
    if (item.night) setNight(item.night);
    if (item.kind === 'go') navigate(item.to);
    else if (item.kind === 'night') say(`${item.title}. ${item.hint}.`);
    else if (item.kind === 'mend') {
      const { log, value } = item.fix;
      if (value === undefined) toast('Entry deleted.', 'success', await deleteMetricLog(log));
      else { const shape = log.tags.filter((tag) => tag.startsWith('type:')); await editMetricLog(log, { value, note: log.note, tags: shape }); toast(`${item.title}.`, 'success', () => editMetricLog({ ...log }, { value: log.value, note: log.note, tags: shape })); }
    }
    else if (item.kind === 'answer') { if (!item.to) return; navigate(item.to); }
    else if (item.kind === 'many') {
      const ask: Next[] = []; let xp = 0, n = 0;
      for (const part of item.parts) {
        const on = momentOf(part.when);
        if (part.kind === 'open') { ask.push(part); continue; }
        if (part.kind === 'habit') { xp += (await logHabit(part.habit, { count: part.count, ...(part.when && part.when.date !== today ? { date: part.when.date } : {}) })).xp; n++; continue; }
        const metric = part.kind === 'track' ? await trackMetric(part.metric) : part.kind === 'new' ? await trackMetric(part.draft) : part.metric;
        const odd = part.value === undefined ? undefined : await oddReading(metric, part.value, { at: on });
        if (part.value === undefined || odd) { ask.push({ kind: 'open', metric, when: part.when, ...(odd ? { doubt: { ...odd, value: String(part.value) } } : {}) }); continue; }
        xp += await logMetric(metric, { value: part.value, at: on, tags: part.kind === 'new' ? undefined : part.tags, note: part.note, own: part.own }); n++;
      }
      // Undo takes back every one of them, and nothing that came after.
      const count = n, end = Date.now();
      if (n) toast(`${plural(n, 'thing')} logged${item.parts.every((part) => part.when && part.when.date !== today) ? ` for ${dayWords(item.parts[0].when!.date, today)}` : ''}.${xp ? ` +${xp} XP` : ''}`, 'logged', async () => { for (let i = 0; i < count; i++) await undoLastAction(end); });
      setText(item.left); setAt(0);
      if (ask.length) return setQueue(ask);
      if (item.left) return ref.current?.querySelector('input')?.focus();
    }
    else if (item.kind === 'habit') {
      const result = await logHabit(item.habit, { count: item.count, ...(back ? { date: item.when!.date } : {}) });
      say(item.habit.tally ? `${item.habit.name}: ${num(result.count)} ${unitFor(result.count, item.habit.unit)}${on || ' today'}.` : result.done ? `${item.habit.name} done${on}.` : `${item.habit.name}: ${result.count} of ${item.habit.targetCount} ${unitFor(item.habit.targetCount, item.habit.unit)}${on}.`, result.xp);
    } else if (item.kind === 'log') {
      const odd = await oddReading(item.metric, item.value, { at });
      if (odd) return setNext({ kind: 'open', metric: item.metric, when: item.when, doubt: { ...odd, value: String(item.value) } });
      const xp = await logMetric(item.metric, { value: item.value, at, tags: item.tags, note: item.note, own: item.own });
      say(`${item.metric.name} logged${on}: ${said(item.value, item.metric)}${item.own?.length ? `, ${item.own.join(', ')}` : ''}.`, xp);
    } else if (item.kind === 'track' || item.kind === 'new') {
      const metric = await trackMetric(item.kind === 'new' ? item.draft : item.metric);
      if (item.value === undefined) return setNext({ kind: 'open', metric, when: item.when });
      const xp = await logMetric(metric, { value: item.value, at, tags: item.kind === 'track' ? item.tags : undefined, note: item.note, own: item.own });
      say(`${metric.name} ${isCounter(metric) ? 'has a button on Today' : 'is on your metrics'} now. Logged ${said(item.value, metric)}${on}.`, xp);
    } else if (item.kind === 'undo') return leaveWith(onUndo);
    else if (item.kind === 'begin') {
      if (item.count) {
        const made = await startCounting(item.name);
        toast(made ? `${item.name} has a button on Today now.` : `${item.name} is already on your metrics.`, made ? 'success' : 'warning');
        return leave(ref.current);
      }
      const habit = await beginHabit(item, data.categories);
      say(item.quit ? `${habit.name} added. The count starts now.` : `${habit.name} added to your habits.`);
    } else if (item.kind === 'spent') {
      // What was just told ends now. Another day's ends at the time that was said, or at midday.
      const end = momentOf(item.when) ?? new Date(), start = new Date(end.getTime() - item.minutes * 60000);
      const xp = await saveTime({ title: item.name, categoryId: category(item.name), startTime: start.toISOString(), endTime: end.toISOString(), durationMinutes: item.minutes, mode: 'manual', tags: [], notes: '' });
      toast(`${item.name}: ${long(item.minutes)} added to your time${on}.${xp ? ` +${xp} XP` : ''}`, 'logged');
    } else if (item.kind === 'note') {
      const day = item.when?.date ?? today, old = data.dayNotes.find((note) => note.date === day)?.text;
      await saveDayNote(day, { text: old ? `${old}\n${item.text}` : item.text });
      say(back ? `Added to the note${on}.` : "Added to today's note.");
    } else if (item.kind === 'todo') {
      const { todo } = item, due = todo.due ?? today;
      await saveTodo({ title: todo.title, description: '', checklist: [], due, repeat: todo.repeat, every: todo.every, time: todo.time, priority: todo.priority ?? 'normal', categoryId: plainCategory(data.categories, todo.title, data.todoItems) });
      say(`${todo.title} added for ${forDay(due, today, todo.time)}.`);
    } else {
      if (getStopwatch() || getFocus()) return toast('A timer is already running. Stop it first.', 'warning');
      const now = clockNow(), start = new Date(now).toISOString();
      if (item.kind === 'timer') setStopwatch({ id: uuid('time_'), title: item.name, categoryId: category(item.name), start, elapsed: 0, running: true, mode: 'stopwatch' });
      else setFocus({ id: uuid('time_'), title: item.name || 'Deep focus', categoryId: category(item.name), minutes: item.minutes, breakMinutes: 5, phase: 'focus', startedAt: start, endAt: now + item.minutes * 60000, left: item.minutes * 60 });
      say(item.kind === 'timer' ? `Timer started for ${item.name}.` : `Focus started. ${item.minutes} min.`);
    }
    leave(ref.current);
  };
  const submit = (event: FormEvent) => { event.preventDefault(); if (list[here]) void run(list[here]); };
  const keys = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step || !list.length) return;
    event.preventDefault();
    setAt((here + step + list.length) % list.length);
  };

  if (next?.kind === 'open') return <LogSheet key={queue.length} metric={next.metric} moment={momentOf(next.when)} last={data.metricLogs.find((log) => log.metricId === next.metric.id)} doubt={next.doubt} onClose={after} />;
  if (next?.kind === 'slip') return <SlipSheet habit={next.habit} best={quitInfo(next.habit, marks.get(next.habit.id) ?? new Map(), today).best} onClose={onClose} />;
  return (
    <dialog ref={ref} className="quick-box" aria-label="Quick add" onClose={onClose} onCancel={(event) => { event.preventDefault(); leave(ref.current); }} onClick={(event) => event.target === ref.current && leave(ref.current)}>
      <form onSubmit={submit}>
        <div className="quick-top">
          <Search size={18} />
          <input role="combobox" aria-expanded="true" aria-controls="quick-list" aria-activedescendant={list[here] ? `quick-${here}` : undefined} aria-label="Log, plan or find anything" placeholder="Weight 181, or buy milk" value={text} autoComplete="off" autoCapitalize="none" enterKeyHint="go" onChange={(e) => { setText(e.target.value); setAt(0); }} onKeyDown={keys} />
          <button type="button" className="btn small ghost" onClick={() => leave(ref.current)}>Close</button>
        </div>
        <ul id="quick-list" role="listbox" aria-label="What to do">
          {list.map((item, i) => (
            <li key={item.id} id={`quick-${i}`} role="option" aria-selected={i === here} className={i === here ? 'on' : ''} onPointerMove={() => i !== here && setAt(i)} onClick={() => void run(item)}>
              <span className="row-icon" style={item.color ? { color: item.color } : undefined}><Icon name={item.icon} size={18} /></span>
              <span className="row-main"><strong>{item.title}</strong><small>{item.hint}</small></span>
              {i === here ? <CornerDownLeft size={15} className="faint" /> : null}
            </li>
          ))}
        </ul>
        {text ? null : (
          <footer>
            <button type="button" className="btn small ghost" onClick={() => leaveWith(onUndo)}><RotateCcw size={15} /> Undo the last change</button>
            <small>Say it your way: “did 2 loads of laundry”, “ate lunch”, “worked on my thesis for 2 hours”, “weight 181, slept 7”. Or ask: “when did I last…”, “average sleep this month”.</small>
          </footer>
        )}
      </form>
    </dialog>
  );
}
