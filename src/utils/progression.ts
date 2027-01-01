/**
 * Progression engine: everything here is derived from what the person logged.
 *
 * Nothing in this file writes to the database. Streaks, quests, award conditions
 * and mastery tiers are recomputed from the logs every render, so they can never
 * drift from the data (and a restored backup brings its progress with it).
 */
import type {
  Achievement,
  Category,
  DayNote,
  Habit,
  HabitCompletion,
  MetricDefinition,
  MetricLog,
  Quest,
  Settings,
  TimeEntry,
  TimetableBlock,
  TodoItem,
  XPTransaction,
} from '../types';
import { FIRST_DAY, addDaysToKey, dateKey, dayRule, todayKey } from './dates';
import { allMarks, contextOf, doneDays, isDue, isQuit, offDays } from './habits';
import { num, plural } from './format';
import { nameKey } from './insights';
import { challengeDays } from './challenges';

export interface ProgressInput {
  habits: Habit[];
  habitCompletions: HabitCompletion[];
  timeEntries: TimeEntry[];
  metricLogs: MetricLog[];
  metricDefinitions: MetricDefinition[];
  todoItems: TodoItem[];
  timetableBlocks: TimetableBlock[];
  xpTransactions: XPTransaction[];
  categories: Category[];
  settings?: Settings;
  dayNotes?: DayNote[];
  quests?: Quest[];
}

/* ------------------------------------------------------------------ */
/* Activity days and the daily streak                                 */
/* ------------------------------------------------------------------ */

/** The days in one table, kept until that table changes. */
function daysIn<T extends object>(dayOf: (row: T) => string | undefined) {
  const known = new WeakMap<T[], { rule: number; days: Set<string> }>();
  return (rows: T[]) => {
    let found = known.get(rows);
    if (found?.rule !== dayRule()) { found = { rule: dayRule(), days: new Set(rows.flatMap((row) => dayOf(row) || [])) }; known.set(rows, found); }
    return found.days;
  };
}
const habitDays = daysIn((c: HabitCompletion) => (c.skipped && !c.clean ? '' : c.date)), timeDays = daysIn((t: TimeEntry) => dateKey(t.startTime)), metricDays = daysIn((m: MetricLog) => m.date);

/** Days on which the person logged anything meaningful. */
export function activityDates(input: ProgressInput) {
  return new Set<string>([
    ...habitDays(input.habitCompletions),
    ...timeDays(input.timeEntries),
    ...metricDays(input.metricLogs),
    ...input.todoItems.flatMap((t) => (t.completedAt ? [dateKey(t.completedAt)] : [])),
    ...input.timetableBlocks.filter((b) => b.status === 'completed').map((b) => b.date),
    ...(input.dayNotes ?? []).filter((n) => n.text.trim()).map((n) => n.date),
    ...challengeDays(input.quests),
  ].filter(Boolean));
}

export const MAX_FREEZES = 2;
export const DAYS_PER_FREEZE = 7;

export interface StreakInfo {
  current: number;
  best: number;
  /** Streak freezes banked right now. One is earned per 7 active days, up to 2. */
  freezes: number;
  /** Days a freeze covered, so the calendar can show them. */
  frozenDays: string[];
  activeToday: boolean;
  /** A streak is running but nothing is logged yet today. */
  atRisk: boolean;
  /** Days active in the current week (respecting the week-start setting). */
  weekDays: { date: string; active: boolean; frozen: boolean; isToday: boolean; future: boolean }[];
}

export function computeStreak(active: Set<string>, weekStartsOn: 'sunday' | 'monday' = 'sunday', today = todayKey(), off = new Set<string>()): StreakInfo {
  const frozenDays: string[] = [];
  let current = 0;
  let best = 0;
  let freezes = 0;
  let sinceEarn = 0;

  const sorted = [...active].filter((d) => d >= FIRST_DAY && d <= today).sort();
  if (sorted.length) {
    let day = sorted[0];
    // Walk every day strictly before today. Today can only add to a streak, never break it.
    while (day < today) {
      if (active.has(day)) {
        current += 1;
        sinceEarn += 1;
        if (sinceEarn >= DAYS_PER_FREEZE) {
          freezes = Math.min(MAX_FREEZES, freezes + 1);
          sinceEarn = 0;
        }
      } else if (off.has(day)) {
        // A day off was planned, so it costs nothing and earns nothing.
      } else if (current > 0 && freezes > 0) {
        freezes -= 1;
        frozenDays.push(day);
      } else {
        current = 0;
        sinceEarn = 0;
      }
      best = Math.max(best, current);
      day = addDaysToKey(day, 1);
    }
  }

  const activeToday = active.has(today);
  if (activeToday) {
    current += 1;
    best = Math.max(best, current);
  }

  const frozenSet = new Set(frozenDays);
  const weekStart = startOfWeekKey(today, weekStartsOn);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const date = addDaysToKey(weekStart, i);
    return { date, active: active.has(date), frozen: frozenSet.has(date), isToday: date === today, future: date > today };
  });

  return { current, best, freezes, frozenDays, activeToday, atRisk: !activeToday && current > 0, weekDays };
}

/** The flame grows with the current streak. Purely visual: no XP, nothing to lose but the look. */
export const FLAMES = [
  { id: 'kindled', name: 'Kindled', min: 0 },
  { id: 'roaring', name: 'Roaring', min: 7 },
  { id: 'blue', name: 'Blue flame', min: 30 },
  { id: 'eternal', name: 'Eternal', min: 100 },
] as const;

export function flameFor(days: number) {
  let index = 0;
  FLAMES.forEach((flame, i) => { if (days >= flame.min) index = i; });
  return { ...FLAMES[index], index, next: FLAMES[index + 1] };
}

export function startOfWeekKey(day: string, weekStartsOn: 'sunday' | 'monday' = 'sunday') {
  const weekday = new Date(`${day}T12:00:00`).getDay(); // 0 = Sunday
  const offset = weekStartsOn === 'monday' ? (weekday + 6) % 7 : weekday;
  return addDaysToKey(day, -offset);
}

/* ------------------------------------------------------------------ */
/* Daily quests                                                       */
/* ------------------------------------------------------------------ */

type QuestFamily = 'habit' | 'time' | 'metric' | 'planner' | 'note';

interface QuestTemplate {
  key: string;
  family: QuestFamily;
  title: string;
  icon: string;
  xp: number;
  target: (input: ProgressInput, day: string) => number;
  progress: (input: ProgressInput, day: string) => number;
  /** It can be done today at all. */
  available: (input: ProgressInput, day: string) => boolean;
  /** This person does this kind of thing: they did in the last two weeks. Left out when that needs no asking. */
  fits?: (input: ProgressInput, day: string) => boolean;
  /** Anyone can do it, so it only fills a place when there are too few others. */
  filler?: boolean;
}

/** How long something counts as used. */
const USED_DAYS = 14;
const lately = (day: string, from: string | undefined) => Boolean(from) && from! > addDaysToKey(day, -USED_DAYS) && from! <= day;
const loggedLately = (input: ProgressInput, day: string, name: string) => { const id = metricNamed(input, name)?.id; return input.metricLogs.some((l) => l.metricId === id && lately(day, l.date)); };
const plansLately = (input: ProgressInput, day: string) =>
  input.todoItems.some((t) => lately(day, dateKey(t.createdAt)) || (t.completedAt !== undefined && lately(day, dateKey(t.completedAt)))) || input.timetableBlocks.some((b) => lately(day, b.date) || lately(day, dateKey(b.createdAt)));
/** Nothing was logged before this day, so nothing is known about the person yet and everything is worth a try. */
const brandNew = (input: ProgressInput, day: string) => ![...activityDates(input)].some((date) => date < day);

export interface DailyQuest {
  key: string;
  /** Stable id used to record a claim in xpTransactions.sourceId. */
  claimId: string;
  title: string;
  icon: string;
  xp: number;
  target: number;
  progress: number;
  done: boolean;
  claimed: boolean;
}

/** Habits asked for on the day. Quests should never ask for more than there is to do. */
const dueHabits = (input: ProgressInput, day: string) => {
  const ctx = contextOf(input, day), marks = allMarks(input.habits, input.habitCompletions);
  return input.habits.filter((h) => h.status === 'active' && !isQuit(h) && isDue(h, marks.get(h.id)!, day, ctx));
};
const habitsDoneOn = (input: ProgressInput, day: string) => [...allMarks(input.habits, input.habitCompletions).values()].filter((days) => days.get(day)?.done).length;
const minutesOn = (input: ProgressInput, day: string) =>
  input.timeEntries.filter((t) => dateKey(t.startTime) === day).reduce((sum, t) => sum + t.durationMinutes, 0);
const metricNamed = (input: ProgressInput, name: string) => input.metricDefinitions.find((m) => m.name === name && !m.archived);

const QUEST_POOL: QuestTemplate[] = [
  {
    key: 'habits3',
    family: 'habit',
    title: 'Complete {n} habits',
    icon: 'Flame',
    xp: 60,
    target: (input, day) => Math.min(3, dueHabits(input, day).length),
    progress: habitsDoneOn,
    available: (input, day) => dueHabits(input, day).length >= 2,
  },
  {
    key: 'habits5',
    family: 'habit',
    title: 'Complete {n} habits',
    icon: 'Flame',
    xp: 90,
    target: () => 5,
    progress: habitsDoneOn,
    available: (input, day) => dueHabits(input, day).length >= 6,
  },
  {
    key: 'focus25',
    family: 'time',
    title: 'Focus for {n} minutes',
    icon: 'Brain',
    xp: 50,
    target: () => 25,
    progress: minutesOn,
    available: () => true,
    fits: (input, day) => input.timeEntries.some((t) => (t.mode === 'focus' || t.mode === 'pomodoro') && lately(day, dateKey(t.startTime))),
  },
  {
    key: 'track60',
    family: 'time',
    title: 'Track {n} minutes of time',
    icon: 'Timer',
    xp: 70,
    target: () => 60,
    progress: minutesOn,
    available: () => true,
    fits: (input, day) => input.timeEntries.some((t) => lately(day, dateKey(t.startTime))),
  },
  {
    key: 'metrics3',
    family: 'metric',
    title: 'Log {n} metrics',
    icon: 'LineChart',
    xp: 45,
    target: () => 3,
    progress: (input, day) => input.metricLogs.filter((l) => l.date === day).length,
    available: (input) => input.metricDefinitions.some((m) => !m.archived),
    fits: (input, day) => input.metricLogs.some((l) => lately(day, l.date)),
  },
  {
    key: 'mood',
    family: 'metric',
    title: 'Check in on your mood',
    icon: 'Smile',
    xp: 30,
    target: () => 1,
    progress: (input, day) => {
      const mood = metricNamed(input, 'Mood');
      return mood ? input.metricLogs.filter((l) => l.metricId === mood.id && l.date === day).length : 0;
    },
    available: (input) => Boolean(metricNamed(input, 'Mood')),
    fits: (input, day) => loggedLately(input, day, 'Mood'),
  },
  {
    key: 'water4',
    family: 'metric',
    title: 'Drink {n} cups of water',
    icon: 'Droplets',
    xp: 35,
    target: () => 4,
    progress: (input, day) => {
      const water = metricNamed(input, 'Water intake');
      if (!water) return 0;
      return input.metricLogs
        .filter((l) => l.metricId === water.id && l.date === day)
        .reduce((sum, l) => sum + (Number(l.value) || 0), 0);
    },
    available: (input) => Boolean(metricNamed(input, 'Water intake')),
    fits: (input, day) => loggedLately(input, day, 'Water intake'),
  },
  {
    key: 'todos2',
    family: 'planner',
    title: 'Finish {n} to-dos',
    icon: 'ListChecks',
    xp: 60,
    target: () => 2,
    progress: (input, day) => input.todoItems.filter((t) => t.completedAt && dateKey(t.completedAt) === day).length,
    // One open to-do is not two.
    available: (input, day) => input.todoItems.filter((t) => (t.status !== 'completed' && t.status !== 'archived') || (t.completedAt && dateKey(t.completedAt) === day)).length >= 2,
    fits: plansLately,
  },
  {
    key: 'block1',
    family: 'planner',
    title: 'Complete a timetable block',
    icon: 'CalendarClock',
    xp: 40,
    target: () => 1,
    progress: (input, day) => input.timetableBlocks.filter((b) => b.date === day && b.status === 'completed').length,
    available: (input, day) => input.timetableBlocks.some((b) => b.date === day && b.status !== 'skipped'),
  },
  {
    key: 'plan',
    family: 'planner',
    title: 'Plan tomorrow',
    icon: 'CalendarCheck',
    xp: 35,
    target: () => 1,
    progress: (input, day) => {
      const tomorrow = addDaysToKey(day, 1);
      const madeToday = (iso: string) => dateKey(iso) === day;
      return (
        input.todoItems.filter((t) => (t.dueDate === tomorrow || t.scheduledDate === tomorrow) && madeToday(t.createdAt)).length +
        input.timetableBlocks.filter((b) => b.date === tomorrow && madeToday(b.createdAt)).length
      );
    },
    available: () => true,
    fits: plansLately,
  },
  {
    key: 'habit1',
    family: 'habit',
    title: 'Complete a habit',
    icon: 'Flame',
    xp: 30,
    target: () => 1,
    progress: habitsDoneOn,
    available: (input, day) => dueHabits(input, day).length === 1,
  },
  {
    key: 'note',
    family: 'note',
    title: 'Write a line about your day',
    icon: 'PenLine',
    xp: 30,
    target: () => 1,
    progress: (input, day) => (input.dayNotes ?? []).filter((n) => n.date === day && n.text.trim()).length,
    available: () => true,
    filler: true,
  },
  {
    key: 'metric1',
    family: 'metric',
    title: 'Log one thing about today',
    icon: 'LineChart',
    xp: 25,
    target: () => 1,
    progress: (input, day) => input.metricLogs.filter((l) => l.date === day).length,
    available: (input) => input.metricDefinitions.some((m) => !m.archived),
    filler: true,
  },
];

export const PERFECT_DAY_XP = 100;
export const WEEKLY_QUEST_XP = 200;
export const WEEKLY_QUEST_DAYS = 5;

/** Small deterministic PRNG so the same date always gets the same quests. */
function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

export function isClaimed(xpTransactions: XPTransaction[], claimId: string) {
  return xpTransactions.some((x) => x.sourceType === 'quest' && x.sourceId === claimId);
}

/**
 * Three quests for the day, of kinds this person does: nobody who never tracks time is sent to
 * focus. `kept` are the ones it started with: they stay, even once finishing the last to-do means
 * there is nothing left to finish, unless they can no longer be done at all.
 */
export function dailyQuests(input: ProgressInput, day = todayKey(), kept: string[] = []): DailyQuest[] {
  const rng = seeded(`lifexp:${day}`), anything = brandNew(input, day);
  // Every quest draws its number first, so one coming or going does not move the others.
  const possible = QUEST_POOL.map((q) => ({ q, r: rng() })).sort((a, b) => a.r - b.r).map(({ q }) => q)
    .filter((q) => q.available(input, day) || (kept.includes(q.key) && q.progress(input, day) >= q.target(input, day)));
  const claimed = QUEST_POOL.filter((q) => isClaimed(input.xpTransactions, `${day}:${q.key}`));
  const pool = possible.filter((q) => !q.filler && (anything || !q.fits || q.fits(input, day)));

  const picked = [...new Set([...claimed, ...kept.flatMap((key) => possible.find((q) => q.key === key) ?? [])])].slice(0, 3);
  const families = new Set<QuestFamily>(picked.map((q) => q.family));
  const add = (list: QuestTemplate[], anyFamily: boolean) => {
    for (const q of list) if (picked.length < 3 && !picked.includes(q) && (anyFamily || !families.has(q.family))) { picked.push(q); families.add(q.family); }
  };
  // Three different kinds of work where there are three, then what anyone can do, and only then something new.
  add(pool, false);
  add(possible.filter((q) => q.filler), false);
  add(pool, true);
  add(possible.filter((q) => q.key === 'plan'), true);
  add(possible, true);

  return picked.map((q) => {
    const target = Math.max(1, q.target(input, day));
    const progress = Math.min(target, Math.floor(q.progress(input, day)));
    const claimId = `${day}:${q.key}`;
    return {
      key: q.key,
      claimId,
      title: q.title.replace('{n}', String(target)),
      icon: q.icon,
      xp: q.xp,
      target,
      progress,
      done: progress >= target,
      claimed: isClaimed(input.xpTransactions, claimId),
    };
  });
}

export function perfectDay(input: ProgressInput, quests: DailyQuest[], day = todayKey()) {
  const claimId = `${day}:perfect`;
  return { claimId, xp: PERFECT_DAY_XP, ready: quests.length > 0 && quests.every((q) => q.done), claimed: isClaimed(input.xpTransactions, claimId) };
}

export function weeklyQuest(input: ProgressInput, active: Set<string>, weekStartsOn: 'sunday' | 'monday' = 'sunday', today = todayKey()) {
  const start = startOfWeekKey(today, weekStartsOn);
  const days = Array.from({ length: 7 }, (_, i) => addDaysToKey(start, i));
  const progress = Math.min(WEEKLY_QUEST_DAYS, days.filter((d) => active.has(d)).length);
  const claimId = `${start}:week${WEEKLY_QUEST_DAYS}`;
  return {
    claimId,
    title: `Show up on ${WEEKLY_QUEST_DAYS} days this week`,
    xp: WEEKLY_QUEST_XP,
    target: WEEKLY_QUEST_DAYS,
    progress,
    done: progress >= WEEKLY_QUEST_DAYS,
    claimed: isClaimed(input.xpTransactions, claimId),
  };
}

/* ------------------------------------------------------------------ */
/* Awards: the stored achievements, unlocked from the logs             */
/* ------------------------------------------------------------------ */

interface ConditionContext {
  input: ProgressInput;
  streak: StreakInfo;
  active: Set<string>;
}

type Evaluator = (ctx: ConditionContext) => { value: number; target: number };

const completions = (input: ProgressInput) => doneDays(input.habits, input.habitCompletions);
const totalMinutes = (input: ProgressInput) => input.timeEntries.reduce((sum, t) => sum + t.durationMinutes, 0);
const categoryIds = (input: ProgressInput, name: string) => new Set(input.categories.filter((c) => c.name === name).map((c) => c.id));
const logsOf = (input: ProgressInput, metricName: string) => {
  const ids = new Set(input.metricDefinitions.filter((m) => nameKey(m.name) === nameKey(metricName)).map((m) => m.id));
  return input.metricLogs.filter((l) => ids.has(l.metricId)).length;
};
/** New people have no category for these, so a session that says what it is counts too. */
const SAID: Record<string, RegExp> = { Research: /\bresearch/i, Coding: /\b(coding|programming)\b/i };
const timeIn = (input: ProgressInput, category: string) => {
  const ids = categoryIds(input, category), called = SAID[category];
  return input.timeEntries.filter((t) => ids.has(t.categoryId) || called?.test(t.title)).length;
};
const isSunday = (iso: string) => new Date(iso).getDay() === 0;

const CONDITIONS: Record<string, Evaluator> = {
  habit_completed_1: ({ input }) => ({ value: completions(input).length, target: 1 }),
  habit_completed_100: ({ input }) => ({ value: completions(input).length, target: 100 }),
  time_entry_1: ({ input }) => ({ value: input.timeEntries.length, target: 1 }),
  time_600: ({ input }) => ({ value: Math.floor(totalMinutes(input) / 60), target: 10 }),
  time_6000: ({ input }) => ({ value: Math.floor(totalMinutes(input) / 60), target: 100 }),
  metric_log_1: ({ input }) => ({ value: input.metricLogs.length, target: 1 }),
  poop_log_1: ({ input }) => ({ value: logsOf(input, 'Poop frequency'), target: 1 }),
  streak_7: ({ streak }) => ({ value: streak.best, target: 7 }),
  streak_30: ({ streak }) => ({ value: streak.best, target: 30 }),
  fitness_10: ({ input }) => {
    const ids = categoryIds(input, 'Fitness');
    const habitIds = new Set(input.habits.filter((h) => ids.has(h.categoryId)).map((h) => h.id));
    return { value: completions(input).filter((c) => habitIds.has(c.habitId)).length + timeIn(input, 'Fitness'), target: 10 };
  },
  research_10: ({ input }) => ({ value: timeIn(input, 'Research'), target: 10 }),
  coding_5: ({ input }) => ({ value: timeIn(input, 'Coding'), target: 5 }),
  sleep_7: ({ input }) => ({ value: logsOf(input, 'Sleep hours'), target: 7 }),
  water_7: ({ input }) => ({ value: logsOf(input, 'Water intake'), target: 7 }),
  weight_5: ({ input }) => ({ value: logsOf(input, 'Weight'), target: 5 }),
  body_5: ({ input }) => {
    const ids = categoryIds(input, 'Body Metrics');
    const metricIds = new Set(input.metricDefinitions.filter((m) => ids.has(m.categoryId)).map((m) => m.id));
    return { value: input.metricLogs.filter((l) => metricIds.has(l.metricId)).length, target: 5 };
  },
  no_zero_day: ({ active }) => ({ value: active.size, target: 1 }),
  sunday_plan: ({ input }) => ({
    value: input.todoItems.filter((t) => isSunday(t.createdAt)).length + input.timetableBlocks.filter((b) => isSunday(b.createdAt)).length,
    target: 1,
  }),
  backup_1: ({ input }) => ({ value: input.settings?.lastBackupAt ? 1 : 0, target: 1 }),
  export_1: ({ input }) => ({ value: input.settings?.lastBackupAt ? 1 : 0, target: 1 }),
  comeback: ({ active }) => {
    const days = [...active].sort();
    const returned = days.some((d, i) => i > 0 && !active.has(addDaysToKey(d, -1)));
    return { value: returned ? 1 : 0, target: 1 };
  },
};

export function awardProgress(achievement: Achievement, ctx: ConditionContext) {
  const evaluate = CONDITIONS[achievement.condition];
  if (!evaluate) return undefined;
  const { value, target } = evaluate(ctx);
  return { value: Math.min(value, target), target, met: value >= target };
}

export function buildContext(input: ProgressInput, today = todayKey()): ConditionContext {
  const active = activityDates(input);
  return { input, active, streak: computeStreak(active, input.settings?.weekStartsOn, today, offDays(input.dayNotes)) };
}

/**
 * When the records first met each award, by its condition: the moment of the last record on that day.
 * Goes through the days from the first record on, so it suits a sample, not every render.
 */
export function earnedOn(achievements: Achievement[], input: ProgressInput, today = todayKey()) {
  const found = new Map<string, string>(), days = [...activityDates(input)].filter((day) => day >= FIRST_DAY && day <= today).sort();
  for (const day of days) {
    const until: ProgressInput = {
      ...input, habitCompletions: input.habitCompletions.filter((row) => row.date <= day), metricLogs: input.metricLogs.filter((row) => row.date <= day),
      timeEntries: input.timeEntries.filter((row) => dateKey(row.startTime) <= day), dayNotes: input.dayNotes?.filter((row) => row.date <= day),
      todoItems: input.todoItems.filter((row) => dateKey(row.createdAt) <= day), timetableBlocks: input.timetableBlocks.filter((row) => dateKey(row.createdAt) <= day),
    };
    const ctx = buildContext(until, day);
    const moments = [...until.habitCompletions.filter((row) => row.date === day).map((row) => row.createdAt), ...until.metricLogs.filter((row) => row.date === day).map((row) => row.timestamp), ...until.timeEntries.map((row) => row.endTime).filter((at) => dateKey(at) === day)];
    const at = moments.sort().pop() ?? `${day}T12:00:00.000Z`;
    achievements.forEach((row) => { if (!found.has(row.condition) && awardProgress(row, ctx)?.met) found.set(row.condition, at); });
    if (found.size === achievements.length) break;
  }
  return found;
}

/** Stored achievements whose condition the logs now meet but which are still locked. */
export function newlyEarned(achievements: Achievement[], ctx: ConditionContext) {
  return achievements.filter((a) => !a.unlockedAt && awardProgress(a, ctx)?.met);
}

/* ------------------------------------------------------------------ */
/* Mastery tracks: tiered, derived, no extra XP                       */
/* ------------------------------------------------------------------ */

export const TIERS = ['Bronze', 'Silver', 'Gold', 'Platinum'] as const;
export type TierName = (typeof TIERS)[number];

export interface MasteryTrack {
  id: string;
  name: string;
  icon: string;
  unit: string;
  value: number;
  thresholds: number[];
  /** Index into TIERS of the highest tier reached, or -1. */
  tier: number;
  next?: number;
}

export function masteryTracks(ctx: ConditionContext): MasteryTrack[] {
  const { input, streak } = ctx;
  const plannerDone =
    input.todoItems.filter((t) => t.status === 'completed').length +
    input.timetableBlocks.filter((b) => b.status === 'completed').length;
  const focusSessions = input.timeEntries.filter((t) => t.mode === 'focus' || t.mode === 'pomodoro').length;
  const rows: Omit<MasteryTrack, 'tier' | 'next'>[] = [
    { id: 'habits', name: 'Habit hero', icon: 'Flame', unit: 'habits done', value: completions(input).length, thresholds: [10, 50, 200, 500] },
    { id: 'time', name: 'Time keeper', icon: 'Timer', unit: 'hours tracked', value: Math.floor(totalMinutes(input) / 60), thresholds: [5, 25, 100, 300] },
    { id: 'metrics', name: 'Data scientist', icon: 'LineChart', unit: 'metric logs', value: input.metricLogs.length, thresholds: [10, 50, 200, 500] },
    { id: 'planner', name: 'Planner', icon: 'ListChecks', unit: 'plans finished', value: plannerDone, thresholds: [5, 25, 100, 250] },
    { id: 'focus', name: 'Deep focus', icon: 'Brain', unit: 'focus sessions', value: focusSessions, thresholds: [1, 10, 50, 150] },
    { id: 'streak', name: 'Consistency', icon: 'CalendarCheck', unit: 'day best streak', value: streak.best, thresholds: [3, 7, 30, 100] },
    { id: 'challenges', name: 'Challenger', icon: 'Flag', unit: 'challenges finished', value: (input.quests ?? []).filter((row) => row.type === 'challenge' && row.status === 'completed').length, thresholds: [1, 5, 15, 40] },
  ];
  return rows.map((row) => {
    let tier = -1;
    row.thresholds.forEach((t, i) => {
      if (row.value >= t) tier = i;
    });
    return { ...row, tier, next: row.thresholds[tier + 1] };
  });
}

/** Ids like "habits:1" for every tier reached, used to spot new ones. */
export interface NextUp {
  name: string;
  icon: string;
  value: number;
  target: number;
  pct: number;
  detail: string;
}

/** The single reward the person is closest to: an award still locked, or the next mastery tier. */
export function nextUp(achievements: Achievement[], tracks: MasteryTrack[], ctx: ConditionContext): NextUp | null {
  const options: NextUp[] = [];
  achievements.filter((a) => !a.unlockedAt).forEach((a) => {
    const p = awardProgress(a, ctx);
    if (p && !p.met && p.value > 0) options.push({ name: a.name, icon: a.icon, value: p.value, target: p.target, pct: (p.value / p.target) * 100, detail: a.description });
  });
  tracks.forEach((t) => {
    if (!t.next || t.value <= 0) return;
    options.push({ name: `${TIERS[t.tier + 1]} ${t.name}`, icon: t.icon, value: t.value, target: t.next, pct: (t.value / t.next) * 100, detail: t.id === 'streak' ? `Best streak: ${plural(t.next - t.value, 'more day')}` : `${num(t.next - t.value)} more ${t.unit}` });
  });
  return options.sort((a, b) => b.pct - a.pct)[0] ?? null;
}

export function reachedTierIds(tracks: MasteryTrack[]) {
  return tracks.flatMap((t) => Array.from({ length: t.tier + 1 }, (_, i) => `${t.id}:${i}`));
}
