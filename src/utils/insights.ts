/**
 * What the logs say about one thing at a time: a metric or a habit. Pure functions, no
 * database and no React, so tools/test-insights.mjs can check them.
 */
import { differenceInCalendarDays, getDay, parseISO } from 'date-fns';
import type { Habit, HabitCompletion, MetricDefinition, MetricLog } from '../types';
import { addDaysToKey, dateKey, todayKey } from './dates';
import { unitFor } from './format';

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
}

const WEIGHT_UNIT = /^(lbs?|kgs?|st|stone)$/i;
const READING_UNIT = /^(\/.*|%|bpm|mmhg|°.*|cm|in|inches)$/i;
/** Units you enter as an amount. "+1" means nothing for these. */
const AMOUNT_UNIT = /^(m?g|ml|l|oz|\$|dollars?|minutes?|mins?|hours?|h|km|miles?|steps?|words?|pages?|k?cal(ories)?)$/i;

export const isStool = (name: string) => /\b(poops?|stools?|bowels?)\b/i.test(name);

export function wayOf(metric: MetricDefinition): Way {
  if (['scale', 'rating', 'time'].includes(metric.type) || WEIGHT_UNIT.test(metric.unit) || READING_UNIT.test(metric.unit)) return 'measure';
  return metric.logMode === 'dailySummary' && metric.type !== 'boolean' ? 'daily' : 'event';
}

/** Can one tap log it? Only for things you count one at a time. */
export const isTap = (metric: MetricDefinition) =>
  metric.quickLogEnabled && !metric.archived && metric.type === 'number' && wayOf(metric) === 'event' && !AMOUNT_UNIT.test(metric.unit);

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
  for (let day = from; day <= to; day = addDaysToKey(day, 1)) out.push(day);
  return out;
};

export function subjectsOf(data: InsightData, today = todayKey()): Subject[] {
  const logsBy = new Map<string, MetricLog[]>();
  const opened = new Set<string>();
  [...data.metricLogs].sort((a, b) => a.timestamp.localeCompare(b.timestamp)).forEach((log) => {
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
      weight: WEIGHT_UNIT.test(metric.unit), stool: isStool(metric.name), goal: metric.targetMax, path: `/app/metrics/${metric.id}`,
      days: dates.map((date) => {
        const values = byDay.get(date) ?? [0];
        return { date, value: way === 'measure' ? mean(values) : values.reduce((sum, value) => sum + value, 0) };
      }),
    };
  });

  const doneBy = new Map<string, Map<string, boolean>>();
  data.habitCompletions.forEach((row) => {
    const own = doneBy.get(row.habitId) ?? new Map<string, boolean>();
    own.set(row.date, own.get(row.date) || !row.skipped);
    doneBy.set(row.habitId, own);
  });
  const habits = data.habits.filter((habit) => habit.status !== 'archived').map((habit): Subject => {
    const own = doneBy.get(habit.id) ?? new Map<string, boolean>();
    const start = [dateKey(habit.createdAt), ...own.keys()].sort()[0];
    // Skipped days are rests, so they are left out. Today counts only once it is done.
    const dates = between(start, today).filter((day) => own.get(day) !== false && (day !== today || own.get(day)));
    return {
      id: habit.id, name: habit.name, icon: habit.icon, color: habit.color, unit: 'days', way: 'done', weight: false, stool: false, logs: [],
      path: `/app/habits/${habit.id}`, days: dates.map((date) => ({ date, value: own.get(date) ? 1 : 0 })),
    };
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

const round = (value: number, digits = 1) => value.toLocaleString(undefined, { maximumFractionDigits: digits });
/** "1.4 times", "7/10", "181.6 lbs". */
export function amount(value: number, unit: string) {
  return unit.startsWith('/') || unit === '%' ? `${round(value)}${unit}` : `${round(value)} ${unitFor(value, unit)}`.trim();
}
export function ago(date: string, today = todayKey()) {
  const days = differenceInCalendarDays(parseISO(today), parseISO(date));
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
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

const PARTS = [{ name: 'Night', from: 0, to: 6, words: 'midnight and 6 AM' }, { name: 'Morning', from: 6, to: 12, words: '6 AM and noon' }, { name: 'Afternoon', from: 12, to: 18, words: 'noon and 6 PM' }, { name: 'Evening', from: 18, to: 24, words: '6 PM and midnight' }];
export function usualTime(logs: MetricLog[]) {
  const hours = byHour(logs), total = hours.reduce((sum, n) => sum + n, 0);
  if (total < 5) return undefined;
  const best = PARTS.map((part) => ({ ...part, share: hours.slice(part.from, part.to).reduce((sum, n) => sum + n, 0) / total })).sort((a, b) => b.share - a.share)[0];
  return best.share >= 0.4 ? { name: best.name, note: `${Math.round(best.share * 100)}% are between ${best.words}` } : { name: 'Any time', note: 'Spread through the day' };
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

/** Running and best streak. Days left out (skips, and today until it is done) do not break one. */
export function streaks(days: DayPoint[]) {
  let current = 0, best = 0;
  days.forEach((day) => { current = day.value ? current + 1 : 0; best = Math.max(best, current); });
  return { current, best };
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
  const recent = lastDays(subject.days, 30), latest = subject.days[subject.days.length - 1];
  if (!latest) return { value: 'Nothing yet', note: 'Log one to start' };
  const average = averageOf(fullDays(subject, recent));
  if (subject.way === 'done') {
    const done = recent.filter((day) => day.value).length;
    return { value: recent.length ? `${Math.round((done / recent.length) * 100)}%` : '0%', note: `${done} of the last ${recent.length} days` };
  }
  if (subject.way === 'event') {
    const today = latest.date === todayKey() ? latest.value : 0;
    return { value: `${amount(today, subject.unit === 'times' ? '' : subject.unit)} today`, note: average === undefined ? '' : `${amount(average, '')} a day on average` };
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
  if (!days.length) return [];
  const full = fullDays(subject, days, today), average = averageOf(full) as number;
  const earlier = range ? fullDays(subject, daysBefore(subject.days, range, today), today) : [];
  const before = earlier.length >= Math.min(5, range / 2) ? averageOf(earlier) : undefined;
  const logs = subject.logs.filter((log) => !range || log.date > addDaysToKey(today, -range));
  const values = days.map((day) => day.value), latest = days[days.length - 1];

  if (subject.way === 'done') {
    const { current, best } = streaks(subject.days), done = values.filter(Boolean).length;
    return [
      { label: 'Done', value: `${Math.round((done / days.length) * 100)}%`, note: `${done} of ${days.length} days` },
      { label: 'Streak', value: `${current} ${unitFor(current, 'days')}`, note: current && current === best ? 'Your best yet' : `Best ${best}` },
      ...(before === undefined ? [] : [{ label: 'Period before', value: `${Math.round(before * 100)}%` }]),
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
  const total = values.reduce((sum, value) => sum + value, 0);
  if (subject.way === 'daily') {
    return [
      { label: 'Latest', value: amount(latest.value, subject.unit), note: ago(latest.date, today) },
      { label: 'A day, on average', value: amount(average, subject.unit), note: change(average, before, subject.unit) },
      { label: 'Range', value: `${round(Math.min(...values))} to ${round(Math.max(...values))}`, note: 'Lowest and highest day' },
      { label: 'Total', value: amount(total, subject.unit), note: `Over ${days.length} ${unitFor(days.length, 'days')}` },
    ];
  }
  const last = logs[logs.length - 1], time = usualTime(logs), gap = longestGap(days);
  return [
    { label: 'A day, on average', value: round(average), note: change(average, before, subject.unit) },
    ...(last ? [{ label: 'Last one', value: ago(last.date, today), note: last.tags?.includes('daily-summary') ? undefined : parseISO(last.timestamp).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) }] : []),
    ...(time ? [{ label: 'Usual time', value: time.name, note: time.note }] : []),
    ...(gap ? [{ label: 'Longest wait', value: `${gap} ${unitFor(gap, 'days')}`, note: gap === 1 ? 'Every day so far' : 'From one to the next' }] : []),
    { label: 'Most in a day', value: round(Math.max(...values)), note: `${round(total)} in all` },
  ];
}

export interface Pattern { ids: [string, string]; text: string; note: string; strength: number }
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
      const when = cause.subject.way === 'done' ? `On days you do “${name}”` : `On days ${name} is above ${amount(middle, cause.subject.unit)}`;
      found.push({
        ids: [cause.subject.id, effect.subject.id], pair: [cause.subject.id, effect.subject.id].sort().join(), strength,
        text: `${when}, ${effect.subject.name} averages ${amount(a, unit)}. On other days it is ${amount(b, unit)}.`,
        note: `${high.length} days against ${low.length}`,
      });
    }
  }
  const bar = Math.max(3, Math.sqrt(2 * Math.log(compared * 20)) + 0.3);
  const seen = new Set<string>();
  return found.filter((item) => item.strength >= bar).sort((a, b) => b.strength - a.strength)
    .filter((item) => !seen.has(item.pair) && seen.add(item.pair)).slice(0, limit)
    .map(({ ids, text, note, strength }) => ({ ids, text, note, strength }));
}

/** Days as columns, or weekly averages once there are too many to read. */
export function forChart(days: DayPoint[]): { points: DayPoint[]; weekly: boolean } {
  if (days.length <= 100) return { points: days, weekly: false };
  const weeks = new Map<string, number[]>();
  days.forEach((day) => { const key = addDaysToKey(day.date, -getDay(parseISO(day.date))); weeks.set(key, [...(weeks.get(key) ?? []), day.value]); });
  return { points: [...weeks].map(([date, values]) => ({ date, value: mean(values) })), weekly: true };
}
