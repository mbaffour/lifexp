import { addMonths, addWeeks, addYears, format, parseISO } from 'date-fns';
import type { Category, TimetableBlock, TodoItem, TodoPriority, TodoRepeat } from '../types';
import { addDaysToKey } from './dates';
import { categoryIn } from './analytics';
import { prettyDate, shortDay } from './dates';

export const REPEATS: [TodoRepeat, string][] = [
  ['daily', 'Every day'], ['weekdays', 'Weekdays'], ['weekly', 'Every week'], ['monthly', 'Every month'], ['yearly', 'Every year'],
];
export const repeatLabel = (repeat?: TodoRepeat) => REPEATS.find(([value]) => value === repeat)?.[1] ?? '';
export const PRIORITY_XP: Record<TodoPriority, number> = { low: 15, normal: 25, high: 40, urgent: 60 };

const key = (date: Date) => format(date, 'yyyy-MM-dd');
const weekday = (day: string) => parseISO(day).getDay();
const open = (todo: TodoItem) => todo.status !== 'completed' && todo.status !== 'archived';
/** The day a to-do is for. Someday has none. */
export const dueOf = (todo: TodoItem) => todo.dueDate || todo.scheduledDate || '';

/**
 * The next time a repeating to-do is due: always after today, so one that was late never comes back
 * already late. `anchor` is the first date, which keeps the 31st from drifting to the 28th.
 */
export function nextDue(due: string, repeat: TodoRepeat, today: string, anchor = due) {
  const after = due > today ? due : today, from = parseISO(anchor);
  if (repeat === 'daily') return addDaysToKey(after, 1);
  if (repeat === 'weekdays') {
    let day = addDaysToKey(after, 1);
    while ([0, 6].includes(weekday(day))) day = addDaysToKey(day, 1);
    return day;
  }
  const step = repeat === 'weekly' ? addWeeks : repeat === 'monthly' ? addMonths : addYears;
  let count = 1;
  while (key(step(from, count)) <= after) count += 1;
  return key(step(from, count));
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const dayIndex = (word: string) => DAYS.findIndex((day) => day === word || day.slice(0, 3) === word || (word.length > 3 && day.startsWith(word)));
const nextWeekday = (index: number, today: string) => addDaysToKey(today, (index - weekday(today) + 7) % 7 || 7);

export interface QuickTodo { title: string; due?: string; priority?: TodoPriority; repeat?: TodoRepeat }

/**
 * "Pay rent friday every month !" as a to-do. Only words at the end count, so "Buy Friday mug" keeps
 * its name, and what was understood is shown before anything is saved.
 */
export function parseQuick(text: string, today: string): QuickTodo {
  const out: QuickTodo = { title: text.trim().replace(/\s+/g, ' ') };
  const rules: [RegExp, (match: RegExpMatchArray) => boolean][] = [
    [/\s(!{1,2})$/, ([, marks]) => { if (out.priority) return false; out.priority = marks === '!!' ? 'urgent' : 'high'; return true; }],
    [/\s(?:every ?day|daily)$/i, () => { if (out.repeat) return false; out.repeat = 'daily'; return true; }],
    [/\s(?:every weekday|on weekdays)$/i, () => { if (out.repeat) return false; out.repeat = 'weekdays'; return true; }],
    [/\s(?:every (week|month|year)|(week|month|year)ly)$/i, (m) => { if (out.repeat) return false; out.repeat = `${(m[1] ?? m[2]).toLowerCase()}ly` as TodoRepeat; return true; }],
    [/\severy ([a-z]{3,9})$/i, ([, word]) => {
      const index = dayIndex(word.toLowerCase());
      if (index < 0 || out.repeat || out.due) return false;
      out.repeat = 'weekly'; out.due = index === weekday(today) ? today : nextWeekday(index, today); return true;
    }],
    [/\s(today|tonight|tomorrow|next week)$/i, ([, word]) => {
      if (out.due) return false;
      const low = word.toLowerCase();
      out.due = low === 'tomorrow' ? addDaysToKey(today, 1) : low === 'next week' ? nextWeekday(1, today) : today; return true;
    }],
    [/\sin (\d{1,3}) (day|week)s?$/i, ([, count, unit]) => { if (out.due) return false; out.due = addDaysToKey(today, Number(count) * (unit.toLowerCase() === 'week' ? 7 : 1)); return true; }],
    [/\s(?:on |by )?([a-z]{3,9})$/i, ([, word]) => { const index = dayIndex(word.toLowerCase()); if (index < 0 || out.due || ['sun', 'sat', 'wed'].includes(word)) return false; out.due = nextWeekday(index, today); return true; }],
  ];
  for (let again = true; again;) {
    again = rules.some(([pattern, use]) => {
      const match = out.title.match(pattern);
      if (!match || !use(match)) return false;
      out.title = out.title.slice(0, match.index).trim();
      return true;
    });
  }
  return out;
}

/** Where something goes until the person says otherwise: with others of the same name, or under Admin. */
export const plainCategory = (categories: Category[], title = '', like: { title: string; categoryId: string }[] = []) =>
  (title && like.find((item) => item.title.toLowerCase() === title.trim().toLowerCase())?.categoryId) || categoryIn(categories, 'Admin')?.id || '';

/** "Today", "Tomorrow", "Friday", "Jan 4". */
export function dayWord(day: string, today: string) {
  if (day === today) return 'Today';
  if (day === addDaysToKey(today, 1)) return 'Tomorrow';
  if (day === addDaysToKey(today, -1)) return 'Yesterday';
  if (day > today && day <= addDaysToKey(today, 6)) return format(parseISO(day), 'EEEE');
  return day.slice(0, 4) === today.slice(0, 4) ? shortDay(day) : prettyDate(day);
}

const rank = { low: 1, normal: 2, high: 3, urgent: 4 };
const byWeight = (a: TodoItem, b: TodoItem) => Number(b.status === 'inProgress') - Number(a.status === 'inProgress') || rank[b.priority] - rank[a.priority] || a.createdAt.localeCompare(b.createdAt);

/** To-dos in the order a person looks for them. */
export function sortTodos(todos: TodoItem[], today: string, dayOfDone: (at: string) => string) {
  const live = todos.filter(open), dated = live.filter((todo) => dueOf(todo));
  return {
    left: dated.filter((todo) => dueOf(todo) < today).sort((a, b) => dueOf(a).localeCompare(dueOf(b)) || byWeight(a, b)),
    today: dated.filter((todo) => dueOf(todo) === today).sort(byWeight),
    later: dated.filter((todo) => dueOf(todo) > today).sort((a, b) => dueOf(a).localeCompare(dueOf(b)) || byWeight(a, b)),
    someday: live.filter((todo) => !dueOf(todo)).sort(byWeight),
    doneToday: todos.filter((todo) => todo.status === 'completed' && todo.completedAt && dayOfDone(todo.completedAt) === today),
    done: todos.filter((todo) => todo.status === 'completed').sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')),
    open: live.length,
  };
}

/** Earlier days worth copying onto an empty one: the last day with blocks, and the same day last week. */
export function daysToCopy(blocks: TimetableBlock[], date: string) {
  const days = new Set(blocks.map((block) => block.date)), last = [...days].filter((day) => day < date).sort().pop(), week = addDaysToKey(date, -7);
  return [...new Set([last, days.has(week) ? week : undefined])].filter((day): day is string => Boolean(day));
}
