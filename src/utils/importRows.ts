import { db, uuid } from '../db/lifexpDb';
import type { Habit, HabitCompletion, MetricDefinition, MetricLog } from '../types';
import { marksOf } from './habits';
import { capital, similar, type Parsed, type Series } from './importer';
import { isTap } from './insights';

/** What a thing in the file becomes. `into:` and an id adds it to something they already have. */
export type Target = 'habit' | 'metric' | 'skip' | `into:${string}`;
const named = (name: string) => (item: { name: string }) => item.name.trim().toLowerCase() === name.trim().toLowerCase();
/** Can "it happened" be added to this metric? Not to hours of sleep or a weight. */
const counts = (metric: MetricDefinition) => metric.type === 'boolean' || isTap({ ...metric, quickLogEnabled: true, archived: false });

/** What to suggest: what they have under that name, else a habit, or a metric for what just happens. */
export const firstTarget = (series: Series, habits: Habit[]): Target => (series.happens && !habits.some((habit) => habit.kind !== 'quit' && named(series.name)(habit)) ? 'metric' : series.kind);
/** Something they have that this may well be, under a slightly different name. */
export function likely(series: Series, habits: Habit[], metrics: MetricDefinition[]): { id: string; name: string } | undefined {
  if (series.kind !== 'habit') return undefined;
  const build = habits.filter((habit) => habit.kind !== 'quit' && habit.status !== 'archived'), kept = metrics.filter((metric) => !metric.archived && counts(metric)), same = named(series.name);
  return build.some(same) || kept.some(same) ? undefined : similar(series.name, build) ?? similar(series.name, kept);
}
const COLORS = ['#f97316', '#0ea5e9', '#22c55e', '#8b5cf6', '#ec4899', '#14b8a6', '#f59e0b', '#ef4444'];

/** What to offer for everything in a file, with the things they have already looked up. */
export async function suggest(parsed: Parsed) {
  const [habits, metrics] = await Promise.all([db.habits.toArray(), db.metricDefinitions.toArray()]), alike = parsed.series.map((series) => likely(series, habits, metrics));
  const targets = await Promise.all(parsed.series.map(async (series, i): Promise<Target> => {
    const id = alike[i]?.id;
    if (!id) return firstTarget(series, habits);
    // Added there before: the same file again adds nothing.
    const days = new Set((habits.some((habit) => habit.id === id) ? await db.habitCompletions.where('habitId').equals(id).toArray() : await db.metricLogs.where('metricId').equals(id).toArray()).map((row) => row.date));
    return series.days.every((day) => days.has(day.date)) ? `into:${id}` : firstTarget(series, habits);
  }));
  return { alike, targets };
}

/**
 * Save what the person kept. Names they already have are added to, never doubled, and a day
 * that already has something is left as it is. Bringing the same file in twice adds nothing.
 */
export async function saveImport(parsed: Parsed, targets: Target[], notes: boolean) {
  const now = new Date().toISOString(), made: { habits: string[]; metrics: string[]; completions: string[]; logs: string[]; notes: string[] } = { habits: [], metrics: [], completions: [], logs: [], notes: [] };
  await db.transaction('rw', [db.habits, db.habitCompletions, db.metricDefinitions, db.metricLogs, db.categories, db.dayNotes], async () => {
    const [habits, metrics, categories] = await Promise.all([db.habits.toArray(), db.metricDefinitions.toArray(), db.categories.toArray()]);
    const category = (name: string) => categories.find((item) => item.name === name)?.id ?? categories[0]?.id;
    const first = (series: Series) => [...series.days.map((day) => day.date), ...series.skips].sort()[0];
    for (const [i, series] of parsed.series.entries()) {
      const same = named(series.name), into = targets[i].startsWith('into:') ? targets[i].slice(5) : undefined;
      if (targets[i] === 'habit' || (into && habits.some((item) => item.id === into))) {
        let habit = habits.find((item) => (into ? item.id === into : same(item) && item.kind !== 'quit'));
        const start = `${first(series)}T12:00:00.000`;
        if (!habit) {
          habit = { id: uuid('habit_'), name: capital(series.name), description: '', categoryId: category('Custom'), frequency: { type: 'daily' }, targetCount: 1, unit: 'times', difficulty: 'easy', xpReward: 20, icon: 'Flame', color: COLORS[i % COLORS.length], status: 'active', kind: 'build', createdAt: new Date(start).toISOString(), updatedAt: now } satisfies Habit;
          await db.habits.add(habit);
          made.habits.push(habit.id);
        }
        const taken = marksOf(habit, await db.habitCompletions.where('habitId').equals(habit.id).toArray()), counts = new Map<string, number>();
        series.days.forEach((day) => counts.set(day.date, (counts.get(day.date) ?? 0) + day.value));
        const row = (date: string, more: Partial<HabitCompletion>): HabitCompletion => ({ id: uuid('hc_'), habitId: habit!.id, date, count: 1, notes: '', xpEarned: 0, createdAt: now, ...more });
        // Any amount counts as done here: the other app said so, and it had its own target.
        const rows = [...counts].filter(([date]) => !taken.has(date)).map(([date, count]) => row(date, { count, target: Math.min(count, habit!.targetCount) }));
        series.skips.forEach((date) => { if (!taken.has(date) && !counts.has(date)) rows.push(row(date, { count: 0, skipped: true })); });
        await db.habitCompletions.bulkAdd(rows);
        made.completions.push(...rows.map((item) => item.id));
      }
      if (targets[i] === 'metric' || (into && metrics.some((item) => item.id === into))) {
        // "sleep" as something that happened is not an hour of sleep, so it does not go in with those.
        const other = !into && series.happens && metrics.some((item) => same(item) && !counts(item)) ? `${capital(series.name)} (${parsed.from})` : undefined;
        let metric = metrics.find(into ? (item) => item.id === into : other ? named(other) : same);
        if (!metric) {
          metric = { id: uuid('metric_'), name: other ?? capital(series.name), description: '', categoryId: category(series.happens ? 'Custom' : 'Body Metrics'), type: series.scale ? 'scale' : 'number', unit: series.unit, icon: 'Activity', color: COLORS[i % COLORS.length], goalDirection: 'none', quickLogEnabled: true, logMode: series.happens ? 'event' : series.scale || series.kind === 'habit' ? 'both' : 'dailySummary', createdAt: now, updatedAt: now, archived: false } satisfies MetricDefinition;
          await db.metricDefinitions.add(metric);
          made.metrics.push(metric.id);
        } else if (metric.archived) await db.metricDefinitions.update(metric.id, { archived: false });
        const taken = new Set((await db.metricLogs.where('metricId').equals(metric.id).toArray()).map((log) => log.date));
        const rows = series.days.filter((day) => !taken.has(day.date)).map((day): MetricLog => {
          const timestamp = new Date(`${day.date}T${day.time ?? '12:00'}:00`).toISOString();
          return { id: uuid('ml_'), metricId: metric!.id, timestamp, date: day.date, value: metric!.type === 'boolean' ? day.value > 0 : day.value, note: '', tags: [day.time ? 'event' : 'daily-summary'], createdAt: now, updatedAt: now };
        });
        await db.metricLogs.bulkAdd(rows);
        made.logs.push(...rows.map((item) => item.id));
      }
    }
    if (notes) {
      const days = new Map<string, string[]>();
      parsed.notes.forEach((note) => days.set(note.date, [...(days.get(note.date) ?? []), note.text]));
      for (const [date, texts] of days) {
        if (await db.dayNotes.get(date)) continue;
        await db.dayNotes.put({ date, text: texts.join('\n\n'), updatedAt: now });
        made.notes.push(date);
      }
    }
  });
  return made;
}

export async function undoImport(made: Awaited<ReturnType<typeof saveImport>>) {
  await db.transaction('rw', [db.habits, db.habitCompletions, db.metricDefinitions, db.metricLogs, db.dayNotes], () => Promise.all([
    db.habits.bulkDelete(made.habits), db.habitCompletions.bulkDelete(made.completions), db.metricDefinitions.bulkDelete(made.metrics), db.metricLogs.bulkDelete(made.logs), db.dayNotes.bulkDelete(made.notes),
  ]));
}
