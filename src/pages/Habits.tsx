import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Archive, BarChart3, Check, Flame, Pause, Play, Plus, Search, SkipForward, Trash2 } from 'lucide-react';
import { db, uuid } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { Icon } from '../components/Icon';
import { RowMenu } from '../components/RowMenu';
import { useToast } from '../components/Toast';
import type { Habit, HabitDifficulty, HabitStatus } from '../types';
import { streakForHabit } from '../utils/analytics';
import { lastDays, subjectsOf } from '../utils/insights';
import { targetLabel, unitFor } from '../utils/format';
import { logHabit } from '../utils/actions';
import { difficultyMultiplier } from '../utils/gamification';
import { lastNDays, todayKey } from '../utils/dates';

const ICONS = ['Flame', 'BookOpen', 'PenLine', 'Dumbbell', 'Droplets', 'Moon', 'Code2', 'CalendarCheck', 'Home', 'Phone', 'PiggyBank', 'NotebookPen', 'Music', 'Leaf', 'Brain', 'Footprints'];
const COLORS = ['#f97316', '#ef4444', '#ec4899', '#8b5cf6', '#6d5dfc', '#0ea5e9', '#14b8a6', '#22c55e', '#f59e0b', '#64748b'];
const BASE_XP = 20;

export function Habits() {
  const data = useLifeData();
  const toast = useToast();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState('due');
  const [showPaused, setShowPaused] = useState(true);
  const [form, setForm] = useState({ name: '', categoryId: '', difficulty: 'easy' as HabitDifficulty, unit: 'times', targetCount: 1, xpReward: BASE_XP, icon: 'Flame', color: '#f97316' });
  const [open, setOpen] = useState(false);
  if (!data) return null;

  const today = todayKey();
  const week = lastNDays(7);
  const doneOn = (habitId: string, day: string) => data.habitCompletions.some((c) => c.habitId === habitId && c.date === day && !c.skipped);
  const skippedOn = (habitId: string, day: string) => data.habitCompletions.some((c) => c.habitId === habitId && c.date === day && c.skipped);

  const visible = data.habits.filter((habit) => habit.status !== 'archived' && (showPaused || habit.status === 'active'));
  const active = data.habits.filter((h) => h.status === 'active');
  const doneToday = active.filter((h) => doneOn(h.id, today)).length;
  const streaks = new Map(visible.map((h) => [h.id, streakForHabit(h, data.habitCompletions)]));
  const rates = new Map(subjectsOf({ habits: visible, habitCompletions: data.habitCompletions, metricDefinitions: [], metricLogs: [] }).map((subject) => {
    const days = lastDays(subject.days, 30);
    return [subject.id, days.length ? Math.round((days.filter((day) => day.value).length / days.length) * 100) : 0];
  }));
  const bestRunning = Math.max(0, ...[...streaks.values()].map((s) => s.current));
  const avgRate = active.length ? Math.round(active.reduce((s, h) => s + (rates.get(h.id) ?? 0), 0) / active.length) : 0;

  let rows = visible;
  if (query) rows = rows.filter((habit) => habit.name.toLowerCase().includes(query.toLowerCase()) || habit.description.toLowerCase().includes(query.toLowerCase()));
  if (category !== 'all') rows = rows.filter((habit) => habit.categoryId === category);
  rows = [...rows].sort((a, b) => {
    if (sort === 'streak') return (streaks.get(b.id)?.current ?? 0) - (streaks.get(a.id)?.current ?? 0);
    if (sort === 'category') return a.categoryId.localeCompare(b.categoryId);
    if (sort === 'completion') return (rates.get(b.id) ?? 0) - (rates.get(a.id) ?? 0);
    const rank = (h: Habit) => (h.status === 'paused' ? 3 : doneOn(h.id, today) ? 2 : skippedOn(h.id, today) ? 1 : 0);
    return rank(a) - rank(b);
  });

  const createHabit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.name.trim()) return toast('Give the habit a name first.', 'warning');
    if (data.habits.some((habit) => habit.name.toLowerCase() === form.name.trim().toLowerCase() && habit.status !== 'archived')) {
      return toast('That habit already exists.', 'warning');
    }
    await db.habits.add({
      id: uuid('habit_'),
      name: form.name.trim(),
      description: '',
      categoryId: form.categoryId || data.categories[0]?.id,
      frequency: { type: 'daily' },
      targetCount: Math.max(1, Number(form.targetCount)),
      unit: form.unit || 'times',
      difficulty: form.difficulty,
      xpReward: Math.max(0, Number(form.xpReward)),
      icon: form.icon,
      color: form.color,
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    setForm((current) => ({ ...current, name: '' }));
    setOpen(false);
    toast(`${form.name.trim()} added to your habits.`);
  };

  const log = async (habit: Habit, options: { count?: number; skipped?: boolean } = {}) => {
    const xp = await logHabit(habit, options);
    toast(options.skipped ? `${habit.name} skipped. Your streak is safe.` : `${habit.name} ${options.count === 1 && habit.targetCount > 1 ? '+1' : 'done'}. +${xp} XP`);
  };

  const setStatus = async (habitId: string, status: HabitStatus) => {
    await db.habits.update(habitId, { status, updatedAt: new Date().toISOString() });
    toast(status === 'archived' ? 'Habit archived.' : status === 'paused' ? 'Habit paused.' : 'Habit resumed.');
  };

  const remove = async (habit: Habit) => {
    if (!window.confirm(`Delete ${habit.name} and all of its history? This cannot be undone.`)) return;
    await Promise.all([db.habits.delete(habit.id), db.habitCompletions.where('habitId').equals(habit.id).delete()]);
    toast('Habit deleted.');
  };

  return (
    <main className="page">
      <section className="summary-strip">
        <div><span>Done today</span><strong>{doneToday}<small>/{active.length}</small></strong></div>
        <div><span>Longest running streak</span><strong>{bestRunning}<small> days</small></strong></div>
        <div><span>30-day completion</span><strong>{avgRate}<small>%</small></strong></div>
        <button className="btn primary" onClick={() => setOpen((v) => !v)} aria-expanded={open}><Plus size={16} /> New habit</button>
      </section>

      {open ? (
        <section className="card">
          <header className="card-head"><h2>New habit</h2></header>
          <form className="form-grid" onSubmit={createHabit}>
            <label className="span-3">Name<input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Practice guitar" /></label>
            <label>Category<select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>{data.categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}</select></label>
            <label>Difficulty
              <select value={form.difficulty} onChange={(e) => {
                const difficulty = e.target.value as HabitDifficulty;
                setForm({ ...form, difficulty, xpReward: Math.round(BASE_XP * difficultyMultiplier(difficulty)) });
              }}>
                <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option><option value="heroic">Heroic</option>
              </select>
            </label>
            <label>XP reward<input type="number" min="0" value={form.xpReward} onChange={(e) => setForm({ ...form, xpReward: Number(e.target.value) })} /></label>
            <label>Daily target<input type="number" min="1" value={form.targetCount} onChange={(e) => setForm({ ...form, targetCount: Number(e.target.value) })} /></label>
            <label>Unit<input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></label>
            <fieldset className="span-3 picker">
              <legend>Icon</legend>
              {ICONS.map((name) => (
                <button type="button" key={name} className={form.icon === name ? 'on' : ''} aria-pressed={form.icon === name} aria-label={name} onClick={() => setForm({ ...form, icon: name })}>
                  <Icon name={name} size={18} />
                </button>
              ))}
            </fieldset>
            <fieldset className="span-3 picker swatches">
              <legend>Colour</legend>
              {COLORS.map((color) => (
                <button type="button" key={color} className={form.color === color ? 'on' : ''} aria-pressed={form.color === color} aria-label={`Colour ${color}`} style={{ background: color }} onClick={() => setForm({ ...form, color })} />
              ))}
            </fieldset>
            <div className="form-actions span-3">
              <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn primary"><Plus size={16} /> Add habit</button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="card">
        <div className="toolbar">
          <label className="search"><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search habits" aria-label="Search habits" /></label>
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category"><option value="all">All categories</option>{data.categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}</select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort"><option value="due">To do first</option><option value="streak">Streak</option><option value="category">Category</option><option value="completion">Completion rate</option></select>
          <label className="switch"><input type="checkbox" checked={showPaused} onChange={(e) => setShowPaused(e.target.checked)} /><span>Show paused</span></label>
        </div>
        <ul className="list habit-list-full">
          {rows.map((habit) => {
            const streak = streaks.get(habit.id) ?? { current: 0, best: 0 };
            const rate = rates.get(habit.id) ?? 0;
            const done = doneOn(habit.id, today);
            const paused = habit.status === 'paused';
            const categoryName = data.categories.find((cat) => cat.id === habit.categoryId)?.name;
            return (
              <li key={habit.id} className={`row tall ${done ? 'is-done' : ''} ${paused ? 'is-paused' : ''}`}>
                <span className="row-icon lg" style={{ color: habit.color }}><Icon name={habit.icon} size={20} /></span>
                <span className="row-main">
                  <strong><Link to={`/app/habits/${habit.id}`}>{habit.name}</Link>{paused ? <em className="tag">Paused</em> : null}</strong>
                  <small>{categoryName} · {targetLabel(habit.targetCount, habit.unit)} · {habit.difficulty} · {habit.xpReward} XP</small>
                  <span className="habit-meta">
                    <span className={`streak-mini ${streak.current ? 'lit' : ''}`}><Flame size={13} /> {streak.current} <i>best {streak.best}</i></span>
                    <span className="dots7" aria-label="Last 7 days">
                      {week.map((day) => <i key={day} className={doneOn(habit.id, day) ? 'on' : skippedOn(habit.id, day) ? 'skip' : ''} title={day} />)}
                    </span>
                    <span className="rate" title="Days done in the last 30"><span className="bar"><span style={{ width: `${rate}%` }} /></span>{rate}%</span>
                  </span>
                </span>
                <span className="row-side">
                  {habit.targetCount > 1 && !paused ? (
                    <button className="icon-btn" title="Log one" aria-label={`Log one ${unitFor(1, habit.unit)} of ${habit.name}`} onClick={() => log(habit, { count: 1 })}><Plus size={17} /></button>
                  ) : null}
                  <RowMenu
                    items={[
                      { label: 'Analytics', icon: <BarChart3 size={16} />, onSelect: () => navigate(`/app/habits/${habit.id}`) },
                      ...(paused ? [] : [{ label: 'Skip today', icon: <SkipForward size={16} />, onSelect: () => log(habit, { count: 0, skipped: true }) }]),
                      { label: paused ? 'Resume' : 'Pause', icon: paused ? <Play size={16} /> : <Pause size={16} />, onSelect: () => setStatus(habit.id, paused ? 'active' : 'paused') },
                      { label: 'Archive', icon: <Archive size={16} />, onSelect: () => setStatus(habit.id, 'archived') },
                      { label: 'Delete', icon: <Trash2 size={16} />, danger: true, onSelect: () => remove(habit) },
                    ]}
                  />
                  <button className={`check ${done ? 'on' : ''}`} disabled={paused} onClick={() => (done && !window.confirm(`${habit.name} is already done today. Log it again?`) ? undefined : log(habit))} aria-label={done ? `${habit.name} done. Log again` : `Complete ${habit.name}`}>
                    <Check size={18} strokeWidth={3} />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
        {!rows.length ? <div className="empty"><p>No habits match. Try another filter, or add a small one.</p></div> : null}
      </section>
    </main>
  );
}
