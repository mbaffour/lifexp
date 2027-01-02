import Dexie, { type Table } from 'dexie';
import {
  makeAchievements,
  makeCategories,
  makeMetricDefinitions,
  makeProfile,
  makeQuests,
  makeRoutines,
  makeSettings,
  makeStats,
  makeTimetableBlocks,
  makeTodoItems,
} from '../data/seed';
import { makeDemo } from '../data/demo';
import type {
  Achievement,
  BackupPayload,
  Category,
  Habit,
  HabitCompletion,
  MetricDefinition,
  MetricLog,
  Quest,
  ReportRecord,
  Reward,
  Routine,
  RoutineLog,
  Settings,
  TimetableBlock,
  DayNote,
  TimeEntry,
  TodoItem,
  UserProfile,
  UserStats,
  XPTransaction,
} from '../types';
import { getLevelInfo } from '../utils/gamification';
import { dateKey, momentOn } from '../utils/dates';
import { nameKey } from '../utils/insights';
import { earnedOn } from '../utils/progression';
import { settingsFor, type RegionSettings } from '../utils/region';
import { tellLocal } from '../utils/timer';
import { asWhole, forgetSteps, listen, quiet } from '../utils/undo';
import type { Carried } from '../sync/track';

export const APP_VERSION = '1.31.0';
export const SCHEMA_VERSION = 3;

/** How the ideas were set up before version 8: how many, of what, and when. */
const OLD_GOALS: Record<string, string> = Object.fromEntries(([
  ['Drink water', 8, 'cups'], ['Exercise', 1, 'times', { type: 'timesPerWeek', timesPerWeek: 3 }], ['Read', 5, 'pages'], ['Go for a walk', 1, 'times'], ['Brush teeth', 2, 'times'], ['Meditate', 5, 'minutes'],
  ['Call family', 1, 'times', { type: 'timesPerWeek', timesPerWeek: 1 }], ['Tidy up', 1, 'times', { type: 'specificDays', days: [6] }], ['Water the plants', 1, 'times', { type: 'customInterval', intervalDays: 4 }],
] as [string, number, string, object?][]).map(([name, count, unit, frequency]) => [name, JSON.stringify([count, unit, frequency ?? { type: 'daily' }])]));

export class LifeXPDatabase extends Dexie {
  userProfile!: Table<UserProfile, string>;
  userStats!: Table<UserStats, string>;
  categories!: Table<Category, string>;
  habits!: Table<Habit, string>;
  habitCompletions!: Table<HabitCompletion, string>;
  timeEntries!: Table<TimeEntry, string>;
  metricDefinitions!: Table<MetricDefinition, string>;
  metricLogs!: Table<MetricLog, string>;
  routines!: Table<Routine, string>;
  routineLogs!: Table<RoutineLog, string>;
  achievements!: Table<Achievement, string>;
  xpTransactions!: Table<XPTransaction, string>;
  quests!: Table<Quest, string>;
  todoItems!: Table<TodoItem, string>;
  timetableBlocks!: Table<TimetableBlock, string>;
  settings!: Table<Settings, string>;
  reports!: Table<ReportRecord, string>;
  dayNotes!: Table<DayNote, string>;
  rewards!: Table<Reward, string>;
  /** Who this device is to the others, and copies of the last files passed between them. */
  carried!: Table<Carried, string>;

  constructor() {
    super('LifeXP');
    this.version(1).stores({
      userProfile: 'id',
      userStats: 'id',
      categories: 'id, name',
      habits: 'id, categoryId, status, createdAt',
      habitCompletions: 'id, habitId, date, createdAt',
      timeEntries: 'id, categoryId, startTime, endTime, createdAt',
      metricDefinitions: 'id, categoryId, name, archived',
      metricLogs: 'id, metricId, date, timestamp',
      routines: 'id, categoryId',
      routineLogs: 'id, routineId, date',
      achievements: 'id, condition, unlockedAt',
      xpTransactions: 'id, sourceType, sourceId, createdAt',
      quests: 'id, type, date, status',
      settings: 'id',
      reports: 'id, createdAt',
    });
    this.version(2).stores({
      userProfile: 'id',
      userStats: 'id',
      categories: 'id, name',
      habits: 'id, categoryId, status, createdAt',
      habitCompletions: 'id, habitId, date, createdAt',
      timeEntries: 'id, categoryId, startTime, endTime, createdAt',
      metricDefinitions: 'id, categoryId, name, archived',
      metricLogs: 'id, metricId, date, timestamp',
      routines: 'id, categoryId',
      routineLogs: 'id, routineId, date',
      achievements: 'id, condition, unlockedAt',
      xpTransactions: 'id, sourceType, sourceId, createdAt',
      quests: 'id, type, date, status',
      todoItems: 'id, categoryId, dueDate, scheduledDate, status, priority, createdAt',
      timetableBlocks: 'id, categoryId, date, startTime, status, createdAt',
      settings: 'id',
      reports: 'id, createdAt',
    });
    // Only what is new needs naming. Every other table stays as it is.
    this.version(3).stores({ dayNotes: 'date' });
    this.version(4).stores({ rewards: 'id' });
    this.version(5).stores({ syncState: 'id', outbox: 'key' });
    this.version(6).stores({ carried: 'id' });
    // Sync through a server is gone. Devices pass a file instead (sync/carry.ts).
    this.version(7).stores({ syncState: null, outbox: null });
    // The ideas at the start came with a goal nobody had asked for, such as 8 cups a day. Where that
    // goal was never changed the habit is only counted now. What was logged stays as it is.
    this.version(8).upgrade(async (tx) => {
      if ((await tx.table('settings').get('settings'))?.demo) return;
      await tx.table<Habit>('habits').toCollection().modify((habit) => {
        if (habit.kind === 'quit' || habit.tally !== undefined || OLD_GOALS[habit.name] !== JSON.stringify([habit.targetCount, habit.unit, habit.frequency])) return;
        // The same moment on every device, so that two of them agree.
        Object.assign(habit, { tally: true, targetCount: 1, frequency: { type: 'daily' }, updatedAt: new Date(Date.parse(habit.updatedAt) + 1).toISOString() });
      });
    });
  }
}

export const db = new LifeXPDatabase();
listen(db);

const now = () => new Date().toISOString();
export const uuid = (prefix = '') => `${prefix}${crypto.randomUUID()}`;

export async function ensureBootstrap() {
  const settings = await db.settings.get('settings');
  if (settings) {
    if (!settings.dashboardWidgets.includes('planner')) {
      await db.settings.update('settings', { dashboardWidgets: [...settings.dashboardWidgets, 'planner'] });
    }
    return;
  }
  await db.transaction('rw', db.settings, db.userProfile, db.userStats, db.achievements, async () => {
    // Someone quick may have finished setting up in the meantime.
    if (await db.settings.get('settings')) return;
    await db.settings.put(makeSettings(false));
    await db.userProfile.put(makeProfile());
    await db.userStats.put(makeStats());
    await db.achievements.bulkPut(makeAchievements());
  });
}

/** What someone chose in the setup. Metrics they left out are kept hidden, ready to show later. */
export interface StartPicks { habits: Habit[]; metrics: string[]; settings?: RegionSettings }

/**
 * What this browser remembers outside the database: levels and awards already celebrated, a running
 * timer, the last welcome back. It belongs to the old records, so it goes when they do.
 */
export function forgetLocalState() {
  try {
    Object.keys(localStorage).filter((key) => key.startsWith('lifexp.')).forEach((key) => localStorage.removeItem(key));
  } catch {
    /* storage blocked: there is nothing to forget */
  }
  tellLocal();
}

export async function initializeLifeXP(mode: 'fresh' | 'demo', categories = makeCategories(), picks?: StartPicks, name = '') {
  // Units, clock, week and currency as they are where this person lives. Only here, at the very start.
  const region = picks?.settings ?? settingsFor();
  const inOwnUnit = (unit: string) => (unit === 'lbs' ? region.weightUnit : unit === 'dollars' && region.currency !== 'USD' ? region.currency ?? unit : unit);
  const metrics = makeMetricDefinitions(categories).map((metric) => ({ ...metric, unit: inOwnUnit(metric.unit), archived: mode === 'fresh' && Boolean(picks) && !picks?.metrics.includes(metric.name) }));
  const routines = makeRoutines(categories);
  const quests = makeQuests();
  const demo = mode === 'demo' ? makeDemo(categories, metrics) : undefined;
  const habits = demo?.habits ?? picks?.habits ?? [];
  const todoItems = demo ? makeTodoItems(categories) : [];
  const timetableBlocks = demo ? makeTimetableBlocks(categories, todoItems) : [];
  const settings = { ...makeSettings(true), ...region, demo: Boolean(demo) };

  // The sample arrives with its awards already won, each on the day its own records earned it.
  const earned = demo ? earnedOn(makeAchievements(), { habits, habitCompletions: demo.completions, timeEntries: demo.time, metricLogs: demo.logs, metricDefinitions: metrics, todoItems, timetableBlocks, xpTransactions: [], categories, dayNotes: demo.notes }) : undefined;
  const achievements = makeAchievements().map((row) => ({ ...row, unlockedAt: earned?.get(row.condition) }));

  // A new start has nothing behind it to go back to.
  await quiet(() => db.transaction(
    'rw',
    [
      db.categories,
      db.habits,
      db.metricDefinitions,
      db.routines,
      db.quests,
      db.settings,
      db.habitCompletions,
      db.metricLogs,
      db.timeEntries,
      db.xpTransactions,
      db.reports,
      db.userProfile,
      db.userStats,
      db.achievements,
      db.todoItems,
      db.timetableBlocks,
      db.dayNotes,
      db.rewards,
    ],
    async () => {
      // Starting over is only for someone new or leaving the sample. Never for someone with records.
      const current = await db.settings.get('settings');
      if (current?.setupComplete && !current.demo) throw new Error('There are records here already.');
      forgetLocalState();
      await Promise.all([
        db.categories.clear(),
        db.habits.clear(),
        db.metricDefinitions.clear(),
        db.routines.clear(),
        db.quests.clear(),
        db.habitCompletions.clear(),
        db.metricLogs.clear(),
        db.timeEntries.clear(),
        db.xpTransactions.clear(),
        db.reports.clear(),
        db.achievements.clear(),
        db.todoItems.clear(),
        db.timetableBlocks.clear(),
        db.dayNotes.clear(),
        db.rewards.clear(),
      ]);

      await db.categories.bulkPut(categories);
      await db.habits.bulkPut(habits);
      await db.metricDefinitions.bulkPut(metrics);
      await db.routines.bulkPut(routines);
      await db.quests.bulkPut(quests);
      await db.todoItems.bulkPut(todoItems);
      await db.timetableBlocks.bulkPut(timetableBlocks);
      await db.userProfile.put(name ? { ...makeProfile(), displayName: name } : makeProfile());
      await db.userStats.put(makeStats());
      await db.achievements.bulkPut(achievements);
      await db.settings.put(settings);

      if (demo) {
        await db.habitCompletions.bulkPut(demo.completions);
        await db.metricLogs.bulkPut(demo.logs);
        await db.timeEntries.bulkPut(demo.time);
        await db.dayNotes.bulkPut(demo.notes);
        await db.rewards.bulkPut(demo.rewards);
        await db.quests.bulkPut(demo.quests);
        // The XP each made-up day would have earned, so its charts and level make sense.
        const days = new Map<string, number>();
        const earn = (at: string, amount: number) => days.set(dateKey(at), (days.get(dateKey(at)) ?? 0) + amount);
        demo.completions.forEach((row) => earn(row.createdAt, row.xpEarned / 2));
        demo.time.forEach((row) => earn(row.startTime, Math.round(row.durationMinutes / 5)));
        const rows = [...days].map(([day, amount]) => ({ id: uuid('xp_'), sourceType: 'demo_seed', sourceId: 'demo', amount: Math.round(amount), reason: 'Sample day', createdAt: momentOn(day).toISOString() }));
        await db.xpTransactions.bulkPut(rows);
        const totalXP = rows.reduce((sum, row) => sum + row.amount, 0), level = getLevelInfo(totalXP);
        await db.userStats.put({ ...makeStats(), totalXP, currentLevel: level.level, currentRank: level.currentRank, achievementsUnlocked: earned!.size, coins: Math.floor(totalXP / 10) - demo.rewards.reduce((sum, row) => sum + row.taken.reduce((spent, item) => spent + item.cost, 0), 0) });
      }
    },
  ));
  await forgetSteps();
}

export async function addXP(amount: number, sourceType: string, sourceId: string, reason: string) {
  const settings = await db.settings.get('settings');
  // With XP off the action is still written down, worth nothing, so Undo takes back the right thing.
  if (settings && !settings.xpEnabled) amount = 0;
  await db.transaction('rw', db.userStats, db.xpTransactions, async () => {
    const stats = (await db.userStats.get('stats')) ?? makeStats();
    const totalXP = Math.max(0, stats.totalXP + amount);
    const levelInfo = getLevelInfo(totalXP);
    await db.xpTransactions.add({
      id: uuid('xp_'),
      sourceType,
      sourceId,
      amount,
      reason,
      createdAt: now(),
    });
    await db.userStats.put({
      ...stats,
      totalXP,
      currentLevel: levelInfo.level,
      currentRank: levelInfo.currentRank,
      coins: stats.coins + Math.max(0, Math.floor(amount / 10)),
      updatedAt: now(),
    });
  });
}

/**
 * Record a quest reward once. The claim itself is the XP transaction, keyed by
 * `claimId` (e.g. "2026-12-22:habits3"), so a claim can never be paid twice and
 * undoing it simply makes the quest claimable again.
 */
export async function claimQuest(claimId: string, xp: number, title: string) {
  const settings = await db.settings.get('settings');
  if (settings && !settings.xpEnabled) return { claimed: false, message: 'XP is turned off in Settings.' };
  // Looking and paying in one step, so two quick taps cannot both be paid.
  return db.transaction('rw', [db.xpTransactions, db.userStats, db.settings], async () => {
    const existing = await db.xpTransactions.where('sourceId').equals(claimId).filter((row) => row.sourceType === 'quest').first();
    if (existing) return { claimed: false, message: 'Already claimed.' };
    await addXP(xp, 'quest', claimId, `Quest: ${title}`);
    return { claimed: true, message: `${title}. +${xp} XP` };
  });
}

let syncing: Promise<string[]> | null = null;

/**
 * Unlock stored achievements whose conditions are met. Guarded so overlapping
 * renders cannot pay the same award twice. Returns the names unlocked.
 */
export function unlockAchievements(ids: string[]) {
  if (syncing || !ids.length) return syncing ?? Promise.resolve([]);
  // One transaction, so several awards earned at once land as one change and one celebration.
  syncing = db.transaction('rw', [db.achievements, db.userStats, db.xpTransactions, db.settings], async () => {
    const names: string[] = [];
    for (const id of ids) {
      const achievement = await db.achievements.get(id);
      if (!achievement || achievement.unlockedAt) continue;
      await db.achievements.update(id, { unlockedAt: now() });
      if (achievement.xpReward > 0) await addXP(achievement.xpReward, 'achievement', id, `Award: ${achievement.name}`);
      names.push(achievement.name);
    }
    if (names.length) {
      const unlocked = await db.achievements.filter((row) => Boolean(row.unlockedAt)).count();
      await updateStats({ achievementsUnlocked: unlocked });
    }
    return names;
  }).finally(() => {
    syncing = null;
  });
  return syncing;
}

/** The record saved together with this XP, found by when both were written. */
function writtenWith<T extends { createdAt: string }>(xp: XPTransaction, rows: T[]) {
  const gap = (row: T) => Math.abs(Date.parse(row.createdAt) - Date.parse(xp.createdAt));
  return rows.filter((row) => gap(row) < 5000).sort((a, b) => gap(a) - gap(b))[0];
}

/** Take back the last action, or with `at` only the one written just before that moment. */
export async function undoLastAction(at?: number) {
  // Award XP follows from the action that earned it, so Undo reaches past it to that action.
  const xp = (await db.xpTransactions.orderBy('createdAt').reverse().filter((row) => row.sourceType !== 'achievement' && (!at || (Date.parse(row.createdAt) <= at && Date.parse(row.createdAt) > at - 3000))).first()) ?? null;
  if (!xp || xp.sourceType === 'demo_seed') return { undone: false, message: 'No reversible action found yet.' };
  let timeMinutesToRemove = 0, gone = false;

  await db.transaction(
    'rw',
    [
      db.userStats,
      db.xpTransactions,
      db.habitCompletions,
      db.metricLogs,
      db.timeEntries,
      db.todoItems,
      db.timetableBlocks,
    ],
    async () => {
      // Two quick taps find the same action. Only the first may take it back.
      if (!(await db.xpTransactions.get(xp.id))) { gone = true; return; }
      if (xp.sourceType === 'habit') {
        const completion = await db.habitCompletions
          .where('habitId')
          .equals(xp.sourceId)
          .filter((row) => !row.skipped)
          .toArray()
          .then((rows) => writtenWith(xp, rows));
        if (completion) await db.habitCompletions.delete(completion.id);
      }

      if (xp.sourceType === 'skip' || xp.sourceType === 'slip') {
        const rows = await db.habitCompletions.where('habitId').equals(xp.sourceId).filter((row) => Boolean(xp.sourceType === 'slip' ? row.slip : row.skipped && !row.slip)).toArray();
        const row = writtenWith(xp, rows);
        if (row) await db.habitCompletions.delete(row.id);
      }

      if (xp.sourceType === 'metric') {
        const log = await db.metricLogs
          .where('metricId')
          .equals(xp.sourceId)
          .toArray()
          .then((rows) => writtenWith(xp, rows));
        if (log) await db.metricLogs.delete(log.id);
      }

      if (xp.sourceType === 'time' || xp.sourceType === 'focus') {
        const entry = await db.timeEntries.get(xp.sourceId);
        if (entry) {
          timeMinutesToRemove = entry.durationMinutes;
          await db.timeEntries.delete(entry.id);
        }
      }

      if (xp.sourceType === 'todo') {
        const todo = await db.todoItems.get(xp.sourceId);
        if (todo) {
          await db.todoItems.update(todo.id, {
            status: todo.completedChecklist.length ? 'inProgress' : 'open',
            completedAt: undefined,
            updatedAt: now(),
          });
          await db.todoItems.filter((next) => next.follows === todo.id && next.status === 'open').delete();
        }
      }

      if (xp.sourceType === 'timetable') {
        await db.timetableBlocks.update(xp.sourceId, {
          status: 'planned',
          completedAt: undefined,
          actualMinutes: undefined,
          updatedAt: now(),
        });
      }

      await db.xpTransactions.delete(xp.id);

      const stats = (await db.userStats.get('stats')) ?? makeStats();
      const totalXP = Math.max(0, stats.totalXP - xp.amount);
      const levelInfo = getLevelInfo(totalXP);
      await db.userStats.put({
        ...stats,
        totalXP,
        currentLevel: levelInfo.level,
        currentRank: levelInfo.currentRank,
        coins: Math.max(0, stats.coins - Math.max(0, Math.floor(xp.amount / 10))),
        habitsCompleted: xp.sourceType === 'habit' ? Math.max(0, stats.habitsCompleted - 1) : stats.habitsCompleted,
        metricsLogged: xp.sourceType === 'metric' ? Math.max(0, stats.metricsLogged - 1) : stats.metricsLogged,
        timeMinutesTracked: xp.sourceType === 'time' || xp.sourceType === 'focus' ? Math.max(0, stats.timeMinutesTracked - timeMinutesToRemove) : stats.timeMinutesTracked,
        updatedAt: now(),
      });
    },
  );

  return gone ? { undone: false, message: 'Already undone.' } : { undone: true, message: `Undid: ${xp.reason}` };
}

export async function updateStats(partial: Partial<UserStats>) {
  // In one step, or XP earned between the reading and the writing would be lost.
  await db.transaction('rw', db.userStats, async () => {
    const stats = (await db.userStats.get('stats')) ?? makeStats();
    const levelInfo = getLevelInfo(partial.totalXP ?? stats.totalXP);
    await db.userStats.put({ ...stats, ...partial, currentLevel: levelInfo.level, currentRank: levelInfo.currentRank, updatedAt: now() });
  });
}

export async function exportAllData(): Promise<BackupPayload> {
  const [
    habits,
    habitCompletions,
    timeEntries,
    categories,
    metricDefinitions,
    metricLogs,
    routines,
    routineLogs,
    achievements,
    xpTransactions,
    quests,
    settings,
    userProfile,
    userStats,
    reports,
    todoItems,
    timetableBlocks,
    dayNotes,
    rewards,
  ] = await Promise.all([
    db.habits.toArray(),
    db.habitCompletions.toArray(),
    db.timeEntries.toArray(),
    db.categories.toArray(),
    db.metricDefinitions.toArray(),
    db.metricLogs.toArray(),
    db.routines.toArray(),
    db.routineLogs.toArray(),
    db.achievements.toArray(),
    db.xpTransactions.toArray(),
    db.quests.toArray(),
    db.settings.toArray(),
    db.userProfile.toArray(),
    db.userStats.toArray(),
    db.reports.toArray(),
    db.todoItems.toArray(),
    db.timetableBlocks.toArray(),
    db.dayNotes.toArray(),
    db.rewards.toArray(),
  ]);

  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now(),
    appVersion: APP_VERSION,
    habits,
    habitCompletions,
    timeEntries,
    categories,
    metricDefinitions,
    metricLogs,
    routines,
    routineLogs,
    achievements,
    xpTransactions,
    quests,
    settings,
    userProfile,
    userStats,
    reports,
    todoItems,
    timetableBlocks,
    dayNotes,
    rewards,
  };
}

// Array-valued fields a valid backup payload must expose (all others get seeded on import).
const BACKUP_ARRAY_FIELDS = [
  'habits',
  'habitCompletions',
  'timeEntries',
  'categories',
  'metricDefinitions',
  'metricLogs',
  'routines',
  'routineLogs',
  'achievements',
  'xpTransactions',
  'quests',
  'todoItems',
  'timetableBlocks',
  'settings',
  'userProfile',
  'userStats',
  'reports',
  'dayNotes',
  'rewards',
] as const satisfies readonly (keyof BackupPayload)[];

/**
 * Validate the basic shape and schema version of an imported backup BEFORE writing
 * anything to Dexie, so an incompatible or corrupt file is rejected with a clear
 * message instead of partially clobbering local data. Throws on failure; returns the
 * value narrowed to BackupPayload on success.
 */
export function validateBackupPayload(payload: unknown): BackupPayload {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('That file is not a valid LifeXP backup (expected a JSON object).');
  }
  const candidate = payload as Record<string, unknown>;
  const { schemaVersion } = candidate;
  if (typeof schemaVersion !== 'number' || !Number.isFinite(schemaVersion) || schemaVersion < 1) {
    throw new Error('That file is missing a valid LifeXP schemaVersion and cannot be imported.');
  }
  if (schemaVersion > SCHEMA_VERSION) {
    throw new Error(
      `This backup was made with a newer LifeXP (schema v${schemaVersion}). Update the app before importing.`,
    );
  }
  const badField = BACKUP_ARRAY_FIELDS.find(
    (field) => field in candidate && !Array.isArray(candidate[field]),
  );
  if (badField) {
    throw new Error(`This backup is corrupt: "${badField}" is not a list of records.`);
  }
  return candidate as unknown as BackupPayload;
}

/**
 * A backup from another device has its own ids, so merging it as it is would leave two of
 * everything. Records with the same name become the ones already here.
 */
/** Settings for a device that takes in a file from another before it was ever set up. */
export const makeSyncSettings = () => makeSettings(true);

async function matchByName(payload: BackupPayload): Promise<BackupPayload> {
  const ids = new Map<string, string>();
  const match = <T extends { id: string; name: string; updatedAt?: string }>(mine: T[], theirs: T[] = [], alike: (a: T, b: T) => boolean = () => true) => {
    const known = new Map(mine.map((row) => [row.id, row]));
    return theirs.filter((row) => {
      // The same record on both sides: keep whichever changed last.
      if (known.has(row.id)) return (row.updatedAt ?? '') > (known.get(row.id)?.updatedAt ?? '');
      const same = mine.find((own) => nameKey(own.name) === nameKey(row.name) && alike(own, row));
      if (same) ids.set(row.id, same.id);
      return !same;
    });
  };
  const categories = match(await db.categories.toArray(), payload.categories);
  const habits = match(await db.habits.toArray(), payload.habits);
  // Weight may be in lbs on one device and kg on the other, so its entries are converted to match.
  const isWeight = (unit: string) => /^(lbs?|kgs?)$/i.test(unit), own = await db.metricDefinitions.toArray();
  const metricDefinitions = match(own, payload.metricDefinitions, (a, b) => a.unit === b.unit || (isWeight(a.unit) && isWeight(b.unit)));
  const scale = new Map((payload.metricDefinitions ?? []).flatMap((metric) => {
    const mine = own.find((item) => item.id === (ids.get(metric.id) ?? metric.id));
    return mine && isWeight(mine.unit) && isWeight(metric.unit) && mine.unit[0].toLowerCase() !== metric.unit[0].toLowerCase() ? [[metric.id, metric.unit[0].toLowerCase() === 'k' ? 1 / 0.45359237 : 0.45359237] as const] : [];
  }));
  const routines = match(await db.routines.toArray(), payload.routines);
  const mine = await db.achievements.toArray();
  const achievements = (payload.achievements ?? []).flatMap((row) => {
    const own = mine.find((item) => item.condition === row.condition && item.name === row.name);
    if (own && own.id !== row.id) ids.set(row.id, own.id);
    return own ? [{ ...own, unlockedAt: own.unlockedAt ?? row.unlockedAt }] : [row];
  });
  // The same reward on both sides was taken as often as the two lists say together.
  const ownRewards = await db.rewards.toArray();
  const rewards = (payload.rewards ?? []).map((row) => {
    const own = ownRewards.find((item) => item.id === row.id || item.name.trim().toLowerCase() === row.name.trim().toLowerCase());
    return own ? { ...own, taken: [...new Map([...own.taken, ...row.taken].map((item) => [item.at, item])).values()].sort((x, y) => x.at.localeCompare(y.at)) } : row;
  });
  const ownReports = new Map((await db.reports.toArray()).map((row) => [row.id, row]));
  const reports = (payload.reports ?? []).map((row) => {
    const own = ownReports.get(row.id), mine = String(own?.payload.text ?? ''), theirs = String(row.payload?.text ?? '');
    return !own ? row : mine.includes(theirs) ? own : { ...own, payload: { ...own.payload, text: [mine, theirs].filter(Boolean).join('\n') } };
  });
  const to = (id: string) => ids.get(id) ?? id;
  const cat = <T extends { categoryId: string }>(rows: T[] = []) => rows.map((row) => ({ ...row, categoryId: to(row.categoryId) }));
  // An older copy of a record never replaces what was changed here since.
  const newer = async <T extends { id: string; updatedAt?: string }>(table: Table<T, string>, rows: T[] = []) => {
    const mine = new Map((await table.toArray()).map((row) => [row.id, row.updatedAt ?? '']));
    return rows.filter((row) => !mine.has(row.id) || (row.updatedAt ?? '') > (mine.get(row.id) ?? ''));
  };
  const [timeEntries, todoItems, timetableBlocks, metricLogs] = await Promise.all([newer(db.timeEntries, payload.timeEntries), newer(db.todoItems, payload.todoItems), newer(db.timetableBlocks, payload.timetableBlocks), newer(db.metricLogs, payload.metricLogs)]);
  const notes = new Map((await db.dayNotes.toArray()).map((row) => [row.date, row]));
  // This device keeps its own settings, name and totals. The totals are added up again after the merge.
  const [settings, userProfile, userStats] = await Promise.all([db.settings.toArray(), db.userProfile.toArray(), db.userStats.toArray()]);
  return {
    ...payload, rewards, reports, settings: settings.length ? settings : payload.settings, userProfile: userProfile.length ? userProfile : payload.userProfile, userStats: userStats.length ? userStats : payload.userStats, categories, achievements, habits: cat(habits), metricDefinitions: cat(metricDefinitions), routines: cat(routines),
    timeEntries: cat(timeEntries), todoItems: cat(todoItems), timetableBlocks: cat(timetableBlocks),
    habitCompletions: (payload.habitCompletions ?? []).map((row) => ({ ...row, habitId: to(row.habitId) })),
    metricLogs: metricLogs.map((row) => ({ ...row, metricId: to(row.metricId), value: scale.has(row.metricId) && typeof row.value === 'number' ? Math.round(row.value * scale.get(row.metricId)! * 10) / 10 : row.value })),
    xpTransactions: (payload.xpTransactions ?? []).map((row) => ({ ...row, sourceId: to(row.sourceId) })),
    dayNotes: (payload.dayNotes ?? []).map((row) => {
      const own = notes.get(row.date);
      return own?.text.includes(row.text) ? own : own ? { ...row, off: own.off || row.off, text: [own.text, row.text].filter(Boolean).join('\n') } : row;
    }),
  };
}

export async function importBackup(payload: BackupPayload, mode: 'merge' | 'replace') {
  validateBackupPayload(payload);

  const tables = [
    db.habits,
    db.habitCompletions,
    db.timeEntries,
    db.categories,
    db.metricDefinitions,
    db.metricLogs,
    db.routines,
    db.routineLogs,
    db.achievements,
    db.xpTransactions,
    db.quests,
    db.settings,
    db.userProfile,
    db.userStats,
    db.reports,
    db.todoItems,
    db.timetableBlocks,
    db.dayNotes,
    db.rewards,
    db.carried,
  ];

  await db.transaction('rw', tables, async () => {
    asWhole(mode === 'merge' ? 'Added a backup' : 'Restored a backup');
    const spent = async () => (await db.rewards.toArray()).reduce((sum, row) => sum + row.taken.reduce((all, item) => all + item.cost, 0), 0), spentBefore = await spent();
    if (mode === 'merge') payload = await matchByName(payload);
    if (mode === 'replace') {
      await Promise.all(tables.map((table) => table.clear()));
    }
    await Promise.all([
      db.habits.bulkPut(payload.habits ?? []),
      db.habitCompletions.bulkPut(payload.habitCompletions ?? []),
      db.timeEntries.bulkPut(payload.timeEntries ?? []),
      db.categories.bulkPut(payload.categories ?? []),
      db.metricDefinitions.bulkPut(payload.metricDefinitions ?? []),
      db.metricLogs.bulkPut(payload.metricLogs ?? []),
      db.routines.bulkPut(payload.routines ?? []),
      db.routineLogs.bulkPut(payload.routineLogs ?? []),
      db.achievements.bulkPut(payload.achievements ?? []),
      db.xpTransactions.bulkPut(payload.xpTransactions ?? []),
      db.quests.bulkPut(payload.quests ?? []),
      db.settings.bulkPut(payload.settings?.length ? payload.settings : [makeSettings(true)]),
      db.userProfile.bulkPut(payload.userProfile?.length ? payload.userProfile : [makeProfile()]),
      db.userStats.bulkPut(payload.userStats?.length ? payload.userStats : [makeStats()]),
      db.reports.bulkPut(payload.reports ?? []),
      db.todoItems.bulkPut(payload.todoItems ?? []),
      db.timetableBlocks.bulkPut(payload.timetableBlocks ?? []),
      db.dayNotes.bulkPut(payload.dayNotes ?? []),
      db.rewards.bulkPut(payload.rewards ?? []),
    ]);
    if (mode === 'merge') {
      const stats = await db.userStats.get('stats') ?? makeStats();
      const totalXP = Math.max(0, (await db.xpTransactions.toArray()).reduce((sum, row) => sum + row.amount, 0));
      const { level, currentRank } = getLevelInfo(totalXP);
      await db.userStats.put({ ...stats, coins: Math.max(0, stats.coins + Math.max(0, Math.floor((totalXP - stats.totalXP) / 10)) - Math.max(0, (await spent()) - spentBefore)), totalXP, currentLevel: level, currentRank, updatedAt: now() });
    }
  });
  // Gone back to an older copy: what is missing from it was not deleted, so the files passed
  // between devices (sync/carry.ts) start from nothing in common again.
  if (mode === 'replace') await quiet(() => db.settings.update('settings', { syncBase: undefined }));
  // Only once the new records are in: a failed restore changes nothing.
  if (mode === 'replace') forgetLocalState();
}
