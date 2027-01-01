import { groupNames } from '../utils/habits';
import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { HABIT_IDEAS, QUIT_IDEAS, type HabitIdea } from '../data/ideas';
import { db, uuid } from '../db/lifexpDb';
import type { Category, Habit, HabitDifficulty, HabitFrequency } from '../types';
import { useOnce } from '../hooks/useOnce';
import { dateKey, isRealDay, todayKey } from '../utils/dates';
import { categoryIn, guessCategory } from '../utils/analytics';
import { readNumber } from '../utils/format';
import { currencySign } from '../utils/region';
import { difficultyMultiplier } from '../utils/gamification';
import { Icon } from './Icon';
import { LookPick } from './LookPick';
import { useToast } from './Toast';

const ICONS = ['Flame', 'BookOpen', 'PenLine', 'Dumbbell', 'Droplets', 'Moon', 'Code2', 'CalendarCheck', 'Home', 'Phone', 'PiggyBank', 'NotebookPen', 'Music', 'Leaf', 'Brain', 'Footprints', 'Pill', 'Sparkles', 'Bike', 'Salad', 'Dog', 'Languages', 'CigaretteOff', 'WineOff', 'CandyOff', 'Smartphone'];
const BASE_XP = 20;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SCHEDULES: { type: HabitFrequency['type']; label: string }[] = [{ type: 'daily', label: 'Every day' }, { type: 'specificDays', label: 'Some days' }, { type: 'timesPerWeek', label: 'Times a week' }, { type: 'customInterval', label: 'Every few days' }];

/** What a tap does. */
type Mode = 'count' | 'tick' | 'goal';
const MODES: { mode: Mode; label: string; note: string }[] = [
  { mode: 'count', label: 'Count it', note: 'Each tap adds one. No goal, and nothing to miss.' },
  { mode: 'tick', label: 'Tick it once', note: 'One tick a day, on the days you choose.' },
  { mode: 'goal', label: 'Daily goal', note: 'Each tap adds one until your goal is met. It keeps counting after.' },
];
const modeOf = (habit: Habit): Mode => (habit.tally ? 'count' : habit.targetCount > 1 || habit.unit !== 'times' ? 'goal' : 'tick');

type Draft = Pick<Habit, 'name' | 'categoryId' | 'frequency' | 'targetCount' | 'unit' | 'difficulty' | 'xpReward' | 'icon' | 'color' | 'group'> & { mode: Mode; quit: boolean; quitFrom: string; cost: string };
const blank = (categoryId = ''): Draft => ({ name: '', categoryId, frequency: { type: 'daily' }, targetCount: 1, unit: 'times', difficulty: 'easy', xpReward: BASE_XP, icon: 'Flame', color: '#f97316', mode: 'count', quit: false, quitFrom: todayKey(), cost: '' });

/** One form to add a habit or change one: what it is and how often come first, the rest is tucked away. */
export function HabitForm({ habit, categories, taken, monday, groups = groupNames([]), onClose }: { habit?: Habit; groups?: string[]; categories: Category[]; taken: Set<string>; monday: boolean; onClose: () => void }) {
  const toast = useToast(), once = useOnce();
  const [form, setForm] = useState<Draft>(() => (habit ? { ...habit, mode: modeOf(habit), quit: habit.kind === 'quit', quitFrom: habit.quitFrom ?? dateKey(habit.createdAt), cost: habit.costPerDay ? String(habit.costPerDay) : '' } : blank()));
  const set = (change: Partial<Draft>) => setForm((now) => ({ ...now, ...change }));
  const { frequency } = form, order = monday ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
  const ideas = habit ? [] : (form.quit ? QUIT_IDEAS : HABIT_IDEAS).filter((idea) => !taken.has(idea.name.toLowerCase()));
  const use = (idea: HabitIdea) => set({ name: idea.name, icon: idea.icon, color: idea.color, unit: idea.unit ?? 'times', targetCount: 1, mode: idea.tally || idea.kind === 'quit' ? 'count' : 'tick', categoryId: categoryIn(categories, idea.category)?.id ?? '' });
  // The list shows what will be saved: the person's pick, or what fits the name so far.
  const categoryId = form.categoryId || guessCategory(categories, form.name, 'Custom');

  const submit = (event: FormEvent) => { event.preventDefault(); void once(save); };
  const save = async () => {
    const name = form.name.trim(), now = new Date().toISOString();
    if (!name) return toast('Give the habit a name first.', 'warning');
    if (taken.has(name.toLowerCase()) && name.toLowerCase() !== habit?.name.toLowerCase()) return toast('That habit already exists.', 'warning');
    if (!form.quit && form.mode === 'goal' && !(form.targetCount >= 1)) return toast('Type your daily goal first.', 'warning');
    if (!form.quit && form.mode !== 'count' && frequency.type === 'specificDays' && !frequency.days?.length) return toast('Pick at least one day.', 'warning');
    if (form.quit && form.quitFrom && !isRealDay(form.quitFrom)) return toast('Check the date of the last time.', 'warning');
    const targetCount = form.mode === 'goal' ? Math.max(1, Math.round(form.targetCount)) : 1;
    const record = {
      name, categoryId, unit: (form.mode !== 'tick' && form.unit.trim()) || 'times', targetCount: form.quit ? 1 : targetCount, tally: !form.quit && form.mode === 'count', frequency: form.quit || form.mode === 'count' ? { type: 'daily' as const } : frequency,
      difficulty: form.difficulty, xpReward: Math.max(0, Number(form.xpReward) || 0), icon: form.icon, color: form.color, updatedAt: now,
      kind: form.quit ? 'quit' as const : 'build' as const, quitFrom: form.quit ? (form.quitFrom && form.quitFrom <= todayKey() ? form.quitFrom : todayKey()) : undefined, costPerDay: form.quit ? readNumber(form.cost) || undefined : undefined, group: form.quit ? undefined : form.group?.trim() || undefined,
    };
    if (habit) {
      await db.habits.update(habit.id, record);
      toast('Saved.');
    } else {
      await db.habits.add({ id: uuid('habit_'), description: '', status: 'active', createdAt: now, ...record });
      toast(form.quit ? `${name} added. The count starts now.` : `${name} added to your habits.`);
    }
    onClose();
  };

  return (
    <section className="card">
      <header className="card-head"><h2>{habit ? `Edit ${habit.name}` : 'New habit'}</h2></header>
      <form className="habit-form" onSubmit={submit}>
        {!habit ? (
          <div className="seg wide" role="group" aria-label="Kind of habit">
            <button type="button" className={form.quit ? '' : 'on'} aria-pressed={!form.quit} onClick={() => set({ quit: false })}>Build a habit</button>
            <button type="button" className={form.quit ? 'on' : ''} aria-pressed={form.quit} onClick={() => set({ quit: true, icon: 'CigaretteOff', color: '#64748b' })}>Break a habit</button>
          </div>
        ) : null}
        <label>Name<input autoFocus value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder={form.quit ? 'Smoking' : 'Practice guitar'} /></label>
        {ideas.length ? <div className="ideas" role="group" aria-label="Ideas">{ideas.map((idea) => <button type="button" key={idea.name} aria-pressed={form.name === idea.name} onClick={() => use(idea)}><Icon name={idea.icon} size={16} style={{ color: idea.color }} />{idea.name}</button>)}</div> : null}

        {form.quit ? (
          <div className="form-grid">
            <label>Last time was<input type="date" value={form.quitFrom} max={todayKey()} onChange={(e) => set({ quitFrom: e.target.value })} /></label>
            <label>What a day of it costs, in {currencySign()}<input inputMode="decimal" value={form.cost} onChange={(e) => set({ cost: e.target.value })} placeholder="Optional, like 8" /></label>
          </div>
        ) : (
          <>
            <fieldset className="schedule">
              <legend>What a tap does</legend>
              <div className="seg wide">{MODES.map((item) => <button type="button" key={item.mode} className={form.mode === item.mode ? 'on' : ''} aria-pressed={form.mode === item.mode} onClick={() => set({ mode: item.mode })}>{item.label}</button>)}</div>
              <p className="note">{MODES.find((item) => item.mode === form.mode)?.note}</p>
            </fieldset>
            {form.mode === 'count' ? null : <fieldset className="schedule">
              <legend>How often</legend>
              <div className="seg wide">
                {SCHEDULES.map((item) => {
                  const on = frequency.type === item.type || (item.type === 'timesPerWeek' && frequency.type === 'weekly');
                  return <button type="button" key={item.type} className={on ? 'on' : ''} aria-pressed={on} onClick={() => set({ frequency: item.type === 'specificDays' ? { type: item.type, days: frequency.days ?? [1, 3, 5] } : item.type === 'timesPerWeek' ? { type: item.type, timesPerWeek: frequency.timesPerWeek ?? 3 } : item.type === 'customInterval' ? { type: item.type, intervalDays: frequency.intervalDays ?? 2 } : { type: 'daily' } })}>{item.label}</button>;
                })}
              </div>
              {frequency.type === 'specificDays' ? (
                <div className="day-picks">{order.map((day) => { const on = Boolean(frequency.days?.includes(day)); return <button type="button" key={day} aria-pressed={on} onClick={() => set({ frequency: { type: 'specificDays', days: on ? frequency.days?.filter((item) => item !== day) : [...(frequency.days ?? []), day] } })}>{DAYS[day]}</button>; })}</div>
              ) : null}
              {frequency.type === 'timesPerWeek' ? <div className="day-picks">{[1, 2, 3, 4, 5, 6].map((times) => <button type="button" key={times} aria-label={`${times} times a week`} aria-pressed={frequency.timesPerWeek === times} onClick={() => set({ frequency: { type: 'timesPerWeek', timesPerWeek: times } })}>{times}×</button>)}</div> : null}
              {frequency.type === 'customInterval' ? <label className="inline">Every<input type="number" min="2" max="90" value={frequency.intervalDays ?? 2} onChange={(e) => set({ frequency: { type: 'customInterval', intervalDays: Math.min(90, Math.max(1, Number(e.target.value) || 1)) } })} />days</label> : null}
            </fieldset>}
            {form.mode === 'tick' ? null : <div className="form-grid">
              {form.mode === 'goal' ? <label>Daily goal<input type="number" min="1" value={form.targetCount || ''} onChange={(e) => set({ targetCount: Number(e.target.value) })} /></label> : null}
              <label>Counted in<input value={form.unit} onChange={(e) => set({ unit: e.target.value })} placeholder="times" list="habit-units" /></label>
              <datalist id="habit-units">{['times', 'minutes', 'cups', 'pages', 'steps', 'hours'].map((unit) => <option key={unit} value={unit} />)}</datalist>
            </div>}
          </>
        )}

        <details className="more-options">
          <summary>More options</summary>
          <div className="form-grid">
            <label>Category<select value={categoryId} onChange={(e) => set({ categoryId: e.target.value })}>{categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}</select></label>
            {form.quit ? null : (
              <>
                <label>Difficulty
                  <select value={form.difficulty} onChange={(e) => { const difficulty = e.target.value as HabitDifficulty; set({ difficulty, xpReward: Math.round(BASE_XP * difficultyMultiplier(difficulty)) }); }}>
                    <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option><option value="heroic">Heroic</option>
                  </select>
                </label>
                {form.mode === 'count' ? null : <label>Group on Today<input value={form.group ?? ''} maxLength={30} list="habit-groups" placeholder="None, or Morning" onChange={(e) => set({ group: e.target.value })} /></label>}
                <datalist id="habit-groups">{groups.map((name) => <option key={name} value={name} />)}</datalist>
                <label>XP each day<input type="number" min="0" value={form.xpReward} onChange={(e) => set({ xpReward: Number(e.target.value) })} /></label>
              </>
            )}
            <LookPick icons={ICONS} icon={form.icon} color={form.color} onPick={set} />
          </div>
        </details>
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary">{habit ? 'Save' : <><Plus size={16} /> Add habit</>}</button>
        </div>
      </form>
    </section>
  );
}
