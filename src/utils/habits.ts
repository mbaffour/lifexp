/**
 * What a habit's records mean: which days it is due, when a day counts as done, its streak,
 * its strength, and how long it has been since a habit you are breaking last happened.
 * Pure functions, checked by tools/test-habits.mjs.
 */
import { differenceInCalendarDays, parseISO } from 'date-fns';
import type { DayNote, Habit, HabitCompletion, HabitFrequency } from '../types';
import { FIRST_DAY, addDaysToKey, dateKey, longDay, todayKey, weekStarts, weekdayOf } from './dates';
import { num, targetLabel, unitFor } from './format';

export type DayMark = { count: number; done: boolean; skipped: boolean; slips: number; clean?: boolean };
export type HabitDays = Map<string, DayMark>;
export type WeekStart = 'sunday' | 'monday';
export interface HabitContext { off: Set<string>; weekStartsOn: WeekStart; today: string }

export const isQuit = (habit: Habit) => habit.kind === 'quit';
/** Only counted. It is never due, so it can never be missed, and has no streak or strength. */
export const isTally = (habit: Habit) => habit.kind !== 'quit' && habit.tally === true;
/** "Drink water: 3 cups today. +20 XP" */
export const tallied = (habit: Habit, { count, xp }: { count: number; xp: number }, date: string) => `${habit.name}: ${num(count)} ${unitFor(count, habit.unit)} ${date === todayKey() ? 'today' : `on ${longDay(date)}`}.${xp ? ` +${xp} XP` : ''}`;
/** Kept in an amount, such as minutes: a tap asks how many, because one more minute says little. */
export const asksAmount = (habit: Habit) => (isTally(habit) ? /^(m?g|ml|l|oz|minutes?|mins?|hours?|h|km|miles?|steps?|words?|pages?|k?cal(ories)?)$/i.test(habit.unit) : habit.targetCount > 12);
export const offDays = (notes: DayNote[] = []) => new Set(notes.filter((note) => note.off).map((note) => note.date));
export const contextOf = (data: { dayNotes?: DayNote[]; settings?: { weekStartsOn?: WeekStart } }, today = todayKey()): HabitContext => ({ off: offDays(data.dayNotes), weekStartsOn: data.settings?.weekStartsOn ?? weekStarts(), today });

const NO_MARK: DayMark = { count: 0, done: false, skipped: false, slips: 0 };

/** One habit's records, one mark for each day. A day is done once its count reaches the target it had then. */
export function marksOf(habit: Habit, rows: HabitCompletion[]): HabitDays {
  const days: HabitDays = new Map(), targets = new Map<string, number>();
  // Records from before targets were kept marked the whole day done, so they still do.
  const keep = (date: string, target = 0) => targets.set(date, Math.min(target, targets.get(date) ?? target));
  rows.forEach((row) => {
    if (row.habitId !== habit.id) return;
    const mark = days.get(row.date) ?? { ...NO_MARK };
    if (row.slip) mark.slips += 1;
    else if (row.skipped) { mark.skipped = true; if (row.clean) mark.clean = true; }
    else { mark.count += row.count; keep(row.date, row.target); }
    days.set(row.date, mark);
  });
  days.forEach((mark, date) => { mark.done = targets.has(date) && mark.count >= (targets.get(date) as number); if (mark.done) mark.skipped = false; });
  return days;
}

let kept = new Map<string, { rows: HabitCompletion[]; marks: HabitDays }>();
let shared: { habits: Habit[]; rows: HabitCompletion[]; marks: Map<string, HabitDays> } | undefined;
const sameRows = (a: HabitCompletion[], b: HabitCompletion[]) => a.length === b.length && a.every((row, i) => row === b[i]);

/**
 * Marks for every habit in one pass over the records. A habit whose records are the ones it had
 * last time keeps its marks, so one tick among years of records is quick. Nobody may change them.
 */
export function allMarks(habits: Habit[], rows: HabitCompletion[]) {
  if (shared?.habits === habits && shared.rows === rows) return shared.marks;
  const byHabit = new Map<string, HabitCompletion[]>();
  rows.forEach((row) => { const own = byHabit.get(row.habitId); if (own) own.push(row); else byHabit.set(row.habitId, [row]); });
  const next: typeof kept = new Map();
  habits.forEach((habit) => {
    const own = byHabit.get(habit.id) ?? [], old = kept.get(habit.id);
    next.set(habit.id, old && sameRows(old.rows, own) ? old : { rows: own, marks: marksOf(habit, own) });
  });
  // Asking about nothing should not make it forget everything.
  if (habits.length) kept = next;
  const marks = new Map([...next].map(([id, item]) => [id, item.marks]));
  if (habits.length) shared = { habits, rows, marks };
  return marks;
}

let counted: { marks: Map<string, HabitDays>; days: { habitId: string; date: string }[] } | undefined;
/** Every habit and day that was really done, once each. */
export function doneDays(habits: Habit[], rows: HabitCompletion[]) {
  const marks = allMarks(habits, rows);
  if (counted?.marks !== marks) counted = { marks, days: listDone(marks) };
  return counted.days;
}
function listDone(marks: Map<string, HabitDays>) {
  const out: { habitId: string; date: string }[] = [];
  marks.forEach((days, habitId) => days.forEach((mark, date) => { if (mark.done) out.push({ habitId, date }); }));
  return out;
}

/** The first day of the week a day is in, by the person's own setting. */
export const weekStartOf = (day: string, starts: WeekStart = weekStarts()) => addDaysToKey(day, -((weekdayOf(day) + (starts === 'monday' ? 6 : 0)) % 7));
const range = (from: string, to: string) => { const out: string[] = []; for (let day = from < FIRST_DAY ? FIRST_DAY : from; day <= to; day = addDaysToKey(day, 1)) out.push(day); return out; };

export const perWeek = (frequency: HabitFrequency) => (frequency.type === 'timesPerWeek' ? Math.min(7, Math.max(1, frequency.timesPerWeek ?? 1)) : frequency.type === 'weekly' ? 1 : 0);
const everyN = (frequency: HabitFrequency) => (frequency.type === 'customInterval' ? Math.max(1, frequency.intervalDays ?? 1) : 0);

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** What one day of it asks for: the amount, or the schedule when it is simply once. */
export const askLabel = (habit: Habit) => (isTally(habit) ? 'Tap to count' : habit.targetCount > 1 || habit.unit !== 'times' ? targetLabel(habit.targetCount, habit.unit) : scheduleLabel(habit));

/** The schedule in words: "Every day", "Mon, Wed, Fri", "3 times a week". */
export function scheduleLabel(habit: Habit) {
  if (isQuit(habit)) return 'Breaking it';
  if (isTally(habit)) return 'Counted each time';
  const { frequency } = habit, times = perWeek(frequency), gap = everyN(frequency);
  if (times) return times === 1 ? 'Once a week' : times === 7 ? 'Every day' : `${times} times a week`;
  if (gap > 1) return gap === 2 ? 'Every other day' : `Every ${gap} days`;
  if (frequency.type === 'specificDays') {
    const days = [...(frequency.days ?? [])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    if (days.length === 7 || !days.length) return 'Every day';
    if (days.join() === '1,2,3,4,5') return 'Weekdays';
    if (days.join() === '6,0') return 'Weekends';
    return days.map((day) => DAY_NAMES[day]).join(', ');
  }
  return 'Every day';
}

const onSchedule = (habit: Habit, day: string) => habit.frequency.type !== 'specificDays' || !habit.frequency.days?.length || habit.frequency.days.includes(weekdayOf(day));

const weekOf = (day: string, ctx: HabitContext) => { const start = weekStartOf(day, ctx.weekStartsOn); return range(start, addDaysToKey(start, 6)); };
export const doneInWeek = (days: HabitDays, day: string, ctx: HabitContext) => weekOf(day, ctx).filter((date) => days.get(date)?.done).length;

/** Is it asked for on this day? A weekly target already met, or a rest between intervals, asks for nothing. */
export const hoursSince = (moment: string, now = Date.now()) => Math.floor((now - Date.parse(moment)) / 3600000);
/** The groups on offer: three everybody knows, and the person's own. */
export const groupNames = (habits: { group?: string }[]) => [...new Set(['Morning', 'Afternoon', 'Evening', ...habits.map((habit) => habit.group ?? '')])].filter(Boolean);
/** Habits under their group, groups in the order of their first habit. Those without one come under "". */
export function byGroup<T extends { group?: string }>(habits: T[]) {
  const groups = new Map<string, T[]>();
  habits.forEach((habit) => { const name = habit.group ?? ''; groups.set(name, [...(groups.get(name) ?? []), habit]); });
  return [...groups];
}
/** Habits a day was for that nobody ticked or skipped. "3 times a week" is left out: it had other days. */
export const openOn = (habits: Habit[], marks: Map<string, HabitDays>, day: string, ctx: HabitContext) => habits.filter((habit) => {
  const own = marks.get(habit.id) ?? new Map<string, DayMark>(), mark = own.get(day);
  return habit.status === 'active' && dateKey(habit.createdAt) <= day && !mark?.done && !mark?.skipped && !perWeek(habit.frequency) && isDue(habit, own, day, ctx);
});

/** Habits still waiting for a tick on a day. */
export const waitingOn = (habits: Habit[], marks: Map<string, HabitDays>, day: string, ctx: HabitContext) => habits.filter((habit) => habit.status === 'active' && !marks.get(habit.id)?.get(day)?.done && !marks.get(habit.id)?.get(day)?.skipped && isDue(habit, marks.get(habit.id) ?? new Map(), day, ctx)).length;

export function isDue(habit: Habit, days: HabitDays, day: string, ctx: HabitContext) {
  if (isQuit(habit) || isTally(habit) || ctx.off.has(day)) return false;
  if (days.get(day)?.done) return true;
  const times = perWeek(habit.frequency), gap = everyN(habit.frequency);
  if (times) return doneInWeek(days, day, ctx) < times;
  if (gap > 1) return !range(addDaysToKey(day, 1 - gap), addDaysToKey(day, -1)).some((date) => days.get(date)?.done);
  return onSchedule(habit, day);
}

const firstDay = (habit: Habit, days: HabitDays) => [dateKey(habit.createdAt), ...[...days].filter(([, mark]) => mark.count || mark.skipped).map(([date]) => date)].sort()[0];

/**
 * Each time the habit was asked for, oldest first, as 1 or 0. A daily habit is asked for each day,
 * "3 times a week" three times each week. Skips and days off are not asked for, and today or
 * this week count only once they are met, because they are not over.
 */
export function asked(habit: Habit, days: HabitDays, ctx: HabitContext, from = ''): Asked {
  if (isTally(habit)) return [];
  const known = answers.get(days) ?? new Map<string, Asked>(), key = [dateKey(habit.createdAt), JSON.stringify(habit.frequency), ctx.today, ctx.weekStartsOn, from, ...ctx.off].join('|');
  let rows = known.get(key);
  if (!rows) {
    if (known.size > 12) known.clear();
    known.set(key, rows = work(habit, days, ctx, from));
    answers.set(days, known);
  }
  return rows;
}
type Asked = readonly { date: string; value: number }[];
/** Kept with the marks they were worked out from. Streak, rate and strength all start here. */
const answers = new WeakMap<HabitDays, Map<string, Asked>>();
function work(habit: Habit, days: HabitDays, ctx: HabitContext, from: string): Asked {
  const start = firstDay(habit, days), since = from > start ? from : start, { today } = ctx;
  if (since > today) return [];
  const rest = (day: string) => !days.get(day)?.done && (ctx.off.has(day) || Boolean(days.get(day)?.skipped));
  const times = perWeek(habit.frequency), gap = everyN(habit.frequency);
  if (times) {
    const out: { date: string; value: number }[] = [];
    for (let week = weekStartOf(since, ctx.weekStartsOn); week <= today; week = addDaysToKey(week, 7)) {
      const own = range(week, addDaysToKey(week, 6)).filter((day) => day >= start);
      const need = Math.min(times, own.filter((day) => !rest(day)).length), met = Math.min(need, own.filter((day) => days.get(day)?.done).length);
      const open = own[own.length - 1] >= today;
      for (let i = 0; i < (open ? met : need); i += 1) out.push({ date: week, value: i < met ? 1 : 0 });
    }
    return out;
  }
  if (gap > 1) {
    const out: { date: string; value: number }[] = [];
    let waited = 0;
    range(start, today).forEach((day) => {
      if (days.get(day)?.done) { out.push({ date: day, value: 1 }); waited = 0; return; }
      if (rest(day)) return;
      waited += 1;
      // The first wait has no earlier one to count from, so it is due on its first day.
      if (waited >= gap && day !== today) { out.push({ date: day, value: 0 }); waited = 0; }
    });
    return out.filter((row) => row.date >= since);
  }
  return range(since, today).filter((day) => (days.get(day)?.done ? true : day !== today && onSchedule(habit, day) && !rest(day))).map((date) => ({ date, value: days.get(date)?.done ? 1 : 0 }));
}

export type Streak = { current: number; best: number; unit: 'days' | 'weeks' | 'times' };
export function streakOf(habit: Habit, days: HabitDays, ctx: HabitContext): Streak {
  const rows = asked(habit, days, ctx), weekly = perWeek(habit.frequency) > 0;
  let current = 0, best = 0;
  if (weekly) {
    const weeks = new Map<string, number>();
    rows.forEach((row) => weeks.set(row.date, Math.min(weeks.get(row.date) ?? 1, row.value)));
    const now = weekStartOf(ctx.today, ctx.weekStartsOn);
    weeks.forEach((met, week) => {
      if (week === now) { if (doneInWeek(days, now, ctx) >= perWeek(habit.frequency)) current += 1; }
      else current = met ? current + 1 : 0;
      best = Math.max(best, current);
    });
    return { current, best, unit: 'weeks' };
  }
  rows.forEach((row) => { current = row.value ? current + 1 : 0; best = Math.max(best, current); });
  return { current, best, unit: habit.frequency.type === 'daily' ? 'days' : 'times' };
}
/** "4-day streak", "3-week streak", "9 in a row". */
export const streakWords = (streak: Streak) => (streak.unit === 'times' ? streakLabel(streak) : `${streak.current}-${streak.unit.slice(0, -1)} streak`);
export const streakLabel = ({ current, unit }: Streak) => (unit === 'times' ? `${current} in a row` : `${current} ${unitFor(current, unit)}`);

/** Share of the times it was asked for in the last `n` days that were met, or undefined with nothing asked yet. */
export function rateOf(habit: Habit, days: HabitDays, ctx: HabitContext, n = 30, end = ctx.today) {
  const from = n ? addDaysToKey(end, 1 - n) : '';
  const rows = asked(habit, days, ctx, from).filter((row) => row.date >= from && row.date <= end);
  const done = rows.filter((row) => row.value).length;
  return rows.length ? { done, asked: rows.length, pct: Math.round((done / rows.length) * 100) } : undefined;
}

/**
 * Strength from 0 to 100: it climbs with every time done and dips a little with every miss,
 * so one bad day never wipes out months. About 13 times done brings a new habit halfway.
 */
export function strengthOf(habit: Habit, days: HabitDays, ctx: HabitContext) {
  const series: { date: string; value: number }[] = [];
  let score = 0;
  asked(habit, days, ctx).forEach((row) => {
    const keep = 0.5 ** (1 / (perWeek(habit.frequency) || everyN(habit.frequency) > 1 ? 9 : 13));
    score = score * keep + row.value * (1 - keep);
    series.push({ date: row.date, value: Math.round(score * 1000) / 10 });
  });
  return { score: Math.round(score * 100), series };
}

/* ---------- Breaking a habit ---------- */

export interface QuitInfo { from: string; days: number; best: number; slips: number; lastSlip?: string; clean: number; saved: number; runs: { from: string; days: number }[]; next?: number; reached: number[] }
export const MILESTONES = [1, 3, 7, 14, 30, 60, 90, 180, 365, 730];
export const milestoneName = (days: number) => ({ 7: '1 week', 14: '2 weeks', 30: '1 month', 60: '2 months', 90: '3 months', 180: '6 months', 365: '1 year', 730: '2 years' })[days] ?? `${days} ${unitFor(days, 'days')}`;

/** Whole days since it last happened, the best run, and what was saved on the days without it. */
export function quitInfo(habit: Habit, days: HabitDays, today = todayKey()): QuitInfo {
  const started = habit.quitFrom && habit.quitFrom <= today ? habit.quitFrom : dateKey(habit.createdAt) <= today ? dateKey(habit.createdAt) : today;
  const slipDays = [...days].filter(([date, mark]) => mark.slips && date <= today && date >= started).map(([date]) => date).sort();
  const starts = [started, ...slipDays];
  const between = (a: string, b: string) => differenceInCalendarDays(parseISO(b), parseISO(a));
  const runs = starts.map((from, i) => ({ from, days: i < starts.length - 1 ? Math.max(0, between(from, starts[i + 1]) - (i ? 1 : 0)) : between(from, today) }));
  const current = runs[runs.length - 1].days;
  // The day you start and the days it happened are not clean days.
  const clean = Math.max(0, between(started, today) - slipDays.filter((day) => day !== started).length);
  return {
    from: starts[starts.length - 1], days: current, best: Math.max(...runs.map((run) => run.days)), lastSlip: slipDays[slipDays.length - 1],
    slips: [...days.entries()].reduce((sum, [date, mark]) => sum + (date <= today && date >= started ? mark.slips : 0), 0),
    clean, saved: clean * (habit.costPerDay ?? 0), runs,
    next: MILESTONES.find((mark) => mark > current), reached: MILESTONES.filter((mark) => mark <= current),
  };
}

/** Claim id for a milestone. It holds the start of the run, so each run can earn it again, and only days lived in the app pay. */
export const milestoneClaim = (habit: Habit, info: QuitInfo, days: number) => `quit:${habit.id}:${info.from}:${days}`;
export const milestoneXP = (days: number) => ({ 1: 20, 3: 40, 7: 80, 14: 120, 30: 200, 60: 250, 90: 300, 180: 400, 365: 600, 730: 800 })[days] ?? 20;
/** Days of a run that were before the app was used. Those are shown, but not paid for. */
const livedFrom = (habit: Habit, from: string) => Math.max(0, differenceInCalendarDays(parseISO(dateKey(habit.createdAt)), parseISO(from)));
export function openMilestone(habit: Habit, info: QuitInfo, claimed: (id: string) => boolean) {
  const lived = livedFrom(habit, info.from);
  return [...info.reached].reverse().find((days) => days > lived && !claimed(milestoneClaim(habit, info, days)));
}

export interface OpenMilestone { id: string; days: number; xp: number; from: string; current: boolean }
/**
 * Every milestone earned and not yet claimed, in this run and in the ones before it, the present run
 * first and the longest first in each. A slip starts the count again, and takes nothing that was earned.
 * `paid` are the XP records. A claim holds the first day of its run, so moving that day (another
 * start date) does not pay again: any claim from inside a run, or from before the first, counts for it.
 */
export function openMilestones(habit: Habit, info: QuitInfo, paid: { sourceType: string; sourceId: string }[]): OpenMilestone[] {
  const start = `quit:${habit.id}:`;
  const claims = paid.flatMap((row) => (row.sourceType === 'quest' && row.sourceId.startsWith(start) ? [row.sourceId.slice(start.length).split(':')] : []));
  return info.runs.flatMap((run, i) => {
    const next = info.runs[i + 1]?.from, current = !next;
    // On the day of a slip the days up to it had been reached and shown.
    const reached = next ? differenceInCalendarDays(parseISO(next), parseISO(run.from)) : run.days, lived = livedFrom(habit, run.from);
    const taken = new Set(claims.filter(([from]) => (i === 0 || from >= run.from) && (!next || from < next)).map(([, days]) => Number(days)));
    return MILESTONES.filter((days) => days <= reached && days > lived && !taken.has(days)).map((days) => ({ id: `${start}${run.from}:${days}`, days, xp: milestoneXP(days), from: run.from, current }));
  }).reverse();
}
