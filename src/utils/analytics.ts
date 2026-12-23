import type { Category, Habit, HabitCompletion, MetricDefinition, MetricLog, TimeEntry, XPTransaction } from '../types';
import { dateKey, lastNDays, todayKey } from './dates';

export function categoryName(categories: Category[], id: string) {
  return categories.find((category) => category.id === id)?.name ?? 'Uncategorized';
}

export function categoryColor(categories: Category[], id: string) {
  return categories.find((category) => category.id === id)?.color ?? '#94a3b8';
}

export function sumTimeByCategory(entries: TimeEntry[], categories: Category[]) {
  const totals = new Map<string, number>();
  entries.forEach((entry) => totals.set(entry.categoryId, (totals.get(entry.categoryId) ?? 0) + entry.durationMinutes));
  return Array.from(totals.entries())
    .map(([id, minutes]) => ({ id, name: categoryName(categories, id), minutes, hours: Number((minutes / 60).toFixed(1)), color: categoryColor(categories, id) }))
    .sort((a, b) => b.minutes - a.minutes);
}

export function habitCompletionRate(habit: Habit, completions: HabitCompletion[], days = 30) {
  const dates = new Set(completions.filter((completion) => completion.habitId === habit.id && !completion.skipped).map((completion) => completion.date));
  return Math.round((dates.size / days) * 100);
}

/**
 * Current and best streak for one habit. Today never breaks a streak, because the
 * day is not over yet, and a skipped day is a rest: it neither adds nor breaks.
 */
export function streakForHabit(habit: Habit, completions: HabitCompletion[]) {
  const done = new Set<string>();
  const skipped = new Set<string>();
  completions.forEach((completion) => {
    if (completion.habitId === habit.id) (completion.skipped ? skipped : done).add(completion.date);
  });
  const today = todayKey();
  let current = 0;
  let best = 0;
  lastNDays(365).forEach((day) => {
    if (done.has(day)) current += 1;
    else if (!skipped.has(day) && day !== today) current = 0;
    best = Math.max(best, current);
  });
  return { current, best };
}

export type DailySeriesPoint = ReturnType<typeof dailySeries>[number];

export function dailySeries(days: number, xp: XPTransaction[], completions: HabitCompletion[], timeEntries: TimeEntry[], metricLogs: MetricLog[]) {
  const rows = new Map(lastNDays(days).map((date) => [date, { date, xp: 0, habits: 0, time: 0, metrics: 0 }]));
  const at = (date: string) => rows.get(date);
  xp.forEach((item) => { const row = at(dateKey(item.createdAt)); if (row) row.xp += item.amount; });
  completions.forEach((item) => { const row = at(item.date); if (row && !item.skipped) row.habits += 1; });
  timeEntries.forEach((item) => { const row = at(dateKey(item.startTime)); if (row) row.time += item.durationMinutes; });
  metricLogs.forEach((item) => { const row = at(item.date); if (row) row.metrics += 1; });
  return Array.from(rows.values()).map((row) => ({ ...row, time: Math.round((row.time / 60) * 10) / 10 }));
}

export function metricTrend(metric: MetricDefinition, logs: MetricLog[]) {
  return logs
    .filter((log) => log.metricId === metric.id && typeof log.value !== 'boolean')
    .slice(-30)
    .map((log) => ({ date: log.date, value: Number(log.value) || 0, name: metric.name }));
}

export function averageMetric(metric: MetricDefinition | undefined, logs: MetricLog[]) {
  if (!metric) return undefined;
  const values = logs.filter((log) => log.metricId === metric.id).map((log) => Number(log.value)).filter(Number.isFinite);
  if (!values.length) return undefined;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function compareThisWeekLastWeek(entries: TimeEntry[]) {
  const days = lastNDays(14);
  const lastWeek = entries.filter((entry) => days.slice(0, 7).includes(dateKey(entry.startTime))).reduce((sum, entry) => sum + entry.durationMinutes, 0);
  const thisWeek = entries.filter((entry) => days.slice(7).includes(dateKey(entry.startTime))).reduce((sum, entry) => sum + entry.durationMinutes, 0);
  if (lastWeek === 0 && thisWeek === 0) return 'Track a few sessions and LifeXP will compare this week with last week.';
  if (lastWeek === 0) return `You tracked ${(thisWeek / 60).toFixed(1)} hours this week. First baseline established.`;
  const change = Math.round(((thisWeek - lastWeek) / lastWeek) * 100);
  return `You spent ${Math.abs(change)}% ${change >= 0 ? 'more' : 'less'} tracked time this week than last week.`;
}
