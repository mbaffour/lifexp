/**
 * What the logs say about one thing at a time: a metric or a habit. Pure functions, no
 * database and no React, so tools/test-insights.mjs can check them.
 */
import { differenceInCalendarDays, getDay, parseISO } from 'date-fns';
import type { DayNote, Habit, HabitCompletion, MetricDefinition, MetricLog } from '../types';
import { FIRST_DAY, addDaysToKey, dateKey, prettyClock, prettyTime, todayKey } from './dates';
import { allMarks, asked, contextOf, isQuit, milestoneName, quitInfo, rateOf, streakLabel, streakOf, strengthOf, weekStartOf, type HabitContext, type HabitDays, type QuitInfo, type WeekStart, isTally } from './habits';
import { num, unitFor } from './format';
import { CURRENCIES, money } from './region';
import { tagKey, tagsOf } from './tags';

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
  /** Two numbers in one reading. `days` holds the upper one. */
  pressure?: boolean;
  /** Takes words, such as Food. */
  text?: boolean;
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
export const isMoney = (unit: string) => CURRENCIES.includes(unit) || /^[$€£¥₹₩]$/.test(unit);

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

export const isFood = (name: string) => /\b(food|meals?|eat(en|ing)?|ate|diet)\b/i.test(name);
export const isStool = (name: string) => /\b(poops?|stools?|bowels?)\b/i.test(name);

/** Blood pressure is written as two numbers, "120/80", and kept as it was written. */
export const isPressure = (metric: Pick<MetricDefinition, 'name' | 'type'>) => metric.type === 'text' && /^(bp|blood pressure)$/i.test(metric.name.trim());
export function readPressure(text: unknown): [upper: number, lower: number] | undefined {
  const [, upper, lower] = String(text).trim().match(/^(\d{2,3})\s*(?:\/|\\|-|,|\s|over)\s*(\d{2,3})$/i) ?? [];
  return upper && +upper > +lower && +upper <= 300 && +lower >= 20 ? [+upper, +lower] : undefined;
}

export function wayOf(metric: MetricDefinition): Way {
  if (isPressure(metric) || ['scale', 'rating', 'time'].includes(metric.type) || WEIGHT_UNIT.test(metric.unit) || READING_UNIT.test(metric.unit)) return 'measure';
  return metric.logMode === 'dailySummary' && metric.type !== 'boolean' ? 'daily' : 'event';
}

/** Can one tap log it? Only for things you count one at a time. */
export const isTap = (metric: MetricDefinition) =>
  metric.quickLogEnabled && !metric.archived && metric.type === 'number' && wayOf(metric) === 'event' && !AMOUNT_UNIT.test(metric.unit) && !isMoney(metric.unit);

/** What gets a button to count with. A yes or no counts its yeses. */
export const isCounter = (metric: MetricDefinition) => isTap(metric) || (metric.type === 'boolean' && metric.quickLogEnabled && !metric.archived);

/** A log as a number. Text counts as one, "7:30" as 7.5, and what cannot be read is left out. */
export function valueOf(log: MetricLog, metric?: MetricDefinition): number | null {
  if (typeof log.value === 'boolean') return log.value ? 1 : 0;
  if (metric && isPressure(metric)) return readPressure(log.value)?.[0] ?? null;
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
      id: metric.id, name: metric.name, icon: metric.icon, color: metric.color, unit: isPressure(metric) ? 'mmHg' : metric.unit, way, logs, pressure: isPressure(metric) || undefined,
      weight: WEIGHT_UNIT.test(metric.unit), stool: isStool(metric.name), text: (metric.type === 'text' && !isPressure(metric)) || undefined, ...goalOf(metric, way), path: `/app/metrics/${metric.id}`,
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
        logs: slips.filter((row) => row.habitId === habit.id && row.date >= start).map((row): MetricLog => ({ id: row.id, metricId: habit.id, timestamp: row.completedAt ?? row.createdAt, date: row.date, value: 1, note: row.notes, tags: row.completedAt && dateKey(row.completedAt) === row.date && dateKey(row.createdAt) === row.date ? ['event'] : ['daily-summary'], createdAt: row.createdAt, updatedAt: row.createdAt })).sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
      };
    }
    if (isTally(habit)) {
      // Read like anything else that happens: how many a day, when, and how that changes.
      const own = data.habitCompletions.filter((row) => row.habitId === habit.id && !row.skipped && !row.slip && row.count > 0), first = [dateKey(habit.createdAt), ...own.map((row) => row.date)].sort()[0];
      return {
        ...base, unit: habit.unit, way: 'event', days: between(first, today).map((date) => ({ date, value: marks.get(date)?.count ?? 0 })),
        logs: own.map((row): MetricLog => ({ id: row.id, metricId: habit.id, timestamp: row.completedAt ?? row.createdAt, date: row.date, value: row.count, note: row.notes, tags: row.completedAt && dateKey(row.createdAt) === row.date ? ['event'] : ['daily-summary'], createdAt: row.createdAt, updatedAt: row.createdAt })).sort((a, b) => a.date.localeCompare(b.date) || a.timestamp.localeCompare(b.timestamp)),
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
  return unit.startsWith('/') || unit === '%' ? `${round(value, digits)}${unit}` : `${round(value, digits)} ${unitFor(round(value, digits) === '1' ? 1 : value, unit)}`.trim();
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

/** What stands beside the value of an entry: the shape, the person's tags and the note. */
export const beside = (log: MetricLog, stool: boolean) => { const type = stool ? stoolType(log) : undefined; return [type ? STOOL_TYPES[type - 1] : '', tagsOf(log).join(', ') === log.value ? '' : tagsOf(log).join(', '), log.note].filter(Boolean); };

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

/** Logs with a real time of day, counted by hour. A slip written down on a later day has none. */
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
  return best.share >= 0.4 ? { name: best.name, share: best.share, note: `${Math.round(best.share * 100)}% are between ${best.words().replace(/:00 /g, ' ')}` } : { name: 'Any time', share: 0, note: 'Spread through the day' };
}

/** When slips tend to come. Only those written down on the day itself count, and few of them, or no clear part of the day, say nothing. */
export function hardTime(logs: MetricLog[]) {
  const usual = usualTime(logs), timed = logs.filter((log) => !log.tags.includes('daily-summary')).length;
  return usual && usual.share >= 0.5 ? { name: usual.name, note: `${usual.note.replace(' are between', ` of ${timed} logged that day were between`)}` } : undefined;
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

/** The readings of a blood pressure, oldest first, in the last `range` days. 0 means everything. */
export const pressures = (subject: Subject, range: number, today = todayKey()) =>
  subject.logs.flatMap((log) => { const pair = readPressure(log.value); return pair && log.date <= today && (!range || log.date > addDaysToKey(today, -range)) ? [{ date: log.date, upper: pair[0], lower: pair[1] }] : []; });
const pairMean = (rows: { upper: number; lower: number }[]) => `${Math.round(mean(rows.map((row) => row.upper)))}/${Math.round(mean(rows.map((row) => row.lower)))}`;

/** The headline for one thing: today's count for what happens, the latest reading for what is measured. */
export function headline(subject: Subject): { value: string; note: string } {
  if (subject.habit && subject.way === 'done') {
    const rate = rateOf(subject.habit.habit, subject.habit.marks, subject.habit.ctx, 30);
    return rate ? { value: `${rate.pct}%`, note: `${rate.done} of ${rate.asked} in 30 days` } : { value: 'New', note: 'Tick it off once to start' };
  }
  const recent = lastDays(subject.days, 30), latest = subject.days[subject.days.length - 1];
  if (!latest) return { value: 'Nothing yet', note: 'Log one to start' };
  if (subject.pressure) { const all = pressures(subject, 0), last = all[all.length - 1]; return { value: `${last.upper}/${last.lower}`, note: ago(last.date) }; }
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
  if (subject.habit && subject.way === 'done') {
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
    const { quit } = subject, slips = values.reduce((sum, value) => sum + value, 0), time = hardTime(logs);
    return [
      { label: 'Days since', value: String(quit.days), note: quit.next ? `Next: ${milestoneName(quit.next)}` : 'Past every milestone' },
      { label: 'Best run', value: `${quit.best} ${unitFor(quit.best, 'days')}`, note: quit.days && quit.days === quit.best ? 'This one' : undefined },
      { label: 'Slips', value: String(slips), note: before === undefined ? 'In this range' : `${Math.round(before * earlier.length)} in the period before` },
      ...(quit.saved ? [{ label: 'Saved', value: money(quit.saved), note: `Over ${quit.clean} days without` }] : []),
      ...(time ? [{ label: 'Hardest time', value: time.name, note: time.note }] : []),
    ];
  }
  if (subject.pressure) {
    const rows = pressures(subject, range, today), last = rows[rows.length - 1], uppers = rows.map((row) => row.upper), lowers = rows.map((row) => row.lower);
    return [
      { label: 'Latest', value: `${last.upper}/${last.lower}`, note: ago(last.date, today) },
      { label: 'Average', value: pairMean(rows), note: rows.length === 1 ? 'One reading' : `Of ${rows.length} readings` },
      { label: 'Upper number', value: `${Math.min(...uppers)} to ${Math.max(...uppers)}`, note: 'Lowest and highest' },
      { label: 'Lower number', value: `${Math.min(...lowers)} to ${Math.max(...lowers)}`, note: 'Lowest and highest' },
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
  /** What the cause was logged on, the effect, and any other metric the same tag is used on. */
  ids: [string, string, ...string[]]; text: string; note: string; strength: number;
  /** The same finding in parts, for a picture: the averages of `effect` on days with the cause, and on the others. */
  cause: { name: string; how: 'done' | 'slip' | 'above' | 'tag' | 'word'; at: string }; effect: string; unit: string; high: number; low: number; days: number;
  /** The effect is looked at one day later. */
  next?: boolean;
  /** Either side is something people keep to themselves. What someone wrote in their own words always is. */
  private?: boolean;
}
/** Days needed on each side. A link to the day after, a tag or a word needs a little more. */
const MIN_SIDE = 10, MIN_MORE = 12;
/** Smaller than this, against how much the days differ anyway, is not worth saying even when it is certain. */
const MIN_EFFECT = 0.35;
/** The chance of any finding at all in logs with no links, for the pairs of metrics and habits on one day, and for all the rest. */
const LUCK = 0.015, LUCK_MORE = 0.015;
const words = (name: string) => name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 3);
const PLAIN = new Set('the and for with from that this was were had has have some very more less just then than but not one two half bit lot little after before about into over again today yesterday morning afternoon evening night lunch dinner breakfast snack ate eat had made got went out home also other small big large'.split(' '));
/** The words of one entry, each once. "Eggs" and "egg" are the same word. */
const wordKeys = (text: string) => new Map(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2 && !PLAIN.has(word) && !/^\d/.test(word)).map((word) => [word.length > 3 && !word.endsWith('ss') ? word.replace(/s$/, '') : word, word]));

const dayAt = (date: string) => Math.round(Date.parse(date) / 86400000);
/** Values by day number. NaN is a day nobody knows about. */
type Line = Float64Array;
interface Cause {
  key: string; ids: string[]; name: string; how: Pattern['cause']['how']; at: string; subject?: Subject;
  /** 1 on days with it, 0 on days known to be without. */
  on: Line; bond: number; same: string; next: string; without: string;
}

/** How much a day looks like the day before it, from 0 to nearly 1. Runs make chance links look stronger than they are. */
function bondOf(line: Line) {
  let n = 0, sum = 0;
  for (const value of line) if (value === value) { n += 1; sum += value; }
  const middle = sum / n;
  let all = 0, pairs = 0, near = 0;
  for (let i = 0; i < line.length; i += 1) {
    const value = line[i] - middle;
    if (value !== value) continue;
    all += value * value;
    const before = i ? line[i - 1] - middle : NaN;
    if (before === before) { near += value * before; pairs += 1; }
  }
  return pairs > 5 && all ? Math.max(0, Math.min(0.9, near / pairs / (all / n))) : 0;
}

/** Each day against the four weeks around it and against its weekday, so that two slow drifts, or two things that both belong to weekends, do not look like a link. */
function levelled(line: Line) {
  const out = new Float64Array(line.length).fill(NaN);
  let sum = 0, n = 0;
  const add = (i: number, sign: number) => { if (i >= 0 && i < line.length && line[i] === line[i]) { sum += sign * line[i]; n += sign; } };
  for (let i = 0; i < 14; i += 1) add(i, 1);
  for (let i = 0; i < line.length; i += 1) { add(i + 14, 1); add(i - 15, -1); if (line[i] === line[i]) out[i] = line[i] - sum / n; }
  const sums = new Float64Array(7), counts = new Float64Array(7);
  out.forEach((value, i) => { if (value === value) { sums[i % 7] += value; counts[i % 7] += 1; } });
  out.forEach((value, i) => { if (value === value) out[i] = value - sums[i % 7] / counts[i % 7]; });
  return out;
}

/** Two groups compared: how surely they differ (as a normal score), and by how much against the usual spread. */
function differ(n: number[], sum: number[], squares: number[]) {
  const a = sum[1] / n[1], b = sum[0] / n[0], gap = Math.abs(a - b);
  const va = Math.max(0, squares[1] - n[1] * a * a) / (n[1] - 1), vb = Math.max(0, squares[0] - n[0] * b * b) / (n[0] - 1);
  const free = n[0] + n[1] - 2, pooled = (va * (n[1] - 1) + vb * (n[0] - 1)) / free, ea = va / n[1], eb = vb / n[0];
  // With few days, a t is worth less than it looks.
  const score = (error: number, df: number) => { const t = error > 1e-12 ? gap / Math.sqrt(error) : 99; return ((8 * df + 1) / (8 * df + 3)) * Math.sqrt(df * Math.log(1 + (t * t) / df)); };
  // Whichever way of reckoning the error is the more careful one.
  const own = score(ea + eb, ea + eb > 1e-12 ? (ea + eb) ** 2 / (ea ** 2 / (n[1] - 1) + eb ** 2 / (n[0] - 1)) : free);
  return { a, b, score: Math.min(own, score(pooled * (1 / n[1] + 1 / n[0]), free)), size: pooled > 1e-12 ? gap / Math.sqrt(pooled) : gap > 1e-9 ? 9 : 0 };
}
/** The chance of a score this high, either way, when there is nothing there. */
const chanceOf = (score: number) => (score < 1 ? 1 : (Math.sqrt(2 / Math.PI) * Math.exp((-score * score) / 2)) / score);

/** Tags, and words that come back in metrics that take words, as things a day was with or without. */
function saidThings(subjects: Subject[], last: string, blank: () => Line, first: number): Cause[] {
  const out: Cause[] = [], keep = (days: Set<string>, asked: Set<string>) => days.size >= MIN_MORE && asked.size - days.size >= MIN_MORE;
  const make = (key: string, ids: string[], name: string, how: 'tag' | 'word', days: Set<string>, asked: Set<string>, where: string): Cause => {
    const on = blank();
    asked.forEach((date) => { on[dayAt(date) - first] = days.has(date) ? 1 : 0; });
    return { key, ids, name, how, at: '', on, bond: bondOf(on), same: how === 'tag' ? `On days tagged “${name}”` : `On days with “${name}” in ${where}`, next: how === 'tag' ? `The day after “${name}”` : `The day after “${name}” in ${where}`, without: ' without it' };
  };
  const metrics = subjects.filter((subject) => !subject.habit).map((subject) => ({ subject, logs: subject.logs.filter((log) => log.date <= last) }));
  const tags = new Map<string, { names: string[]; days: Set<string>; from: string; uses: Map<string, number> }>(), logged = new Map<string, Set<string>>(), until = new Map<string, string>();
  metrics.forEach(({ subject, logs }) => logs.forEach((log) => {
    const own = tagsOf(log);
    if (own.length) until.set(subject.id, log.date);
    own.forEach((name) => {
      const tag = tags.get(tagKey(name)) ?? { names: [] as string[], days: new Set<string>(), from: log.date, uses: new Map<string, number>() };
      tag.names.push(name); tag.days.add(log.date); tag.uses.set(subject.id, (tag.uses.get(subject.id) ?? 0) + 1);
      if (log.date < tag.from) tag.from = log.date;
      tags.set(tagKey(name), tag);
    });
  }));
  metrics.forEach(({ subject, logs }) => logged.set(subject.id, new Set(logs.map((log) => log.date))));
  tags.forEach((tag, key) => {
    // Without it means: that kind of entry was made, by someone who was using tags on it, and this one was left off.
    const ids = [...tag.uses].filter(([, n]) => n >= tag.names.length / 5).sort((a, b) => b[1] - a[1]).map(([id]) => id);
    const asked = new Set([...tag.days, ...ids.flatMap((id) => [...logged.get(id)!].filter((date) => date >= tag.from && date <= until.get(id)!))]);
    if (keep(tag.days, asked)) out.push(make(`tag:${key}`, ids, tag.names[tag.names.length - 1], 'tag', tag.days, asked, ''));
  });
  metrics.filter(({ subject }) => subject.text).forEach(({ subject, logs }) => {
    const said = new Map<string, { days: Set<string>; names: Map<string, number> }>(), asked = logged.get(subject.id)!;
    logs.forEach((log) => wordKeys(String(log.value)).forEach((word, key) => { const own = said.get(key) ?? { days: new Set(), names: new Map() }; own.days.add(log.date); own.names.set(word, (own.names.get(word) ?? 0) + 1); said.set(key, own); }));
    // The dozen that come up most. Each one more makes the rest harder to prove.
    [...said].filter(([key, item]) => keep(item.days, asked) && !tags.has(key)).sort((a, b) => b[1].days.size - a[1].days.size).slice(0, 12)
      .forEach(([key, item]) => out.push(make(`word:${subject.id}:${key}`, [subject.id], [...item.names].sort((a, b) => b[1] - a[1])[0][0], 'word', item.days, asked, subject.name)));
  });
  return out;
}

/**
 * Things that go together, on the same day or from one day to the next: "On days you do “Exercise”, Mood
 * averages 7.4/10", "The day after “dairy”, Bloating averages 5/10".
 *
 * Hundreds of pairs are looked at, so some look linked by luck. A finding has to pass all of these:
 * enough days on both sides, a difference that is big against the usual spread, the same direction in the
 * first and the second half, still there once slow drifts and the days of the week are taken out, and so unlikely by luck that
 * logs without any link show nothing 19 times in 20 or better, however many pairs there are.
 * Weight is left out, because a slow drift lines up with almost anything.
 */
/** The average shape of a day, from 1, hard, to 7, liquid. Only days with a shape picked count. */
export function shapeDays(subject: Subject): DayPoint[] {
  const days = new Map<string, number[]>();
  subject.logs.forEach((log) => { const type = stoolType(log); if (type) days.set(log.date, [...(days.get(log.date) ?? []), type]); });
  return [...days].map(([date, types]) => ({ date, value: mean(types) })).sort((a, b) => a.date.localeCompare(b.date));
}

export interface TagEffect { id: string; name: string; same?: number; next?: number; other?: number; say: (value: number) => string }
const ENOUGH_TO_SAY = 3;
/**
 * What the days with a tag, the days after them and the rest look like so far. Plain averages for
 * somebody who asks, and no claim: that is what `patterns` is for.
 */
export function tagEffects(subjects: Subject[], tag: string): { rows: TagEffect[]; days: number; others: number } {
  const metrics = subjects.filter((subject) => !subject.habit), using = metrics.filter((subject) => subject.logs.some((log) => tagsOf(log).some((name) => tagKey(name) === tagKey(tag))));
  const on = new Set(using.flatMap((subject) => subject.logs.filter((log) => tagsOf(log).some((name) => tagKey(name) === tagKey(tag))).map((log) => log.date)));
  const from = [...on].sort()[0] ?? '', after = new Set([...on].map((day) => addDaysToKey(day, 1)));
  // A day only counts as one without it when that kind of entry was made.
  const others = new Set(using.flatMap((subject) => subject.logs.map((log) => log.date)).filter((day) => day >= from && !on.has(day) && !after.has(day)));
  const average = (days: DayPoint[], among: Set<string>) => { const list = days.filter((day) => among.has(day.date)); return list.length >= ENOUGH_TO_SAY ? mean(list.map((day) => day.value)) : undefined; };
  const row = (id: string, name: string, days: DayPoint[], say: TagEffect['say']): TagEffect => ({ id, name, same: average(days, on), next: average(days, new Set([...after].filter((day) => !on.has(day)))), other: average(days, others), say });
  const rows = metrics.filter((subject) => !subject.weight).flatMap((subject) => [
    ...(subject.stool ? [row(`${subject.id}-shape`, `${subject.name}, type 1 to 7`, shapeDays(subject), (value) => num(value))] : []),
    // More entries in a day mean more tags too, so how often something was logged says nothing about its own tags.
    ...(subject.text || (using.includes(subject) && subject.way !== 'measure') ? [] : [row(subject.id, subject.name, subject.days.filter((day) => day.date < todayKey()), (value) => amount(value, subject.unit))]),
  ]).filter((item) => item.other !== undefined && (item.same !== undefined || item.next !== undefined));
  return { rows, days: on.size, others: others.size };
}

export function patterns(subjects: Subject[], today = todayKey(), limit = 4): Pattern[] {
  const past = subjects.filter((subject) => !subject.weight).map((subject) => ({ subject, days: subject.days.filter((day) => day.date < today) }));
  const pool = past.filter((item) => item.days.length >= MIN_SIDE * 2);
  if (!pool.length) return [];
  const last = addDaysToKey(today, -1), first = Math.min(...past.flatMap(({ subject, days }) => [days[0]?.date, subject.logs[0]?.date].flatMap((date) => (date ? dayAt(date) : [])))), length = Math.max(1, dayAt(last) - first + 1);
  const blank = () => new Float64Array(length).fill(NaN);

  const causes = pool.flatMap(({ subject, days }): Cause[] => {
    const sorted = days.map((day) => day.value).sort((a, b) => a - b), { name } = subject;
    let cut = subject.way === 'done' ? 0 : sorted[Math.floor((sorted.length - 1) / 2)];
    // Most days at the very top, such as 8 cups: then it is those days against the ones below.
    if (subject.way !== 'done' && sorted.filter((value) => value > cut).length < MIN_SIDE) cut = sorted.filter((value) => value < cut).pop() ?? cut;
    const on = blank();
    days.forEach((day) => { on[dayAt(day.date) - first] = day.value > cut ? 1 : 0; });
    const how = subject.way === 'done' ? 'done' as const : subject.quit ? 'slip' as const : 'above' as const, at = amount(cut, subject.unit);
    return [{
      key: subject.id, ids: [subject.id], name, how, at, subject, on, bond: bondOf(on), without: '',
      same: how === 'done' ? `On days you do “${name}”` : how === 'slip' ? `On days you slip on “${name}”` : `On days ${name} is above ${at}`,
      next: how === 'done' ? `The day after you do “${name}”` : how === 'slip' ? `The day after you slip on “${name}”` : `The day after ${name} is above ${at}`,
    }];
  });
  causes.push(...saidThings(subjects, last, blank, first));
  const effects = pool.filter(({ subject }) => subject.way !== 'done').map(({ subject, days }) => {
    const value = blank();
    days.forEach((day) => { value[dayAt(day.date) - first] = day.value; });
    const level = levelled(value);
    return { subject, value, level, bond: bondOf(level), names: words(subject.name), shape: false };
  });
  // What poops are like is its own question, beside how many there are.
  past.filter(({ subject }) => subject.stool).forEach(({ subject }) => {
    const days = shapeDays(subject).filter((day) => day.date < today), value = blank();
    if (days.length < MIN_SIDE * 2) return;
    days.forEach((day) => { value[dayAt(day.date) - first] = day.value; });
    const level = levelled(value);
    effects.push({ subject, value, level, bond: bondOf(level), names: words(subject.name), shape: true });
  });

  type Found = Pattern & { pair: string; chance: number; more: boolean; on: Set<number> };
  const found: Found[] = [], compared = { one: 0, more: 0 };
  for (const cause of causes) {
    const told = !cause.subject, names = words(cause.name);
    for (const effect of effects) {
      const { subject, shape } = effect;
      if (cause.subject === subject) continue;
      // "Drink water" and "Water intake" are the same thing twice.
      if (names.some((word) => effect.names.includes(word))) continue;
      // More entries in a day mean more tags too, so a tag says nothing about how often its own metric was logged.
      if (told && !shape && cause.ids.includes(subject.id) && subject.way !== 'measure') continue;
      for (const lag of [0, 1]) {
        const more = told || lag > 0, least = more ? MIN_MORE : MIN_SIDE, { level } = effect;
        const n = [0, 0], sum = [0, 0], squares = [0, 0], flat = [0, 0], flatSquares = [0, 0];
        for (let i = lag; i < length; i += 1) {
          const on = cause.on[i - lag], value = effect.value[i];
          if (on !== on || value !== value) continue;
          n[on] += 1; sum[on] += value; squares[on] += value * value; flat[on] += level[i]; flatSquares[on] += level[i] * level[i];
        }
        if (n[0] < least || n[1] < least) continue;
        compared[more ? 'more' : 'one'] += 1;
        const plain = differ(n, sum, squares);
        if (plain.score < 2.5 || plain.size < MIN_EFFECT) continue;
        const both = cause.bond * effect.bond, steady = differ(n, flat, flatSquares);
        const strength = Math.min(plain.score, steady.score * Math.sqrt((1 - both) / (1 + both)));
        if (Math.sign(steady.a - steady.b) !== Math.sign(plain.a - plain.b) || !holds(cause.on, effect.value, lag, (n[0] + n[1]) / 2, plain.a > plain.b)) continue;
        const unit = shape ? '' : subject.unit, high = amount(plain.a, unit), low = amount(plain.b, unit);
        if (high === low) continue;
        const on = new Set<number>();
        for (let i = lag; i < length; i += 1) if (cause.on[i - lag] === 1 && effect.value[i] === effect.value[i]) on.add(i);
        found.push({
          ids: [cause.ids[0], subject.id, ...cause.ids.slice(1)], pair: [cause.key, shape ? `${subject.id}-shape` : subject.id].sort().join(), strength, chance: chanceOf(strength), more, on,
          text: shape ? `${lag ? cause.next : cause.same}, ${subject.name.toLowerCase()} are ${plain.a > plain.b ? 'looser' : 'firmer'}: type ${high} on average. ${lag ? 'After other days' : 'On other days'} it is ${low}.`
            : `${lag ? cause.next : cause.same}, ${subject.name} averages ${high}. ${lag ? 'After other days' : 'On other days'} it is ${low}.`,
          note: `${n[1]} days against ${n[0]}${cause.without}`,
          cause: { name: cause.name, how: cause.how, at: cause.at }, effect: shape ? `${subject.name} type` : subject.name, unit, high: plain.a, low: plain.b, days: n[0] + n[1],
          ...(lag ? { next: true } : {}), ...(told ? { private: true } : {}),
        });
      }
    }
  }
  const seen = new Set<string>(), shown: Found[] = [];
  found.filter((item) => item.chance * (item.more ? compared.more : compared.one) <= (item.more ? LUCK_MORE : LUCK)).sort((a, b) => b.strength - a.strength).forEach((item) => {
    // One finding for two things, whichever way round and whichever day it is clearest on.
    if (shown.length >= limit || seen.has(item.pair)) return;
    // "Milk" and "cereal" on the very same days are one finding. So are "dairy" and "rice" when it is always one or the other.
    if (shown.some((other) => other.ids[1] === item.ids[1] && (overlap(other.on, item.on) > 0.7 || mirrors(other, item)))) return;
    seen.add(item.pair); shown.push(item);
  });
  return shown.map((item) => { const own: Pattern & Partial<Found> = { ...item }; delete own.pair; delete own.chance; delete own.more; delete own.on; return own; });
}
/** One happens on the days the other does not, and they point opposite ways. */
type Side = Pattern & { on: Set<number> };
const mirrors = (a: Side, b: Side) => a.next === b.next && a.high > a.low !== b.high > b.low && overlap(a.on, b.on) < 0.1 && a.on.size + b.on.size > 0.85 * Math.max(a.days, b.days);
const overlap = (a: Set<number>, b: Set<number>) => { let both = 0; a.forEach((day) => { if (b.has(day)) both += 1; }); return both / (a.size + b.size - both); };
/** Does it point the same way in the first half of the days and in the second? */
function holds(on: Line, value: Line, lag: number, half: number, up: boolean) {
  const n = [[0, 0], [0, 0]], sum = [[0, 0], [0, 0]];
  let at = 0;
  for (let i = lag; i < value.length; i += 1) {
    const side = on[i - lag];
    if (side !== side || value[i] !== value[i]) continue;
    const part = at < half ? 0 : 1;
    at += 1; n[part][side] += 1; sum[part][side] += value[i];
  }
  return n.every((part, i) => part[0] >= 3 && part[1] >= 3 && (up ? sum[i][1] / part[1] > sum[i][0] / part[0] : sum[i][1] / part[1] < sum[i][0] / part[0]));
}

/** Days as columns, or weekly averages once there are too many to read. */
export function forChart(days: DayPoint[]): { points: DayPoint[]; weekly: boolean } {
  if (days.length <= 100) return { points: days, weekly: false };
  const weeks = new Map<string, number[]>();
  days.forEach((day) => { const key = weekStartOf(day.date); weeks.set(key, [...(weeks.get(key) ?? []), day.value]); });
  return { points: [...weeks].map(([date, values]) => ({ date, value: mean(values) })), weekly: true };
}
