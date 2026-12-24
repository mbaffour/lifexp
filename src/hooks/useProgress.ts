import { useEffect, useMemo } from 'react';
import type { useLifeData } from './useLifeData';
import {
  buildContext,
  dailyQuests,
  flameFor,
  masteryTracks,
  nextUp,
  perfectDay,
  weeklyQuest,
  type ProgressInput,
} from '../utils/progression';
import { getLevelInfo } from '../utils/gamification';
import { todayKey } from '../utils/dates';
import { keepQuestPicks, questPicks } from '../utils/questPicks';

type LifeData = ReturnType<typeof useLifeData>;

/** Everything the game layer shows, derived from the logs in one place. */
export function useProgress(data: LifeData) {
  const progress = useMemo(() => {
    if (!data?.settings || !data.stats) return null;
    const input: ProgressInput = {
      habits: data.habits,
      habitCompletions: data.habitCompletions,
      timeEntries: data.timeEntries,
      metricLogs: data.metricLogs,
      metricDefinitions: data.metricDefinitions,
      todoItems: data.todoItems,
      timetableBlocks: data.timetableBlocks,
      xpTransactions: data.xpTransactions,
      categories: data.categories,
      settings: data.settings,
      dayNotes: data.dayNotes,
    };
    const ctx = buildContext(input), today = todayKey();
    const quests = dailyQuests(input, today, questPicks(today));
    const tracks = masteryTracks(ctx);
    return {
      input,
      today,
      ctx,
      streak: ctx.streak,
      active: ctx.active,
      quests,
      perfect: perfectDay(input, quests),
      weekly: weeklyQuest(input, ctx.active, data.settings.weekStartsOn),
      tracks,
      flame: flameFor(ctx.streak.current),
      nextUp: nextUp(data.achievements, tracks, ctx),
      level: getLevelInfo(data.stats.totalXP),
      xpEnabled: data.settings.xpEnabled,
    };
  }, [data]);
  useEffect(() => { if (progress) keepQuestPicks(progress.today, progress.quests.map((quest) => quest.key)); }, [progress]);
  return progress;
}

export type Progress = NonNullable<ReturnType<typeof useProgress>>;
