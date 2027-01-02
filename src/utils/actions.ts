/**
 * The logging actions shared by Today, Habits and Planner, so a check on any
 * screen writes the same records and pays the same XP.
 */
import type { Table } from 'dexie';
import { db, addXP, claimQuest, updateStats, uuid } from '../db/lifexpDb';
import type { Category, Habit, MetricDefinition, MetricLog, Quest, Reward, TimeEntry, TimetableBlock, TodoItem, TodoRepeat, WeightUnit, XPTransaction } from '../types';
import { blockMinutes, changeFrom, firstOn, ruleFor, runsOver, startSeries, type Turns } from './blocks';
import { addDaysToKey, dateKey, dayOf, todayKey } from './dates';
import { num, unitFor } from './format';
import { freeColor } from './looks';
import { HABIT_IDEAS, QUIT_IDEAS, ideaFor, makeHabit } from '../data/ideas';
import { guessCategory } from './analytics';
import type { ChallengeIdea } from '../data/challenges';
import { DARE_XP, MOST, otherDare, worth, type Dare } from './challenges';
import { marksOf } from './habits';
import { WEIGHT_UNIT, amount, isCounter, isTap, nameKey, shownName, valueOf, wayOf } from './insights';
import { hasTag, tagKey, tagsOf, withTags } from './tags';
import { focusLeft, getFocus, getStopwatch, setFocus, setStopwatch, type Focus } from './timer';
import { reflectionId, type Period } from './review';
import { PRIORITY_XP, dueOf, nextDue } from './todos';
import { convertWeight, isWeightUnit } from './units';

/**
 * Log a habit, or part of one. The day counts as done when the count reaches the target, and
 * that is when it earns XP, once. Filling in a past day keeps the record right but earns none.
 */
export async function logHabit(habit: Habit, options: { count?: number; skipped?: boolean; date?: string } = {}) {
  const { skipped = false, date = todayKey() } = options, isToday = date === todayKey();
  return db.transaction('rw', [db.habitCompletions, db.userStats, db.xpTransactions, db.settings], async () => {
    const rows = (await db.habitCompletions.where('habitId').equals(habit.id).toArray()).filter((row) => row.date === date);
    const before = marksOf(habit, rows).get(date), sofar = before?.count ?? 0;
    if (before?.done && (skipped || options.count === undefined)) return { xp: 0, done: true, count: sofar };
    const count = skipped ? 0 : options.count ?? Math.max(1, habit.targetCount - sofar);
    const done = !skipped && !before?.done && sofar + count >= habit.targetCount;
    const xp = done && isToday && !rows.some((row) => row.xpEarned > 0) ? habit.xpReward : 0;
    const now = new Date().toISOString();
    if (!skipped) await db.habitCompletions.bulkDelete(rows.filter((row) => row.skipped && !row.slip).map((row) => row.id));
    await db.habitCompletions.add({ id: uuid('hc_'), habitId: habit.id, date, completedAt: skipped || !isToday ? undefined : now, count, target: habit.targetCount, notes: '', skipped, xpEarned: xp, createdAt: now });
    const part = `${count} ${unitFor(count, habit.unit)} of ${habit.name}`;
    await addXP(xp, skipped ? 'skip' : 'habit', habit.id, skipped ? `Skipped ${habit.name}` : done ? `Completed ${habit.name}` : part);
    return { xp: (await db.settings.get('settings'))?.xpEnabled === false ? 0 : xp, done: done || Boolean(before?.done), count: sofar + count };
  });
}

/** Take back a day: its records go, and so does the XP they earned. */
export async function clearHabitDay(habit: Habit, date = todayKey()) {
  await db.transaction('rw', [db.habitCompletions, db.userStats, db.xpTransactions], async () => {
    const rows = (await db.habitCompletions.where('habitId').equals(habit.id).toArray()).filter((row) => row.date === date && !row.slip);
    const savedWith = (at: string) => rows.some((row) => Math.abs(Date.parse(row.createdAt) - Date.parse(at)) < 2000);
    await db.habitCompletions.bulkDelete(rows.map((row) => row.id));
    const paid = (await db.xpTransactions.where('sourceId').equals(habit.id).toArray()).filter((row) => ['habit', 'skip'].includes(row.sourceType) && (dateKey(row.createdAt) === date || savedWith(row.createdAt)));
    await takeBackXP(paid);
  });
}

/** Remove XP records and what they added to the totals. */
async function takeBackXP(rows: XPTransaction[]) {
  if (!rows.length) return;
  await db.xpTransactions.bulkDelete(rows.map((row) => row.id));
  const stats = await db.userStats.get('stats');
  if (!stats) return;
  const amount = rows.reduce((sum, row) => sum + row.amount, 0), coins = rows.reduce((sum, row) => sum + Math.max(0, Math.floor(row.amount / 10)), 0);
  await updateStats({ totalXP: Math.max(0, stats.totalXP - amount), coins: Math.max(0, stats.coins - coins) });
}

/** Save the order and the groups of the habits. Only the ones that changed are written, so only those are sent to other devices. */
export async function arrangeHabits(items: { id: string; group?: string }[]) {
  await db.transaction('rw', db.habits, async () => {
    const now = new Date().toISOString();
    for (const [order, { id, group }] of items.entries()) {
      const habit = await db.habits.get(id);
      if (habit && (habit.order !== order || (habit.group ?? '') !== (group ?? ''))) await db.habits.update(id, { order, group: group || undefined, updatedAt: now });
    }
  });
}

/** "Going well today" on a habit being broken. It counts the day for the streak and changes nothing else. */
export async function logClean(habit: Habit, date = todayKey()) {
  const now = new Date().toISOString();
  await db.transaction('rw', [db.habitCompletions, db.userStats, db.xpTransactions, db.settings], async () => {
    if (await db.habitCompletions.where('habitId').equals(habit.id).filter((row) => row.date === date && (Boolean(row.clean) || Boolean(row.slip))).count()) return;
    await db.habitCompletions.add({ id: uuid('hc_'), habitId: habit.id, date, completedAt: date === todayKey() ? now : undefined, count: 0, notes: '', skipped: true, clean: true, xpEarned: 0, createdAt: now });
    await addXP(0, 'skip', habit.id, `A good day without ${habit.name}`);
  });
}

/** A habit you are breaking happened. No XP is lost: writing it down is the useful part. */
export async function logSlip(habit: Habit, { date = todayKey(), note = '' }: { date?: string; note?: string } = {}) {
  const now = new Date().toISOString();
  // The day was not a good one after all.
  await db.habitCompletions.where('habitId').equals(habit.id).filter((row) => row.date === date && Boolean(row.clean)).delete();
  await db.habitCompletions.add({ id: uuid('hc_'), habitId: habit.id, date, completedAt: date === todayKey() ? now : undefined, count: 0, notes: note, skipped: true, slip: true, xpEarned: 0, createdAt: now });
  await addXP(0, 'slip', habit.id, `A slip on ${habit.name}`);
}

/** Write about a day. An empty note on an ordinary day leaves nothing behind. */
/** A habit begun by typing it: one to break, or one for some days of the week. */
export async function beginHabit({ name, quit, days }: { name: string; quit?: boolean; days?: number[] }, categories: Category[]) {
  const idea = (quit ? QUIT_IDEAS : HABIT_IDEAS).find((one) => one.name.toLowerCase() === name.toLowerCase());
  const habit = makeHabit(idea ?? { name, icon: quit ? 'Flame' : 'CalendarCheck', color: quit ? '#64748b' : '#f97316', category: 'Custom', kind: quit ? 'quit' : 'build' }, categories);
  if (!idea) habit.categoryId = guessCategory(categories, name, 'Custom');
  if (days) Object.assign(habit, { tally: undefined, unit: 'times', frequency: { type: 'specificDays', days } });
  await db.habits.add(habit);
  return habit;
}

export async function saveDayNote(date: string, change: { text?: string; off?: boolean }) {
  await db.transaction('rw', db.dayNotes, async () => {
    const next = { date, text: '', ...(await db.dayNotes.get(date)), ...change, updatedAt: new Date().toISOString() };
    if (!next.text.trim() && !next.off) await db.dayNotes.delete(date);
    else await db.dayNotes.put(next);
  });
}
/** Days off do not break a streak or count as missed. */
export async function setDaysOff(from: string, to: string, off = true) {
  let days = 0;
  for (let day = from; day <= to && days < 366; day = addDaysToKey(day, 1), days += 1) await saveDayNote(day, { off });
  return days;
}

/** What the person is told they earned: nothing while XP is off. */
const shown = async (xp: number) => ((await db.settings.get('settings'))?.xpEnabled === false ? 0 : xp);

/** Tick a to-do. A repeating one leaves the next in its place. */
export async function completeTodo(todo: TodoItem) {
  const now = new Date().toISOString();
  return db.transaction('rw', [db.todoItems, db.userStats, db.xpTransactions, db.settings], async () => {
    // The list on screen may be a moment behind, so ask the record itself.
    if ((await db.todoItems.get(todo.id))?.status === 'completed') return 0;
    await db.todoItems.update(todo.id, { status: 'completed', completedChecklist: todo.checklist, completedAt: now, updatedAt: now });
    if (todo.repeat && !(await db.todoItems.filter((next) => next.follows === todo.id).count())) {
      const from = dueOf(todo) || todayKey(), anchor = todo.anchor ?? from, due = nextDue(from, todo.repeat, todayKey(), anchor, todo.every);
      await db.todoItems.add({ ...todo, id: uuid('todo_'), status: 'open', completedChecklist: [], completedAt: undefined, dueDate: due, scheduledDate: due, anchor, follows: todo.id, createdAt: now, updatedAt: now });
    }
    await addXP(todo.xpReward, 'todo', todo.id, `Completed to-do: ${todo.title}`);
    return shown(todo.xpReward);
  });
}

/** Untick a to-do: its XP goes, and so does the repeat it left if that is untouched. */
export async function reopenTodo(todo: TodoItem) {
  await db.transaction('rw', [db.todoItems, db.userStats, db.xpTransactions], async () => {
    await db.todoItems.update(todo.id, { status: 'open', completedAt: undefined, updatedAt: new Date().toISOString() });
    await db.todoItems.filter((next) => next.follows === todo.id && next.status === 'open').delete();
    await takeBackXP(await db.xpTransactions.where('sourceId').equals(todo.id).filter((row) => row.sourceType === 'todo').toArray());
  });
}

export type TodoDraft = Pick<TodoItem, 'title' | 'description' | 'categoryId' | 'priority' | 'checklist'> & { due: string; repeat?: TodoRepeat; every?: number; time?: string };
export async function saveTodo(draft: TodoDraft, old?: TodoItem) {
  const { due, repeat, time, every, ...rest } = draft, now = new Date().toISOString(), xpReward = old?.priority === draft.priority ? old.xpReward : PRIORITY_XP[draft.priority];
  const fields = {
    ...rest, dueDate: due || undefined, scheduledDate: due || undefined, repeat, every: repeat && every && every > 1 ? every : undefined, dueTime: (due && time) || undefined, xpReward, coinReward: Math.max(1, Math.floor(xpReward / 10)), updatedAt: now,
    anchor: old && old.repeat === repeat && (old.every ?? 1) === (every ?? 1) && dueOf(old) === due ? old.anchor : undefined,
    completedChecklist: old?.completedChecklist.filter((step) => draft.checklist.includes(step)) ?? [],
  };
  if (old) await db.todoItems.put({ ...old, ...fields });
  else await db.todoItems.add({ ...fields, id: uuid('todo_'), status: 'open', tags: [], createdAt: now });
}
export async function moveTodos(todos: TodoItem[], due: string) {
  const updatedAt = new Date().toISOString();
  await db.todoItems.bulkPut(todos.map((todo) => ({ ...todo, dueDate: due || undefined, scheduledDate: due || undefined, anchor: todo.repeat ? todo.anchor ?? (dueOf(todo) || undefined) : undefined, dueTime: due ? todo.dueTime : undefined, updatedAt })));
}

export async function finishBlock(block: TimetableBlock, status: 'completed' | 'skipped') {
  const now = new Date().toISOString(), done = status === 'completed';
  return db.transaction('rw', [db.timetableBlocks, db.userStats, db.xpTransactions, db.settings], async () => {
    const saved = await db.timetableBlocks.get(block.id);
    if (saved?.status === status || (!saved && !block.on)) return 0;
    // A day of a repeating block is saved the first time something happens to it.
    await db.timetableBlocks.put({ ...(saved ?? { ...block, createdAt: now }), status, completedAt: done ? now : undefined, actualMinutes: done ? blockMinutes(saved ?? block) : undefined, updatedAt: now });
    if (!done) return 0;
    // A night shift ends after the day it belongs to has.
    const xp = block.date === todayKey() || (block.date === addDaysToKey(todayKey(), -1) && runsOver(block)) ? block.xpReward : 0;
    await addXP(xp, 'timetable', block.id, `Completed timetable block: ${block.title}`);
    return shown(xp);
  });
}
export async function reopenBlock(block: TimetableBlock) {
  await db.transaction('rw', [db.timetableBlocks, db.userStats, db.xpTransactions], async () => {
    await db.timetableBlocks.update(block.id, { status: 'planned', completedAt: undefined, actualMinutes: undefined, updatedAt: new Date().toISOString() });
    await takeBackXP(await db.xpTransactions.where('sourceId').equals(block.id).filter((row) => row.sourceType === 'timetable').toArray());
  });
}

export type BlockDraft = Pick<TimetableBlock, 'title' | 'description' | 'categoryId' | 'date' | 'startTime' | 'endTime' | 'todoIds'>;
/** Save a block. `days` are the weekdays it repeats on; `later` changes this and every later one of a series, and otherwise only this one. */
export async function saveBlock(draft: BlockDraft, old?: TimetableBlock, { days = [], later = false, turns }: { days?: number[]; later?: boolean; turns?: Turns } = {}) {
  const now = new Date().toISOString(), today = todayKey(), { date, ...content } = draft;
  const fields = { ...content, xpReward: old && old.startTime === draft.startTime && old.endTime === draft.endTime ? old.xpReward : Math.max(15, Math.round(blockMinutes(draft) / 2)) };
  await db.transaction('rw', db.timetableBlocks, async () => {
    const rows = await db.timetableBlocks.toArray(), saved = old && (rows.find((row) => row.id === old.id) ?? old);
    if (saved && ruleFor(rows, saved)) {
      if (!later) { await db.timetableBlocks.put({ ...saved, ...fields, date, updatedAt: now }); return; }
      const { put, remove } = changeFrom(rows, saved, { fields, days, date: date === saved.date ? undefined : date, turns }, now);
      await db.timetableBlocks.bulkDelete(remove);
      await db.timetableBlocks.bulkPut(put);
      return;
    }
    const block: TimetableBlock = { id: uuid('block_'), repeat: 'none', status: 'planned', notes: '', createdAt: now, ...saved, ...fields, date, updatedAt: now };
    // A series starts on one of its own days. A day that is over stays where it was.
    await db.timetableBlocks.put(days.length ? startSeries({ ...block, date: date < today ? date : firstOn(date, days) }, days, today, turns) : block);
  });
}
/** Delete a block. One day taken out of a series leaves a note that it is gone, so it does not come back. */
export async function deleteBlock(block: TimetableBlock, later = false) {
  const now = new Date().toISOString();
  await db.transaction('rw', db.timetableBlocks, async () => {
    const rows = await db.timetableBlocks.toArray(), saved = rows.find((row) => row.id === block.id) ?? block;
    if (!ruleFor(rows, saved)) { await db.timetableBlocks.delete(block.id); return; }
    if (!later) { await db.timetableBlocks.put({ ...saved, status: 'skipped', gone: true, updatedAt: now }); return; }
    const { put, remove } = changeFrom(rows, saved, undefined, now);
    await db.timetableBlocks.bulkDelete(remove);
    await db.timetableBlocks.bulkPut(put);
  });
}
/** Put one day's blocks on another, all still to do. Links to to-dos stay behind. */
export async function copyBlocks(blocks: TimetableBlock[], date: string) {
  const now = new Date().toISOString();
  await db.transaction('rw', db.timetableBlocks, async () => {
    if (await db.timetableBlocks.where('date').equals(date).count()) return;
    await db.timetableBlocks.bulkAdd(blocks.map((block) => ({ ...block, id: uuid('block_'), date, root: undefined, on: undefined, rule: undefined, repeat: 'none' as const, todoIds: [], status: 'planned' as const, completedAt: undefined, actualMinutes: undefined, createdAt: now, updatedAt: now })));
  });
}

export type TimeDraft = Pick<TimeEntry, 'title' | 'categoryId' | 'startTime' | 'endTime' | 'durationMinutes' | 'mode' | 'tags' | 'notes'>;
/** Save tracked time. The id makes sure two open tabs save one session once. Returns undefined if it was already there. */
export async function saveTime(draft: TimeDraft, { id = uuid('time_'), xp }: { id?: string; xp?: number } = {}) {
  const now = new Date().toISOString(), focus = draft.mode === 'focus', tables = [db.timeEntries, db.userStats, db.xpTransactions, db.settings];
  // Filling in an earlier day keeps the record right but is no way to farm XP.
  const earned = dayOf(draft.endTime) === todayKey() ? xp ?? Math.max(5, Math.round(draft.durationMinutes / 5)) : 0;
  return db.transaction('rw', tables, async () => {
    if (await db.timeEntries.get(id)) return undefined;
    await db.timeEntries.add({ ...draft, id, timerMode: draft.mode, createdAt: now, updatedAt: now });
    await addXP(earned, focus ? 'focus' : 'time', id, `Tracked ${draft.title}`);
    await updateStats({ timeMinutesTracked: ((await db.userStats.get('stats'))?.timeMinutesTracked ?? 0) + draft.durationMinutes });
    return shown(earned);
  });
}
const addMinutes = async (minutes: number) => updateStats({ timeMinutesTracked: Math.max(0, ((await db.userStats.get('stats'))?.timeMinutesTracked ?? 0) + minutes) });
export async function editTime(entry: TimeEntry, draft: TimeDraft) {
  await db.transaction('rw', [db.timeEntries, db.userStats], async () => {
    await db.timeEntries.put({ ...entry, ...draft, updatedAt: new Date().toISOString() });
    await addMinutes(draft.durationMinutes - entry.durationMinutes);
  });
}
/** Delete tracked time, with the XP it earned. */
export async function deleteTime(entry: TimeEntry) {
  await db.transaction('rw', [db.timeEntries, db.userStats, db.xpTransactions], async () => {
    await db.timeEntries.delete(entry.id);
    await addMinutes(-entry.durationMinutes);
    await takeBackXP(await db.xpTransactions.where('sourceId').equals(entry.id).filter((row) => ['time', 'focus'].includes(row.sourceType)).toArray());
  });
}

/**
 * Save a focus session as far as it got. When the time ran out while the app was closed it ends
 * when it should have, not when the app was opened again.
 */
export async function saveFocus(focus: Focus, now = Date.now()) {
  const left = focusLeft(focus, now), minutes = Math.round((focus.minutes * 60 - left) / 60), full = left === 0;
  if (minutes < 1) return undefined;
  const end = focus.phase === 'focus' ? Math.min(now, focus.endAt) : now;
  const xp = await saveTime({ title: focus.title, categoryId: focus.categoryId, startTime: focus.startedAt, endTime: new Date(end).toISOString(), durationMinutes: minutes, mode: 'focus', tags: ['focus'], notes: '' }, { id: focus.id, xp: full ? Math.max(10, minutes) : minutes });
  return xp === undefined ? undefined : { xp, minutes, full, end };
}

/**
 * Delete an entry, with the XP it earned if that was today. Returns the way back: the very same
 * record and XP, once, however often it is asked.
 */
export async function deleteMetricLog(log: Pick<MetricLog, 'id'>) {
  const tables = [db.metricLogs, db.userStats, db.xpTransactions];
  const gone = await db.transaction('rw', tables, async () => {
    // Someone may have deleted it already, or changed it since it was drawn.
    const own = await db.metricLogs.get(log.id);
    if (!own) return undefined;
    await db.metricLogs.delete(own.id);
    const made = Date.parse(own.createdAt), away = (row: XPTransaction) => Math.abs(Date.parse(row.createdAt) - made);
    const paid = (await db.xpTransactions.where('sourceId').equals(own.metricId).toArray()).filter((row) => row.sourceType === 'metric' && away(row) < 2000).sort((a, b) => away(a) - away(b)).slice(0, 1);
    await takeBackXP(paid);
    return { own, paid };
  });
  return async () => {
    if (!gone) return;
    await db.transaction('rw', tables, async () => {
      if (await db.metricLogs.get(gone.own.id)) return;
      await db.metricLogs.add(gone.own);
      await giveBackXP(gone.paid);
    });
  };
}
/** The other way round from `takeBackXP`: the same records again, and what they add to the totals. */
async function giveBackXP(rows: XPTransaction[]) {
  const have = await db.xpTransactions.bulkGet(rows.map((row) => row.id)), missing = rows.filter((_, i) => !have[i]), stats = await db.userStats.get('stats');
  if (!missing.length || !stats) return;
  await db.xpTransactions.bulkAdd(missing);
  await updateStats({ totalXP: stats.totalXP + missing.reduce((sum, row) => sum + row.amount, 0), coins: stats.coins + missing.reduce((sum, row) => sum + Math.max(0, Math.floor(row.amount / 10)), 0) });
}

export type LogDraft = { /** Given when the caller wants to find it again. */ id?: string; value: MetricLog['value']; note?: string; at?: Date; tags?: string[]; /** The person's own tags. Left out, an entry keeps the ones it has. */ own?: string[] };

/** Save a metric log. Entries for a past day are kept but earn no XP, so filling in history is never a way to farm it. */
export async function logMetric(metric: MetricDefinition, { id = uuid('ml_'), value, note = '', at = new Date(), tags = [], own = [] }: LogDraft) {
  const date = dayOf(at);
  const xp = date === todayKey() ? 8 : 0;
  return db.transaction('rw', [db.metricLogs, db.userStats, db.xpTransactions, db.settings], async () => {
    await db.metricLogs.add({
      id,
      metricId: metric.id,
      timestamp: at.toISOString(),
      date,
      value,
      note,
      tags: withTags([wayOf(metric) === 'daily' ? 'daily-summary' : 'event', ...tags], own),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await addXP(xp, 'metric', metric.id, `Logged ${metric.name}`);
    const settings = await db.settings.get('settings');
    const stats = await db.userStats.get('stats');
    await updateStats({ metricsLogged: (stats?.metricsLogged ?? 0) + 1 });
    return settings?.xpEnabled === false ? 0 : xp;
  });
}

export async function editMetricLog(log: MetricLog, { value, note = '', at = new Date(log.timestamp), tags = [], own = tagsOf(log) }: LogDraft) {
  await db.metricLogs.update(log.id, {
    value, note, timestamp: at.toISOString(), date: dayOf(at),
    tags: withTags([...log.tags.filter((tag) => !tag.startsWith('type:')), ...tags], own),
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Give a tag another name everywhere, or none. A name already in use joins the two. Returns how many
 * entries it changed, and the way back.
 */
export async function renameTag(from: string, to: string) {
  const was: { id: string; tags: string[] }[] = [], stamp = new Date().toISOString();
  await db.transaction('rw', db.metricLogs, async () => {
    const rows = await db.metricLogs.filter((log) => hasTag(log, from)).toArray();
    was.push(...rows.map(({ id, tags }) => ({ id, tags })));
    await db.metricLogs.bulkPut(rows.map((log) => ({ ...log, tags: withTags(log.tags, tagsOf(log).map((name) => (tagKey(name) === tagKey(from) ? to : name))), updatedAt: stamp })));
  });
  const undo = () => db.transaction('rw', db.metricLogs, async () => {
    const rows = await db.metricLogs.bulkGet(was.map((row) => row.id)), updatedAt = new Date().toISOString();
    // Only this one tag goes back. Whatever else was changed since stays changed.
    await db.metricLogs.bulkPut(rows.flatMap((log, i) => {
      if (!log || (hasTag(log, from) && tagKey(from) !== tagKey(to))) return [];
      if (log.updatedAt === stamp) return [{ ...log, tags: was[i].tags, updatedAt }];
      const joined = tagKey(from) !== tagKey(to) && hasTag(was[i], to), spelled = tagsOf(was[i]).find((name) => tagKey(name) === tagKey(from))!;
      return [{ ...log, tags: withTags(log.tags, [...tagsOf(log).filter((name) => joined || tagKey(name) !== tagKey(to)), spelled]), updatedAt }];
    }));
  });
  return { count: was.length, undo };
}

/** Hide a metric, or show it again. Its entries stay. */
export const hideMetric = (metric: Pick<MetricDefinition, 'id'>, archived = true) => db.metricDefinitions.update(metric.id, { archived, updatedAt: new Date().toISOString() });

/** What is asked before a metric goes for good. */
export const sureToDelete = (name: string, entries: number) => (entries ? `Delete ${name} and its ${entries === 1 ? '1 entry' : `${num(entries)} entries`}? To keep ${entries === 1 ? 'it' : 'them'}, hide it instead.` : `Delete ${name}? It has no entries.`);

/** Delete a metric and every entry in it. The XP earned with it stays, as it does for a habit. Returns the way back. */
export async function deleteMetric(metric: Pick<MetricDefinition, 'id'>) {
  const gone = await db.transaction('rw', [db.metricDefinitions, db.metricLogs], async () => {
    const own = await db.metricDefinitions.get(metric.id), logs = await db.metricLogs.where('metricId').equals(metric.id).toArray();
    await db.metricLogs.bulkDelete(logs.map((log) => log.id));
    await db.metricDefinitions.delete(metric.id);
    return { own, logs };
  });
  const undo = () => db.transaction('rw', [db.metricDefinitions, db.metricLogs], async () => {
    if (!gone.own || await db.metricDefinitions.get(metric.id)) return;
    await db.metricDefinitions.add(gone.own);
    await db.metricLogs.bulkPut(gone.logs);
  });
  return { count: gone.logs.length, undo };
}

/** Put metrics in this order. Only the ones that move are written. */
export async function orderMetrics(ids: string[]) {
  const updatedAt = new Date().toISOString();
  await db.transaction('rw', db.metricDefinitions, async () => {
    for (const [order, id] of ids.entries()) if ((await db.metricDefinitions.get(id))?.order !== order) await db.metricDefinitions.update(id, { order, updatedAt });
  });
}
/** The person's own order first. What they never placed comes after, and says nothing here. */
export const byPlace = (a: Pick<MetricDefinition, 'order'>, b: Pick<MetricDefinition, 'order'>) => (a.order ?? 1e6) - (b.order ?? 1e6);

/** Start keeping something new, or show it again if it is only hidden. */
export async function trackMetric(draft: Pick<MetricDefinition, 'name' | 'type' | 'unit'>) {
  return db.transaction('rw', [db.metricDefinitions, db.categories], async () => {
    const found = await db.metricDefinitions.filter((metric) => nameKey(metric.name) === nameKey(draft.name)).first(), now = new Date().toISOString();
    if (found) { if (found.archived) await db.metricDefinitions.update(found.id, { archived: false, updatedAt: now }); return { ...found, archived: false }; }
    const categories = await db.categories.toArray(), home = (categories.find((category) => category.name === 'Health') ?? categories[0])?.id;
    const [, , icon = 'Activity', color = freeColor((await db.metricDefinitions.toArray()).map((metric) => metric.color))] = ideaFor(draft.name) ?? [];
    const metric: MetricDefinition = { ...draft, id: uuid('metric_'), description: '', categoryId: home, icon, color, goalDirection: 'none', quickLogEnabled: true, logMode: 'both', createdAt: now, updatedAt: now, archived: false };
    await db.metricDefinitions.add(metric);
    return metric;
  });
}

/** Give something a button to count with. False if it is already kept in a way that cannot be counted, such as 1 to 10. */
export async function startCounting(name: string) {
  const idea = ideaFor(name);
  return db.transaction('rw', [db.metricDefinitions, db.categories], async () => {
    const found = await db.metricDefinitions.filter((metric) => nameKey(metric.name) === nameKey(name)).first();
    if (found && !isCounter({ ...found, archived: false, quickLogEnabled: true })) return false;
    const metric = await trackMetric({ name: idea?.[0] ?? name.trim(), type: 'number', unit: (!idea?.[4] && idea?.[1]) || 'times' });
    if (!metric.quickLogEnabled) await db.metricDefinitions.update(metric.id, { quickLogEnabled: true, updatedAt: new Date().toISOString() });
    return true;
  });
}

/** What has a button to count with, in an order that stays put: a button must not move under the finger. */
export const countersOf = (metrics: MetricDefinition[]) => metrics.filter(isCounter).sort((a, b) => byPlace(a, b) || a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));

/**
 * Does this number look like a slip of the finger? A weight more than 15% away from the nearest one
 * in time, or another reading three times as high or low, such as 9.07 after 90.8. Returns the words
 * to ask with, and the number meant if the point only moved. Asked once, and never refused.
 */
export async function oddReading(metric: MetricDefinition, value: MetricLog['value'], { at = new Date(), except, unit = metric.unit }: { at?: Date; except?: string; unit?: string } = {}) {
  if (typeof value !== 'number' || wayOf(metric) !== 'measure' || ['scale', 'rating', 'time'].includes(metric.type)) return undefined;
  const others = (await db.metricLogs.where('metricId').equals(metric.id).toArray()).filter((log) => log.id !== except && Number(valueOf(log, metric)) > 0);
  const away = (log: MetricLog) => Math.abs(Date.parse(log.timestamp) - at.getTime());
  const near = others.sort((a, b) => away(a) - away(b))[0], weight = WEIGHT_UNIT.test(metric.unit);
  if (!near) return undefined;
  const other = isWeightUnit(metric.unit) ? convertWeight(valueOf(near, metric)!, metric.unit, unit) : valueOf(near, metric)!;
  const far = (a: number) => (weight ? Math.abs(a - other) / other > 0.15 : a > other * 3 || a < other / 3);
  if (!far(value)) return undefined;
  const meant = [value * 10, value / 10].map((number) => Math.round(number * 100) / 100).find((number) => !far(number));
  return { text: `${amount(value, unit, 2)}? ${Date.parse(near.timestamp) <= at.getTime() ? 'Last time was' : 'The next one is'} ${num(other, 2)}.`, meant };
}

/** Change the unit weight is kept in, and convert what is already logged. */
export async function changeWeightUnit(to: WeightUnit) {
  return db.transaction('rw', db.metricDefinitions, db.metricLogs, db.settings, async () => {
    const metrics = await db.metricDefinitions.filter((metric) => /^(lbs?|kgs?)$/i.test(metric.unit) && metric.unit !== to).toArray();
    await db.settings.update('settings', { weightUnit: to });
    for (const metric of metrics) {
      const convert = (value: number) => convertWeight(value, metric.unit, to);
      await db.metricDefinitions.update(metric.id, { unit: to, ...(metric.targetMax ? { targetMin: convert(metric.targetMax), targetMax: convert(metric.targetMax) } : {}) });
      await db.metricLogs.where('metricId').equals(metric.id).modify((log) => { if (Number.isFinite(Number(log.value)) && log.value !== '') log.value = convert(Number(log.value)); });
    }
    return metrics.length;
  });
}

/** The metrics to offer on Today: in the person's own order if they made one, else what they log most, then the everyday ones. */
export function quickMetrics(metrics: MetricDefinition[], logs: MetricLog[], limit = 6) {
  const since = Date.now() - 30 * 86400000, used = new Map<string, number>();
  logs.forEach((log) => { if (Date.parse(log.timestamp) > since) used.set(log.metricId, (used.get(log.metricId) ?? 0) + 1); });
  const everyday = ['Weight', 'Poops', 'Water intake', 'Mood', 'Sleep hours', 'Energy'];
  const rank = (metric: MetricDefinition) => (everyday.indexOf(shownName(metric.name)) + 1 || 99);
  return metrics.filter((metric) => !metric.archived && metric.quickLogEnabled)
    .sort((a, b) => byPlace(a, b) || (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0) || rank(a) - rank(b) || a.name.localeCompare(b.name)).slice(0, limit);
}

export { isTap };

/** What someone wrote about a week, a month or a year. Empty words leave nothing behind. */
export async function saveReflection(period: Period, text: string) {
  const id = reflectionId(period);
  if (!text.trim()) return db.reports.delete(id);
  await db.reports.put({ id, title: period.label, rangeStart: period.start, rangeEnd: period.end, payload: { text }, createdAt: new Date().toISOString() });
}

/* ---------- Rewards ---------- */
export type RewardDraft = Pick<Reward, 'name' | 'cost' | 'icon'>;
export async function saveReward(draft: RewardDraft, reward?: Reward) {
  const now = new Date().toISOString();
  await db.rewards.put({ id: uuid('rw_'), taken: [], createdAt: now, ...reward, ...draft, updatedAt: now });
}
/** Pay for a reward. Returns false when there are too few coins, so two quick taps cannot overspend. */
export async function takeReward(reward: Reward) {
  return db.transaction('rw', [db.rewards, db.userStats], async () => {
    const stats = await db.userStats.get('stats'), own = await db.rewards.get(reward.id);
    if (!stats || !own || stats.coins < own.cost) return false;
    const now = new Date().toISOString();
    await db.rewards.put({ ...own, taken: [...own.taken, { at: now, cost: own.cost }], updatedAt: now });
    await db.userStats.put({ ...stats, coins: stats.coins - own.cost, updatedAt: now });
    return true;
  });
}
/** Give one back and return its coins. */
export async function returnReward(reward: Reward, at: string) {
  await db.transaction('rw', [db.rewards, db.userStats], async () => {
    const stats = await db.userStats.get('stats'), own = await db.rewards.get(reward.id), one = own?.taken.find((item) => item.at === at);
    if (!stats || !own || !one) return;
    const now = new Date().toISOString();
    await db.rewards.put({ ...own, taken: own.taken.filter((item) => item !== one), updatedAt: now });
    await db.userStats.put({ ...stats, coins: stats.coins + one.cost, updatedAt: now });
  });
}
/** A reward that was enjoyed stays in the history, hidden. One never taken just goes. */
export const removeReward = (reward: Reward) => (reward.taken.length ? db.rewards.update(reward.id, { archived: true, updatedAt: new Date().toISOString() }) : db.rewards.delete(reward.id));

/* ---------- Challenges ---------- */
const stamp = () => new Date().toISOString();
/** Take one on. Returns what is in the way, or the new record. */
export async function startChallenge(idea: ChallengeIdea): Promise<Quest | string> {
  return db.transaction('rw', db.quests, async () => {
    const open = await db.quests.filter((row) => row.type === 'challenge' && row.status === 'open').toArray();
    if (open.some((row) => row.key === idea.key)) return 'You are already on this one.';
    if (open.length >= MOST) return `${MOST} at once is plenty. Finish or drop one first.`;
    const today = todayKey(), at = stamp(), again = await db.quests.get(`ch_${idea.key}_${today}`);
    const row: Quest = { id: again ? `ch_${idea.key}_${today}_${uuid()}` : `ch_${idea.key}_${today}`, type: 'challenge', key: idea.key, title: idea.title, description: '', xpReward: worth(idea), coinReward: 0, status: 'open', date: today, marks: [], createdAt: at, updatedAt: at };
    await db.quests.put(row);
    return row;
  });
}
/** Tick a mark, or take it back. */
export async function markChallenge(id: string, mark: string, on: boolean) {
  await db.transaction('rw', db.quests, async () => {
    const row = await db.quests.get(id);
    if (!row || row.status !== 'open') return;
    const square = mark.includes('@') ? mark.slice(0, mark.indexOf('@') + 1) : '', rest = (row.marks ?? []).filter((item) => (square ? !item.startsWith(square) : item !== mark));
    await db.quests.put({ ...row, marks: on ? [...rest, mark].sort() : rest, updatedAt: stamp() });
  });
}
/** Finish one and pay for it, once. */
export async function finishChallenge(row: Quest) {
  const now = await db.transaction('rw', db.quests, async () => {
    const own = await db.quests.get(row.id);
    if (!own || own.status !== 'open') return false;
    await db.quests.put({ ...own, status: 'completed', doneAt: stamp(), updatedAt: stamp() });
    return true;
  });
  if (!now) return { claimed: false, message: 'Already finished.' };
  const paid = await claimQuest(row.id, row.xpReward, row.title);
  return { claimed: paid.claimed, message: paid.claimed ? paid.message : `${row.title}. Done.` };
}
/** Drop one. Nothing is lost but the ticks, and those come back with the undo this returns. */
export async function dropChallenge(row: Quest) {
  const own = await db.quests.get(row.id);
  await db.quests.delete(row.id);
  return async () => { if (own) await db.quests.put({ ...own, updatedAt: stamp() }); };
}
const dareRow = (dare: Dare, more: Partial<Quest>): Quest => ({ id: dare.id, type: 'dare', title: dare.title, description: '', xpReward: DARE_XP, coinReward: 0, status: 'open', date: dare.date, createdAt: stamp(), ...dare.row, updatedAt: stamp(), ...more });
export async function doDare(dare: Dare) {
  const now = await db.transaction('rw', db.quests, async () => {
    const own = await db.quests.get(dare.id);
    if (own?.status === 'completed') return false;
    await db.quests.put(dareRow({ ...dare, row: own ?? dare.row }, { status: 'completed', doneAt: stamp() }));
    return true;
  });
  if (!now) return { claimed: false, message: 'Already done.' };
  const paid = await claimQuest(dare.id, DARE_XP, 'Dare of the day');
  return { claimed: paid.claimed, message: paid.claimed ? paid.message : 'Dare done.' };
}
export const swapDare = (dare: Dare) => db.quests.put(dareRow(dare, { title: otherDare(dare.date), swapped: true }));

/* Categories */
const FILED = [db.habits, db.metricDefinitions, db.routines, db.timeEntries, db.todoItems, db.timetableBlocks] as Table<{ categoryId: string }, string>[];
export async function saveCategory(draft: Pick<Category, 'name' | 'color'>, category?: Category) {
  const now = new Date().toISOString();
  await db.categories.put(category ? { ...category, ...draft, updatedAt: now } : { id: uuid('cat_'), description: '', icon: 'Circle', xpMultiplier: 1, createdAt: now, updatedAt: now, ...draft });
}
/** Nothing is lost with a category: what was filed under it moves to another. */
export async function removeCategory(category: Category, to: string) {
  await db.transaction('rw', [db.categories, ...FILED], async () => {
    for (const table of FILED) await table.filter((row) => row.categoryId === category.id).modify({ categoryId: to });
    await db.timetableBlocks.filter((row) => row.rule?.categoryId === category.id).modify((row) => { row.rule!.categoryId = to; });
    await db.categories.delete(category.id);
  });
  const watch = getStopwatch(), focus = getFocus();
  if (watch?.categoryId === category.id) setStopwatch({ ...watch, categoryId: to });
  if (focus?.categoryId === category.id) setFocus({ ...focus, categoryId: to });
}
