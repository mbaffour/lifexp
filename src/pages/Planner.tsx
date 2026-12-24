import { useState, type CSSProperties, type FormEvent } from 'react';
import { CalendarPlus, Check, Flag, Plus, SkipForward, Trash2 } from 'lucide-react';
import { db, uuid } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { ProgressRing } from '../components/ProgressRing';
import { RowMenu } from '../components/RowMenu';
import { useToast } from '../components/Toast';
import type { TodoItem, TodoPriority } from '../types';
import { completeTodo, finishBlock, toMinutes } from '../utils/actions';
import { dateKey, prettyClock, todayKey } from '../utils/dates';

const priorityXp: Record<TodoPriority, number> = { low: 15, normal: 25, high: 40, urgent: 60 };
const FILTERS = [
  ['today', 'Today'],
  ['open', 'Open'],
  ['done', 'Done'],
  ['all', 'All'],
] as const;

export function Planner() {
  const data = useLifeData();
  const toast = useToast();
  const [todoForm, setTodoForm] = useState({ title: '', description: '', dueDate: todayKey(), categoryId: '', priority: 'normal' as TodoPriority, checklist: '' });
  const [blockForm, setBlockForm] = useState({ title: '', description: '', date: todayKey(), startTime: '09:00', endTime: '10:00', categoryId: '', todoId: '' });
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('today');
  const [panel, setPanel] = useState<'none' | 'todo' | 'block'>('none');

  if (!data) return null;

  const fallbackCategoryId = data.categories[0]?.id ?? '';
  const today = todayKey();
  const todos = data.todoItems;
  const blocks = data.timetableBlocks;
  const todayTodos = todos.filter((todo) => todo.dueDate === today || todo.scheduledDate === today);
  const openTodos = todos.filter((todo) => todo.status !== 'completed' && todo.status !== 'archived');
  const completedToday = todos.filter((todo) => (todo.completedAt ? dateKey(todo.completedAt) : undefined) === today);
  const todayBlocks = blocks.filter((block) => block.date === today).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const doneBlocksToday = todayBlocks.filter((block) => block.status === 'completed');
  const plannerProgress = Math.round(((completedToday.length + doneBlocksToday.length) / Math.max(1, todayTodos.length + todayBlocks.length)) * 100);
  const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();

  const visibleTodos = todos
    .filter((todo) => {
      if (filter === 'today') return todo.dueDate === today || todo.scheduledDate === today;
      if (filter === 'open') return todo.status !== 'completed' && todo.status !== 'archived';
      if (filter === 'done') return todo.status === 'completed';
      return todo.status !== 'archived';
    })
    .sort((a, b) => statusRank(a) - statusRank(b) || priorityRank(b.priority) - priorityRank(a.priority));

  const createTodo = async (event: FormEvent) => {
    event.preventDefault();
    if (!todoForm.title.trim()) return toast('Give the task a title first.', 'warning');
    const duplicate = openTodos.some((todo) => todo.title.toLowerCase() === todoForm.title.trim().toLowerCase());
    if (duplicate && !window.confirm('You already have an open task with this title. Create another anyway?')) return;
    const xpReward = priorityXp[todoForm.priority];
    await db.todoItems.add({
      id: uuid('todo_'),
      title: todoForm.title.trim(),
      description: todoForm.description.trim(),
      categoryId: todoForm.categoryId || fallbackCategoryId,
      dueDate: todoForm.dueDate,
      scheduledDate: todoForm.dueDate,
      priority: todoForm.priority,
      status: 'open',
      checklist: todoForm.checklist.split('\n').map((item) => item.trim()).filter(Boolean),
      completedChecklist: [],
      tags: [],
      xpReward,
      coinReward: Math.max(1, Math.floor(xpReward / 10)),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    setTodoForm((current) => ({ ...current, title: '', description: '', checklist: '' }));
    setPanel('none');
    toast(`To-do added. ${xpReward} XP when it's done.`);
  };

  const createBlock = async (event: FormEvent) => {
    event.preventDefault();
    if (!blockForm.title.trim()) return toast('Name the block first.', 'warning');
    if (toMinutes(blockForm.endTime) <= toMinutes(blockForm.startTime)) return toast('End time must be after start time.', 'warning');
    const overlaps = blocks.some(
      (block) =>
        block.date === blockForm.date &&
        block.status === 'planned' &&
        toMinutes(blockForm.startTime) < toMinutes(block.endTime) &&
        toMinutes(blockForm.endTime) > toMinutes(block.startTime),
    );
    if (overlaps && !window.confirm('This overlaps another planned block. Add it anyway?')) return;
    const duration = toMinutes(blockForm.endTime) - toMinutes(blockForm.startTime);
    await db.timetableBlocks.add({
      id: uuid('block_'),
      title: blockForm.title.trim(),
      description: blockForm.description.trim(),
      categoryId: blockForm.categoryId || fallbackCategoryId,
      date: blockForm.date,
      startTime: blockForm.startTime,
      endTime: blockForm.endTime,
      todoIds: blockForm.todoId ? [blockForm.todoId] : [],
      repeat: 'none',
      status: 'planned',
      xpReward: Math.max(15, Math.round(duration / 2)),
      notes: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    setBlockForm((current) => ({ ...current, title: '', description: '', todoId: '' }));
    setPanel('none');
    toast('Block added to your timetable.');
  };

  const toggleChecklist = async (todo: TodoItem, item: string) => {
    const completed = new Set(todo.completedChecklist);
    if (completed.has(item)) completed.delete(item);
    else completed.add(item);
    await db.todoItems.update(todo.id, {
      completedChecklist: Array.from(completed),
      status: todo.status === 'completed' ? 'completed' : completed.size > 0 ? 'inProgress' : 'open',
      updatedAt: new Date().toISOString(),
    });
  };

  const categorySelect = (value: string, onChange: (value: string) => void) => (
    <select value={value || fallbackCategoryId} onChange={(e) => onChange(e.target.value)}>
      {data.categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
    </select>
  );

  return (
    <main className="page">
      <section className="summary-strip">
        <div className="with-ring">
          <ProgressRing value={plannerProgress} size={52} stroke={6} label={`${plannerProgress}% of today's plan done`}><strong>{plannerProgress}%</strong></ProgressRing>
          <span>Today's plan</span>
        </div>
        <div><span>Open to-dos</span><strong>{openTodos.length}</strong></div>
        <div><span>Blocks today</span><strong>{todayBlocks.length}</strong></div>
        <div><span>Done today</span><strong>{completedToday.length + doneBlocksToday.length}</strong></div>
        <div className="strip-actions">
          <button className="btn primary" onClick={() => setPanel(panel === 'todo' ? 'none' : 'todo')} aria-expanded={panel === 'todo'}><Plus size={16} /> To-do</button>
          <button className="btn" onClick={() => setPanel(panel === 'block' ? 'none' : 'block')} aria-expanded={panel === 'block'}><CalendarPlus size={16} /> Block</button>
        </div>
      </section>

      {panel === 'todo' ? (
        <section className="card">
          <header className="card-head"><h2>New to-do</h2><span className="count">Priority sets the XP</span></header>
          <form className="form-grid" onSubmit={createTodo}>
            <label className="span-3">Title<input autoFocus value={todoForm.title} onChange={(e) => setTodoForm({ ...todoForm, title: e.target.value })} placeholder="Finish results figure" /></label>
            <label>Due<input type="date" value={todoForm.dueDate} onChange={(e) => setTodoForm({ ...todoForm, dueDate: e.target.value })} /></label>
            <label>Category{categorySelect(todoForm.categoryId, (categoryId) => setTodoForm({ ...todoForm, categoryId }))}</label>
            <label>Priority
              <select value={todoForm.priority} onChange={(e) => setTodoForm({ ...todoForm, priority: e.target.value as TodoPriority })}>
                <option value="low">Low · 15 XP</option><option value="normal">Normal · 25 XP</option><option value="high">High · 40 XP</option><option value="urgent">Urgent · 60 XP</option>
              </select>
            </label>
            <label className="span-3">Notes<input value={todoForm.description} onChange={(e) => setTodoForm({ ...todoForm, description: e.target.value })} placeholder="Optional" /></label>
            <label className="span-3">Steps<textarea value={todoForm.checklist} onChange={(e) => setTodoForm({ ...todoForm, checklist: e.target.value })} placeholder="One step per line (optional)" /></label>
            <div className="form-actions span-3">
              <button type="button" className="btn ghost" onClick={() => setPanel('none')}>Cancel</button>
              <button className="btn primary"><Plus size={16} /> Add to-do</button>
            </div>
          </form>
        </section>
      ) : null}

      {panel === 'block' ? (
        <section className="card">
          <header className="card-head"><h2>New timetable block</h2><span className="count">Longer blocks pay more XP</span></header>
          <form className="form-grid" onSubmit={createBlock}>
            <label className="span-3">Title<input autoFocus value={blockForm.title} onChange={(e) => setBlockForm({ ...blockForm, title: e.target.value })} placeholder="Deep work" /></label>
            <label>Date<input type="date" value={blockForm.date} onChange={(e) => setBlockForm({ ...blockForm, date: e.target.value })} /></label>
            <label>Start<input type="time" value={blockForm.startTime} onChange={(e) => setBlockForm({ ...blockForm, startTime: e.target.value })} /></label>
            <label>End<input type="time" value={blockForm.endTime} onChange={(e) => setBlockForm({ ...blockForm, endTime: e.target.value })} /></label>
            <label>Category{categorySelect(blockForm.categoryId, (categoryId) => setBlockForm({ ...blockForm, categoryId }))}</label>
            <label className="span-2">Linked to-do
              <select value={blockForm.todoId} onChange={(e) => setBlockForm({ ...blockForm, todoId: e.target.value })}>
                <option value="">None</option>
                {openTodos.map((todo) => <option key={todo.id} value={todo.id}>{todo.title}</option>)}
              </select>
            </label>
            <label className="span-3">Notes<input value={blockForm.description} onChange={(e) => setBlockForm({ ...blockForm, description: e.target.value })} placeholder="Optional" /></label>
            <div className="form-actions span-3">
              <button type="button" className="btn ghost" onClick={() => setPanel('none')}>Cancel</button>
              <button className="btn primary"><Plus size={16} /> Add block</button>
            </div>
          </form>
        </section>
      ) : null}

      <div className="two-col">
        <section className="card">
          <header className="card-head">
            <h2>To-dos</h2>
            <div className="seg" role="tablist" aria-label="Show to-dos">
              {FILTERS.map(([value, label]) => (
                <button key={value} role="tab" aria-selected={filter === value} className={filter === value ? 'on' : ''} onClick={() => setFilter(value)}>{label}</button>
              ))}
            </div>
          </header>
          <ul className="list">
            {visibleTodos.map((todo) => {
              const category = data.categories.find((cat) => cat.id === todo.categoryId);
              const done = todo.status === 'completed';
              const overdue = !done && todo.dueDate && todo.dueDate < today;
              return (
                <li key={todo.id} className={`row tall todo ${done ? 'is-done' : ''}`}>
                  <button className={`check round ${done ? 'on' : ''}`} disabled={done} onClick={async () => toast(`${todo.title} done. +${await completeTodo(todo)} XP`)} aria-label={done ? `${todo.title} done` : `Complete ${todo.title}`}>
                    <Check size={16} strokeWidth={3} />
                  </button>
                  <span className="row-main">
                    <strong>{todo.title}</strong>
                    <small>
                      <span className={`prio p-${todo.priority}`}>{todo.priority}</span>
                      {category?.name ?? 'Uncategorized'} · {overdue ? <b className="overdue">due {todo.dueDate}</b> : todo.dueDate === today ? 'today' : `due ${todo.dueDate ?? 'someday'}`}
                    </small>
                    {todo.description ? <p className="row-note">{todo.description}</p> : null}
                    {todo.checklist.length ? (
                      <span className="steps">
                        {todo.checklist.map((item) => {
                          const checked = todo.completedChecklist.includes(item);
                          return (
                            <button key={item} className={checked ? 'checked' : ''} aria-pressed={checked} onClick={() => toggleChecklist(todo, item)}>
                              <i><Check size={11} strokeWidth={3.5} /></i>{item}
                            </button>
                          );
                        })}
                      </span>
                    ) : null}
                  </span>
                  <span className="row-side">
                    <span className="row-xp">+{todo.xpReward}</span>
                    <RowMenu items={[{ label: 'Delete', icon: <Trash2 size={16} />, danger: true, onSelect: () => window.confirm('Delete this to-do?') && db.todoItems.delete(todo.id).then(() => toast('To-do deleted.')) }]} />
                  </span>
                </li>
              );
            })}
          </ul>
          {!visibleTodos.length ? <div className="empty"><p>Nothing here. Add one small to-do and give tomorrow a head start.</p></div> : null}
        </section>

        <section className="card">
          <header className="card-head"><h2>Timetable</h2><span className="count">Today</span></header>
          <ol className="timeline">
            {todayBlocks.map((block) => {
              const category = data.categories.find((cat) => cat.id === block.categoryId);
              const linked = block.todoIds.map((todoId) => data.todoItems.find((todo) => todo.id === todoId)?.title).filter(Boolean);
              const now = block.status === 'planned' && nowMinutes >= toMinutes(block.startTime) && nowMinutes < toMinutes(block.endTime);
              return (
                <li key={block.id} className={`tl ${block.status} ${now ? 'now' : ''}`} style={{ '--cat': category?.color ?? 'var(--accent)' } as CSSProperties}>
                  <span className="tl-time">{prettyClock(block.startTime)}<small>{prettyClock(block.endTime)}</small></span>
                  <div className="tl-body">
                    <strong>{block.title}{now ? <em className="tag accent">Now</em> : null}</strong>
                    <small>{category?.name ?? 'Uncategorized'} · +{block.xpReward} XP{block.status === 'skipped' ? ' · skipped' : ''}</small>
                    {block.description ? <p className="row-note">{block.description}</p> : null}
                    {linked.length ? <span className="linked-task"><Flag size={12} /> {linked.join(', ')}</span> : null}
                  </div>
                  <span className="row-side">
                    <RowMenu
                      items={[
                        ...(block.status === 'planned' ? [{ label: 'Skip', icon: <SkipForward size={16} />, onSelect: () => void finishBlock(block, 'skipped').then(() => toast(`${block.title} skipped.`, 'info')) }] : []),
                        { label: 'Delete', icon: <Trash2 size={16} />, danger: true, onSelect: () => window.confirm('Delete this block?') && db.timetableBlocks.delete(block.id).then(() => toast('Block deleted.')) },
                      ]}
                    />
                    <button className={`check ${block.status === 'completed' ? 'on' : ''}`} disabled={block.status !== 'planned'} onClick={async () => toast(`${block.title} done. +${await finishBlock(block, 'completed')} XP`)} aria-label={`Complete ${block.title}`}>
                      <Check size={16} strokeWidth={3} />
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
          {!todayBlocks.length ? <div className="empty"><p>No blocks today. Give one hour a name and it tends to happen.</p></div> : null}
        </section>
      </div>
    </main>
  );
}

function priorityRank(priority: TodoPriority) {
  return { low: 1, normal: 2, high: 3, urgent: 4 }[priority];
}

function statusRank(todo: TodoItem) {
  return todo.status === 'completed' ? 2 : todo.status === 'inProgress' ? 0 : 1;
}
