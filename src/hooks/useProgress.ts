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
import { dareOn, openChallenges } from '../utils/challenges';
import { db } from '../db/lifexpDb';

type LifeData = ReturnType<typeof useLifeData>;

/** Worked out once for each state of the records, however many parts of the screen ask. */
let last: { data: LifeData; progress: ReturnType<typeof derive> } | undefined;
const progressOf = (data: LifeData) => (last?.data === data ? last : (last = { data, progress: derive(data) })).progress;

/** Everything the game layer shows, derived from the logs in one place. */
export function useProgress(data: LifeData) {
  const progress = useMemo(() => progressOf(data), [data]);
  // Which quests today started with, so they stay put while the day fills up, on every device.
  const day = progress?.today, keys = progress?.quests.map((quest) => quest.key).join(','), saved = progress?.input.settings?.questPicks;
  const known = saved?.day === day && saved?.keys.join(',') === keys;
  useEffect(() => { if (day && keys !== undefined && !known) void db.settings.update('settings', { questPicks: { day, keys: keys.split(',').filter(Boolean) } }); }, [day, keys, known]);
  return progress;
}

function derive(data: LifeData) {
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
    quests: data.quests,
  };
  const ctx = buildContext(input), today = todayKey();
  const quests = dailyQuests(input, today, data.settings.questPicks?.day === today ? data.settings.questPicks.keys : []);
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
    challenges: openChallenges(data.quests, input, today),
    dare: dareOn(data.quests, today),
    flame: flameFor(ctx.streak.current),
    nextUp: nextUp(data.achievements, tracks, ctx),
    level: getLevelInfo(data.stats.totalXP),
    xpEnabled: data.settings.xpEnabled,
  };
}

export type Progress = NonNullable<ReturnType<typeof useProgress>>;
