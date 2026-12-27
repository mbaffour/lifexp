import { format as dateFormat } from 'date-fns';
import { useState, useSyncExternalStore, type CSSProperties, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Brain, CalendarArrowUp, CalendarOff, CalendarPlus, Check, ChevronLeft, ChevronRight, Copy, Flag, Pencil, Plus, Repeat, SkipForward, Trash2 } from 'lucide-react';
import { db } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { useOnce } from '../hooks/useOnce';
import { ProgressRing } from '../components/ProgressRing';
import { Count } from '../components/Count';
import { DoneCheck } from '../components/DoneCheck';
import { Glide } from '../components/Glide';
import { RowMenu } from '../components/RowMenu';
import { BlockSheet, DeleteBlockSheet, TodoSheet } from '../components/PlanSheets';
import { PlanWeek } from '../components/PlanWeek';
import { useToast } from '../components/Toast';
import type { BlockRule, TimetableBlock, TodoItem } from '../types';
import { completeTodo, copyBlocks, deleteBlock, finishBlock, moveTodos, reopenBlock, reopenTodo, saveTodo } from '../utils/actions';
import { blockEnd, byDayOrder, isNow, ruleFor, ruleLabel, runsOver } from '../utils/blocks';
import { addDaysToKey, dateKey, prettyClock, todayKey, daySpan } from '../utils/dates';
import { plural } from '../utils/format';
import { weekStartOf } from '../utils/habits';
import { blockColor, dayWord, daysToCopy, dueOf, forDay, nextDue, parseQuick, plainCategory, readingOf, repeatLabel, sortTodos, unreadDate, whenWords, type QuickTodo } from '../utils/todos';

const TABS = [['today', 'Today'], ['later', 'Later'], ['done', 'Done']] as const;
type Open = { kind: 'todo'; todo?: TodoItem; start?: QuickTodo } | { kind: 'block'; block?: TimetableBlock; rule?: BlockRule; date?: string } | { kind: 'delete'; block: TimetableBlock; rule: BlockRule } | null;

/** The time on the wall, so that "Now" moves on by itself. */
const watchClock = (notify: () => void) => { const timer = window.setInterval(notify, 5000); return () => window.clearInterval(timer); };
const wallClock = () => dateFormat(new Date(), 'HH:mm');

export function Planner() {
  const data = useLifeData();
  const toast = useToast();
  const navigate = useNavigate(), once = useOnce();
  const today = todayKey();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('today');
  const [text, setText] = useState('');
  // The calendar sends a day to plan.
  const wanted = (useLocation().state as { day?: string } | null)?.day ?? '';
  const [day, setDay] = useState(wanted);
  const [view, setView] = useState<'day' | 'week'>('day');
  const [open, setOpen] = useState<Open>(null);
  const clock = useSyncExternalStore(watchClock, wallClock);
  // As they are saved, to know which series a block belongs to.
  const saved = useLiveQuery(() => db.timetableBlocks.toArray(), [], []);
  // What was just ticked stays where it is for a moment, so the tick is seen before the row leaves.
  const [ticked, setTicked] = useState<Record<string, TodoItem>>({});
  if (!data) return null;

  const xpOn = data.settings?.xpEnabled !== false, date = day || today;
  const now = sortTodos(data.todoItems, today, dateKey), quick = parseQuick(text, today, readingOf(data.settings)), left = unreadDate(quick.title);
  const real = new Map(Object.keys(ticked).map((id) => [id, data.todoItems.find((todo) => todo.id === id)]));
  const list = real.size ? sortTodos(data.todoItems.map((todo) => ticked[todo.id] ?? todo), today, dateKey) : now;
  // Something added without a day belongs to the list on screen.
  const due = quick.due ?? (tab === 'later' ? '' : wanted > today && day === wanted ? wanted : today);
  const blocksOn = (key: string) => data.timetableBlocks.filter((block) => block.date === key).sort(byDayOrder);
  // A night that began yesterday ends today, so this is where it is ticked off.
  const carried = date === today ? blocksOn(addDaysToKey(today, -1)).filter((block) => runsOver(block) && block.status !== 'skipped') : [];
  const mondayFirst = data.settings?.weekStartsOn === 'monday', week = weekStartOf(date, data.settings?.weekStartsOn), weekEnd = addDaysToKey(week, 6);
  const editBlock = (block: TimetableBlock) => setOpen({ kind: 'block', block, rule: ruleFor(saved, block) });
  const askDelete = (block: TimetableBlock) => {
    const rule = ruleFor(saved, block);
    if (rule) return setOpen({ kind: 'delete', block, rule });
    if (window.confirm('Delete this block?')) void deleteBlock(block).then(() => toast('Block deleted.', 'info'));
  };
  const blocks = [...carried, ...blocksOn(date)], todays = blocksOn(today).filter((block) => block.status !== 'skipped');
  const planned = now.today.length + now.doneToday.length + todays.length, done = now.doneToday.length + todays.filter((block) => block.status === 'completed').length;
  // The catch-all category says nothing, so it is not printed.
  const plain = plainCategory(data.categories), named = (id: string) => (id === plain ? undefined : data.categories.find((item) => item.id === id)?.name);
  const dueThen = date === today ? [] : data.todoItems.filter((todo) => dueOf(todo) === date && todo.status !== 'archived' && (date > today || todo.status === 'completed'));

  const submit = (event: FormEvent) => { event.preventDefault(); void once(add); };
  const add = async () => {
    if (!quick.title) return;
    // A repeating to-do needs a day to repeat from.
    const day = due || (quick.repeat ? today : '');
    await saveTodo({ title: quick.title, description: '', categoryId: plainCategory(data.categories, quick.title, data.todoItems), priority: quick.priority ?? 'normal', checklist: [], due: day, time: quick.time, repeat: quick.repeat, every: quick.every });
    setText('');
    toast(`${quick.title} added${day ? ` for ${forDay(day, today, quick.time)}` : ''}.`);
  };
  const tick = async (todo: TodoItem) => {
    setTicked((all) => ({ ...all, [todo.id]: todo }));
    window.setTimeout(() => setTicked((all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== todo.id))), 650);
    if (todo.status === 'completed') { await reopenTodo(todo); return toast(`${todo.title} is open again.`, 'info'); }
    const from = dueOf(todo) || today, next = todo.repeat ? `. Next one ${dayWord(nextDue(from, todo.repeat, today, todo.anchor ?? from, todo.every), today).replace('Tomorrow', 'tomorrow')}` : '';
    toast(`${todo.title} done${next}. +${await completeTodo(todo)} XP`);
  };
  const toggleStep = (todo: TodoItem, step: string) => {
    const steps = new Set(todo.completedChecklist);
    if (!steps.delete(step)) steps.add(step);
    return db.todoItems.update(todo.id, { completedChecklist: [...steps], status: todo.status === 'completed' ? 'completed' : steps.size ? 'inProgress' : 'open', updatedAt: new Date().toISOString() });
  };
  const focusOn = (title: string, categoryId: string) => navigate('/app/focus', { state: { title, categoryId } });
  const move = async (todos: TodoItem[], to: string) => {
    await moveTodos(todos, to);
    const where = to ? dayWord(to, today).toLowerCase() : '';
    toast(`${todos.length === 1 ? todos[0].title : plural(todos.length, 'to-do')} ${to ? `moved to ${where}` : 'kept for someday'}.`, 'info');
  };

  const todoRow = (held: TodoItem, showDay = false) => {
    const todo = real.get(held.id) ?? held;
    const isDone = todo.status === 'completed', on = dueOf(todo);
    return (
      <li key={todo.id} className={`row tall todo ${isDone ? 'is-done' : ''}`}>
        <DoneCheck small of={todo} done={isDone} name={todo.title} onTick={() => tick(todo)} />
        <span className="row-main">
          <strong>{todo.title}</strong>
          <small className="wrap">
            {todo.priority !== 'normal' ? <span className={`prio p-${todo.priority}`}>{todo.priority}</span> : null}
            {[todo.dueTime && on ? prettyClock(todo.dueTime) : '', showDay && on ? (on < today && !isDone ? `From ${dayWord(on, today).replace('Yesterday', 'yesterday')}` : dayWord(on, today)) : '', named(todo.categoryId)].filter(Boolean).join(' · ')}
            {todo.repeat ? <span className="repeats"><Repeat size={12} /> {repeatLabel(todo.repeat, todo.every)}</span> : null}
          </small>
          {todo.description ? <p className="row-note">{todo.description}</p> : null}
          {todo.checklist.length && held.status !== 'completed' ? <span className="steps">{todo.checklist.map((step) => { const checked = todo.completedChecklist.includes(step); return <button key={step} className={checked ? 'checked' : ''} aria-pressed={checked} onClick={() => void toggleStep(todo, step)}><i><Check size={11} strokeWidth={3.5} /></i>{step}</button>; })}</span> : null}
        </span>
        <span className="row-side">
          {xpOn && held.status !== 'completed' ? <span className="row-xp" style={isDone ? { visibility: 'hidden' } : undefined}>+{todo.xpReward}</span> : null}
          <RowMenu label={`More for ${todo.title}`} items={[
            { label: 'Edit', icon: <Pencil size={16} />, onSelect: () => setOpen({ kind: 'todo', todo }) },
            ...(isDone ? [] : [
              { label: 'Focus on this', icon: <Brain size={16} />, onSelect: () => focusOn(todo.title, todo.categoryId) },
              ...(on !== today ? [{ label: 'Move to today', icon: <CalendarArrowUp size={16} />, onSelect: () => void move([todo], today) }] : []),
              ...(on !== addDaysToKey(today, 1) ? [{ label: 'Move to tomorrow', icon: <CalendarArrowUp size={16} />, onSelect: () => void move([todo], addDaysToKey(today, 1)) }] : []),
              ...(on && !todo.repeat ? [{ label: 'Keep for someday', icon: <CalendarOff size={16} />, onSelect: () => void move([todo], '') }] : []),
            ]),
            { label: 'Delete', icon: <Trash2 size={16} />, danger: true, onSelect: () => { if (window.confirm(todo.repeat && !isDone ? 'Delete this to-do? It will stop repeating.' : 'Delete this to-do?')) void db.todoItems.delete(todo.id).then(() => toast('To-do deleted.', 'info')); } },
          ]} />
        </span>
      </li>
    );
  };
  const later = new Map<string, TodoItem[]>();
  list.later.forEach((todo) => later.set(dueOf(todo), [...(later.get(dueOf(todo)) ?? []), todo]));

  return (
    <main className="page">
      <section className="summary-strip">
        <div className="with-ring">
          <ProgressRing value={planned ? (done / planned) * 100 : 0} size={52} stroke={6} label={`${done} of ${planned} done today`}><strong><Count value={done} /></strong></ProgressRing>
          <span>{planned ? `of ${planned} done today` : 'Nothing planned yet'}</span>
        </div>
        <div><span>Open to-dos</span><strong><Count value={now.open} /></strong></div>
      </section>

      <div className={`two-col ${view === 'week' ? 'by-week' : ''}`}>
        <section className="card">
          <header className="card-head">
            <h2>To-dos</h2>
            <div className="seg" role="group" aria-label="Show to-dos">{TABS.map(([value, label]) => <button key={value} aria-pressed={tab === value} className={tab === value ? 'on' : ''} onClick={() => setTab(value)}>{label}</button>)}</div>
          </header>
          <form className="quick-add" onSubmit={submit}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Call the bank tomorrow" aria-label="Add a to-do" aria-describedby="quick-hint" enterKeyHint="done" />
            <button className="btn primary" disabled={!quick.title}><Plus size={16} /> Add</button>
          </form>
          <p className="note quick-hint" id="quick-hint" aria-live="polite">
            {quick.title ? <>{whenWords(quick, due || (quick.repeat ? today : ''), today).join(' · ')} <button type="button" className="link-btn" onClick={() => { setOpen({ kind: 'todo', start: { ...quick, due: due || undefined } }); setText(''); }}>More options</button>{left ? <span className="unread">“{left.words}” was not read as {left.as}, so it stays in the name.</span> : null}</> : 'End with a day, a time, “every week” or “!” and it is understood.'}
          </p>

          {tab === 'today' ? (
            <>
              {list.left.length ? (
                <div className="todo-group left">
                  <h3>Left over <span>{list.left.length}</span><button className="btn small push" onClick={() => void move(list.left, today)}>Move {list.left.length > 1 ? 'all ' : ''}to today</button></h3>
                  <Glide className="list">{list.left.map((todo) => todoRow(todo, true))}</Glide>
                </div>
              ) : null}
              {list.left.length && list.today.length ? <h3 className="todo-title">Today</h3> : null}
              <Glide className="list">{list.today.map((todo) => todoRow(todo))}</Glide>
              {list.doneToday.length ? <details className="resting"><summary>{list.doneToday.length} done today</summary><Glide className="list">{list.doneToday.map((todo) => todoRow(todo))}</Glide></details> : null}
              {!list.today.length && !list.left.length ? <div className="empty"><p>{list.doneToday.length ? 'That is everything for today.' : 'Nothing for today. One small thing is plenty.'}</p></div> : null}
            </>
          ) : tab === 'later' ? (
            <>
              {[...later].map(([key, todos]) => <div key={key} className="todo-group"><h3>{dayWord(key, today)}</h3><Glide className="list">{todos.map((todo) => todoRow(todo))}</Glide></div>)}
              {list.someday.length ? <div className="todo-group"><h3>Someday</h3><Glide className="list">{list.someday.map((todo) => todoRow(todo))}</Glide></div> : null}
              {!later.size && !list.someday.length ? <div className="empty"><p>Nothing waiting. To-dos added here are kept for someday.</p></div> : null}
            </>
          ) : (
            <>
              <Glide className="list">{list.done.slice(0, 60).map((todo) => todoRow(todo, true))}</Glide>
              {!list.done.length ? <div className="empty"><p>Finished to-dos show up here.</p></div> : null}
            </>
          )}
        </section>

        <section className={`card ${view === 'week' ? 'plan-wide' : ''}`}>
          <header className="card-head plan-head">
            <button className="icon-btn" aria-label={view === 'week' ? 'Week before' : 'Day before'} onClick={() => setDay(addDaysToKey(date, view === 'week' ? -7 : -1))}><ChevronLeft size={18} /></button>
            <h2>{view === 'day' ? dayWord(date, today) : week <= today && today <= weekEnd ? 'This week' : daySpan(week, weekEnd)}</h2>
            {(view === 'day' ? date !== today : today < week || today > weekEnd) ? <button className="btn small ghost" onClick={() => setDay('')}>Today</button> : null}
            <button className="icon-btn" aria-label={view === 'week' ? 'Week after' : 'Day after'} onClick={() => setDay(addDaysToKey(date, view === 'week' ? 7 : 1))}><ChevronRight size={18} /></button>
            <div className="seg" role="group" aria-label="Show the timetable by">{(['day', 'week'] as const).map((value) => <button key={value} aria-pressed={view === value} className={view === value ? 'on' : ''} onClick={() => setView(value)}>{value === 'day' ? 'Day' : 'Week'}</button>)}</div>
            <button className="btn small add-block" aria-label="Add block" title="Add block" onClick={() => setOpen({ kind: 'block' })}><CalendarPlus size={16} /> <span>Add block</span></button>
          </header>
          {view === 'week' ? <PlanWeek start={week} today={today} clock={clock} blocks={data.timetableBlocks} todos={data.todoItems} categories={data.categories} onTodo={(todo) => setOpen({ kind: 'todo', todo })} onDay={(to) => { setDay(to === today ? '' : to); setView('day'); }} onOpen={editBlock} onAdd={(to) => setOpen({ kind: 'block', date: to })} /> : <>
          <Glide as="ol" className="timeline" still={date}>
            {blocks.map((block) => {
              const isDone = block.status === 'completed';
              const linked = block.todoIds.map((id) => data.todoItems.find((todo) => todo.id === id)?.title).filter(Boolean);
              const now = block.status === 'planned' && isNow(block, today, clock), since = block.date !== date, repeats = block.repeat !== 'none' && ruleFor(saved, block);
              return (
                <li key={block.id} className={`tl ${block.status} ${now ? 'now' : ''}`} style={{ '--cat': blockColor(block, data.categories) } as CSSProperties}>
                  <span className="tl-time">{prettyClock(block.startTime)}<small>{blockEnd(block)}</small></span>
                  <div className="tl-body">
                    <strong>{block.title}{now ? <em className="tag accent">Now</em> : null}</strong>
                    <small>{[since ? 'From yesterday' : '', named(block.categoryId), xpOn && date === today && block.status === 'planned' ? `+${block.xpReward} XP` : '', block.status === 'skipped' ? 'Skipped' : ''].filter(Boolean).join(' · ')}{repeats ? <span className="repeats"><Repeat size={12} /> {ruleLabel(repeats)}</span> : null}</small>
                    {block.description ? <p className="row-note">{block.description}</p> : null}
                    {linked.length ? <span className="linked-task"><Flag size={12} /> {linked.join(', ')}</span> : null}
                  </div>
                  <span className="row-side">
                    <RowMenu label={`More for ${block.title}`} items={[
                      { label: 'Edit', icon: <Pencil size={16} />, onSelect: () => editBlock(block) },
                      ...(block.status === 'planned' ? [
                        { label: 'Focus on this', icon: <Brain size={16} />, onSelect: () => focusOn(block.title, block.categoryId) },
                        { label: 'Skip', icon: <SkipForward size={16} />, onSelect: () => void finishBlock(block, 'skipped').then(() => toast(`${block.title} skipped.`, 'info')) },
                      ] : []),
                      ...(block.status === 'skipped' ? [{ label: 'Undo skip', icon: <SkipForward size={16} />, onSelect: () => void reopenBlock(block) }] : []),
                      { label: 'Delete', icon: <Trash2 size={16} />, danger: true, onSelect: () => askDelete(block) },
                    ]} />
                    <DoneCheck of={block} done={isDone} name={block.title} disabled={date > today || block.status === 'skipped'} onTick={async () => { if (isDone) { await reopenBlock(block); toast(`${block.title} is open again.`, 'info'); } else toast(`${block.title} done. +${await finishBlock(block, 'completed')} XP`); }} />
                  </span>
                </li>
              );
            })}
          </Glide>
          {dueThen.length ? <div className="todo-group"><h3>To-dos</h3><Glide className="list">{dueThen.map((todo) => todoRow(todo))}</Glide></div> : null}
          {!blocks.length ? (
            <div className="empty">
              <p>No blocks. Give one hour a name and it tends to happen.</p>
              {daysToCopy(data.timetableBlocks, date).map((from) => <button key={from} className="btn small" onClick={() => void copyBlocks(blocksOn(from), date).then(() => toast(`Copied ${plural(blocksOn(from).length, 'block')}.`))}><Copy size={15} /> Copy {dayWord(from, today).replace('Yesterday', 'yesterday').replace('Today', 'today')}</button>)}
            </div>
          ) : null}
          </>}
        </section>
      </div>

      {open?.kind === 'todo' ? <TodoSheet key={open.todo?.id ?? 'new'} todo={open.todo} start={open.start} categories={data.categories} xp={xpOn} onClose={() => setOpen(null)} /> : null}
      {open?.kind === 'block' ? <BlockSheet key={open.block?.id ?? 'new'} block={open.block} rule={open.rule} date={open.date ?? date} mondayFirst={mondayFirst} blocks={data.timetableBlocks} todos={[...list.left, ...list.today, ...list.later, ...list.someday]} categories={data.categories} onClose={() => setOpen(null)} /> : null}
      {open?.kind === 'delete' ? <DeleteBlockSheet block={open.block} rule={open.rule} onClose={() => setOpen(null)} /> : null}
    </main>
  );
}
