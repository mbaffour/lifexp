import { useState } from 'react';
import type { Habit } from '../types';
import { addDaysToKey, todayKey } from '../utils/dates';
import { plural } from '../utils/format';
import { openOn, type HabitContext, type HabitDays } from '../utils/habits';
import { HabitCheck } from './HabitCheck';
import { Icon } from './Icon';

const KEY = 'lifexp.yesterday.v1';

/** Forgot to tick something last night? One line on Today, which opens to tick it now. Gone once it is done or waved away. */
export function Yesterday({ habits, marks, ctx }: { habits: Habit[]; marks: Map<string, HabitDays>; ctx: HabitContext }) {
  const today = todayKey(), day = addDaysToKey(today, -1);
  const [away, setAway] = useState(() => localStorage.getItem(KEY)), [shown, setShown] = useState<{ day: string; ids: string[] } | null>(null);
  // After days without a word there is another message, which offers time off for all of them.
  const around = habits.some((habit) => [day, addDaysToKey(today, -2), addDaysToKey(today, -3)].some((date) => marks.get(habit.id)?.get(date)));
  const left = openOn(habits, marks, day, ctx), list = shown?.day === day ? shown.ids : null;
  if (away === today || !around || (!left.length && !list)) return null;
  const done = () => { localStorage.setItem(KEY, today); setAway(today); };
  return (
    <div className="yesterday">
      <p className="left-over">
        <span>{left.length ? `${plural(left.length, 'habit')} not ticked yesterday` : 'Yesterday is complete'}</span>
        {list ? null : <button className="btn small" onClick={() => setShown({ day, ids: left.map((habit) => habit.id) })}>Did you do {left.length === 1 ? 'it' : 'them'}?</button>}
        <button className="btn small ghost" onClick={done}>{list ? 'Close' : 'No'}</button>
      </p>
      {list ? (
        <ul className="list">
          {habits.filter((habit) => list.includes(habit.id)).map((habit) => (
            <li key={habit.id} className="row">
              <span className="row-icon" style={{ color: habit.color }}><Icon name={habit.icon} size={18} /></span>
              <span className="row-main"><strong>{habit.name}</strong><small>Yesterday</small></span>
              <HabitCheck habit={habit} mark={marks.get(habit.id)?.get(day)} date={day} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
