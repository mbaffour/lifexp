import { useEffect, useRef, useState, type PointerEvent, type ReactNode, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, PencilLine, Plus } from 'lucide-react';
import { db, uuid } from '../db/lifexpDb';
import { COUNT_IDEAS, ideaFor } from '../data/ideas';
import type { useLifeData } from '../hooks/useLifeData';
import type { Habit, MetricDefinition, MetricLog } from '../types';
import { deleteMetricLog, editMetricLog, hideMetric, logHabit, logMetric, startCounting } from '../utils/actions';
import { addDaysToKey, lastNDays, prettyTime, todayKey } from '../utils/dates';
import { oneEach, tagUse, tagsOf } from '../utils/tags';
import { kindOf } from '../data/kinds';
import { ago, isCounter, nameKey, shownName, valueOf, type Subject } from '../utils/insights';
import { num, unitFor } from '../utils/format';
import { asksAmount, tallied, type HabitDays } from '../utils/habits';
import { buzz } from '../utils/sound';
import { AmountSheet } from './HabitCheck';
import { Icon } from './Icon';
import { LogSheet } from './LogSheet';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

/** Things that happen and are worth a tally. The whole top of a button adds one, and its foot opens the history. */
/** How many buttons are always there, and the days that say which. */
const FEW = 8, MONTH = 21;
/** "5 in 7 days", and for what is rare when it last was: that is the question with laundry or a haircut. */
const when = ({ week, latest }: { week: number; latest: string }) => (week ? `${num(week)} in 7 days` : latest ? ago(latest, todayKey()) : 'Not yet');

export function TallyCard({ data, habits, marks, counters, subjects }: { data: NonNullable<ReturnType<typeof useLifeData>>; habits: Habit[]; marks: Map<string, HabitDays>; counters: MetricDefinition[]; subjects: Map<string, Subject> }) {
  const toast = useToast(), today = todayKey();
  const [all, setAll] = useState(false), [choosing, setChoosing] = useState(false), [lastId, setLastId] = useState(''), [editing, setEditing] = useState<MetricLog | null>(null), [several, setSeveral] = useState<MetricDefinition | null>(null), [amount, setAmount] = useState<Habit | null>(null), [naming, setNaming] = useState<MetricLog | null>(null);
  // One walk through the records, however many buttons there are. How many days it was logged on lately
  // leaves today out, so the buttons stay where they are while they are used.
  const tallies = useMemo(() => {
    const by = new Map(counters.map((metric) => [metric.id, { metric, today: 0, week: 0, latest: '', days: new Set<string>() }])), from = addDaysToKey(today, -6), since = addDaysToKey(today, -MONTH);
    for (const log of data.metricLogs) {
      const own = by.get(log.metricId);
      if (!own || log.date > today) continue;
      if (log.date > own.latest) own.latest = log.date;
      if (log.date < since) continue;
      if (log.date < today) own.days.add(log.date);
      if (log.date >= from) own.week += valueOf(log, own.metric) ?? 0;
      if (log.date === today) own.today += valueOf(log, own.metric) ?? 0;
    }
    return by;
  }, [data.metricLogs, counters, today]);
  const last = data.metricLogs.find((log) => log.id === lastId), lastMetric = last && counters.find((metric) => metric.id === last.metricId), kind = lastMetric && kindOf(lastMetric.name, subjects.get(lastMetric.id)?.logs.some((log) => tagsOf(log).length)), what = last ? tagsOf(last).join(', ') : '';

  const tap = async (metric: MetricDefinition) => {
    const id = uuid('ml_');
    buzz(10);
    const xp = await logMetric(metric, { id, value: metric.type === 'boolean' ? true : 1 });
    setLastId(id);
    // Counted from the records, so quick taps in a row each say the right number.
    const now = (await db.metricLogs.where('metricId').equals(metric.id).toArray()).reduce((total, log) => (log.date === today ? total + (valueOf(log, metric) ?? 0) : total), 0);
    toast(`${metric.name}: ${num(now)} today.${xp ? ` +${xp} XP` : ''}`, 'logged', () => deleteMetricLog({ id }));
  };

  const tapHabit = async (habit: Habit) => {
    if (asksAmount(habit)) return setAmount(habit);
    buzz(10);
    toast(tallied(habit, await logHabit(habit, { count: 1 }), today), 'logged');
  };
  const items = [
    ...habits.map((habit) => { const own = marks.get(habit.id), count = own?.get(today)?.count ?? 0; return { id: habit.id, name: habit.name, icon: habit.icon, color: habit.color, unit: habit.unit === 'times' ? '' : unitFor(count, habit.unit), count, goal: undefined, latest: [...(own ?? [])].reduce((best, [day, mark]) => (mark.count && day <= today && day > best ? day : best), ''), month: MONTH + 1, week: lastNDays(7).reduce((total, day) => total + (own?.get(day)?.count ?? 0), 0), to: `/app/habits/${habit.id}`, tap: () => void tapHabit(habit), hold: () => setAmount(habit) }; }),
    ...counters.map((metric) => { const own = tallies.get(metric.id)!; return { id: metric.id, name: metric.name, icon: metric.icon, color: metric.color, unit: '', count: own.today, goal: subjects.get(metric.id)?.goal, latest: own.latest, month: own.days.size, week: own.week, to: `/app/metrics/${metric.id}`, tap: () => void tap(metric), hold: () => setSeveral(metric) }; }),
  ];
  // Someone who counts thirty things uses a few of them every day. Those are here, after their habits, and the rest is one tap away.
  const many = items.length > FEW + 2, top = new Set([...items].sort((a, b) => b.month - a.month).slice(0, FEW).map((item) => item.id)), shown = !many || all ? items : items.filter((item) => top.has(item.id));

  return (
    <section className="card tally-card">
      <header className="card-head">
        <h2>Tap to count</h2>
        {items.length ? <button className="link link-btn" onClick={() => setChoosing(true)}><Plus size={15} /> Add or remove</button> : null}
      </header>
      {items.length ? (
        <div className="tally">
          {shown.map((item) => (
            <div key={item.id} className={`tally-one ${item.count ? 'is-on' : ''}`}>
              <TallyButton name={item.name} onTap={item.tap} onHold={item.hold}>
                <span className="tap-icon" style={{ color: item.color }}><Icon name={item.icon} size={18} /></span>
                <b>{num(item.count)}{item.goal ? <small> of {num(item.goal)}</small> : null}</b>
                <strong>{item.name}{item.unit ? <small>{item.unit}</small> : null}</strong>
              </TallyButton>
              {last && kind && !what && item.id === last.metricId ? <button className="tally-week ask" aria-label={`${kind.ask} ${item.name}`} onClick={() => setNaming(last)}><span>What was it?</span> <PencilLine size={14} /></button> : <Link className="tally-week" to={item.to} aria-label={`${item.name}, ${when(item)}. Open history`}>{when(item)} <ChevronRight size={14} /></Link>}
            </div>
          ))}
        </div>
      ) : (
        <div className="empty"><p>Bathroom trips, coffees, headaches, sex: pick what you want a tally of, then one tap adds one.</p><button className="btn small" onClick={() => setChoosing(true)}><Plus size={15} /> Choose what to count</button></div>
      )}
      {shown.length < items.length || all ? <button className="btn small tally-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${items.length}`}</button> : null}
      {last && lastMetric ? <p className="tally-last"><span>{lastMetric.name}, {prettyTime(last.timestamp)}{what ? `, ${what}` : ''}</span><button className="btn small" onClick={() => setEditing(last)}><PencilLine size={14} /> Add details</button></p> : items.length ? <p className="note tally-hint">Tap to add one. Hold to add several or pick another time.</p> : null}
      {several ? <LogSheet metric={several} last={subjects.get(several.id)?.logs.at(-1)} onClose={() => setSeveral(null)} /> : null}
      {amount ? <AmountSheet habit={amount} count={marks.get(amount.id)?.get(today)?.count ?? 0} onClose={() => setAmount(null)} /> : null}
      {choosing ? <CountSheet metrics={data.metricDefinitions} onClose={() => setChoosing(false)} /> : null}
      {naming ? <WhatSheet log={naming} metric={counters.find((metric) => metric.id === naming.metricId)!} logs={subjects.get(naming.metricId)?.logs ?? []} onClose={() => setNaming(null)} /> : null}
      {editing && lastMetric ? <LogSheet metric={lastMetric} log={editing} onClose={() => setEditing(null)} /> : null}
    </section>
  );
}

/** What the last one was: one tap on something had before, or a few words. */
function WhatSheet({ log, metric, logs, onClose }: { log: MetricLog; metric: MetricDefinition; logs: MetricLog[]; onClose: () => void }) {
  const toast = useToast(), { ask, ideas } = kindOf(metric.name, true)!, [text, setText] = useState(''), picked = useRef('');
  const [offered] = useState(() => oneEach([...tagUse(logs).map((tag) => tag.name), ...ideas]).slice(0, 12));
  const save = async () => {
    const own = oneEach([...picked.current ? [picked.current] : [], ...text.split(',')]), now = await db.metricLogs.get(log.id);
    picked.current = '';
    // Taken back in the meantime, or nothing said: there is nothing to name.
    if (!own.length || !now) return;
    const keep = { value: now.value, note: now.note, tags: now.tags.filter((tag) => tag.startsWith('type:')) };
    await editMetricLog(now, { ...keep, own });
    toast(`${metric.name}: ${own.join(', ')}.`, 'success', () => editMetricLog(now, { ...keep, own: [] }));
  };
  return (
    <Sheet title={ask} icon={<Icon name={metric.icon} size={20} style={{ color: metric.color }} />} onClose={onClose} onSubmit={save}>
      {offered.length ? <div className="ideas what-picks" role="group" aria-label={ask}>{offered.map((name) => <button key={name} onClick={() => { picked.current = name; }}>{name}</button>)}</div> : null}
      <label>{offered.length ? 'Something else' : 'Write it'}<input data-focus={offered.length ? undefined : ''} value={text} maxLength={120} enterKeyHint="done" autoCapitalize="none" onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} onChange={(event) => setText(event.target.value)} /></label>
      <p className="note">It is one tap next time. Put commas between several.</p>
      <div className="sheet-actions"><button className="btn primary lg">Save</button></div>
    </Sheet>
  );
}

/** Tapped it adds one, held it asks how many. The click that ends a hold is not a tap, and a finger that moves is scrolling. */
function TallyButton({ name, onTap, onHold, children }: { name: string; onTap: () => void; onHold: () => void; children: ReactNode }) {
  const timer = useRef(0), held = useRef(false), from = useRef({ x: 0, y: 0 });
  const letGo = () => window.clearTimeout(timer.current);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const press = (event: PointerEvent) => {
    held.current = false;
    letGo();
    if (event.button) return;
    from.current = { x: event.clientX, y: event.clientY };
    timer.current = window.setTimeout(() => { held.current = true; buzz(14); onHold(); }, 500);
  };
  const move = (event: PointerEvent) => { if (Math.hypot(event.clientX - from.current.x, event.clientY - from.current.y) > 12) letGo(); };
  return (
    <button className="tally-tap" aria-label={`Log ${name}`} onPointerDown={press} onPointerMove={move} onPointerUp={letGo} onPointerLeave={letGo} onPointerCancel={letGo} onContextMenu={(event) => event.preventDefault()}
      onClick={() => { letGo(); if (held.current) { held.current = false; return; } onTap(); }}>
      {children}
    </button>
  );
}

/** Choose what has a button: everyday ideas that switch on and off, and anything else by name. */
function CountSheet({ metrics, onClose }: { metrics: MetricDefinition[]; onClose: () => void }) {
  const toast = useToast(), [name, setName] = useState(''), [error, setError] = useState('');
  const known = new Map(metrics.map((metric) => [nameKey(metric.name), metric]));
  const own = metrics.filter((metric) => isCounter({ ...metric, archived: false, quickLogEnabled: true }) && !ideaFor(shownName(metric.name)));
  type Row = { name: string; icon: string; color: string; metric?: MetricDefinition };
  const groups: [string, Row[]][] = [
    ...(own.length ? [['Yours', own.map((metric) => ({ name: metric.name, icon: metric.icon, color: metric.color, metric }))] as [string, Row[]]] : []),
    ...COUNT_IDEAS.map(([group, ideas]): [string, Row[]] => [group, ideas.map(([idea, , icon, color]) => { const metric = known.get(nameKey(idea)); return { name: metric?.name ?? idea, icon: metric?.icon ?? icon, color: metric?.color ?? color, metric }; })]),
  ];
  // Typing looks through the ideas as well, so "dog" finds dog walks.
  const asked = name.trim().toLowerCase(), found = groups.map(([group, rows]): [string, Row[]] => [group, rows.filter((row) => row.name.toLowerCase().includes(asked))]).filter(([, rows]) => rows.length);
  const start = async (what: string) => {
    if (await startCounting(what)) return true;
    setError(`You already keep ${what} in another way, so it has no tally.`);
    return false;
  };
  const flip = async (row: Row) => {
    if (!row.metric || !isCounter(row.metric)) return void start(row.name);
    await hideMetric(row.metric);
    toast(`${row.name} taken off. What you logged is kept.`, 'info');
  };
  const submit = async () => {
    if (!name.trim()) return true;
    if (!await start(name.trim())) return false;
    toast(`${name.trim()} added. Tap it each time it happens.`);
  };
  return (
    <Sheet title="What do you want to count?" onClose={onClose} onSubmit={submit}>
      <p className="note">Everything you pick gets a button on Today. One tap adds one. Only you see it.</p>
      <label>Anything you like<input value={name} maxLength={40} onChange={(event) => { setName(event.target.value); setError(''); }} placeholder="Type a name, such as Hiccups" /></label>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="count-groups">{found.map(([group, rows]) => <div key={group}><h3>{group}</h3><div className="ideas" role="group" aria-label={group}>
        {rows.map((row) => { const on = Boolean(row.metric && isCounter(row.metric)); return <button type="button" key={row.metric?.id ?? row.name} aria-pressed={on} onClick={() => void flip(row)}>{on ? <Check size={16} strokeWidth={3} /> : <Icon name={row.icon} size={16} style={{ color: row.color }} />}{row.name}</button>; })}
      </div></div>)}</div>
      <div className="sheet-actions sticky"><button className="btn primary lg">{name.trim() ? `Add ${name.trim()}` : 'Done'}</button></div>
    </Sheet>
  );
}
