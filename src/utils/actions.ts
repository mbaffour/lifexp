/**
 * The logging actions shared by Today, Habits and Planner, so a check on any
 * screen writes the same records and pays the same XP.
 */
import { db, addXP, updateStats, uuid } from '../db/lifexpDb';
import type { Habit, MetricDefinition, TimetableBlock, TodoItem } from '../types';
import { todayKey } from './dates';

export function toMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export async function logHabit(habit: Habit, options: { count?: number; skipped?: boolean } = {}) {
  const { count = habit.targetCount, skipped = false } = options;
  const date = todayKey();
  const xpEarned = skipped ? 0 : habit.xpReward;
  await db.habitCompletions.add({
    id: uuid('hc_'),
    habitId: habit.id,
    date,
    completedAt: skipped ? undefined : new Date().toISOString(),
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

export async function logMetric(metric: MetricDefinition, value: number | string | boolean, note = '', xp = 8) {
  await db.metricLogs.add({
    id: uuid('ml_'),
    metricId: metric.id,
    timestamp: new Date().toISOString(),
    date: todayKey(),
    value,
    note,
    tags: metric.logMode === 'dailySummary' ? ['daily-summary'] : ['event'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  await addXP(xp, 'metric', metric.id, `Logged ${metric.name}`);
  const stats = await db.userStats.get('stats');
  await updateStats({ metricsLogged: (stats?.metricsLogged ?? 0) + 1 });
  return xp;
}

/** Metrics that make sense as a one-tap "+1": counts of things, not scores. */
export function isTapMetric(metric: MetricDefinition) {
  return !metric.archived && metric.quickLogEnabled && metric.type === 'number' && metric.logMode !== 'dailySummary' && ['cups', 'times', 'sessions', 'glasses', 'bottles'].includes(metric.unit);
}
