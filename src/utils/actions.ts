/**
 * The logging actions shared by Today, Habits and Planner, so a check on any
 * screen writes the same records and pays the same XP.
 */
import { db, addXP, updateStats, uuid } from '../db/lifexpDb';
import type { Habit, MetricDefinition, MetricLog, TimetableBlock, TodoItem, WeightUnit, XPTransaction } from '../types';
import { addDaysToKey, dateKey, dayOf, todayKey } from './dates';
import { unitFor } from './format';
import { marksOf } from './habits';
import { isTap, wayOf } from './insights';

export function toMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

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

/** A habit you are breaking happened. No XP is lost: writing it down is the useful part. */
export async function logSlip(habit: Habit, { date = todayKey(), note = '' }: { date?: string; note?: string } = {}) {
  const now = new Date().toISOString();
  await db.habitCompletions.add({ id: uuid('hc_'), habitId: habit.id, date, completedAt: date === todayKey() ? now : undefined, count: 0, notes: note, skipped: true, slip: true, xpEarned: 0, createdAt: now });
  await addXP(0, 'slip', habit.id, `A slip on ${habit.name}`);
}

/** Write about a day. An empty note on an ordinary day leaves nothing behind. */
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

export async function completeTodo(todo: TodoItem) {
  if (todo.status === 'completed') return 0;
  await db.todoItems.update(todo.id, {
    status: 'completed',
    completedChecklist: todo.checklist,
    completedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  await addXP(todo.xpReward, 'todo', todo.id, `Completed to-do: ${todo.title}`);
  return todo.xpReward;
}

export async function finishBlock(block: TimetableBlock, status: 'completed' | 'skipped') {
  await db.timetableBlocks.update(block.id, {
    status,
    completedAt: status === 'completed' ? new Date().toISOString() : undefined,
    actualMinutes: status === 'completed' ? toMinutes(block.endTime) - toMinutes(block.startTime) : undefined,
    updatedAt: new Date().toISOString(),
  });
  if (status === 'completed') await addXP(block.xpReward, 'timetable', block.id, `Completed timetable block: ${block.title}`);
  return status === 'completed' ? block.xpReward : 0;
}

/** Delete an entry, with the XP it earned if that was today. */
export async function deleteMetricLog(log: MetricLog) {
  await db.transaction('rw', [db.metricLogs, db.userStats, db.xpTransactions], async () => {
    await db.metricLogs.delete(log.id);
    const made = Date.parse(log.createdAt);
    const paid = (await db.xpTransactions.where('sourceId').equals(log.metricId).toArray()).filter((row) => row.sourceType === 'metric' && Math.abs(Date.parse(row.createdAt) - made) < 2000);
    await takeBackXP(paid.slice(0, 1));
  });
}

export type LogDraft = { value: MetricLog['value']; note?: string; at?: Date; tags?: string[] };

/** Save a metric log. Entries for a past day are kept but earn no XP, so filling in history is never a way to farm it. */
export async function logMetric(metric: MetricDefinition, { value, note = '', at = new Date(), tags = [] }: LogDraft) {
  const date = dayOf(at);
  const xp = date === todayKey() ? 8 : 0;
  await db.metricLogs.add({
    id: uuid('ml_'),
    metricId: metric.id,
    timestamp: at.toISOString(),
    date,
    value,
    note,
    tags: [wayOf(metric) === 'daily' ? 'daily-summary' : 'event', ...tags],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  await addXP(xp, 'metric', metric.id, `Logged ${metric.name}`);
  const settings = await db.settings.get('settings');
  const stats = await db.userStats.get('stats');
  await updateStats({ metricsLogged: (stats?.metricsLogged ?? 0) + 1 });
  return settings?.xpEnabled === false ? 0 : xp;
}

export async function editMetricLog(log: MetricLog, { value, note = '', at = new Date(log.timestamp), tags = [] }: LogDraft) {
  await db.metricLogs.update(log.id, {
    value, note, timestamp: at.toISOString(), date: dayOf(at),
    tags: [...log.tags.filter((tag) => !tag.startsWith('type:')), ...tags],
    updatedAt: new Date().toISOString(),
  });
}

const KG = 0.45359237;
/** Change the unit weight is kept in, and convert what is already logged. */
export async function changeWeightUnit(to: WeightUnit) {
  const metrics = await db.metricDefinitions.filter((metric) => /^(lbs?|kgs?)$/i.test(metric.unit) && metric.unit !== to).toArray();
  await db.transaction('rw', db.metricDefinitions, db.metricLogs, db.settings, async () => {
    await db.settings.update('settings', { weightUnit: to });
    for (const metric of metrics) {
      const from = /^k/i.test(metric.unit) ? 'kg' : 'lbs';
      const convert = (value: number) => Math.round((from === to ? value : to === 'kg' ? value * KG : value / KG) * 100) / 100;
      await db.metricDefinitions.update(metric.id, { unit: to, ...(metric.targetMax ? { targetMin: convert(metric.targetMax), targetMax: convert(metric.targetMax) } : {}) });
      await db.metricLogs.where('metricId').equals(metric.id).modify((log) => { if (Number.isFinite(Number(log.value)) && log.value !== '') log.value = convert(Number(log.value)); });
    }
  });
  return metrics.length;
}

/** The metrics to offer on Today: what this person logs most, then the everyday ones. */
export function quickMetrics(metrics: MetricDefinition[], logs: MetricLog[], limit = 6) {
  const since = Date.now() - 30 * 86400000, used = new Map<string, number>();
  logs.forEach((log) => { if (Date.parse(log.timestamp) > since) used.set(log.metricId, (used.get(log.metricId) ?? 0) + 1); });
  const everyday = ['Weight', 'Poop frequency', 'Water intake', 'Mood', 'Sleep hours', 'Energy'];
  const rank = (metric: MetricDefinition) => (everyday.indexOf(metric.name) + 1 || 99);
  return metrics.filter((metric) => !metric.archived && metric.quickLogEnabled)
    .sort((a, b) => (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0) || rank(a) - rank(b) || a.name.localeCompare(b.name)).slice(0, limit);
}

export { isTap };
