/**
 * Taking back whatever was done last, and putting it back again.
 *
 * Everything that is saved goes through the database, so that is where this listens. What one tap
 * or one typed line changed is one step: each record as it was before and as it was after. Undoing
 * a step writes the "before" back, and only where nothing else has changed the record since.
 *
 * The part up to `listen` knows nothing of the page or the database. Checked by tools/test-undo.mjs.
 */
import Dexie, { type DBCore, type DBCoreTable } from 'dexie';
import { getLevelInfo } from './gamification';
import { dateKey, dayWords, prettyClock, todayKey } from './dates';
import { num, plural } from './format';
import { amount } from './insights';
import type { Category, DayNote, Habit, HabitCompletion, MetricDefinition, MetricLog, Quest, Reward, TimeEntry, TimetableBlock, TodoItem, UserStats, XPTransaction } from '../types';

type Row = Record<string, unknown>;
/** One record before and after. Of the settings each field is its own record, and of the totals only `by` how much they moved. */
export interface Op { table: string; key: string; before?: unknown; after?: unknown; by?: number }
export interface Step { id: string; at: number; ops: Op[]; say: string; /** When it was undone. */ off?: number; /** A backup took the place of everything, or joined it. */ whole?: boolean }

const KEEP = 50;
/** What the app writes for itself. None of it is something a person did. */
const OWN_FIELDS = new Set(['id', 'setupComplete', 'demo', 'questPicks', 'syncBase', 'lastBackupAt', 'backupSnoozedUntil']);
const TOTALS = ['totalXP', 'coins', 'habitsCompleted', 'timeMinutesTracked', 'metricsLogged'] as const;
/** These follow from the rest, so they never stand in the way and are not what a step is called. */
const FOLLOWS = new Set(['userStats', 'xpTransactions', 'achievements']);

const plain = (value: unknown): unknown => (Array.isArray(value) ? value.map(plain) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([key, item]) => item !== undefined && key !== 'updatedAt').sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, item]) => [key, plain(item)])) : value);
export const same = (a: unknown, b: unknown) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));
const at = (op: Op) => `${op.table}|${op.key}`;

/** Adds a change to a step. The first "before" and the last "after" of a record are what count. */
export function add(ops: Op[], op: Op) {
  const i = ops.findIndex((item) => at(item) === at(op)), old = ops[i];
  const next: Op = !old ? op : op.by !== undefined ? { ...old, by: (old.by ?? 0) + op.by } : { ...old, after: op.after };
  const none = next.by !== undefined ? next.by === 0 : same(next.before, next.after);
  if (old) ops.splice(i, 1, ...(none ? [] : [next])); else if (!none) ops.push(next);
  return ops;
}

/** Whether one step is exactly another one taken back. */
export function inverse(a: Op[], b: Op[]) {
  const own = a.filter((op) => !FOLLOWS.has(op.table)), theirs = new Map(b.filter((op) => !FOLLOWS.has(op.table)).map((op) => [at(op), op]));
  if (!own.length || own.length !== theirs.size) return false;
  return own.every((op) => { const other = theirs.get(at(op)); return Boolean(other) && same(op.before, other!.after) && same(op.after, other!.before); });
}

/** The newer steps that touch the same records, so have to go first. */
export function newer(steps: Step[], step: Step) {
  const own = new Set(step.ops.filter((op) => !FOLLOWS.has(op.table)).map(at));
  return steps.slice(steps.indexOf(step) + 1).filter((next) => !next.off && next.ops.some((op) => own.has(at(op))));
}

/** Names for what a step only knows by its id. */
export interface Names { habits: Map<string, Habit>; metrics: Map<string, MetricDefinition> }

/** What a step did, in a few words. */
export function say(ops: Op[], names: Names, today = todayKey()): string {
  const main = ops.filter((op) => !FOLLOWS.has(op.table));
  const of = <T,>(table: string) => main.filter((op) => op.table === table) as { key: string; before?: T; after?: T }[];
  const did = (op: { before?: unknown; after?: unknown }) => (!op.before ? 'Added' : !op.after ? 'Deleted' : 'Changed'), row = <T,>(op: { before?: T; after?: T }) => (op.after ?? op.before)!;
  const only = (...tables: string[]) => main.every((op) => tables.includes(op.table));
  const on = (day?: string) => (!day || day === today ? '' : ` for ${dayWords(day, today)}`);
  if (!main.length) { const paid = ops.find((op) => op.table === 'xpTransactions'), xp = paid && row(paid as { after?: XPTransaction }); return xp ? xp.reason : 'Changed your points'; }

  const categories = of<Category>('categories');
  if (categories.length === 1) return `${did(categories[0])} the category ${row(categories[0]).name}`;

  const habits = of<Habit>('habits'), ticks = of<HabitCompletion>('habitCompletions');
  if (habits.length && only('habits', 'habitCompletions')) {
    if (habits.length > 1) return habits.every((op) => !op.before) ? `Added ${plural(habits.length, 'habit')}` : habits.every((op) => op.before && op.after && same({ ...op.before, order: 0, group: '' }, { ...op.after, order: 0, group: '' })) ? 'Moved your habits around' : `Changed ${plural(habits.length, 'habit')}`;
    const { before, after } = habits[0], name = row(habits[0]).name;
    if (before && after && before.status !== after.status) return `${after.status === 'archived' ? 'Archived' : after.status === 'paused' ? 'Paused' : 'Started again with'} ${name}`;
    return before && after && before.name !== after.name ? `Renamed ${before.name} to ${after.name}` : `${did(habits[0])} the habit ${name}`;
  }
  const metrics = of<MetricDefinition>('metricDefinitions'), logs = of<MetricLog>('metricLogs');
  if (metrics.length && only('metricDefinitions', 'metricLogs', 'settings')) {
    if (logs.length && logs.every((op) => !op.before)) return `Logged ${[...new Set(logs.map((op) => { const id = row(op).metricId; return metrics.find((item) => item.key === id)?.after?.name ?? names.metrics.get(id)?.name ?? 'an entry'; }))].join(', ')}`;
    if (metrics.length > 1) return logs.length || of('settings').length ? 'Changed the weight unit' : metrics.every((op) => op.before && op.after && same({ ...op.before, order: 0 }, { ...op.after, order: 0 })) ? 'Moved your metrics around' : `Changed ${plural(metrics.length, 'metric')}`;
    const { before, after } = metrics[0], name = row(metrics[0]).name;
    if (before && after && before.archived !== after.archived) return `${after.archived ? 'Hid' : 'Brought back'} ${name}`;
    return before && after && before.name !== after.name ? `Renamed ${before.name} to ${after.name}` : `${did(metrics[0])} ${name}${after ? '' : ' and its entries'}`;
  }

  if (ticks.length && only('habitCompletions')) {
    const ids = new Set(ticks.map((op) => row(op).habitId)), name = names.habits.get(row(ticks[0]).habitId)?.name ?? 'a habit';
    if (ids.size === 1) {
      // A skip gives way to the real thing in the same step.
      const made = ticks.filter((op) => !op.before).map((op) => op.after!), gone = ticks.filter((op) => !op.after).map((op) => op.before!);
      if (made.length) {
        const last = made.at(-1)!, count = made.reduce((sum, item) => sum + item.count, 0);
        return `${last.clean ? 'Good day for' : last.slip ? 'Slip on' : last.skipped ? 'Skipped' : 'Logged'} ${name}${!last.skipped && count > 1 ? ` ×${num(count)}` : ''}${on(last.date)}`;
      }
      return gone.length ? `Took ${name} off${on(gone[0].date) || ' today'}` : `Changed ${name}`;
    }
  }
  if (logs.length && only('metricLogs')) {
    const ids = new Set(logs.map((op) => row(op).metricId)), metric = names.metrics.get(row(logs[0]).metricId), name = metric?.name ?? 'an entry';
    const said = (value: MetricLog['value']) => (Array.isArray(value) ? value.join(', ') : typeof value === 'number' ? amount(value, metric?.unit ?? '') : typeof value === 'boolean' ? (value ? 'yes' : 'no') : value);
    const tap = metric?.type === 'boolean' || (metric?.type === 'number' && logs.every((op) => row(op).value === 1));
    if (ids.size === 1) {
      const ways = new Set(logs.map(did)), way = ways.size === 1 ? did(logs[0]) : 'Changed', word = way === 'Added' ? 'Logged' : way;
      if (logs.length > 1) return word === 'Logged' ? `Logged ${name} ×${logs.length}` : `${word} ${logs.length} entries of ${name}`;
      const { before, after } = logs[0];
      if (before && after) return before.value !== after.value && !tap ? `Changed ${name} from ${said(before.value)} to ${said(after.value)}` : `Changed a detail of ${name}`;
      return `${word} ${name}${tap ? '' : `, ${said(row(logs[0]).value)}`}${on(row(logs[0]).date)}`;
    }
    if (logs.every((op) => op.before && op.after)) return `Changed a tag on ${plural(logs.length, 'entry').replace('entrys', 'entries')}`;
  }
  const time = of<TimeEntry>('timeEntries');
  if (time.length === 1 && main.length === 1) return `${did(time[0])} ${row(time[0]).title || 'time'}, ${num(Math.round(row(time[0]).durationMinutes))} min`;

  const todos = of<TodoItem>('todoItems');
  if (todos.length && only('todoItems')) {
    const done = todos.find((op) => op.before && op.after && op.before.status !== op.after.status && (op.after.status === 'completed' || op.before.status === 'completed'));
    if (done) return `${done.after!.status === 'completed' ? 'Finished' : 'Opened again:'} ${done.after!.title}`;
    if (todos.length > 1) return `${new Set(todos.map(did)).size === 1 ? did(todos[0]) : 'Changed'} ${todos.length} to-dos`;
    return `${did(todos[0])} the to-do ${row(todos[0]).title}`;
  }
  const blocks = of<TimetableBlock>('timetableBlocks');
  if (blocks.length && only('timetableBlocks')) {
    const one = blocks.find((op) => op.before?.status !== op.after?.status) ?? blocks[0], block = row(one), name = `${block.title}${block.startTime ? `, ${prettyClock(block.startTime)}` : ''}`;
    if (one.before && one.after && one.before.status !== one.after.status) return `${one.after.status === 'completed' ? 'Finished' : one.after.status === 'skipped' ? 'Skipped' : 'Opened again:'} ${block.title}`;
    if (blocks.length > 1) return new Set(blocks.map((op) => row(op).title)).size === 1 ? `Changed ${block.title} on your plan` : `Changed ${blocks.length} blocks on your plan`;
    return one.after && (one.after.gone && !one.before?.gone) ? `Deleted ${name} from your plan` : one.before && one.after ? `Changed ${name} on your plan` : one.after ? `Added ${name} to your plan` : `Deleted ${name} from your plan`;
  }
  const notes = of<DayNote>('dayNotes');
  if (notes.length && only('dayNotes')) {
    const off = notes.some((op) => Boolean(op.before?.off) !== Boolean(op.after?.off));
    if (off) return notes.length > 1 ? `Changed ${notes.length} days off` : `${row(notes[0]) && notes[0].after?.off ? 'Took' : 'Took back'} ${dayWords(notes[0].key, today)} off`;
    return notes.length > 1 ? `Changed ${notes.length} notes` : `Changed the note for ${dayWords(notes[0].key, today)}`;
  }
  const rewards = of<Reward>('rewards');
  if (rewards.length === 1 && main.length === 1) {
    const { before, after } = rewards[0], by = (after?.taken.length ?? 0) - (before?.taken.length ?? 0), name = row(rewards[0]).name;
    if (before && after && by) return `${by > 0 ? 'Took' : 'Returned'} the reward ${name}`;
    return before && after?.archived && !before.archived ? `Deleted the reward ${name}` : `${did(rewards[0])} the reward ${name}`;
  }
  const quests = of<Quest>('quests');
  if (quests.length === 1 && main.length === 1) {
    const { before, after } = quests[0], quest = row(quests[0]), done = after?.status === 'completed' && before?.status !== 'completed';
    if (quest.type === 'dare') return done ? `Did the dare: ${quest.title}` : 'Swapped the dare of the day';
    return !before ? `Started the challenge ${quest.title}` : !after ? `Dropped the challenge ${quest.title}` : `${done ? 'Finished' : 'Changed'} the challenge ${quest.title}`;
  }
  if (only('reports')) return 'Changed what you wrote in your review';
  if (only('userProfile')) return 'Changed your name';
  if (only('settings')) return 'Changed the settings';

  // Several things typed in one line.
  const count = ticks.length + logs.length + time.length;
  if (main.every((op) => !op.before) && count) return count === 1 ? `Logged ${logs.length ? names.metrics.get(row(logs[0]).metricId)?.name ?? 'an entry' : 'something new'}` : `Logged ${count} things`;
  return `Changed ${main.length} things at once`;
}

/* ---------- Listening ---------- */
let db: Dexie;
let steps: Step[] = [], current: (Step & { touch: number; back: boolean; words?: string; timer?: number }) | null = null;
let touch = 0, touchedAt = 0, lastAt = 0, backAt = -1, quietly = 0;
const waiting = new Map<string, number>();

const isAward = (ops: Op[]) => ops.some((op) => op.table === 'achievements') && ops.every((op) => FOLLOWS.has(op.table));

function note(ops: Op[], whole?: string) {
  const now = Date.now();
  // Awards come by themselves and stay. Only a backup brings or takes them.
  if (!whole && isAward(ops)) { if (current?.whole && now - lastAt < 15000) ops.forEach((op) => add(current!.ops, op)); else return; }
  else {
    const fresh = !current || current.touch !== touch || now - Math.max(touchedAt, lastAt) > 15000;
    const step = fresh ? { id: `${now}-${Math.random().toString(36).slice(2, 7)}`, at: now, ops: [], say: '', touch, back: backAt === touch } as NonNullable<typeof current> : current!;
    if (whole) { step.whole = true; step.words = whole; }
    for (const op of ops) if (step.whole || op.table !== 'settings' || !OWN_FIELDS.has(op.key)) add(step.ops, op);
    if (fresh && !step.ops.length) return;
    current = step;
    if (!steps.includes(step)) steps.push(step);
  }
  lastAt = now;
  const step = current!;
  window.clearTimeout(waiting.get(step.id));
  waiting.set(step.id, window.setTimeout(() => void settle(step), 300));
}

const named = async (table: string) => new Map((await db.table(table).toArray()).map((row: { id: string }) => [row.id, row]));
async function settle(step: Step & { back?: boolean; words?: string }) {
  window.clearTimeout(waiting.get(step.id));
  waiting.delete(step.id);
  const drop = () => { steps = steps.filter((item) => item !== step); return keep(step, true); };
  if (!step.ops.length) return drop();
  // An Undo in a message takes a step back too. Then the two are one step that was undone.
  const other = step.back ? steps.slice(0, steps.indexOf(step)).reverse().find((item) => !item.off && inverse(step.ops, item.ops)) : undefined;
  if (other) { await drop(); other.off = Date.now(); return keep(other); }
  if (step.words) step.say = step.words;
  else {
    const names = { habits: await named('habits'), metrics: await named('metricDefinitions') } as Names;
    for (const op of step.ops) if (op.before && (op.table === 'habits' || op.table === 'metricDefinitions')) (names[op.table === 'habits' ? 'habits' : 'metrics'] as Map<string, unknown>).set(op.key, op.before);
    step.say = say(step.ops, names);
  }
  await keep(step);
  while (steps.length > KEEP) await keep(steps.shift()!, true);
}
const settleAll = async () => { for (const step of steps.filter((item) => waiting.has(item.id))) await settle(step); current = null; };

/** What one transaction did, told once it is through. One that fails changed nothing. */
const open = new WeakMap<object, Op[]>();
const WHOLE = new WeakMap<object, string>();
function collect(trans: object, ops: Op[]) {
  let list = open.get(trans);
  if (!list) {
    list = [];
    open.set(trans, list);
    const mine = list;
    (trans as IDBTransaction).addEventListener('complete', () => {
      // Totals are kept as how much they moved, so steps can be undone in any order.
      const told = mine.flatMap((op): Op[] => (op.table !== 'userStats' ? [op] : [{ table: op.table, key: op.key, by: Number(op.after ?? 0) - Number(op.before ?? 0) }])).filter((op) => op.by !== 0);
      if (told.length) note(told, WHOLE.get(trans));
    });
  }
  ops.forEach((op) => add(list, op));
}
function opsOf(table: string, key: string, before?: Row, after?: Row): Op[] {
  if (table === 'userStats') return TOTALS.map((field) => ({ table, key: field, before: before?.[field], after: after?.[field] }));
  if (table === 'settings') return [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].map((field) => ({ table, key: field, before: before?.[field], after: after?.[field] }));
  return [{ table, key, before, after }];
}

/** Called before the database opens. */
export function listen(to: Dexie) {
  db = to;
  if (typeof document === 'undefined') return;
  db.use({
    stack: 'dbcore', name: 'undo',
    create: (core: DBCore) => ({
      ...core,
      table(name: string): DBCoreTable {
        const table = core.table(name), { primaryKey } = table.schema;
        if (name === 'carried') return table;
        return {
          ...table,
          mutate(req) {
            if (quietly || !touch) return table.mutate(req);
            const { trans } = req;
            const rows = req.type === 'deleteRange'
              ? table.query({ trans, values: true, query: { index: primaryKey, range: req.range } }).then(({ result }) => ({ keys: result.map((row) => primaryKey.extractKey!(row)), before: result }))
              : (() => { const keys = (req.type === 'delete' ? req.keys : req.keys ?? req.values.map((row) => primaryKey.extractKey!(row))) as unknown[]; return table.getMany({ trans, keys: [...keys] }).then((before) => ({ keys: [...keys], before })); })();
            return rows.then(({ keys, before }) => table.mutate(req).then((done) => table.getMany({ trans, keys }).then((after) => {
              collect(trans, keys.flatMap((key, i) => opsOf(name, String(key), before[i], after[i])));
              return done;
            })));
          },
        };
      },
    }),
  });
  const touched = () => { touch++; touchedAt = Date.now(); };
  document.addEventListener('pointerdown', touched, true);
  document.addEventListener('keydown', touched, true);
  // A file that was picked comes long after the tap. Any other choice belongs to its tap.
  document.addEventListener('change', () => { if (Date.now() - touchedAt > 1000) touched(); }, true);
  document.addEventListener('click', (event) => { if ((event.target as Element).closest?.('.toast-undo, [data-undo]')) backAt = touch; }, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void load(); });
  void load();
}

/** What the app does by itself, or takes back in its own way, is not a step. */
export async function quiet<T>(run: () => Promise<T>) { quietly++; try { return await run(); } finally { quietly--; } }
/** Said inside a transaction that replaces or joins everything, so it can be taken back as one. */
export function asWhole(words: string) { const trans = (Dexie.currentTransaction as unknown as { idbtrans?: object } | null)?.idbtrans; if (trans) WHOLE.set(trans, words); }

/* ---------- Kept in a database of its own, so a backup never holds it and closing the app does not lose it ---------- */
async function store<T>(mode: IDBTransactionMode, run: (list: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const base = await new Promise<IDBDatabase>((resolve, reject) => { const ask = indexedDB.open('LifeXPUndo', 1); ask.onupgradeneeded = () => ask.result.createObjectStore('steps', { keyPath: 'id' }); ask.onsuccess = () => resolve(ask.result); ask.onerror = () => reject(ask.error); });
    try { return await new Promise<T>((resolve, reject) => { const trans = base.transaction('steps', mode), ask = run(trans.objectStore('steps')); trans.oncomplete = () => resolve(ask.result); trans.onerror = trans.onabort = () => reject(trans.error); }); } finally { base.close(); }
  } catch (error) { console.warn('The undo list could not be kept', error); return undefined; }
}
const keep = ({ id, at: when, ops, say: words, off, whole }: Step, gone = false) => store<unknown>('readwrite', (list) => (gone ? list.delete(id) : list.put({ id, at: when, ops, say: words, off, whole })) as IDBRequest<unknown>);
async function load() {
  if (waiting.size) return;
  const rows = await store<Step[]>('readonly', (list) => list.getAll());
  if (rows && !waiting.size) { steps = rows.sort((a, b) => a.at - b.at); current = null; }
}
export async function forgetSteps() {
  waiting.forEach((timer) => window.clearTimeout(timer));
  waiting.clear();
  steps = []; current = null;
  await store('readwrite', (list) => list.clear());
}

/* ---------- Taking back ---------- */
/** Which records belong to another one, and by which field. */
const NEEDS: [string, string, string, string][] = [['habitCompletions', 'habitId', 'habits', 'habit'], ['metricLogs', 'metricId', 'metricDefinitions', 'metric'], ...['habits', 'metricDefinitions', 'timeEntries', 'todoItems', 'timetableBlocks'].map((name): [string, string, string, string] => [name, 'categoryId', 'categories', 'category'])];

const nowOf = async (op: Op) => (op.table === 'settings' ? ((await db.table('settings').get('settings')) as Row | undefined)?.[op.key] : db.table(op.table).get(op.key));

/** Why it cannot be taken back or put back now, or nothing. */
export async function stuck(step: Step) {
  const from = step.off ? 'before' : 'after', to = step.off ? 'after' : 'before', main = step.ops.filter((op) => !FOLLOWS.has(op.table) && !(step.whole && op.table === 'settings'));
  const full = new Map<string, Map<string, unknown>>();
  const now = async (op: Op) => {
    if (main.length < 50 || op.table === 'settings') return nowOf(op);
    if (!full.has(op.table)) { const table = db.table(op.table), path = table.schema.primKey.keyPath as string; full.set(op.table, new Map((await table.toArray()).map((row) => [String(row[path]), row]))); }
    return full.get(op.table)!.get(op.key);
  };
  for (const op of main) if (!same(await now(op), op[from])) return newer(steps, step).length ? 'Undo the newer change first' : 'Changed again since';
  // Nothing may be left without what it belongs to.
  const own = new Set(main.map(at)), coming = new Map(main.map((op) => [at(op), op[to]]));
  for (const [child, field, parent, word] of NEEDS) {
    const leaving = main.filter((op) => op.table === parent && !op[to]).map((op) => op.key);
    if (leaving.length && await db.table(child).filter((row) => leaving.includes(row[field]) && !own.has(`${child}|${row.id}`)).count()) return word === 'category' ? 'Something is filed under it now' : 'It has other entries now';
    for (const key of new Set(main.filter((op) => op.table === child && op[to]).map((op) => String((op[to] as Row)[field] ?? '')))) if (key && !(coming.has(`${parent}|${key}`) ? coming.get(`${parent}|${key}`) : await db.table(parent).get(key))) return `Its ${word} is gone`;
  }
  return '';
}

/** Takes a step back, or puts it back. Returns why not, if it could not. */
let busy = false;
export async function flip(step: Step): Promise<string> {
  if (busy) return 'Just a moment';
  busy = true;
  try {
    return await quiet(async () => {
      const tables = db.tables.filter((table) => table.name !== 'carried');
      return db.transaction('rw', tables, async () => {
        const why = await stuck(step);
        if (why) return why;
        const when = new Date().toISOString(), to = step.off ? 'after' : 'before', sign = step.off ? 1 : -1;
        const puts = new Map<string, Row[]>(), drops = new Map<string, string[]>(), fields: Row = {};
        for (const op of step.ops) {
          if (op.table === 'userStats') continue;
          if (op.table === 'settings') { fields[op.key] = op[to]; continue; }
          const row = op[to] as Row | undefined;
          // The time is new, so another device takes it as the last word.
          if (row) puts.set(op.table, [...(puts.get(op.table) ?? []), 'updatedAt' in row ? { ...row, updatedAt: when } : row]); else drops.set(op.table, [...(drops.get(op.table) ?? []), op.key]);
        }
        for (const [name, keys] of drops) await db.table(name).bulkDelete(keys);
        for (const [name, rows] of puts) await db.table(name).bulkPut(rows);
        if (Object.keys(fields).length) await db.table('settings').update('settings', fields);
        const stats = (await db.table('userStats').get('stats')) as UserStats | undefined;
        if (stats) {
          for (const op of step.ops) if (op.table === 'userStats') { const field = op.key as (typeof TOTALS)[number]; stats[field] = Math.max(0, stats[field] + sign * (op.by ?? 0)); }
          const level = getLevelInfo(stats.totalXP);
          await db.table('userStats').put({ ...stats, currentLevel: level.level, currentRank: level.currentRank, achievementsUnlocked: await db.table('achievements').filter((row) => Boolean(row.unlockedAt)).count(), updatedAt: when });
        }
        return '';
      });
    }).then(async (why) => {
      if (!why) { step.off = step.off ? undefined : Date.now(); await keep(step); clearOffers(); }
      return why;
    });
  } catch (error) { console.error('Undo', error); return 'That did not work, and nothing was changed'; } finally { busy = false; }
}
/** Messages that still offer an Undo speak of what was there before. */
export const clearOffers = () => window.dispatchEvent(new Event('lifexp-undone'));

/** Takes the last thing back, or puts the last one back. Nothing if there is none. */
export async function flipLast(redo = false): Promise<{ say: string; why: string } | undefined> {
  await settleAll();
  const step = redo ? steps.filter((item) => item.off).sort((a, b) => b.off! - a.off!)[0] : steps.filter((item) => !item.off).at(-1);
  return step && { why: await flip(step), say: step.say };
}
export async function listSteps() {
  await settleAll();
  await load();
  return Promise.all([...steps].reverse().map(async (step) => ({ step, day: dateKey(new Date(step.at)), why: await stuck(step) })));
}
