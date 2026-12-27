import type { CSSProperties } from 'react';
import { format, parseISO } from 'date-fns';
import { Check, Circle, CircleCheck, Plus, Repeat } from 'lucide-react';
import type { Category, TimetableBlock, TodoItem } from '../types';
import { blockEnd, blockTimes, byDayOrder, isNow } from '../utils/blocks';
import { addDaysToKey, longDay, prettyClock } from '../utils/dates';
import { blockColor, dueOf } from '../utils/todos';

/** Seven days of the timetable: columns on a desktop, one under the other on a phone. */
export function PlanWeek({ start, today, clock, blocks, todos, categories, onDay, onOpen, onAdd, onTodo }: { start: string; today: string; clock: string; blocks: TimetableBlock[]; todos: TodoItem[]; categories: Category[]; onDay: (day: string) => void; onOpen: (block: TimetableBlock) => void; onAdd: (day: string) => void; onTodo: (todo: TodoItem) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => addDaysToKey(start, i)), end = days[6];
  const shown = blocks.filter((block) => block.date >= start && block.date <= end).sort(byDayOrder);
  const due = todos.filter((todo) => todo.status !== 'archived' && dueOf(todo) >= start && dueOf(todo) <= end).sort((a, b) => (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99'));
  return (
    <ol className="plan-week">
      {days.map((day) => (
        <li key={day} className={`${day === today ? 'today' : ''} ${day < today ? 'over' : ''}`}>
          <header>
            <button type="button" className="week-day" aria-label={`Open ${longDay(day)}`} aria-current={day === today ? 'date' : undefined} onClick={() => onDay(day)}><span>{format(parseISO(day), 'EEE')}</span><b>{format(parseISO(day), 'd')}</b></button>
            <button type="button" className="icon-btn" aria-label={`Add a block on ${longDay(day)}`} onClick={() => onAdd(day)}><Plus size={15} /></button>
          </header>
          <ul>
            {shown.filter((block) => block.date === day).map((block) => {
              const now = block.status === 'planned' && isNow(block, today, clock);
              return (
                <li key={block.id}>
                  <button type="button" className={`week-block ${block.status} ${now ? 'now' : ''}`} style={{ '--cat': blockColor(block, categories) } as CSSProperties} aria-label={`${block.title}, ${blockTimes(block)}${block.status === 'planned' ? '' : `, ${block.status === 'completed' ? 'done' : 'skipped'}`}. Edit`} onClick={() => onOpen(block)}>
                    <strong>{block.title}</strong>
                    <small>{prettyClock(block.startTime)} <span>to {blockEnd(block)}</span>{block.status === 'completed' ? <Check size={12} strokeWidth={3} /> : block.repeat !== 'none' ? <Repeat size={11} /> : null}</small>
                  </button>
                </li>
              );
            })}
            {due.filter((todo) => dueOf(todo) === day).map((todo) => (
              <li key={todo.id}>
                <button type="button" className={`week-todo ${todo.status}`} aria-label={`To-do: ${todo.title}${todo.dueTime ? `, ${prettyClock(todo.dueTime)}` : ''}${todo.status === 'completed' ? ', done' : ''}. Edit`} onClick={() => onTodo(todo)}>
                  {todo.status === 'completed' ? <CircleCheck size={14} /> : <Circle size={14} />}<span>{todo.title}{todo.dueTime ? <small>{prettyClock(todo.dueTime)}</small> : null}</span>
                </button>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
