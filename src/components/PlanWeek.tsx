import type { CSSProperties } from 'react';
import { format, parseISO } from 'date-fns';
import { Check, Plus, Repeat } from 'lucide-react';
import type { Category, TimetableBlock } from '../types';
import { blockEnd, blockTimes, byDayOrder, isNow } from '../utils/blocks';
import { addDaysToKey, longDay, prettyClock } from '../utils/dates';

/** Seven days of the timetable: columns on a desktop, one under the other on a phone. */
export function PlanWeek({ start, today, clock, blocks, categories, onDay, onOpen, onAdd }: { start: string; today: string; clock: string; blocks: TimetableBlock[]; categories: Category[]; onDay: (day: string) => void; onOpen: (block: TimetableBlock) => void; onAdd: (day: string) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => addDaysToKey(start, i)), end = days[6];
  const shown = blocks.filter((block) => block.date >= start && block.date <= end).sort(byDayOrder), color = (id: string) => categories.find((item) => item.id === id)?.color ?? 'var(--accent)';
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
                  <button type="button" className={`week-block ${block.status} ${now ? 'now' : ''}`} style={{ '--cat': color(block.categoryId) } as CSSProperties} aria-label={`${block.title}, ${blockTimes(block)}${block.status === 'planned' ? '' : `, ${block.status === 'completed' ? 'done' : 'skipped'}`}. Edit`} onClick={() => onOpen(block)}>
                    <strong>{block.title}</strong>
                    <small>{prettyClock(block.startTime)} <span>to {blockEnd(block)}</span>{block.status === 'completed' ? <Check size={12} strokeWidth={3} /> : block.repeat !== 'none' ? <Repeat size={11} /> : null}</small>
                  </button>
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ol>
  );
}
