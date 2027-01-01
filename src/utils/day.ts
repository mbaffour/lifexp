import type { HabitCompletion, MetricLog, Quest, TimeEntry, TimetableBlock, TodoItem, DayNote } from '../types';
import { blockTimes, byDayOrder } from './blocks';
import { challengeDays, challengesOn } from './challenges';
import { dateKey } from './dates';

export interface DayGroup { title: string; rows: { id: string; name: string; value: string }[] }

/** What was tracked and planned on a day, besides habits and metrics. */
export function dayPlans(data: { timeEntries: TimeEntry[]; todoItems: TodoItem[]; timetableBlocks: TimetableBlock[]; quests: Quest[] }, day: string): DayGroup[] {
  return [
    { title: 'Time', rows: data.timeEntries.filter((item) => dateKey(item.startTime) === day).map((item) => ({ id: item.id, name: item.title, value: `${item.durationMinutes} min` })) },
    {
      title: 'To-dos',
      rows: data.todoItems.filter((item) => item.dueDate === day || item.scheduledDate === day || (item.completedAt && dateKey(item.completedAt) === day))
        .map((item) => ({ id: item.id, name: item.title, value: item.status === 'completed' ? 'Done' : 'Open' })),
    },
    {
      title: 'Timetable',
      rows: data.timetableBlocks.filter((item) => item.date === day).sort(byDayOrder)
        .map((item) => ({ id: item.id, name: item.title, value: blockTimes(item) })),
    },
    { title: 'Challenges', rows: challengesOn(data.quests, day) },
  ].filter((group) => group.rows.length);
}

/** The last day before today with anything in it. */
export function lastDayBefore(today: string, data: { habitCompletions: HabitCompletion[]; metricLogs: MetricLog[]; timeEntries: TimeEntry[]; dayNotes: DayNote[]; quests: Quest[] }) {
  let last = '';
  const see = (day: string) => { if (day < today && day > last) last = day; };
  data.habitCompletions.forEach((row) => see(row.date));
  data.metricLogs.forEach((row) => see(row.date));
  data.timeEntries.forEach((row) => see(dateKey(row.startTime)));
  data.dayNotes.forEach((row) => see(row.date));
  challengeDays(data.quests).forEach(see);
  return last || undefined;
}
