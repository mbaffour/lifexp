import { useRef, useState } from 'react';
import { useToast } from './Toast';
import { Sheet } from './Sheet';
import type { BlockRule, Category, TimetableBlock, TodoItem, TodoPriority, TodoRepeat } from '../types';
import { deleteBlock, saveBlock, saveTodo, type BlockDraft } from '../utils/actions';
import { EVERY_DAY, WEEKDAYS, blockEnd, blockMinutes, blockTimes, daysLabel, firstOn, overlaps, overnight, ruleLabel, shiftDays, toMinutes, weekdayOf } from '../utils/blocks';
import { isRealDay, longDay, minutesIntoDay, prettyClock, todayKey } from '../utils/dates';
import { spell } from '../utils/timer';
import { PRIORITY_XP, REPEATS, dayWord, dueOf, plainCategory, repeatLabel, type QuickTodo } from '../utils/todos';

const Categories = ({ list, value, onChange }: { list: Category[]; value: string; onChange: (id: string) => void }) => (
  <label>Category<select value={value} onChange={(e) => onChange(e.target.value)}>{list.map((item) => <option key={item.id} value={item.id}>{item.id === plainCategory(list) ? 'None' : item.name}</option>)}</select></label>
);

/** Add or change a to-do. */
export function TodoSheet({ todo, start, categories, xp, onClose }: { todo?: TodoItem; start?: QuickTodo; categories: Category[]; xp: boolean; onClose: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({
    title: todo?.title ?? start?.title ?? '', due: todo ? dueOf(todo) : start?.due ?? '', time: todo ? todo.dueTime ?? '' : start?.time ?? '',
    repeat: (todo?.repeat ?? start?.repeat ?? '') as TodoRepeat | '', every: (todo ?? start)?.every ?? 1,
    priority: (todo?.priority ?? start?.priority ?? 'normal') as TodoPriority, categoryId: todo?.categoryId ?? plainCategory(categories), description: todo?.description ?? '', steps: todo?.checklist.join('\n') ?? '',
  });
  const [error, setError] = useState('');
  // The everyday ones, and whatever this one has, like every 10 days.
  const [repeats] = useState(() => { const list: [TodoRepeat, number][] = REPEATS.map(([value]) => [value, 1]); list.splice(3, 0, ['weekly', 2]); if (form.repeat && !list.some(([value, every]) => value === form.repeat && every === form.every)) list.push([form.repeat, form.every]); return list; });
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change });
  const save = async () => {
    if (!form.title.trim()) { setError('Give it a name first.'); return false; }
    if (form.due && !isRealDay(form.due)) { setError('Check the date.'); return false; }
    if (form.time && !form.due) { setError('Pick a day for that time.'); return false; }
    if (form.repeat && !form.due) { setError('Pick a first date for it to repeat from.'); return false; }
    await saveTodo({ title: form.title.trim(), description: form.description.trim(), categoryId: form.categoryId, priority: form.priority, due: form.due, time: form.time, repeat: form.repeat || undefined, every: form.every, checklist: [...new Set(form.steps.split('\n').map((step) => step.trim()).filter(Boolean))] }, todo);
    toast(todo ? 'To-do updated.' : 'To-do added.');
    return true;
  };
  return (
    <Sheet title={todo ? 'Edit to-do' : 'New to-do'} onClose={onClose} onSubmit={save}>
      <label>What needs doing?<input data-focus value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="Finish results figure" /></label>
      <div className="pair">
        <label>Day<input type="date" value={form.due} onChange={(e) => set({ due: e.target.value })} /></label>
        <label>Time<input type="time" value={form.time} onChange={(e) => set({ time: e.target.value })} /></label>
        <label>Repeat<select value={form.repeat ? `${form.repeat}:${form.every}` : ''} onChange={(e) => { const [repeat, every] = e.target.value.split(':'); set({ repeat: repeat as TodoRepeat | '', every: Number(every) || 1 }); }}><option value="">Never</option>{repeats.map(([value, every]) => <option key={`${value}:${every}`} value={`${value}:${every}`}>{repeatLabel(value, every)}</option>)}</select></label>
        <label>Priority<select value={form.priority} onChange={(e) => set({ priority: e.target.value as TodoPriority })}>{(['low', 'normal', 'high', 'urgent'] as const).map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}{xp ? `, ${PRIORITY_XP[value]} XP` : ''}</option>)}</select></label>
        <Categories list={categories} value={form.categoryId} onChange={(categoryId) => set({ categoryId })} />
      </div>
      <label>Steps<textarea rows={3} value={form.steps} onChange={(e) => set({ steps: e.target.value })} placeholder="One on each line. Optional." /></label>
      <label>Note<input value={form.description} onChange={(e) => set({ description: e.target.value })} placeholder="Optional" /></label>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="sheet-actions"><button className="btn primary">{todo ? 'Save' : 'Add to-do'}</button></div>
    </Sheet>
  );
}

const DAY_LETTERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
type Repeats = 'never' | 'daily' | 'weekdays' | 'days';
const kindOf = (days: number[]): Repeats => { const label = daysLabel(days); return !label ? 'never' : label === 'Every day' ? 'daily' : label === 'Weekdays' ? 'weekdays' : 'days'; };

/** Add or change a block in the timetable. `rule` is there when the block is one day of a series. */
export function BlockSheet({ block, rule, date, blocks, todos, categories, mondayFirst, onClose }: { block?: TimetableBlock; rule?: BlockRule; date: string; blocks: TimetableBlock[]; todos: TodoItem[]; categories: Category[]; mondayFirst: boolean; onClose: () => void }) {
  const toast = useToast(), today = todayKey(), over = Boolean(rule && block && block.date < today);
  // A new block follows the last one of the day.
  const last = blocks.filter((item) => item.date === date && !overnight(item) && minutesIntoDay(item.startTime) <= toMinutes(item.startTime)).map((item) => item.endTime).sort().pop(), from = last && last < '22:30' ? last : '09:00';
  const [form, setForm] = useState<BlockDraft>(() => (block
    ? { title: block.title, description: block.description, categoryId: block.categoryId, date: block.date, startTime: block.startTime, endTime: block.endTime, todoIds: block.todoIds }
    : { title: '', description: '', categoryId: plainCategory(categories), date, startTime: from, endTime: `${String(Number(from.slice(0, 2)) + 1).padStart(2, '0')}${from.slice(2)}`, todoIds: [] }));
  const [repeats, setRepeats] = useState<Repeats>(kindOf(rule?.days ?? [])), [picked, setPicked] = useState<number[]>(rule?.days ?? []);
  const [ends, setEnds] = useState(rule?.ends ?? ''), [every, setEvery] = useState(rule?.every ?? 1);
  const [error, setError] = useState(''), [asking, setAsking] = useState(false);
  const scope = useRef<'one' | 'later' | undefined>(undefined);
  const set = (change: Partial<BlockDraft>) => { setForm({ ...form, ...change }); setAsking(false); };
  const days = repeats === 'daily' ? EVERY_DAY : repeats === 'weekdays' ? WEEKDAYS : repeats === 'days' ? picked : [];
  const otherDays = Boolean(rule && !over) && daysLabel(days) !== daysLabel(rule!.days), newDays = otherDays || (Boolean(rule && !over) && (ends !== (rule!.ends ?? '') || every !== (rule!.every ?? 1)));
  const timed = Boolean(form.date && form.startTime && form.endTime), same = timed && form.startTime === form.endTime;
  const clash = timed && !same ? blocks.find((item) => item.id !== block?.id && item.status !== 'skipped' && overlaps(form, item)) : undefined;
  const lateNight = timed && minutesIntoDay(form.startTime) > toMinutes(form.startTime);
  const first = timed && days.length && !rule && form.date >= today ? firstOn(form.date, days) : form.date;
  const save = async () => {
    const chosen = scope.current ?? (newDays ? 'later' : undefined);
    scope.current = undefined;
    const problem = !form.title.trim() ? 'Give it a name first.' : !timed ? 'Pick a day, a start and an end.' : !isRealDay(form.date) ? 'Check the date.' : same ? 'It ends when it starts. Pick another end.' : overnight(form) && blockMinutes(form) > 1080 ? 'The end has to come after the start, or in the night that follows.' : repeats === 'days' && !picked.length ? 'Pick at least one day.'
      : days.length && ends && !isRealDay(ends) ? 'Check the last day.' : days.length && ends && ends < form.date ? 'The last day comes before the first one.'
      : rule && chosen === 'later' && form.date !== block!.date && form.date < today ? 'Later ones cannot move to a day that is over.' : '';
    if (problem) { setError(problem); setAsking(false); return false; }
    setError('');
    if (rule && !over && !chosen) { setAsking(true); return false; }
    const moved = rule && !otherDays && form.date !== block!.date ? shiftDays(rule.days, block!.date, form.date) : days;
    await saveBlock({ ...form, title: form.title.trim(), description: form.description.trim() }, block, { days: moved, later: chosen === 'later', turns: { ends: ends || undefined, every } });
    toast(block ? (chosen === 'later' ? 'This and later ones updated.' : 'Block updated.') : 'Block added.');
    return true;
  };
  const order = mondayFirst ? [1, 2, 3, 4, 5, 6, 0] : EVERY_DAY;
  return (
    <Sheet title={block ? 'Edit block' : 'New block'} onClose={onClose} onSubmit={save}>
      <label>What is this time for?<input data-focus value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="Deep work" /></label>
      <div className="pair">
        <label>From<input type="time" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} /></label>
        <label>To<input type="time" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} /></label>
        <label>Day<input type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} /></label>
        <Categories list={categories} value={form.categoryId} onChange={(categoryId) => set({ categoryId })} />
      </div>
      {timed && !same ? <p className="note block-span" aria-live="polite">{overnight(form) ? `Until ${blockEnd(form)}, ` : ''}{spell(blockMinutes(form))}{overnight(form) ? ' in all' : ''}.{lateNight && isRealDay(form.date) ? ` This is late in the night of ${longDay(form.date)}, after midnight.` : ''}</p> : null}
      {over ? <p className="note">{ruleLabel(rule!)}. This day is over, so only it changes.</p> : (
        <div className="block-repeat">
          <label>Repeat<select value={repeats} onChange={(e) => { const next = e.target.value as Repeats; setRepeats(next); setAsking(false); if (next === 'days' && !picked.length && isRealDay(form.date)) setPicked([weekdayOf(form.date)]); }}><option value="never">Never</option><option value="daily">Every day</option><option value="weekdays">Weekdays</option><option value="days">Chosen days</option></select></label>
          {repeats === 'days' ? <div className="day-picks" role="group" aria-label="Days">{order.map((day) => <button type="button" key={day} aria-pressed={picked.includes(day)} onClick={() => { setPicked(picked.includes(day) ? picked.filter((item) => item !== day) : [...picked, day].sort()); setAsking(false); }}>{DAY_LETTERS[day]}</button>)}</div> : null}
          {days.length ? (
            <div className="pair">
              <label className="at-top">How often<select value={every} onChange={(e) => { setEvery(Number(e.target.value)); setAsking(false); }}>{[1, 2, 3, 4].map((weeks) => <option key={weeks} value={weeks}>{weeks === 1 ? 'Every week' : `Every ${weeks} weeks`}</option>)}</select></label>
              <label>Last day <input type="date" value={ends} min={form.date} aria-describedby="block-ends" onChange={(e) => { setEnds(e.target.value); setAsking(false); }} /><small className="hint" id="block-ends">Optional, such as the end of term</small></label>
            </div>
          ) : null}
          {first !== form.date ? <p className="note">The first one is {dayWord(first, today).replace(/^(Today|Tomorrow)$/, (word) => word.toLowerCase())}.</p> : null}
          {newDays ? <p className="note">{days.length ? 'This counts for this and later ones.' : 'It stops repeating after this one.'} Earlier ones stay as they are.</p> : null}
        </div>
      )}
      {todos.length ? <label>For a to-do<select value={form.todoIds[0] ?? ''} onChange={(e) => set({ todoIds: e.target.value ? [e.target.value] : [] })}><option value="">None</option>{todos.map((todo) => <option key={todo.id} value={todo.id}>{todo.title}</option>)}</select></label> : null}
      <label>Note<input value={form.description} onChange={(e) => set({ description: e.target.value })} placeholder="Optional" /></label>
      {clash ? <p className="note">Overlaps {clash.title}, {blockTimes(clash)}. You can still save it.</p> : null}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {asking ? (
        <div className="sheet-actions ask" role="group" aria-label="Which ones to change">
          <p>This one repeats. What should change?</p>
          <button className="btn primary" autoFocus onClick={() => { scope.current = 'one'; }}>Only this one</button>
          <button className="btn" onClick={() => { scope.current = 'later'; }}>This and later ones</button>
        </div>
      ) : <div className="sheet-actions"><button className="btn primary">{block ? (newDays ? 'Save this and later ones' : 'Save') : 'Add block'}</button></div>}
    </Sheet>
  );
}

/** Delete one day of a series, or stop it from here on. */
export function DeleteBlockSheet({ block, rule, onClose }: { block: TimetableBlock; rule: BlockRule; onClose: () => void }) {
  const toast = useToast(), scope = useRef<'one' | 'later'>('one'), over = block.date < todayKey();
  const remove = async () => { await deleteBlock(block, scope.current === 'later'); toast(scope.current === 'later' ? `${block.title} no longer repeats.` : 'Block deleted.', 'info'); };
  return (
    <Sheet title={`Delete ${block.title}`} onClose={onClose} onSubmit={remove}>
      <p className="note">It repeats: {ruleLabel(rule)}, {prettyClock(rule.startTime)}. {over ? 'This day is over, so only it can go.' : 'Earlier ones, and any that are done, stay either way.'}</p>
      <div className="sheet-actions ask">
        <button className="btn danger" onClick={() => { scope.current = 'one'; }}>Only this one</button>
        {over ? null : <button className="btn danger" onClick={() => { scope.current = 'later'; }}>This and later ones</button>}
      </div>
    </Sheet>
  );
}
