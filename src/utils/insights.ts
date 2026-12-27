/**
 * What the logs say about one thing at a time: a metric or a habit. Pure functions, no
 * database and no React, so tools/test-insights.mjs can check them.
 */
import { differenceInCalendarDays, getDay, parseISO } from 'date-fns';
import type { DayNote, Habit, HabitCompletion, MetricDefinition, MetricLog } from '../types';
import { FIRST_DAY, addDaysToKey, dateKey, prettyClock, prettyTime, todayKey } from './dates';
import { allMarks, asked, contextOf, isQuit, milestoneName, quitInfo, rateOf, streakLabel, streakOf, strengthOf, weekStartOf, type HabitContext, type HabitDays, type QuitInfo, type WeekStart } from './habits';
import { num, unitFor } from './format';
import { CURRENCIES, money } from './region';

/**
 * How the logs of one day become one number.
 * - `event`: each log happened, so a day is their sum, and a day with none is 0 (coffees, poops).
 * - `daily`: a total for the day. A day with none is unknown, not 0 (sleep, pages read).
 * - `measure`: a reading, so a day is the average, never the sum (weight, mood).
 * - `done`: a habit, 1 or 0.
 */
export type Way = 'event' | 'daily' | 'measure' | 'done';
export type DayPoint = { date: string; value: number };

export interface Subject {
  id: string;
  name: string;
  icon: string;
  color: string;
  unit: string;
  way: Way;
  /** Weight and other body measures that drift slowly. */
  weight: boolean;
  stool: boolean;
  goal?: number;
  /** Get to it, stay under it, or (for weight) head towards it. */
  goalKind?: 'reach' | 'limit' | 'weight';
  /** Set for habits, so rates and streaks follow the schedule. */
  habit?: { habit: Habit; marks: HabitDays; ctx: HabitContext };
  quit?: QuitInfo;
  path: string;
  /** Every day with a known value, oldest first. */
  days: DayPoint[];
  /** Metric logs, oldest first. Empty for habits. */
  logs: MetricLog[];
}

export interface InsightData {
  habits: Habit[];
  habitCompletions: HabitCompletion[];
  metricDefinitions: MetricDefinition[];
  metricLogs: MetricLog[];
  dayNotes?: DayNote[];
  settings?: { weekStartsOn?: WeekStart };
}

export const WEIGHT_UNIT = /^(lbs?|kgs?|st|stone)$/i;
const READING_UNIT = /^(\/.*|%|bpm|mmhg|°.*|cm|in|inches)$/i;
/** Units you enter as an amount. "+1" means nothing for these. */
const AMOUNT_UNIT = /^(m?g|ml|l|oz|\$|dollars?|minutes?|mins?|hours?|h|km|miles?|steps?|words?|pages?|k?cal(ories)?)$/i;

/** A unit that is an amount of money, such as EUR. */
const isMoney = (unit: string) => CURRENCIES.includes(unit) || /^[$€£¥₹₩]$/.test(unit);

/**
 * The first name of a built-in metric, and the one it is shown by. The record keeps the first one, so
 * awards, imports and devices on an older version still find it.
 */
const FIRST_NAME = 'Poop frequency', SHOWN_NAME = 'Poops';
export const shownName = (name: string) => (name === FIRST_NAME ? SHOWN_NAME : name);
/** Two names for the same thing compare as equal: "Poops" and "Poop frequency", whatever the capitals. */
export const nameKey = (name: string) => { const key = name.trim().toLowerCase(); return key === FIRST_NAME.toLowerCase() ? SHOWN_NAME.toLowerCase() : key; };
/** Metrics as the person reads them. Someone who made their own "Poops" beside the built-in one keeps both names. */
export const shownNames = <T extends { name: string }>(metrics: T[]): T[] =>
  metrics.some((metric) => metric.name.toLowerCase() === SHOWN_NAME.toLowerCase()) ? metrics : metrics.map((metric) => (metric.name === FIRST_NAME ? { ...metric, name: SHOWN_NAME } : metric));

export const isStool = (name: string) => /\b(poops?|stools?|bowels?)\b/i.test(name);

export function wayOf(metric: MetricDefinition): Way {
  if (['scale', 'rating', 'time'].includes(metric.type) || WEIGHT_UNIT.test(metric.unit) || READING_UNIT.test(metric.unit)) return 'measure';
  return metric.logMode === 'dailySummary' && metric.type !== 'boolean' ? 'daily' : 'event';
}

/** Can one tap log it? Only for things you count one at a time. */
export const isTap = (metric: MetricDefinition) =>
  metric.quickLogEnabled && !metric.archived && metric.type === 'number' && wayOf(metric) === 'event' && !AMOUNT_UNIT.test(metric.unit) && !isMoney(metric.unit);

/** A log as a number. Text counts as one, "7:30" as 7.5, and what cannot be read is left out. */
export function valueOf(log: MetricLog, metric?: MetricDefinition): number | null {
  if (typeof log.value === 'boolean') return log.value ? 1 : 0;
  if (metric?.type === 'text' || metric?.type === 'select' || metric?.type === 'multi-select') return 1;
  if (typeof log.value === 'string') {
    const clock = log.value.match(/^(\d{1,2}):(\d{2})$/);
    if (clock) return Number(clock[1]) + Number(clock[2]) / 60;
    if (!log.value.trim()) return null;
  }
  const value = Number(log.value);
  return Number.isFinite(value) ? value : null;
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
export const averageOf = (days: DayPoint[]) => (days.length ? mean(days.map((day) => day.value)) : undefined);
const between = (from: string, to: string) => {
  const out: string[] = [];
  for (let day = from < FIRST_DAY ? FIRST_DAY : from; day <= to; day = addDaysToKey(day, 1)) out.push(day);
  return out;
};

function goalOf(metric: MetricDefinition, way: Way): Pick<Subject, 'goal' | 'goalKind'> {
  if (WEIGHT_UNIT.test(metric.unit)) return metric.targetMax ? { goal: metric.targetMax, goalKind: 'weight' } : {};
  if (way === 'measure') return {};
  return metric.targetMax !== undefined ? { goal: metric.targetMax, goalKind: 'limit' } : metric.targetMin ? { goal: metric.targetMin, goalKind: 'reach' } : {};
}
export const goalMet = (subject: Subject, value: number) => (subject.goalKind === 'limit' ? value <= (subject.goal as number) : value >= (subject.goal as number));

export function subjectsOf(data: InsightData, today = todayKey()): Subject[] {
  const logsBy = new Map<string, MetricLog[]>();
  const opened = new Set<string>();
  [...data.metricLogs].sort((a, b) => (a.timestamp < b.timestamp ? -1 : Number(a.timestamp > b.timestamp))).forEach((log) => {
    opened.add(log.date);
    const own = logsBy.get(log.metricId);
    if (own) own.push(log); else logsBy.set(log.metricId, [log]);
  });
  data.habitCompletions.forEach((row) => opened.add(row.date));

  const metrics = data.metricDefinitions.filter((metric) => !metric.archived).map((metric): Subject => {
    const logs = logsBy.get(metric.id) ?? [];
    const way = wayOf(metric);
    const byDay = new Map<string, number[]>();
    logs.forEach((log) => {
      const value = valueOf(log, metric);
      if (value !== null && log.date <= today) byDay.set(log.date, [...(byDay.get(log.date) ?? []), value]);
    });
    const known = [...byDay.keys()].sort();
    // A day counts as 0 only if something else was logged on it. Otherwise nobody was looking.
    const dates = way === 'event' && known.length ? between(known[0], today).filter((day) => byDay.has(day) || (day !== today && opened.has(day))) : known;
    return {
      id: metric.id, name: metric.name, icon: metric.icon, color: metric.color, unit: metric.unit, way, logs,
      weight: WEIGHT_UNIT.test(metric.unit), stool: isStool(metric.name), ...goalOf(metric, way), path: `/app/metrics/${metric.id}`,
      days: dates.map((date) => {
        const values = byDay.get(date) ?? [0];
        return { date, value: way === 'measure' ? mean(values) : values.reduce((sum, value) => sum + value, 0) };
      }),
    };
  });

  const ctx = contextOf(data, today), marksBy = allMarks(data.habits, data.habitCompletions);
  const slips = data.habitCompletions.filter((row) => row.slip);
  const habits = data.habits.filter((habit) => habit.status !== 'archived').map((habit): Subject => {
    const marks = marksBy.get(habit.id) as HabitDays;
    const base = { id: habit.id, name: habit.name, icon: habit.icon, color: habit.color, weight: false, stool: false, path: `/app/habits/${habit.id}`, habit: { habit, marks, ctx } };
    if (isQuit(habit)) {
      // Its records are slips, so it reads like something that happens and is better at 0.
      const quit = quitInfo(habit, marks, today), start = quit.runs[0].from;
      return {
        ...base, unit: 'slips', way: 'event', quit, days: between(start, today).map((date) => ({ date, value: marks.get(date)?.slips ?? 0 })),
        logs: slips.filter((row) => row.habitId === habit.id && row.date >= start).map((row): MetricLog => ({ id: row.id, metricId: habit.id, timestamp: row.completedAt ?? row.createdAt, date: row.date, value: 1, note: row.notes, tags: row.completedAt ? ['event'] : ['daily-summary'], createdAt: row.createdAt, updatedAt: row.createdAt })).sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
      };
    }
    // Days it was not asked for are left out unless it was done anyway. Flexible schedules ask for no day in particular, so every day counts here.
    const start = [dateKey(habit.createdAt), ...marks.keys()].sort()[0];
    const chosen = habit.frequency.type === 'specificDays' ? new Set(asked(habit, marks, ctx).map((row) => row.date)) : undefined;
    const dates = between(start, today).filter((day) => marks.get(day)?.done || (day !== today && !marks.get(day)?.skipped && !ctx.off.has(day) && (!chosen || chosen.has(day))));
    return { ...base, unit: 'days', way: 'done', logs: [], days: dates.map((date) => ({ date, value: marks.get(date)?.done ? 1 : 0 })) };
  });
  return [...metrics, ...habits];
}

/** The last `n` days, today included. 0 means everything. */
export const lastDays = (days: DayPoint[], n: number, today = todayKey()) =>
  n ? days.filter((day) => day.date > addDaysToKey(today, -n)) : days;

/** The same number of days before those. */
export const daysBefore = (days: DayPoint[], n: number, today = todayKey()) =>
  days.filter((day) => day.date > addDaysToKey(today, -2 * n) && day.date <= addDaysToKey(today, -n));

/** Averages of counted things leave today out while it is still going. */
export const fullDays = (subject: Subject, days: DayPoint[], today = todayKey()) => {
  const past = days.filter((day) => day.date !== today);
  return subject.way === 'event' && past.length ? past : days;
};

const round = num;
/** "7/10", "181.6 lbs", "$12.50", and a plain "2" for what is only counted in times. */
export function amount(value: number, unit: string, digits = 1) {
  if (CURRENCIES.includes(unit)) return money(value, unit);
  if (/^times?$/i.test(unit)) return round(value, digits);
  return unit.startsWith('/') || unit === '%' ? `${round(value, digits)}${unit}` : `${round(value, digits)} ${unitFor(value, unit)}`.trim();
}
export function ago(date: string, today = todayKey()) {
  const days = differenceInCalendarDays(parseISO(today), parseISO(date));
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
}

/** One entry in words: "Pasta with cream", "Yes", "7:30 AM", "2 cups". Text is always shown as it was written. */
export function showValue(log: MetricLog, metric?: MetricDefinition) {
  if (typeof log.value === 'boolean') return log.value ? 'Yes' : 'No';
  if (Array.isArray(log.value)) return log.value.join(', ');
  if (metric?.type === 'text' || metric?.type === 'select') return String(log.value);
  if (typeof log.value === 'string' && /^\d{1,2}:\d{2}$/.test(log.value)) return prettyClock(log.value);
  const value = valueOf(log, metric);
  // An entry shows what was typed, 92.35 and not 92.4.
  return value === null ? String(log.value) : amount(value, metric?.unit ?? '', 2);
}

/** Change per week from a straight line through the readings. Needs two weeks and six readings. */
export function weeklyChange(days: DayPoint[]) {
  if (days.length < 6) return undefined;
  const xs = days.map((day) => differenceInCalendarDays(parseISO(day.date), parseISO(days[0].date)));
  if (xs[xs.length - 1] < 13) return undefined;
  const mx = mean(xs), my = mean(days.map((day) => day.value));
  const spread = xs.reduce((sum, x) => sum + (x - mx) ** 2, 0);
  return (xs.reduce((sum, x, i) => sum + (x - mx) * (days[i].value - my), 0) / spread) * 7;
}

/** Each day with the average of the seven days up to it, which hides day-to-day swings. */
export const smoothed = (days: DayPoint[]) => days.map((day) => {
  const from = addDaysToKey(day.date, -6);
  return { ...day, smooth: mean(days.filter((other) => other.date >= from && other.date <= day.date).map((other) => other.value)) };
});

/** Logs with a real time of day, counted by hour. */
export function byHour(logs: MetricLog[]) {
  const hours = Array<number>(24).fill(0);
  logs.filter((log) => !log.tags?.includes('daily-summary')).forEach((log) => { hours[parseISO(log.timestamp).getHours()] += 1; });
  return hours;
}

const PARTS = [{ name: 'Night', from: 0, to: 6, words: () => `midnight and ${prettyClock('6:00')}` }, { name: 'Morning', from: 6, to: 12, words: () => `${prettyClock('6:00')} and noon` }, { name: 'Afternoon', from: 12, to: 18, words: () => `noon and ${prettyClock('18:00')}` }, { name: 'Evening', from: 18, to: 24, words: () => `${prettyClock('18:00')} and midnight` }];
export function usualTime(logs: MetricLog[]) {
  const hours = byHour(logs), total = hours.reduce((sum, n) => sum + n, 0);
  if (total < 5) return undefined;
  const best = PARTS.map((part) => ({ ...part, share: hours.slice(part.from, part.to).reduce((sum, n) => sum + n, 0) / total })).sort((a, b) => b.share - a.share)[0];
  return best.share >= 0.4 ? { name: best.name, note: `${Math.round(best.share * 100)}% are between ${best.words().replace(/:00 /g, ' ')}` } : { name: 'Any time', note: 'Spread through the day' };
}

/** The most days between one log and the next. */
export function longestGap(days: DayPoint[]) {
  const dates = days.filter((day) => day.value > 0).map((day) => parseISO(day.date));
  return dates.slice(1).reduce((most, date, i) => Math.max(most, differenceInCalendarDays(date, dates[i])), 0);
}

/** Average for each day of the week, Sunday first. Needs two weeks, and leaves out weekdays with no data. */
export function byWeekday(days: DayPoint[]) {
  if (days.length < 14) return undefined;
  const rows = Array.from({ length: 7 }, () => [] as number[]);
  days.forEach((day) => rows[getDay(parseISO(day.date))].push(day.value));
  return rows.map((values) => (values.length ? mean(values) : null));
}

export const STOOL_TYPES = ['Hard lumps', 'Lumpy log', 'Cracked log', 'Smooth', 'Soft blobs', 'Mushy', 'Liquid'];
export const stoolType = (log: MetricLog) => Number(log.tags?.find((tag) => /^type:[1-7]$/.test(tag))?.slice(5)) || undefined;
export function stoolCounts(logs: MetricLog[]) {
  const counts = Array<number>(7).fill(0);
  logs.forEach((log) => { const type = stoolType(log); if (type) counts[type - 1] += 1; });
  return counts;
}

/** The headline for one thing: today's count for what happens, the latest reading for what is measured. */
export function headline(subject: Subject): { value: string; note: string } {
  if (subject.habit && !subject.quit) {
    const rate = rateOf(subject.habit.habit, subject.habit.marks, subject.habit.ctx, 30);
    return rate ? { value: `${rate.pct}%`, note: `${rate.done} of ${rate.asked} in 30 days` } : { value: 'New', note: 'Tick it off once to start' };
  }
  const recent = lastDays(subject.days, 30), latest = subject.days[subject.days.length - 1];
  if (!latest) return { value: 'Nothing yet', note: 'Log one to start' };
  const average = averageOf(fullDays(subject, recent));
  if (subject.quit) return { value: `${subject.quit.days} ${unitFor(subject.quit.days, 'days')}`, note: subject.quit.slips ? `Since the last slip. Best ${subject.quit.best}` : 'No slips so far' };
  if (subject.way === 'event') {
    const today = latest.date === todayKey() ? latest.value : 0;
    const unit = subject.unit === 'times' ? '' : subject.unit;
    if (subject.goal !== undefined) {
      const over = today - subject.goal;
      const left = subject.goalKind === 'limit' ? (over > 0 ? `${amount(over, '')} over your limit` : over === 0 ? 'At your limit' : `${amount(-over, '')} left before your limit`) : over >= 0 ? 'Goal met' : `${amount(-over, '')} to go`;
      return { value: `${round(today)} of ${amount(subject.goal, unit)} today`, note: left };
    }
    return { value: `${amount(today, unit)} today`, note: average === undefined ? '' : `${amount(average, '')} a day on average` };
  }
  return { value: amount(latest.value, subject.unit), note: ago(latest.date) };
}

export type Stat = { label: string; value: string; note?: string };
const change = (now: number | undefined, before: number | undefined, unit: string) => {
  if (now === undefined || before === undefined) return undefined;
  return Math.abs(now - before) < 0.05 ? 'Same as the period before' : `${amount(before, unit)} in the period before`;
};

/** The numbers that matter for this kind of thing, for the chosen range. */
export function statsFor(subject: Subject, range: number, today = todayKey()): Stat[] {
  const days = lastDays(subject.days, range, today);
  if (subject.habit && !subject.quit) {
    const { habit, marks, ctx } = subject.habit, streak = streakOf(habit, marks, ctx), rate = rateOf(habit, marks, ctx, range), strength = strengthOf(habit, marks, ctx).score;
    const total = [...marks.values()].filter((mark) => mark.done).length, before = range ? rateOf(habit, marks, ctx, range, addDaysToKey(today, -range)) : undefined;
    if (!total) return [];
    return [
      { label: 'Strength', value: `${strength}%`, note: 'A miss only dips it' },
      ...(rate ? [{ label: 'Done', value: `${rate.pct}%`, note: before && before.asked >= 3 ? `${before.pct}% in the period before` : `${rate.done} of ${rate.asked}` }] : []),
      { label: 'Streak', value: streakLabel(streak), note: streak.current && streak.current === streak.best ? 'Your best yet' : `Best ${streak.best}` },
      { label: 'Times done', value: num(total), note: 'These never go away' },
    ];
  }
  if (!days.length) return [];
  const full = fullDays(subject, days, today), average = averageOf(full) as number;
  const earlier = range ? fullDays(subject, daysBefore(subject.days, range, today), today) : [];
  const before = earlier.length >= Math.min(5, range / 2) ? averageOf(earlier) : undefined;
  const logs = subject.logs.filter((log) => !range || log.date > addDaysToKey(today, -range));
  const values = days.map((day) => day.value), latest = days[days.length - 1];

  if (subject.quit) {
    const { quit } = subject, slips = values.reduce((sum, value) => sum + value, 0), time = usualTime(logs);
    return [
      { label: 'Days since', value: String(quit.days), note: quit.next ? `Next: ${milestoneName(quit.next)}` : 'Past every milestone' },
      { label: 'Best run', value: `${quit.best} ${unitFor(quit.best, 'days')}`, note: quit.days && quit.days === quit.best ? 'This one' : undefined },
      { label: 'Slips', value: String(slips), note: before === undefined ? 'In this range' : `${Math.round(before * earlier.length)} in the period before` },
      ...(quit.saved ? [{ label: 'Saved', value: money(quit.saved), note: `Over ${quit.clean} days without` }] : []),
      ...(time ? [{ label: 'Hardest time', value: time.name, note: time.note }] : []),
    ];
  }
  if (subject.way === 'measure') {
    const rate = subject.weight ? weeklyChange(days) : undefined, moved = latest.value - days[0].value;
    return [
      { label: 'Latest', value: amount(latest.value, subject.unit), note: ago(latest.date, today) },
      { label: 'Average', value: amount(average, subject.unit), note: change(average, before, subject.unit) },
      ...(subject.weight && days.length > 1 ? [{ label: 'Change', value: Math.abs(moved) < 0.05 ? 'None' : `${moved > 0 ? '+' : '−'}${amount(Math.abs(moved), subject.unit)}`, note: rate === undefined ? undefined : Math.abs(rate) < 0.05 ? 'Holding steady' : `About ${amount(Math.round(Math.abs(rate) * 10) / 10, subject.unit)} ${rate > 0 ? 'up' : 'down'} a week` }] : []),
      { label: 'Range', value: `${round(Math.min(...values))} to ${round(Math.max(...values))}`, note: 'Lowest and highest' },
      ...(subject.weight && subject.goal ? [{ label: 'Goal', value: amount(subject.goal, subject.unit), note: Math.abs(latest.value - subject.goal) < 0.05 ? 'You are there' : `${amount(Math.abs(latest.value - subject.goal), subject.unit)} to go` }] : []),
    ];
  }
  const total = values.reduce((sum, value) => sum + value, 0), met = full.filter((day) => subject.goal !== undefined && goalMet(subject, day.value)).length;
  const goal: Stat[] = subject.goal === undefined ? [] : [{ label: subject.goalKind === 'limit' ? 'Within your limit' : 'Goal met', value: `${Math.round((met / full.length) * 100)}%`, note: `${met} of ${full.length} ${unitFor(full.length, 'days')}` }];
  if (subject.way === 'daily') {
    return [
      ...goal,
      { label: 'Latest', value: amount(latest.value, subject.unit), note: ago(latest.date, today) },
      { label: 'A day, on average', value: amount(average, subject.unit), note: change(average, before, subject.unit) },
      { label: 'Range', value: `${round(Math.min(...values))} to ${round(Math.max(...values))}`, note: 'Lowest and highest day' },
      { label: 'Total', value: amount(total, subject.unit), note: `Over ${days.length} ${unitFor(days.length, 'days')}` },
    ];
  }
  const last = logs[logs.length - 1], time = usualTime(logs), gap = longestGap(days);
  return [
    ...goal,
    { label: 'A day, on average', value: round(average), note: change(average, before, subject.unit) },
    ...(last ? [{ label: 'Last one', value: ago(last.date, today), note: last.tags?.includes('daily-summary') ? undefined : prettyTime(last.timestamp) }] : []),
    ...(time ? [{ label: 'Usual time', value: time.name, note: time.note }] : []),
    ...(gap ? [{ label: 'Longest wait', value: `${gap} ${unitFor(gap, 'days')}`, note: gap === 1 ? 'Every day so far' : 'From one to the next' }] : []),
    { label: 'Most in a day', value: round(Math.max(...values)), note: `${round(total)} in all` },
  ];
}

export interface Pattern {
  ids: [string, string]; text: string; note: string; strength: number;
  /** The same finding in parts, for a picture: the averages of `effect` on days with the cause, and on the others. */
  cause: { name: string; how: 'done' | 'slip' | 'above'; at: string }; effect: string; unit: string; high: number; low: number; days: number;
  /** Set by the gallery when either side is something people keep to themselves. */
  private?: boolean;
}
const MIN_SIDE = 10;
const words = (name: string) => name.toLowerCase().split(/\W+/).filter((word) => word.length > 3);

/**
 * Pairs that move together on the same day: "On days with Exercise, Mood averages 7.4/10".
 * With many pairs some will look linked by luck, so the bar rises with the number compared.
 * Weight is left out, because a slow drift lines up with almost anything.
 */
export function patterns(subjects: Subject[], today = todayKey(), limit = 4): Pattern[] {
  const pool = subjects.filter((subject) => !subject.weight).map((subject) => ({ subject, days: subject.days.filter((day) => day.date !== today) })).filter((item) => item.days.length >= MIN_SIDE * 2);
  const found: (Pattern & { pair: string })[] = [];
  let compared = 0;
  for (const cause of pool) {
    const values = new Map(cause.days.map((day) => [day.date, day.value]));
    for (const effect of pool) {
      if (cause === effect || effect.subject.way === 'done') continue;
      // "Drink water" and "Water intake" are the same thing twice.
      if (words(cause.subject.name).some((word) => words(effect.subject.name).includes(word))) continue;
      const both = effect.days.filter((day) => values.has(day.date));
      if (both.length < MIN_SIDE * 2) continue;
      const sorted = both.map((day) => values.get(day.date) as number).sort((a, b) => a - b);
      const middle = cause.subject.way === 'done' ? 0 : sorted[Math.floor((sorted.length - 1) / 2)];
      const high = both.filter((day) => (values.get(day.date) as number) > middle).map((day) => day.value);
      const low = both.filter((day) => (values.get(day.date) as number) <= middle).map((day) => day.value);
      if (high.length < MIN_SIDE || low.length < MIN_SIDE) continue;
      compared += 1;
      const a = mean(high), b = mean(low);
      const variance = (list: number[], m: number) => list.reduce((sum, value) => sum + (value - m) ** 2, 0) / (list.length - 1) / list.length;
      const error = Math.sqrt(variance(high, a) + variance(low, b));
      if (a === b) continue;
      const strength = error ? Math.abs(a - b) / error : 99;
      const unit = effect.subject.unit, { name } = cause.subject;
      const when = cause.subject.way === 'done' ? `On days you do “${name}”` : cause.subject.quit ? `On days you slip on “${name}”` : `On days ${name} is above ${amount(middle, cause.subject.unit)}`;
      found.push({
        ids: [cause.subject.id, effect.subject.id], pair: [cause.subject.id, effect.subject.id].sort().join(), strength,
        text: `${when}, ${effect.subject.name} averages ${amount(a, unit)}. On other days it is ${amount(b, unit)}.`,
        note: `${high.length} days against ${low.length}`,
        cause: { name, how: cause.subject.way === 'done' ? 'done' : cause.subject.quit ? 'slip' : 'above', at: amount(middle, cause.subject.unit) }, effect: effect.subject.name, unit, high: a, low: b, days: both.length,
      });
    }
  }
  const bar = Math.max(3, Math.sqrt(2 * Math.log(compared * 20)) + 0.3);
  const seen = new Set<string>();
  return found.filter((item) => item.strength >= bar).sort((a, b) => b.strength - a.strength)
    .filter((item) => !seen.has(item.pair) && seen.add(item.pair)).slice(0, limit)
    .map((item) => { const own: Pattern & { pair?: string } = { ...item }; delete own.pair; return own; });
}

/** Days as columns, or weekly averages once there are too many to read. */
export function forChart(days: DayPoint[]): { points: DayPoint[]; weekly: boolean } {
  if (days.length <= 100) return { points: days, weekly: false };
  const weeks = new Map<string, number[]>();
  days.forEach((day) => { const key = weekStartOf(day.date); weeks.set(key, [...(weeks.get(key) ?? []), day.value]); });
  return { points: [...weeks].map(([date, values]) => ({ date, value: mean(values) })), weekly: true };
}
