import type { HabitCompletion, MetricLog, TimeEntry, TimetableBlock, TodoItem, DayNote } from '../types';
import { dateKey, prettyClock } from './dates';

export interface DayGroup { title: string; rows: { id: string; name: string; value: string }[] }

/** What was tracked and planned on a day, besides habits and metrics. */
export function dayPlans(data: { timeEntries: TimeEntry[]; todoItems: TodoItem[]; timetableBlocks: TimetableBlock[] }, day: string): DayGroup[] {
  return [
    { title: 'Time', rows: data.timeEntries.filter((item) => dateKey(item.startTime) === day).map((item) => ({ id: item.id, name: item.title, value: `${item.durationMinutes} min` })) },
    {
      title: 'To-dos',
      rows: data.todoItems.filter((item) => item.dueDate === day || item.scheduledDate === day || (item.completedAt && dateKey(item.completedAt) === day))
        .map((item) => ({ id: item.id, name: item.title, value: item.status === 'completed' ? 'Done' : 'Open' })),
    },
    {
      title: 'Timetable',
      rows: data.timetableBlocks.filter((item) => item.date === day).sort((a, b) => a.startTime.localeCompare(b.startTime))
        .map((item) => ({ id: item.id, name: item.title, value: `${prettyClock(item.startTime)} to ${prettyClock(item.endTime)}` })),
    },
  ].filter((group) => group.rows.length);
}

/** The last day before today with anything in it. */
export function lastDayBefore(today: string, data: { habitCompletions: HabitCompletion[]; metricLogs: MetricLog[]; timeEntries: TimeEntry[]; dayNotes: DayNote[] }) {
  let last = '';
  const see = (day: string) => { if (day < today && day > last) last = day; };
  data.habitCompletions.forEach((row) => see(row.date));
  data.metricLogs.forEach((row) => see(row.date));
  data.timeEntries.forEach((row) => see(dateKey(row.startTime)));
  data.dayNotes.forEach((row) => see(row.date));
  return last || undefined;
}
