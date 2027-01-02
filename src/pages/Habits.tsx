import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Archive, ArrowUpDown, BarChart3, Bell, Flame, Palmtree, Pause, Pencil, Play, Plus, Search, SkipForward, Trash2, Undo2 } from 'lucide-react';
import { db } from '../db/lifexpDb';
import { useHeld } from '../hooks/useHeld';
import { useLifeData } from '../hooks/useLifeData';
import { ArrangeSheet } from '../components/ArrangeSheet';
import { AmountSheet, HabitCheck } from '../components/HabitCheck';
import { Count } from '../components/Count';
import { Glide } from '../components/Glide';
import { fill } from '../utils/motion';
import { HabitForm } from '../components/HabitForm';
import { Icon } from '../components/Icon';
import { QuitRow } from '../components/QuitRow';
import { ReminderSheet } from '../components/ReminderSheet';
import { RowMenu } from '../components/RowMenu';
import { TimeOff } from '../components/TimeOff';
import { useToast } from '../components/Toast';
import type { Habit, HabitStatus } from '../types';
import { allMarks, contextOf, doneInWeek, groupNames, isDue, isQuit, isTally, marksOf, perWeek, rateOf, scheduleLabel, streakLabel, streakOf, strengthOf } from '../utils/habits';
import { num, plural, targetLabel, unitFor } from '../utils/format';
import { clearHabitDay, logHabit } from '../utils/actions';
import { lastNDays, longDay, todayKey } from '../utils/dates';

export function Habits() {
  const data = useLifeData();
  const toast = useToast();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState('due');
  const [form, setForm] = useState<Habit | 'new' | null>(null);
  const [amount, setAmount] = useState<Habit | null>(null);
  const [remind, setRemind] = useState<Habit | null>(null);
  const [arrange, setArrange] = useState(false);
  const [away, setAway] = useState(false);
  if (!data?.settings) return null;

  const today = todayKey(), week = lastNDays(7), ctx = contextOf(data);
  const marks = allMarks(data.habits, data.habitCompletions);
  const own = (habit: Habit) => marks.get(habit.id) ?? marksOf(habit, []);
  const kept = data.habits.filter((habit) => habit.status !== 'archived'), archived = data.habits.filter((habit) => habit.status === 'archived');
  const quits = kept.filter((habit) => isQuit(habit) && habit.status === 'active');
  const visible = kept.filter((habit) => !isQuit(habit) || habit.status === 'paused');
  const active = visible.filter((habit) => habit.status === 'active'), ticks = active.filter((habit) => !isTally(habit)), tallies = active.filter(isTally);
  const doneToday = ticks.filter((habit) => own(habit).get(today)?.done).length, dueToday = ticks.filter((habit) => isDue(habit, own(habit), today, ctx)).length;
  const info = new Map(visible.map((habit) => [habit.id, { streak: streakOf(habit, own(habit), ctx), rate: rateOf(habit, own(habit), ctx, 30), strength: strengthOf(habit, own(habit), ctx).score }]));
  const rates = active.flatMap((habit) => info.get(habit.id)?.rate ?? []);
  const avgRate = rates.length ? Math.round((rates.reduce((sum, rate) => sum + rate.done, 0) / rates.reduce((sum, rate) => sum + rate.asked, 0)) * 100) : undefined;
  const strongest = Math.max(0, ...active.map((habit) => info.get(habit.id)?.strength ?? 0));

  let rows = visible;
  if (query) rows = rows.filter((habit) => habit.name.toLowerCase().includes(query.toLowerCase()) || habit.description.toLowerCase().includes(query.toLowerCase()));
  if (category !== 'all') rows = rows.filter((habit) => habit.categoryId === category);
  const rank = (habit: Habit) => { const mark = own(habit).get(today); return habit.status === 'paused' ? 4 : mark?.done ? 3 : mark?.skipped ? 2 : isDue(habit, own(habit), today, ctx) ? 0 : 1; };
  const place = (habit: Habit) => { const at = data.categories.findIndex((cat) => cat.id === habit.categoryId); return at < 0 ? data.categories.length : at; };
  rows = [...rows].sort((a, b) => {
    const x = info.get(a.id), y = info.get(b.id);
    if (sort === 'strength') return (y?.strength ?? 0) - (x?.strength ?? 0);
    if (sort === 'category') return place(a) - place(b);
    if (sort === 'name') return a.name.localeCompare(b.name);
    if (sort === 'completion') return (y?.rate?.pct ?? 0) - (x?.rate?.pct ?? 0);
    return rank(a) - rank(b);
  });
  const skip = async (habit: Habit) => {
    if (own(habit).get(today)?.skipped) { await clearHabitDay(habit); return toast(`${habit.name} is back on for today.`, 'info'); }
    await logHabit(habit, { skipped: true });
    toast(`${habit.name} skipped. Your streak is safe.`);
  };

  const setStatus = async (habitId: string, status: HabitStatus) => {
    await db.habits.update(habitId, { status, updatedAt: new Date().toISOString() });
    toast(status === 'archived' ? 'Habit archived. It is at the bottom of this page.' : status === 'paused' ? 'Habit paused.' : 'Habit is back.');
  };

  const remove = async (habit: Habit) => {
    if (!window.confirm(`Delete ${habit.name} and all of its history?`)) return;
    await db.transaction('rw', db.habits, db.habitCompletions, () => Promise.all([db.habits.delete(habit.id), db.habitCompletions.where('habitId').equals(habit.id).delete()]));
    toast('Habit deleted.');
  };

  return (
    <main className="page">
      <section className="summary-strip">
        {tallies.length ? <div><span>Counted today</span><strong><Count value={tallies.filter((habit) => own(habit).get(today)?.count).length} /><small> of {tallies.length}</small></strong></div> : null}
        {ticks.length ? <><div><span>Done today</span><strong><Count value={doneToday} /><small> of {dueToday}</small></strong></div>
        <div><span>Strongest habit</span><strong>{strongest}<small>%</small></strong></div>
        <div><span>Done in 30 days</span><strong>{avgRate === undefined ? 'New' : <>{avgRate}<small>%</small></>}</strong></div></> : null}
        <button className="btn primary" onClick={() => setForm(form === 'new' ? null : 'new')} aria-expanded={form === 'new'}><Plus size={16} /> New habit</button>
      </section>

      {form ? <HabitForm key={form === 'new' ? 'new' : form.id} habit={form === 'new' ? undefined : form} categories={data.categories} taken={new Set(kept.map((habit) => habit.name.toLowerCase()))} groups={groupNames(kept)} monday={data.settings.weekStartsOn === 'monday'} onClose={() => setForm(null)} /> : null}

      {quits.length ? (
        <section className="card">
          <header className="card-head"><h2>Habits to break</h2><span className="count">{quits.length}</span></header>
          <ul className="list">{quits.map((habit) => <QuitRow key={habit.id} habit={habit} marks={own(habit)} xp={data.xpTransactions} xpEnabled={data.settings!.xpEnabled} />)}</ul>
        </section>
      ) : null}

      {visible.length || !quits.length ? <section className="card">
        <div className="toolbar">
          {visible.length > 8 || query || category !== 'all' ? <><label className="search"><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search habits" aria-label="Search habits" /></label>
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category"><option value="all">All categories</option>{data.categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}</select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort"><option value="due">To do first</option><option value="name">Name</option><option value="strength">Strength</option><option value="completion">Done in 30 days</option><option value="category">Category</option></select>
          </> : null}
          {active.length > 1 ? <button className="btn small" onClick={() => setArrange(true)}><ArrowUpDown size={15} /> Order</button> : null}
          <button className="btn small" onClick={() => setAway(true)}><Palmtree size={15} /> Time off</button>
        </div>
        <HeldRows still={`${query}|${category}|${sort}`} rows={rows}>
          {(habit) => {
            const { streak, rate, strength } = info.get(habit.id)!, days = own(habit), mark = days.get(today);
            const paused = habit.status === 'paused', times = perWeek(habit.frequency), due = isDue(habit, days, today, ctx);
            return (
              <li key={habit.id} className={`row tall ${mark?.done && !isTally(habit) ? 'is-done' : ''} ${paused ? 'is-paused' : ''} ${mark?.skipped ? 'is-skipped' : ''}`}>
                <span className="row-icon lg" style={{ color: habit.color }}><Icon name={habit.icon} size={20} /></span>
                <span className="row-main">
                  <strong><Link to={`/app/habits/${habit.id}`}>{habit.name}</Link>{paused ? <em className="tag">Paused</em> : null}</strong>
                  <small>{[isTally(habit) ? `${num(mark?.count ?? 0)} ${unitFor(mark?.count ?? 0, habit.unit)} today` : scheduleLabel(habit), isTally(habit) ? `${num(week.reduce((sum, day) => sum + (days.get(day)?.count ?? 0), 0))} in 7 days` : habit.targetCount > 1 || habit.unit !== 'times' ? targetLabel(habit.targetCount, habit.unit) : '', times && !isTally(habit) ? `${doneInWeek(days, today, ctx)} of ${times} this week` : '', mark?.skipped ? 'Skipped today' : !due && !paused && !isTally(habit) ? 'Not due today' : ''].filter(Boolean).join(' · ')}</small>
                  {isQuit(habit) || isTally(habit) ? null : (
                    <span className="habit-meta">
                      {streak.best ? <span className={`streak-mini ${streak.current ? 'lit' : ''}`}><Flame size={13} /> {streakLabel(streak)} <i>best {streak.best}</i></span> : null}
                      <span className="dots7" role="img" aria-label={`${plural(week.filter((day) => days.get(day)?.done).length, 'day')} done in the last 7`}>
                        {week.map((day) => { const past = days.get(day); return <i key={day} className={past?.done ? 'on' : past?.skipped || ctx.off.has(day) ? 'skip' : past?.count ? 'some' : ''} title={longDay(day)} />; })}
                      </span>
                      <span className="rate" title={rate ? `Done ${rate.done} of ${rate.asked} in 30 days` : 'Strength'}><span className="bar"><span style={fill(strength)} /></span>{strength}% strong</span>
                    </span>
                  )}
                </span>
                <span className="row-side">
                  <RowMenu
                    label={`More for ${habit.name}`}
                    items={[
                      { label: 'Edit', icon: <Pencil size={16} />, onSelect: () => { setForm(habit); window.scrollTo({ top: 0 }); } },
                      { label: 'Analytics', icon: <BarChart3 size={16} />, onSelect: () => navigate(`/app/habits/${habit.id}`) },
                      ...(paused || isQuit(habit) ? [] : [
                        ...(habit.targetCount > 1 || isTally(habit) ? [{ label: 'Log an amount', icon: <Plus size={16} />, onSelect: () => setAmount(habit) }] : []),
                        ...(mark?.done || isTally(habit) ? [] : [{ label: mark?.skipped ? 'Undo skip' : 'Skip today', icon: <SkipForward size={16} />, onSelect: () => skip(habit) }]),
                        { label: 'Remind me', icon: <Bell size={16} />, onSelect: () => setRemind(habit) },
                      ]),
                      { label: paused ? 'Resume' : 'Pause', icon: paused ? <Play size={16} /> : <Pause size={16} />, onSelect: () => setStatus(habit.id, paused ? 'active' : 'paused') },
                      { label: 'Archive', icon: <Archive size={16} />, onSelect: () => setStatus(habit.id, 'archived') },
                      { label: 'Delete', icon: <Trash2 size={16} />, danger: true, onSelect: () => remove(habit) },
                    ]}
                  />
                  {isQuit(habit) ? null : <HabitCheck habit={habit} mark={mark} disabled={paused} />}
                </span>
              </li>
            );
          }}
        </HeldRows>
        {!rows.length ? <div className="empty"><p>{visible.length ? 'No habits match. Try another filter.' : 'No habits yet. Start with one small one.'}</p></div> : null}
      </section> : null}

      {archived.length ? (
        <details className="card hidden-metrics"><summary>Archived habits ({archived.length})</summary>
          <ul className="list">{archived.map((habit) => (
            <li key={habit.id} className="row">
              <span className="row-icon" style={{ color: habit.color }}><Icon name={habit.icon} size={18} /></span>
              <span className="row-main"><strong>{habit.name}</strong></span>
              <button className="btn small" onClick={() => setStatus(habit.id, 'active')}><Undo2 size={15} /> Bring back</button>
              <RowMenu label={`More for ${habit.name}`} items={[{ label: 'Delete', icon: <Trash2 size={16} />, danger: true, onSelect: () => remove(habit) }]} />
            </li>
          ))}</ul>
        </details>
      ) : null}
      {amount ? <AmountSheet habit={amount} count={own(amount).get(today)?.count ?? 0} onClose={() => setAmount(null)} /> : null}
      {remind ? <ReminderSheet id={remind.id} name={remind.name} path="/app/habits" frequency={remind.frequency} time={remind.remindAt} onSave={(remindAt) => db.habits.update(remind.id, { remindAt })} onClose={() => setRemind(null)} /> : null}
      {arrange ? <ArrangeSheet habits={active.filter((habit) => !isQuit(habit))} onClose={() => setArrange(false)} /> : null}
      {away ? <TimeOff onClose={() => setAway(false)} /> : null}
    </main>
  );
}

/** The list keeps its order until the ticking stops, then what is done moves down. */
function HeldRows({ rows, still, children }: { rows: Habit[]; still: string; children: (habit: Habit) => ReactNode }) {
  const order = useHeld(rows.map((habit) => habit.id), still), byId = new Map(rows.map((habit) => [habit.id, habit]));
  return <Glide className="list habit-list-full" still={still}>{order.map((id) => children(byId.get(id)!))}</Glide>;
}
