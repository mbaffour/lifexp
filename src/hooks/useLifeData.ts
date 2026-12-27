import { useSyncExternalStore } from 'react';
import Dexie, { type ObservabilitySet, type Table } from 'dexie';
import { db } from '../db/lifexpDb';
import type { Category, DayNote, Habit, HabitCompletion, MetricLog, Reward, Settings, TimeEntry, TodoItem, XPTransaction } from '../types';
import { expandBlocks } from '../utils/blocks';
import { addDaysToKey, applyTimeSettings, todayKey } from '../utils/dates';
import { shownNames } from '../utils/insights';
import { applyCurrency } from '../utils/region';

const emptyData = {
  profile: undefined,
  stats: undefined,
  settings: undefined as Settings | undefined,
  categories: [],
  habits: [],
  habitCompletions: [],
  timeEntries: [],
  metricDefinitions: [],
  metricLogs: [],
  routines: [],
  achievements: [],
  xpTransactions: [],
  quests: [],
  todoItems: [],
  timetableBlocks: [],
  reports: [],
  dayNotes: [] as DayNote[],
  rewards: [] as Reward[],
};

/** By name, with "Custom" last. Their ids are random, so the order they are saved in means nothing. */
const byName = (a: Category, b: Category) => Number(a.name === 'Custom') - Number(b.name === 'Custom') || a.name.localeCompare(b.name);
/** In the person's own order, then in the order they were added, which in the setup is the order they were chosen in. */
const byAge = (a: Habit, b: Habit) => (a.order ?? 1e6) - (b.order ?? 1e6) || a.createdAt.localeCompare(b.createdAt);

/** How each part is read, by the table it lives in. */
const READ = {
  userProfile: { as: 'profile', get: () => db.userProfile.get('local_profile') },
  userStats: { as: 'stats', get: () => db.userStats.get('stats') },
  settings: { as: 'settings', get: () => db.settings.get('settings') },
  categories: { as: 'categories', get: async () => (await db.categories.toArray()).sort(byName) },
  habits: { as: 'habits', get: async () => (await db.habits.toArray()).sort(byAge) },
  habitCompletions: { as: 'habitCompletions', get: () => db.habitCompletions.toArray() },
  // Newest first. Read forwards and turned round, because reading an index backwards goes row by row.
  timeEntries: { as: 'timeEntries', get: async () => (await db.timeEntries.orderBy('startTime').toArray()).reverse() },
  metricDefinitions: { as: 'metricDefinitions', get: async () => shownNames(await db.metricDefinitions.toArray()) },
  metricLogs: { as: 'metricLogs', get: async () => (await db.metricLogs.orderBy('timestamp').toArray()).reverse() },
  routines: { as: 'routines', get: () => db.routines.toArray() },
  achievements: { as: 'achievements', get: () => db.achievements.toArray() },
  xpTransactions: { as: 'xpTransactions', get: () => db.xpTransactions.toArray() },
  quests: { as: 'quests', get: () => db.quests.toArray() },
  todoItems: { as: 'todoItems', get: () => db.todoItems.toArray() },
  // Repeating blocks are filled in for a good year ahead.
  timetableBlocks: { as: 'timetableBlocks', get: async () => expandBlocks(await db.timetableBlocks.toArray(), addDaysToKey(todayKey(), 400)) },
  reports: { as: 'reports', get: () => db.reports.toArray() },
  dayNotes: { as: 'dayNotes', get: () => db.dayNotes.toArray() },
  rewards: { as: 'rewards', get: () => db.rewards.toArray() },
} as const;
type Part = keyof typeof READ;

/** The tables that grow for years, and the order they are kept in. After a change only its own rows are read. */
const by = <T,>(...fields: (keyof T)[]) => (a: T, b: T) => { for (const field of fields) if (a[field] !== b[field]) return a[field] < b[field] ? -1 : 1; return 0; };
const LONG = {
  habitCompletions: by<HabitCompletion>('id'),
  timeEntries: (a: TimeEntry, b: TimeEntry) => by<TimeEntry>('startTime', 'id')(b, a),
  metricLogs: (a: MetricLog, b: MetricLog) => by<MetricLog>('timestamp', 'id')(b, a),
  xpTransactions: by<XPTransaction>('id'),
  todoItems: by<TodoItem>('id'),
} as const;
type Keys = Set<string> | 'all';
type Node = { d?: number; from?: unknown; to?: unknown; l?: Node; r?: Node };

/** The records a change touched, or "all" when it touched a range of them. */
function keysIn(node: Node | undefined, into = new Set<string>()): Keys {
  if (!node?.d) return into;
  if (node.from !== node.to || typeof node.from !== 'string') return 'all';
  into.add(node.from);
  return keysIn(node.l, into) === 'all' || keysIn(node.r, into) === 'all' ? 'all' : into;
}

/** The same list with some of its rows read again. Every other row stays the very same object. */
async function patch<T extends { id: string }>(rows: T[], table: Table<T, string>, keys: string[], order: (a: T, b: T) => number) {
  const fresh = (await table.bulkGet(keys)).filter((row): row is T => Boolean(row)).sort(order), gone = new Set(keys), out: T[] = [];
  let i = 0;
  rows.forEach((row) => {
    if (gone.has(row.id)) return;
    while (i < fresh.length && order(fresh[i], row) < 0) { out.push(fresh[i]); i += 1; }
    out.push(row);
  });
  return [...out, ...fresh.slice(i)];
}
type Read = { [P in Part as (typeof READ)[P]['as']]: Awaited<ReturnType<(typeof READ)[P]['get']>> };
type LifeData = Read | typeof emptyData;

/**
 * One copy of the records for the whole app. A page opens with it at once, and after a change only
 * the tables that changed are read again, together in one transaction, so nothing is ever half new.
 */
let data: LifeData = emptyData, failed: unknown, started = false, reading = false, tries = 0;
const stale = new Map<Part, Keys>(), listeners = new Set<() => void>();

async function read() {
  if (reading) return;
  reading = true;
  let parts: [Part, Keys][] = [];
  try {
    while (stale.size) {
      parts = [...stale];
      stale.clear();
      const rows = await db.transaction('r', parts.map(([part]) => db.table(part)), () => Promise.all(parts.map(([part, keys]) => (
        keys !== 'all' && part in LONG ? patch(data[part as keyof typeof LONG] as { id: string }[], db.table(part), [...keys], LONG[part as keyof typeof LONG] as (a: unknown, b: unknown) => number) : READ[part].get()))));
      const next = { ...data, ...Object.fromEntries(parts.map(([part], i) => [READ[part].as, rows[i]])) } as LifeData;
      applyTimeSettings(next.settings);
      applyCurrency(next.settings?.currency);
      data = next;
      tries = 0;
      // Something changed while this was being read: wait for that too, so the screen moves once.
      if (!stale.size) listeners.forEach((tell) => tell());
    }
  } catch (error) {
    // A phone can drop the connection while the app sleeps. Ask again before giving up.
    parts.forEach(([part]) => stale.set(part, 'all'));
    if ((tries += 1) < 4) window.setTimeout(() => void read(), 250 * tries);
    else { failed = error; listeners.forEach((tell) => tell()); }
  } finally {
    reading = false;
  }
}

/** Which tables a change touched. The parts are named "idb://LifeXP/habits/createdAt". */
function changed(parts: ObservabilitySet) {
  Object.keys(parts).forEach((name) => {
    // Back from the browser's own page cache: anything may have happened.
    if (name === 'all') return everything();
    const [, , base, table, index] = name.split('/'), part = table as Part;
    if (base !== db.name || !(table in READ)) return;
    if (index) { if (!stale.has(part)) stale.set(part, new Set()); return; }
    const known = stale.get(part), keys = keysIn(parts[name] as Node);
    stale.set(part, known === 'all' || keys === 'all' || keys.size > 500 ? 'all' : new Set([...(known ?? []), ...keys]));
  });
  if (stale.size) void read();
}

const everything = () => (Object.keys(READ) as Part[]).forEach((part) => stale.set(part, 'all'));

/** Start reading. Called before the first page is drawn, so its records arrive with it. */
export function startLifeData() {
  if (started) return;
  started = true;
  Dexie.on('storagemutated', changed);
  everything();
  void read();
}

const subscribe = (tell: () => void) => { startLifeData(); listeners.add(tell); return () => { listeners.delete(tell); }; };

/** The current day, so an app left open overnight moves on by itself. */
let day = '';
const watchDay = (notify: () => void) => {
  // A new day is new data for everything worked out from it, though no record changed.
  const look = () => { if (day !== todayKey()) { day = todayKey(); data = { ...data }; listeners.forEach((tell) => tell()); } notify(); };
  day ||= todayKey();
  const timer = window.setInterval(look, 20000);
  document.addEventListener('visibilitychange', look);
  return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', look); };
};

export function useLifeData(): LifeData {
  useSyncExternalStore(watchDay, todayKey);
  const now = useSyncExternalStore(subscribe, () => data);
  if (failed) throw failed;
  return now;
}
