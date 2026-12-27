import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Palmtree, Pencil, Plus, Trash2 } from 'lucide-react';
import { AmountSheet, HabitCheck, SlipSheet } from '../components/HabitCheck';
import { Glide } from '../components/Glide';
import { DayInput } from '../components/DayInput';
import { Icon } from '../components/Icon';
import { LogSheet } from '../components/LogSheet';
import { NoteBox } from '../components/NoteBox';
import { RowMenu } from '../components/RowMenu';
import { useToast } from '../components/Toast';
import { db } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import type { Habit, MetricDefinition, MetricLog } from '../types';
import { clearHabitDay, logHabit, quickMetrics, saveDayNote } from '../utils/actions';
import { addDaysToKey, dateKey, isRealDay, longDay, prettyTime, todayKey } from '../utils/dates';
import { dayPlans } from '../utils/day';
import { plural, unitFor } from '../utils/format';
import { allMarks, askLabel, contextOf, isDue, isQuit } from '../utils/habits';
import { STOOL_TYPES, stoolType, valueOf, wayOf, amount as withUnit } from '../utils/insights';

/** One day, past or present: tick, log, fix and write, all in one place. */
export function DayPage() {
  const { date = '' } = useParams();
  const data = useLifeData();
  const navigate = useNavigate();
  const toast = useToast();
  const [adding, setAdding] = useState<MetricDefinition | null>(null);
  const [editing, setEditing] = useState<MetricLog | null>(null);
  const [slip, setSlip] = useState<Habit | null>(null);
  const [amount, setAmount] = useState<Habit | null>(null);
  const [opened, setOpened] = useState(new Set<string>());
  const today = todayKey();
  if (!isRealDay(date) || date > today) return <Navigate to={`/app/day/${today}`} replace />;
  if (!data?.settings) return null;

  const go = (day: string) => navigate(`/app/day/${day}`, { replace: true });
  const note = data.dayNotes.find((item) => item.date === date), off = Boolean(note?.off);
  const marks = allMarks(data.habits, data.habitCompletions), ctx = contextOf(data, date);
  const here = data.habits.filter((habit) => (habit.status === 'active' && dateKey(habit.createdAt) <= date) || marks.get(habit.id)?.has(date));
  const early = data.habits.filter((habit) => habit.status === 'active' && !isQuit(habit) && !here.includes(habit));
  const building = [...here.filter((habit) => !isQuit(habit)), ...early];
  const due = (habit: Habit) => isDue(habit, marks.get(habit.id)!, date, ctx);
  const habits = [...building.filter(due), ...building.filter((habit) => !due(habit))], breaking = here.filter(isQuit);
  const done = habits.filter((habit) => marks.get(habit.id)?.get(date)?.done).length;
  const metrics = new Map(data.metricDefinitions.map((metric) => [metric.id, metric]));
  const logs = data.metricLogs.filter((log) => log.date === date).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  // Five cups of water are one line with a total, not five lines.
  const many = new Map<string, number>();
  logs.forEach((log) => { const metric = metrics.get(log.metricId); if (metric && metric.type === 'number' && wayOf(metric) === 'event') many.set(log.metricId, (many.get(log.metricId) ?? 0) + 1); });
  many.forEach((count, id) => { if (count < 3) many.delete(id); });
  const last = (metric: MetricDefinition) => data.metricLogs.filter((log) => log.metricId === metric.id && log.date <= date).sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
  const plans = dayPlans(data, date);
  const removeSlips = async (habit: Habit) => {
    await db.habitCompletions.where('habitId').equals(habit.id).filter((row) => row.date === date && Boolean(row.slip)).delete();
    toast('Slip removed.', 'info');
  };

  return (
    <main className="page day-page">
      <header className="day-head">
        <button className="icon-btn" aria-label="Day before" onClick={() => go(addDaysToKey(date, -1))}><ChevronLeft size={20} /></button>
        <div><h2>{date === today ? 'Today' : date === addDaysToKey(today, -1) ? 'Yesterday' : longDay(date)}</h2><label className="jump"><span className="sr-only">Go to a day</span><DayInput value={date} max={today} onPick={go} /></label></div>
        <button className="icon-btn" aria-label="Day after" disabled={date === today} onClick={() => go(addDaysToKey(date, 1))}><ChevronRight size={20} /></button>
      </header>

      {date !== today ? <p className="note">Fix or fill in anything here. Days before today do not earn XP, but they count in your streaks and analytics.</p> : null}

      <section className="card">
        <header className="card-head"><h2>Habits</h2>{habits.length ? <span className="count">{done} of {habits.filter(due).length}</span> : null}
          <button className={`btn small push ${off ? 'on' : ''}`} aria-pressed={off} onClick={async () => { await saveDayNote(date, { off: !off }); toast(off ? 'Day is back on.' : 'Day off. Nothing counts as missed.', 'info'); }}><Palmtree size={15} /> {off ? 'Day off' : 'Mark as day off'}</button>
        </header>
        {habits.length || breaking.length ? (
          <ul className="list">
            {habits.map((habit) => {
              const mark = marks.get(habit.id)?.get(date);
              return (
                <li key={habit.id} className={`row ${mark?.done ? 'is-done' : ''} ${mark?.skipped ? 'is-skipped' : ''}`}>
                  <span className="row-icon" style={{ color: habit.color }}><Icon name={habit.icon} size={18} /></span>
                  <span className="row-main"><strong>{habit.name}</strong><small>{mark?.skipped ? 'Skipped' : mark?.count && !mark.done ? `${mark.count} of ${habit.targetCount} ${unitFor(habit.targetCount, habit.unit)}` : off && !mark?.done ? 'Day off' : due(habit) ? askLabel(habit) : 'Not due'}</small></span>
                  <RowMenu label={`More for ${habit.name}`} items={[
                    ...(habit.targetCount > 1 ? [{ label: 'Log an amount', icon: <Plus size={16} />, onSelect: () => setAmount(habit) }] : []),
                    ...(mark?.done ? [] : [{ label: mark?.skipped ? 'Undo skip' : 'Mark as skipped', icon: <Pencil size={16} />, onSelect: () => (mark?.skipped ? clearHabitDay(habit, date) : void logHabit(habit, { skipped: true, date })) }]),
                    ...(mark ? [{ label: 'Clear', icon: <Trash2 size={16} />, danger: true, onSelect: () => void clearHabitDay(habit, date) }] : []),
                  ]} />
                  <HabitCheck habit={habit} mark={mark} date={date} />
                </li>
              );
            })}
            {breaking.map((habit) => {
              const slips = marks.get(habit.id)?.get(date)?.slips ?? 0;
              return (
                <li key={habit.id} className="row">
                  <span className="row-icon" style={{ color: habit.color }}><Icon name={habit.icon} size={18} /></span>
                  <span className="row-main"><strong>{habit.name}</strong><small>{slips ? plural(slips, 'slip') : 'No slips'}</small></span>
                  {slips ? <button className="btn small" onClick={() => removeSlips(habit)} aria-label={`Remove slips on ${habit.name}`}>Remove</button> : null}
                  <button className="btn small" onClick={() => setSlip(habit)} aria-label={`I slipped on ${habit.name}`}>I slipped</button>
                </li>
              );
            })}
          </ul>
        ) : <div className="empty"><p>No habits yet.</p><Link className="btn small" to="/app/habits"><Plus size={15} /> Add a habit</Link></div>}
      </section>

      <section className="card">
        <header className="card-head"><h2>Metrics</h2>{logs.length ? <span className="count">{logs.length}</span> : null}</header>
        {logs.length ? (
          <Glide className="list" still={date}>
            {[...many].map(([id, count]) => { const metric = metrics.get(id); return metric ? (
              <li key={id} className="row">
                <button className="row-hit" aria-expanded={opened.has(id)} onClick={() => setOpened((now) => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; })}>
                  <span className="row-icon" style={{ color: metric.color }}><Icon name={metric.icon} size={18} /></span>
                  <span className="row-main"><strong>{metric.name}</strong><small>{count} entries. {opened.has(id) ? 'Hide' : 'Show'} them</small></span>
                  <span className="row-num">{withUnit(logs.filter((log) => log.metricId === id).reduce((sum, log) => sum + (Number(log.value) || 0), 0), metric.unit)}</span>
                </button>
              </li>
            ) : null; })}
            {logs.filter((log) => !many.has(log.metricId) || opened.has(log.metricId)).map((log) => {
              const metric = metrics.get(log.metricId), value = valueOf(log, metric), type = metric ? stoolType(log) : undefined, time = log.tags.includes('daily-summary') ? '' : prettyTime(log.timestamp);
              return metric ? (
                <li key={log.id} className="row">
                  <button className="row-hit" onClick={() => setEditing(log)} aria-label={`Edit ${metric.name}${time ? ` from ${time}` : ''}`}>
                    <span className="row-icon" style={{ color: metric.color }}><Icon name={metric.icon} size={18} /></span>
                    <span className="row-main"><strong>{metric.name}</strong><small>{[time, type ? STOOL_TYPES[type - 1] : '', log.note].filter(Boolean).join(' · ')}</small></span>
                    <span className="row-num">{typeof log.value === 'boolean' ? (log.value ? 'Yes' : 'No') : metric.type === 'text' || value === null ? String(log.value) : withUnit(value, metric.unit)}</span>
                  </button>
                </li>
              ) : null;
            })}
          </Glide>
        ) : null}
        <div className="ideas add-metric" role="group" aria-label="Log a metric for this day">
          {quickMetrics(data.metricDefinitions, data.metricLogs, 40).map((metric) => <button type="button" key={metric.id} aria-label={`Log ${metric.name}`} onClick={() => setAdding(metric)}><Icon name={metric.icon} size={16} style={{ color: metric.color }} />{metric.name}</button>)}
        </div>
      </section>

      <section className="card">
        <header className="card-head"><h2>Note</h2></header>
        <NoteBox key={date} onSave={(text) => saveDayNote(date, { text })} text={note?.text ?? ''} label={date === today ? 'How is today going?' : 'What was this day like?'} rows={4} />
      </section>

      {plans.length ? <section className="card">{plans.map((group) => <div key={group.title} className="day-group"><h3>{group.title}</h3><ul>{group.rows.map((row) => <li key={row.id}><span>{row.name}</span><b>{row.value}</b></li>)}</ul></div>)}</section> : null}

      {adding ? <LogSheet metric={adding} last={last(adding)} date={date} onClose={() => setAdding(null)} /> : null}
      {editing && metrics.get(editing.metricId) ? <LogSheet key={editing.id} metric={metrics.get(editing.metricId)!} log={editing} onClose={() => setEditing(null)} /> : null}
      {slip ? <SlipSheet habit={slip} best={0} date={date} onClose={() => setSlip(null)} /> : null}
      {amount ? <AmountSheet habit={amount} count={marks.get(amount.id)?.get(date)?.count ?? 0} date={date} onClose={() => setAmount(null)} /> : null}
    </main>
  );
}
