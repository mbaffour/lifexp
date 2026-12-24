import { useState } from 'react';
import { useToast } from './Toast';
import { Sheet } from './Sheet';
import type { Category, TimetableBlock, TodoItem, TodoPriority, TodoRepeat } from '../types';
import { saveBlock, saveTodo, toMinutes, type BlockDraft } from '../utils/actions';
import { isRealDay, prettyClock } from '../utils/dates';
import { PRIORITY_XP, REPEATS, dueOf, plainCategory, type QuickTodo } from '../utils/todos';

const Categories = ({ list, value, onChange }: { list: Category[]; value: string; onChange: (id: string) => void }) => (
  <label>Category<select value={value} onChange={(e) => onChange(e.target.value)}>{list.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
);

/** Add or change a to-do. */
export function TodoSheet({ todo, start, categories, xp, onClose }: { todo?: TodoItem; start?: QuickTodo; categories: Category[]; xp: boolean; onClose: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({
    title: todo?.title ?? start?.title ?? '', due: todo ? dueOf(todo) : start?.due ?? '', repeat: (todo?.repeat ?? start?.repeat ?? '') as TodoRepeat | '',
    priority: (todo?.priority ?? start?.priority ?? 'normal') as TodoPriority, categoryId: todo?.categoryId ?? plainCategory(categories), description: todo?.description ?? '', steps: todo?.checklist.join('\n') ?? '',
  });
  const [error, setError] = useState('');
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change });
  const save = async () => {
    if (!form.title.trim()) { setError('Give it a name first.'); return false; }
    if (form.due && !isRealDay(form.due)) { setError('Check the date.'); return false; }
    if (form.repeat && !form.due) { setError('Pick a first date for it to repeat from.'); return false; }
    await saveTodo({ title: form.title.trim(), description: form.description.trim(), categoryId: form.categoryId, priority: form.priority, due: form.due, repeat: form.repeat || undefined, checklist: [...new Set(form.steps.split('\n').map((step) => step.trim()).filter(Boolean))] }, todo);
    toast(todo ? 'To-do updated.' : 'To-do added.');
    return true;
  };
  return (
    <Sheet title={todo ? 'Edit to-do' : 'New to-do'} onClose={onClose} onSubmit={save}>
      <label>What needs doing?<input data-focus value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="Finish results figure" /></label>
      <div className="pair">
        <label>Day<input type="date" value={form.due} onChange={(e) => set({ due: e.target.value })} /></label>
        <label>Repeat<select value={form.repeat} onChange={(e) => set({ repeat: e.target.value as TodoRepeat | '' })}><option value="">Never</option>{REPEATS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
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

/** Add or change a block in the timetable. */
export function BlockSheet({ block, date, blocks, todos, categories, onClose }: { block?: TimetableBlock; date: string; blocks: TimetableBlock[]; todos: TodoItem[]; categories: Category[]; onClose: () => void }) {
  const toast = useToast();
  // A new block follows the last one of the day.
  const last = blocks.filter((item) => item.date === date).map((item) => item.endTime).sort().pop(), from = last && last < '22:30' ? last : '09:00';
  const [form, setForm] = useState<BlockDraft>(() => (block
    ? { title: block.title, description: block.description, categoryId: block.categoryId, date: block.date, startTime: block.startTime, endTime: block.endTime, todoIds: block.todoIds }
    : { title: '', description: '', categoryId: plainCategory(categories), date, startTime: from, endTime: `${String(Number(from.slice(0, 2)) + 1).padStart(2, '0')}${from.slice(2)}`, todoIds: [] }));
  const [error, setError] = useState('');
  const set = (change: Partial<BlockDraft>) => setForm({ ...form, ...change });
  const clash = blocks.find((item) => item.id !== block?.id && item.date === form.date && item.status !== 'skipped' && form.startTime < item.endTime && form.endTime > item.startTime);
  const save = async () => {
    if (!form.title.trim()) { setError('Give it a name first.'); return false; }
    if (!form.date || !form.startTime || !form.endTime) { setError('Pick a day, a start and an end.'); return false; }
    if (!isRealDay(form.date)) { setError('Check the date.'); return false; }
    if (toMinutes(form.endTime) <= toMinutes(form.startTime)) { setError('The end has to come after the start.'); return false; }
    await saveBlock({ ...form, title: form.title.trim(), description: form.description.trim() }, block);
    toast(block ? 'Block updated.' : 'Block added.');
    return true;
  };
  return (
    <Sheet title={block ? 'Edit block' : 'New block'} onClose={onClose} onSubmit={save}>
      <label>What is this time for?<input data-focus value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="Deep work" /></label>
      <div className="pair">
        <label>From<input type="time" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} /></label>
        <label>To<input type="time" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} /></label>
        <label>Day<input type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} /></label>
        <Categories list={categories} value={form.categoryId} onChange={(categoryId) => set({ categoryId })} />
      </div>
      {todos.length ? <label>For a to-do<select value={form.todoIds[0] ?? ''} onChange={(e) => set({ todoIds: e.target.value ? [e.target.value] : [] })}><option value="">None</option>{todos.map((todo) => <option key={todo.id} value={todo.id}>{todo.title}</option>)}</select></label> : null}
      <label>Note<input value={form.description} onChange={(e) => set({ description: e.target.value })} placeholder="Optional" /></label>
      {clash ? <p className="note">Overlaps {clash.title}, {prettyClock(clash.startTime)} to {prettyClock(clash.endTime)}. You can still save it.</p> : null}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="sheet-actions"><button className="btn primary">{block ? 'Save' : 'Add block'}</button></div>
    </Sheet>
  );
}
