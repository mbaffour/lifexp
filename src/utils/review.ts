/**
 * A week, a month, a year or any dates, looked back on, next to the same stretch before it.
 * Pure functions, checked by tools/test-review.mjs.
 */
import { addDays, addMonths, differenceInCalendarDays, endOfMonth, format, parseISO } from 'date-fns';
import type { Achievement, Category, DayNote, Habit, Quest, TimeEntry, TimetableBlock, TodoItem, XPTransaction } from '../types';
import { sumTimeByCategory } from './analytics';
import { challengeDays, finished, ideaOf } from './challenges';
import { addDaysToKey, dateKey, todayKey } from './dates';
import { plural } from './format';
import { allMarks, contextOf, isQuit, rateOf, weekStartOf, type WeekStart, isTally } from './habits';
import { averageOf, fullDays, subjectsOf, type InsightData, type Subject } from './insights';
import { spell } from './timer';
import { dayMonth, daySpan } from './dates';

export type Span = 'week' | 'month' | 'quarter' | 'half' | 'year' | 'dates';
export const SPAN_NAMES: Record<Span, string> = { week: 'week', month: 'month', quarter: 'quarter', half: 'half year', year: 'year', dates: 'stretch' };
/** How many months one of these lasts. A week has none. */
const MONTHS: Partial<Record<Span, number>> = { month: 1, quarter: 3, half: 6, year: 12 };
export interface Period {
  span: Span;
  start: string;
  end: string;
  /** The last day that has happened. */
  through: string;
  /** Still going on. */
  open: boolean;
  days: number;
  label: string;
}

const key = (date: Date) => format(date, 'yyyy-MM-dd');
const count = (from: string, to: string) => differenceInCalendarDays(parseISO(to), parseISO(from)) + 1;
const least = (a: string, b: string) => (a < b ? a : b);

/** "Dec 14 to 20", "Dec 28 to Jan 3". The year is named only when it is not this one. */
export function rangeWords(start: string, end: string, today = todayKey()) {
  return daySpan(start, end, end.slice(0, 4) !== today.slice(0, 4));
}

const make = (span: Span, start: string, end: string, label: string, today: string): Period => {
  const through = least(end, today);
  return { span, start, end, through, open: end >= today && start <= today, days: Math.max(0, count(start, through)), label };
};

/** The week, month, quarter, half year or year a day falls in. */
export function periodOf(span: Exclude<Span, 'dates'>, day: string, weekStartsOn: WeekStart = 'sunday', today = todayKey()): Period {
  if (span === 'week') {
    const start = weekStartOf(day, weekStartsOn), end = addDaysToKey(start, 6), now = weekStartOf(today, weekStartsOn);
    return make(span, start, end, start === now ? 'This week' : start === addDaysToKey(now, -7) ? 'Last week' : rangeWords(start, end, today), today);
  }
  const at = parseISO(day);
  if (span === 'month') {
    const start = `${day.slice(0, 7)}-01`;
    return make(span, start, key(endOfMonth(at)), format(at, day.slice(0, 4) === today.slice(0, 4) ? 'MMMM' : 'MMMM yyyy'), today);
  }
  if (span === 'quarter' || span === 'half') {
    const long = MONTHS[span]!, first = new Date(at.getFullYear(), Math.floor(at.getMonth() / long) * long, 1), last = endOfMonth(addMonths(first, long - 1));
    return make(span, key(first), key(last), `${format(first, 'MMMM')} to ${format(last, day.slice(0, 4) === today.slice(0, 4) ? 'MMMM' : 'MMMM yyyy')}`, today);
  }
  return make(span, `${day.slice(0, 4)}-01-01`, `${day.slice(0, 4)}-12-31`, day.slice(0, 4), today);
}

/** Two chosen dates, in either order, and never past today. */
export function datesPeriod(a: string, b: string, today = todayKey()): Period {
  const [from, to] = [least(a, today), least(b, today)].sort();
  return make('dates', from, to, rangeWords(from, to, today), today);
}

/** The period one step away, or undefined past today. */
export function stepPeriod(period: Period, step: 1 | -1, weekStartsOn: WeekStart = 'sunday', today = todayKey()): Period | undefined {
  if (period.span === 'dates') return undefined;
  const at = parseISO(period.start);
  const day = key(period.span === 'week' ? addDays(at, 7 * step) : addMonths(at, MONTHS[period.span]! * step));
  return day > today ? undefined : periodOf(period.span, day, weekStartsOn, today);
}

/** What to compare with. A period still going on is held against the same number of days, not the whole of the one before. */
export function periodBefore(period: Period): { start: string; end: string; name: string } {
  const at = parseISO(period.start), last = addDaysToKey(period.start, -1);
  if (period.span === 'dates') return { start: addDaysToKey(period.start, -period.days), end: last, name: `the ${plural(period.days, 'day')} before` };
  const start = key(period.span === 'week' ? addDays(at, -7) : addMonths(at, -MONTHS[period.span]!));
  const months = `${format(parseISO(start), 'MMMM')} to ${format(parseISO(last), 'MMMM')}`;
  const names = { week: 'the week before', month: format(parseISO(start), 'MMMM'), quarter: months, half: months, year: start.slice(0, 4) };
  return period.open
    ? { start, end: least(addDaysToKey(start, period.days - 1), last), name: period.span === 'month' || period.span === 'year' ? `this point in ${names[period.span]}` : `this point last ${SPAN_NAMES[period.span]}` }
    : { start, end: last, name: names[period.span] };
}

export interface ReviewData extends InsightData {
  timeEntries: TimeEntry[];
  todoItems: TodoItem[];
  timetableBlocks: TimetableBlock[];
  xpTransactions: XPTransaction[];
  achievements: Achievement[];
  categories: Category[];
  dayNotes: DayNote[];
  quests: Quest[];
}

export interface Totals { habits: number; minutes: number; todos: number; plans: number; xp: number; active: number }
export interface HabitLine { habit: Habit; done: number; met?: number; asked?: number; pct?: number; before?: number; cells: { date: string; share: number | null }[] }
export interface MetricLine { subject: Subject; average: number; total?: number; before?: number; values: { date: string; value: number }[] }
export interface Review {
  period: Period;
  /** Days that count: from the first record ever, if that falls inside. */
  days: number;
  since?: string;
  now: Totals;
  /** Undefined when nothing was logged in the stretch before. */
  before?: Totals;
  beforeName: string;
  /** Habits done a day, or a month once there are too many days to read. */
  series: { date: string; value: number }[];
  monthly: boolean;
  /** The small marks beside each habit stand for months, not days. */
  cellMonths: boolean;
  habits: HabitLine[];
  quits: { habit: Habit; slips: number }[];
  metrics: MetricLine[];
  time: ReturnType<typeof sumTimeByCategory>;
  activities: { title: string; minutes: number; times: number }[];
  best?: { date: string; words: string };
  notes: DayNote[];
  awards: Achievement[];
  /** Challenges finished in it, newest first, and how many dares were done. */
  challenges: { id: string; title: string; day: string }[];
  dares: number;
  /** The habit that asked for more than there was room for, if one did. */
  tight?: HabitLine;
  title: string;
  words: string;
}

export function reviewOf(data: ReviewData, period: Period, today = todayKey()): Review {
  const { start, through: end } = period, was = periodBefore(period);
  const ctx = contextOf(data, today), marks = allMarks(data.habits, data.habitCompletions);
  type Day = { habits: number; minutes: number; todos: number; plans: number; metrics: number; sessions: number; ticks: number };
  const days = new Map<string, Day>();
  const at = (day: string) => { let row = days.get(day); if (!row) days.set(day, (row = { habits: 0, minutes: 0, todos: 0, plans: 0, metrics: 0, sessions: 0, ticks: 0 })); return row; };
  marks.forEach((own) => own.forEach((mark, day) => { if (mark.done) at(day).habits += 1; }));
  data.timeEntries.forEach((row) => { const day = at(dateKey(row.startTime)); day.minutes += row.durationMinutes; day.sessions += 1; });
  data.todoItems.forEach((row) => { if (row.status === 'completed' && row.completedAt) at(dateKey(row.completedAt)).todos += 1; });
  data.timetableBlocks.forEach((row) => { if (row.status === 'completed') at(row.date).plans += 1; });
  data.metricLogs.forEach((row) => { at(row.date).metrics += 1; });
  challengeDays(data.quests).forEach((day) => { at(day).ticks += 1; });

  const totals = (from: string, to: string): Totals => {
    const out: Totals = { habits: 0, minutes: 0, todos: 0, plans: 0, xp: 0, active: 0 };
    days.forEach((row, day) => {
      if (day < from || day > to) return;
      out.habits += row.habits; out.minutes += row.minutes; out.todos += row.todos; out.plans += row.plans;
      if (row.habits || row.sessions || row.todos || row.plans || row.metrics || row.ticks) out.active += 1;
    });
    data.xpTransactions.forEach((row) => { const day = dateKey(row.createdAt); if (day >= from && day <= to) out.xp += row.amount; });
    return out;
  };
  const now = totals(start, end), prior = totals(was.start, was.end), before = prior.active ? prior : undefined;

  const dates: string[] = [];
  for (let day = start; day <= end; day = addDaysToKey(day, 1)) dates.push(day);
  const early = [...days.keys()].reduce((least, day) => (day < least ? day : least), today), since = early > start && early <= end ? early : undefined, lived = since ? count(since, end) : period.days;
  const cellDays: string[] = [...dates];
  // Decided by the whole of it, so a year does not begin as 365 little marks.
  const cellMonths = count(start, period.end) > 62;
  if (!cellMonths) for (let day = addDaysToKey(end, 1); day <= period.end; day = addDaysToKey(day, 1)) cellDays.push(day);
  const monthly = period.days > 100, months = [...new Set(dates.map((day) => day.slice(0, 7)))];
  const series = monthly
    ? months.map((month) => ({ date: `${month}-01`, value: dates.reduce((sum, day) => sum + (day.startsWith(month) ? days.get(day)?.habits ?? 0 : 0), 0) }))
    : dates.map((date) => ({ date, value: days.get(date)?.habits ?? 0 }));

  const built = data.habits.filter((habit) => !isQuit(habit) && !isTally(habit));
  const habits = built.flatMap((habit): HabitLine[] => {
    const own = marks.get(habit.id)!, done = dates.filter((day) => own.get(day)?.done).length;
    // Only a habit still in use can be said to have missed a day.
    const rate = habit.status === 'active' ? rateOf(habit, own, ctx, period.days, end) : undefined;
    if (!done && !rate) return [];
    const earlier = habit.status === 'active' && !period.open ? rateOf(habit, own, ctx, count(was.start, was.end), was.end) : undefined;
    const born = dateKey(habit.createdAt);
    const cells = cellMonths
      ? months.map((month) => { const inside = dates.filter((day) => day.startsWith(month)), last = inside[inside.length - 1], part = rateOf(habit, own, ctx, inside.length, last); return { date: `${month}-01`, share: part ? part.pct / 100 : null }; })
      : cellDays.map((date) => ({ date, share: own.get(date)?.done ? 1 : date > end || date < born || (habit.frequency.type === 'specificDays' && habit.frequency.days?.length && !habit.frequency.days.includes(parseISO(date).getDay())) || own.get(date)?.skipped || ctx.off.has(date) ? null : 0 }));
    return [{ habit, done, met: rate?.done, asked: rate?.asked, pct: rate?.pct, before: earlier && earlier.asked >= 3 ? earlier.pct : undefined, cells }];
  }).sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || b.done - a.done || a.habit.name.localeCompare(b.habit.name));

  const quits = data.habits.filter((habit) => isQuit(habit) && habit.status === 'active' && (habit.quitFrom ?? dateKey(habit.createdAt)) <= end)
    .map((habit) => ({ habit, slips: dates.reduce((sum, day) => sum + (marks.get(habit.id)?.get(day)?.slips ?? 0), 0) }));

  const metrics = subjectsOf({ ...data, habits: data.habits.filter(isTally) }, today).flatMap((subject): MetricLine[] => {
    const inside = (from: string, to: string) => fullDays(subject, subject.days.filter((day) => day.date >= from && day.date <= to), today);
    const own = inside(start, end), average = averageOf(own);
    if (average === undefined || !subject.logs.some((log) => log.date >= start && log.date <= end)) return [];
    const earlier = inside(was.start, was.end);
    return [{ subject, average, total: subject.way === 'measure' ? undefined : own.reduce((sum, day) => sum + day.value, 0), before: earlier.length >= Math.min(3, period.days) ? averageOf(earlier) : undefined, values: own }];
  }).sort((a, b) => b.values.length - a.values.length || a.subject.name.localeCompare(b.subject.name));

  const entries = data.timeEntries.filter((row) => { const day = dateKey(row.startTime); return day >= start && day <= end; });
  const byTitle = new Map<string, { title: string; minutes: number; times: number }>();
  entries.forEach((row) => { const id = row.title.trim().toLowerCase(), own = byTitle.get(id) ?? { title: row.title, minutes: 0, times: 0 }; own.minutes += row.durationMinutes; own.times += 1; byTitle.set(id, own); });

  const scored = dates.flatMap((date) => { const row = days.get(date); return row ? [{ date, row, score: row.habits + row.todos + row.plans + row.minutes / 60 }] : []; }).sort((a, b) => b.score - a.score || b.date.localeCompare(a.date));
  const top = scored[0];
  const parts = (row: { habits: number; minutes: number; todos: number; plans: number }) => [row.habits ? `${plural(row.habits, 'habit')} done` : '', row.minutes ? `${spell(row.minutes)} tracked` : '', row.todos ? `${plural(row.todos, 'to-do')} finished` : '', row.plans ? `${plural(row.plans, 'block')} kept` : ''].filter(Boolean);
  const list = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0] ?? '');
  const best = period.days > 1 && top && top.score >= 2 && now.active > 1 ? { date: top.date, words: list(parts(top.row)) } : undefined;

  const tight = habits.filter((line) => (line.asked ?? 0) >= (period.days <= 7 ? 3 : 5) && (line.pct ?? 100) < 40).sort((a, b) => a.pct! - b.pct!)[0];
  const noun = SPAN_NAMES[period.span];
  // "Effort" only orders periods against each other. It is never shown as a number.
  const effort = (row: Totals) => row.habits + row.todos + row.plans + row.minutes / 60, change = before && effort(before) ? effort(now) / effort(before) : undefined;
  const title = !now.active ? (period.open ? `Nothing yet this ${noun}` : `A quiet ${noun}`)
    : change === undefined ? (period.span !== 'week' && period.span !== 'dates' ? `Your ${period.label}${period.open ? ' so far' : ''}` : period.open && period.span === 'week' ? 'Off to a start' : `Your first ${noun} on record`)
      : change >= 1.1 ? (period.open ? `More logged than by this point last ${noun}` : `More logged than the ${noun} before`)
        : change <= 0.9 ? (period.open ? `Less logged than by this point last ${noun}` : `Less logged than the ${noun} before`)
          : period.open ? `About the same as last ${noun} so far` : `About the same as the ${noun} before`;
  const facts = list(parts(now));
  return {
    period, days: lived, since, now, before, beforeName: was.name, series, monthly, cellMonths, habits, quits, metrics,
    time: sumTimeByCategory(entries, data.categories), activities: [...byTitle.values()].sort((a, b) => b.minutes - a.minutes).slice(0, 5), best,
    notes: data.dayNotes.filter((note) => note.date >= start && note.date <= end && note.text.trim()).sort((a, b) => a.date.localeCompare(b.date)),
    challenges: finished(data.quests).flatMap((row) => { const day = row.doneAt ? dateKey(row.doneAt) : row.date, idea = ideaOf(row.key); return idea && day >= start && day <= end ? [{ id: row.id, title: idea.title, day }] : []; }),
    dares: data.quests.filter((row) => row.type === 'dare' && row.status === 'completed' && row.date >= start && row.date <= end).length,
    awards: data.achievements.filter((row) => row.unlockedAt && dateKey(row.unlockedAt) >= start && dateKey(row.unlockedAt) <= end),
    tight, title: period.span === 'dates' ? title.replace('last stretch', 'the stretch before') : title,
    words: !now.active ? (period.open ? 'One small thing is enough to start it.' : 'Nothing was logged. That happens.') : period.days === 1 ? `${facts || 'Something logged'}.` : `${facts ? `${facts}, on` : 'Something logged on'} ${now.active === lived ? (lived === 1 ? 'the first day' : lived === 2 ? 'both days' : `all ${lived} days`) : `${now.active} of ${plural(lived, 'day')}`}${since ? ` since ${dayMonth(since)}` : period.open && lived > 1 ? ' so far' : ''}.`,
  };
}

/** What someone wrote about a whole period is kept with the reports, one for each. */
export const reflectionId = (period: Period) => `note:${period.span}:${period.start}`;
