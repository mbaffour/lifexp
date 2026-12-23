/**
 * The logging actions shared by Today, Habits and Planner, so a check on any
 * screen writes the same records and pays the same XP.
 */
import { db, addXP, updateStats, uuid } from '../db/lifexpDb';
import type { Habit, MetricDefinition, MetricLog, TimetableBlock, TodoItem, WeightUnit } from '../types';
import { dateKey, todayKey } from './dates';
import { isTap, wayOf } from './insights';

export function toMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export async function logHabit(habit: Habit, options: { count?: number; skipped?: boolean; date?: string } = {}) {
  const { count = habit.targetCount, skipped = false, date = todayKey() } = options;
  // Filling in a past day keeps the record right, but only today earns XP.
  const xpEarned = skipped || date !== todayKey() ? 0 : habit.xpReward;
  await db.habitCompletions.add({
    id: uuid('hc_'),
    habitId: habit.id,
    date,
    completedAt: skipped || date !== todayKey() ? undefined : new Date().toISOString(),
    count,
    notes: skipped ? 'Skipped without breaking streak.' : '',
    skipped,
    xpEarned,
    createdAt: new Date().toISOString(),
  });
  if (!skipped) {
    await addXP(xpEarned, 'habit', habit.id, `Completed ${habit.name}`);
    const stats = await db.userStats.get('stats');
    await updateStats({ habitsCompleted: (stats?.habitsCompleted ?? 0) + 1 });
  }
  return xpEarned;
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

export type LogDraft = { value: MetricLog['value']; note?: string; at?: Date; tags?: string[] };

/** Save a metric log. Entries for a past day are kept but earn no XP, so filling in history is never a way to farm it. */
export async function logMetric(metric: MetricDefinition, { value, note = '', at = new Date(), tags = [] }: LogDraft) {
  const date = dateKey(at);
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
  const stats = await db.userStats.get('stats');
  await updateStats({ metricsLogged: (stats?.metricsLogged ?? 0) + 1 });
  return xp;
}

export async function editMetricLog(log: MetricLog, { value, note = '', at = new Date(log.timestamp), tags = [] }: LogDraft) {
  await db.metricLogs.update(log.id, {
    value, note, timestamp: at.toISOString(), date: dateKey(at),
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
