import Dexie, { type Table } from 'dexie';
import {
  makeAchievements,
  makeCategories,
  makeDefaultHabits,
  makeMetricDefinitions,
  makeProfile,
  makeQuests,
  makeRoutines,
  makeSettings,
  makeStats,
  makeTimetableBlocks,
  makeTodoItems,
} from '../data/seed';
import { dateKey } from '../utils/dates';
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
  Routine,
  RoutineLog,
  Settings,
  TimetableBlock,
  TimeEntry,
  TodoItem,
  UserProfile,
  UserStats,
  XPTransaction,
} from '../types';
import { getLevelInfo } from '../utils/gamification';

export const APP_VERSION = '1.3.0';
export const SCHEMA_VERSION = 2;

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
  }
}

export const db = new LifeXPDatabase();

const now = () => new Date().toISOString();
export const uuid = (prefix = '') => `${prefix}${crypto.randomUUID()}`;

export async function ensureBootstrap() {
  const settings = await db.settings.get('settings');
  if (settings) {
    if (!settings.dashboardWidgets.includes('planner')) {
      const categories = await db.categories.toArray();
      if (categories.length && (await db.todoItems.count()) === 0) {
        const todoItems = makeTodoItems(categories);
        await db.todoItems.bulkPut(todoItems);
        await db.timetableBlocks.bulkPut(makeTimetableBlocks(categories, todoItems));
      }
      await db.settings.update('settings', { dashboardWidgets: [...settings.dashboardWidgets, 'planner'] });
    }
    return;
  }
  await db.transaction('rw', db.settings, db.userProfile, db.userStats, db.achievements, async () => {
    await db.settings.put(makeSettings(false));
    await db.userProfile.put(makeProfile());
    await db.userStats.put(makeStats());
    await db.achievements.bulkPut(makeAchievements());
  });
}

export async function initializeLifeXP(mode: 'fresh' | 'demo') {
  const categories = makeCategories();
  const habits = makeDefaultHabits(categories);
  const metrics = makeMetricDefinitions(categories);
  const routines = makeRoutines(categories);
  const quests = makeQuests();
  const todoItems = makeTodoItems(categories);
  const timetableBlocks = makeTimetableBlocks(categories, todoItems);
  const settings = makeSettings(true);

  await db.transaction(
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
    ],
    async () => {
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
      ]);

      await db.categories.bulkPut(categories);
      await db.habits.bulkPut(habits);
      await db.metricDefinitions.bulkPut(metrics);
      await db.routines.bulkPut(routines);
      await db.quests.bulkPut(quests);
      await db.todoItems.bulkPut(todoItems);
      await db.timetableBlocks.bulkPut(timetableBlocks);
      await db.userProfile.put(makeProfile());
      await db.userStats.put(makeStats());
      await db.achievements.bulkPut(makeAchievements());
      await db.settings.put(settings);

      if (mode === 'demo') {
        const today = new Date();
        const completions: HabitCompletion[] = [];
        const metricLogs: MetricLog[] = [];
        const timeEntries: TimeEntry[] = [];
        for (let dayOffset = 13; dayOffset >= 0; dayOffset -= 1) {
          const date = new Date(today);
          date.setDate(today.getDate() - dayOffset);
          const dateString = dateKey(date);
          habits.slice(0, 6).forEach((habit, index) => {
            if ((dayOffset + index) % 3 !== 0) {
              completions.push({
                id: uuid('hc_'),
                habitId: habit.id,
                date: dateString,
                completedAt: date.toISOString(),
                count: habit.targetCount,
                notes: '',
                xpEarned: habit.xpReward,
                createdAt: date.toISOString(),
              });
            }
          });
          metrics.slice(0, 8).forEach((metric, index) => {
            metricLogs.push({
              id: uuid('ml_'),
              metricId: metric.id,
              timestamp: date.toISOString(),
              date: dateString,
              value:
                metric.name === 'Weight'
                  ? 180 - dayOffset * 0.15
                  : metric.name === 'Sleep hours'
                    ? 6.5 + ((index + dayOffset) % 4) * 0.35
                    : metric.name === 'Poop frequency'
                      ? 1 + ((index + dayOffset) % 3)
                      : metric.name === 'Water intake'
                        ? 5 + ((index + dayOffset) % 5)
                        : 4 + ((index + dayOffset) % 6),
              note: '',
              tags: [],
              createdAt: date.toISOString(),
              updatedAt: date.toISOString(),
            });
          });
          const start = new Date(date);
          start.setHours(9 + (dayOffset % 4), 0, 0, 0);
          const end = new Date(start);
          end.setMinutes(start.getMinutes() + 45 + (dayOffset % 5) * 25);
          timeEntries.push({
            id: uuid('time_'),
            title: dayOffset % 2 === 0 ? 'Research block' : 'Coding sprint',
            categoryId: categoryId(categories, dayOffset % 2 === 0 ? 'Research' : 'Coding'),
            tags: dayOffset % 2 === 0 ? ['deep-work'] : ['build'],
            startTime: start.toISOString(),
            endTime: end.toISOString(),
            durationMinutes: Math.round((end.getTime() - start.getTime()) / 60000),
            timerMode: 'focus',
            mode: 'focus',
            notes: '',
            energyBefore: 6,
            energyAfter: 7,
            focusScore: 8,
            createdAt: start.toISOString(),
            updatedAt: end.toISOString(),
          });
        }
        await db.habitCompletions.bulkPut(completions);
        await db.metricLogs.bulkPut(metricLogs);
        await db.timeEntries.bulkPut(timeEntries);
        await addXP(725, 'demo_seed', 'demo', 'Loaded demo progress');
      }
    },
  );
}

const categoryId = (categories: Category[], name: string) =>
  categories.find((category) => category.name === name)?.id ?? categories[0].id;

export async function addXP(amount: number, sourceType: string, sourceId: string, reason: string) {
  const settings = await db.settings.get('settings');
  if (settings && !settings.xpEnabled) return;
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
  const existing = await db.xpTransactions.where('sourceId').equals(claimId).filter((row) => row.sourceType === 'quest').first();
  if (existing) return { claimed: false, message: 'Already claimed.' };
  await addXP(xp, 'quest', claimId, `Quest: ${title}`);
  return { claimed: true, message: `${title}. +${xp} XP` };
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

export async function undoLastAction() {
  // Award XP follows from the action that earned it, so Undo reaches past it to that action.
  const xp = (await db.xpTransactions.orderBy('createdAt').reverse().filter((row) => row.sourceType !== 'achievement').first()) ?? null;
  if (!xp || xp.sourceType === 'demo_seed') return { undone: false, message: 'No reversible action found yet.' };
  let timeMinutesToRemove = 0;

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
      if (xp.sourceType === 'habit') {
        const completion = await db.habitCompletions
          .where('habitId')
          .equals(xp.sourceId)
          .reverse()
          .sortBy('createdAt')
          .then((rows) => rows.find((row) => !row.skipped));
        if (completion) await db.habitCompletions.delete(completion.id);
      }

      if (xp.sourceType === 'metric') {
        const log = await db.metricLogs
          .where('metricId')
          .equals(xp.sourceId)
          .reverse()
          .sortBy('createdAt')
          .then((rows) => rows[0]);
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

  return { undone: true, message: `Undid: ${xp.reason}` };
}

export async function updateStats(partial: Partial<UserStats>) {
  const stats = (await db.userStats.get('stats')) ?? makeStats();
  const levelInfo = getLevelInfo(stats.totalXP);
  await db.userStats.put({
    ...stats,
    ...partial,
    currentLevel: levelInfo.level,
    currentRank: levelInfo.currentRank,
    updatedAt: now(),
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
  ];

  await db.transaction('rw', tables, async () => {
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
      db.settings.bulkPut(payload.settings ?? [makeSettings(true)]),
      db.userProfile.bulkPut(payload.userProfile ?? [makeProfile()]),
      db.userStats.bulkPut(payload.userStats ?? [makeStats()]),
      db.reports.bulkPut(payload.reports ?? []),
      db.todoItems.bulkPut(payload.todoItems ?? []),
      db.timetableBlocks.bulkPut(payload.timetableBlocks ?? []),
    ]);
  });
}
