import { useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/lifexpDb';
import type { DayNote, Settings } from '../types';
import { applyTimeSettings, todayKey } from '../utils/dates';

const emptyData = {
  profile: undefined,
  stats: undefined,
  settings: undefined as Settings | undefined,
  categories: [],
  habits: [],
  habitCompletions: [],
  timeEntries: [],
  metricDefinitions: [],
  metricLogs: [],
  routines: [],
  achievements: [],
  xpTransactions: [],
  quests: [],
  todoItems: [],
  timetableBlocks: [],
  reports: [],
  dayNotes: [] as DayNote[],
};

/** The current day, so an app left open overnight moves on by itself. */
const watchDay = (notify: () => void) => {
  const timer = window.setInterval(notify, 20000);
  document.addEventListener('visibilitychange', notify);
  return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', notify); };
};

export function useLifeData() {
  const today = useSyncExternalStore(watchDay, todayKey);
  const data = useLiveQuery(async () => {
    const [
      profile,
      stats,
      settings,
      categories,
      habits,
      habitCompletions,
      timeEntries,
      metricDefinitions,
      metricLogs,
      routines,
      achievements,
      xpTransactions,
      quests,
      todoItems,
      timetableBlocks,
      reports,
      dayNotes,
    ] = await Promise.all([
      db.userProfile.get('local_profile'),
      db.userStats.get('stats'),
      db.settings.get('settings'),
      db.categories.toArray(),
      db.habits.toArray(),
      db.habitCompletions.toArray(),
      db.timeEntries.orderBy('startTime').reverse().toArray(),
      db.metricDefinitions.toArray(),
      db.metricLogs.orderBy('timestamp').reverse().toArray(),
      db.routines.toArray(),
      db.achievements.toArray(),
      db.xpTransactions.toArray(),
      db.quests.toArray(),
      db.todoItems.toArray(),
      db.timetableBlocks.toArray(),
      db.reports.toArray(),
      db.dayNotes.toArray(),
    ]);
    applyTimeSettings(settings);

    return {
      profile,
      stats,
      settings,
      categories,
      habits,
      habitCompletions,
      timeEntries,
      metricDefinitions,
      metricLogs,
      routines,
      achievements,
      xpTransactions,
      quests,
      todoItems,
      timetableBlocks,
      reports,
      dayNotes,
    };
  }, [today], emptyData);

  return data;
}
