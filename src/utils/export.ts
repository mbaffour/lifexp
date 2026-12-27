import type { BackupPayload, Category, Habit, HabitCompletion } from '../types';
import { dateKey } from './dates';
import { STOOL_TYPES, stoolType } from './insights';
import { tagsOf } from './tags';

export function downloadBlob(filename: string, contents: BlobPart, type = 'application/json') {
  const blob = new Blob([contents], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function toCsv<T extends Record<string, unknown>>(rows: T[]) {
  if (!rows.length) return '';
  const keys = Array.from(rows.reduce((set, row) => {
    Object.keys(row).forEach((key) => set.add(key));
    return set;
  }, new Set<string>()));
  const escape = (value: unknown) => {
    const plain = Array.isArray(value) || typeof value === 'object' ? JSON.stringify(value ?? '') : String(value ?? '');
    // A spreadsheet would run a note that starts like a formula, so it gets a quote mark in front.
    const text = typeof value === 'string' && /^[=+\-@\t]/.test(plain) && !/^-?[\d.]+$/.test(plain) ? `'${plain}` : plain;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return [keys.join(','), ...rows.map((row) => keys.map((key) => escape(row[key])).join(','))].join('\n');
}

/**
 * Build a human-readable habit-history CSV: one row per habit completion with the
 * habit and category resolved to their names (instead of raw ids), sorted newest
 * first. Complements the raw per-table CSV exports with something readable in a
 * spreadsheet without any joining by hand.
 */
export function habitHistoryCsv(
  completions: HabitCompletion[],
  habits: Habit[],
  categories: Category[],
) {
  const habitById = new Map(habits.map((habit) => [habit.id, habit]));
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const rows = [...completions]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .map((completion) => {
      const habit = habitById.get(completion.habitId);
      const category = habit ? categoryById.get(habit.categoryId) : undefined;
      return {
        date: completion.date,
        habit: habit?.name ?? '(deleted habit)',
        category: category?.name ?? '',
        count: completion.count,
        skipped: completion.skipped ? 'yes' : 'no',
        xpEarned: completion.xpEarned,
        mood: completion.mood ?? '',
        notes: completion.notes ?? '',
        completedAt: completion.completedAt ?? '',
      };
    });
  return toCsv(rows);
}

/** Everything a person logged, in plain words, a line each. Excel opens it, and LifeXP can read it back. */
export function entriesCsv(data: Pick<BackupPayload, 'habits' | 'metricDefinitions' | 'habitCompletions' | 'metricLogs' | 'timeEntries' | 'dayNotes'>) {
  const habits = new Map((data.habits ?? []).map((habit) => [habit.id, habit])), metrics = new Map((data.metricDefinitions ?? []).map((metric) => [metric.id, metric]));
  const rows = [
    ...(data.habitCompletions ?? []).flatMap((row) => { const habit = habits.get(row.habitId); return habit ? [{ date: row.date, time: row.completedAt ? prettyClock24(row.completedAt) : '', kind: row.slip ? 'slip' : 'habit', name: habit.name, value: row.slip ? 1 : row.skipped ? '' : row.count, unit: row.slip ? 'slips' : habit.unit, skipped: row.skipped && !row.slip ? 'yes' : '', note: row.notes ?? '', tags: '' }] : []; }),
    ...(data.metricLogs ?? []).flatMap((row) => { const metric = metrics.get(row.metricId); return metric ? [{ date: row.date, time: row.tags.includes('daily-summary') ? '' : prettyClock24(row.timestamp), kind: 'metric', name: metric.name, value: typeof row.value === 'boolean' ? (row.value ? 'yes' : 'no') : row.value, unit: metric.unit, skipped: '', note: [stoolType(row) ? STOOL_TYPES[stoolType(row)! - 1] : '', row.note ?? ''].filter(Boolean).join('. '), tags: tagsOf(row).join('; ') }] : []; }),
    ...(data.timeEntries ?? []).map((row) => ({ date: dateKey(row.startTime), time: prettyClock24(row.startTime), kind: 'time', name: row.title, value: row.durationMinutes, unit: 'minutes', skipped: '', note: row.notes ?? '', tags: (row.tags ?? []).filter((tag) => tag !== 'focus').join('; ') })),
    ...(data.dayNotes ?? []).filter((row) => row.text || row.off).map((row) => ({ date: row.date, time: '', kind: 'note', name: row.off ? 'Day off' : '', value: '', unit: '', skipped: '', note: row.text, tags: '' })),
  ];
  return toCsv(rows.sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time)));
}
const prettyClock24 = (moment: string) => { const at = new Date(moment); return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`; };

/** What is in a backup, in words. */
export function backupSummary(payload: BackupPayload): [label: string, count: number][] {
  return ([
    ['Habits', payload.habits?.length], ['Habit entries', payload.habitCompletions?.length], ['Metrics', payload.metricDefinitions?.length], ['Metric entries', payload.metricLogs?.length],
    ['Time entries', payload.timeEntries?.length], ['To-dos', payload.todoItems?.length], ['Timetable blocks', payload.timetableBlocks?.length], ['Notes and days off', payload.dayNotes?.length],
  ] as [string, number | undefined][]).map(([label, count]) => [label, count ?? 0]);
}
