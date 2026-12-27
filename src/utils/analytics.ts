import type { Category, MetricLog, TimeEntry, XPTransaction } from '../types';
import { addDaysToKey, dateKey, lastNDays, todayKey, weekStarts } from './dates';
import { weekStartOf } from './habits';
import { spell } from './timer';

export function categoryName(categories: Category[], id: string) {
  return categories.find((category) => category.id === id)?.name ?? 'Uncategorized';
}

/** Where a kind of thing goes for someone who does not have that category: new people start with fewer. */
const NEAREST: Record<string, string> = {
  'Body Metrics': 'Health', Rest: 'Health', Fitness: 'Health', Research: 'Work', 'Lab Work': 'Work', Coding: 'Work', Writing: 'Learning', Reading: 'Learning', Creativity: 'Learning',
  Relationship: 'Family', Social: 'Family', Finance: 'Home', Chores: 'Home', Errands: 'Home',
};
/** The category by that name, or the one nearest to it. Never nothing, as long as there is one. */
export function categoryIn(categories: Category[], name: string): Category | undefined {
  const named = (wanted?: string) => categories.find((category) => category.name.trim().toLowerCase() === wanted?.toLowerCase());
  return named(name) ?? named(NEAREST[name]) ?? named('Custom') ?? categories[0];
}

/** A first guess at the category for something the person names, until they pick one themselves. */
const FITS: [RegExp, string][] = [
  [/\b(work ?outs?|steps|walk\w*|runs?|running|gym|push-?ups|cycl\w*|swim\w*|distance|km|miles|reps)\b/i, 'Fitness'],
  [/\b(sleep|slept|naps?|bed ?time|rest|dreams?|screen)\b/i, 'Rest'],
  [/\b(money|spen[dt]\w*|sav(ed|ings?)|costs?|bills?)\b/i, 'Finance'],
  [/\b(laundry|dishes|clean\w*|chores?|tidy\w*|cook\w*)\b/i, 'Chores'],
  [/\b(pages|books?|read\w*|words|study\w*|lessons?|practice)\b/i, 'Reading'],
  [/\b(mood|energy|stress|anx\w*|head ?aches?|migraines?|pain|ache|symptoms?|bloat\w*|nausea|medic\w*|pills?|water|coffees?|caffeine|tea|alcohol|drinks?|food|meals?|calories|ate|snacks?|teeth|cough|allerg\w*|pees?)\b/i, 'Health'],
];
export const guessCategory = (categories: Category[], name: string, other = 'Body Metrics') => categoryIn(categories, FITS.find(([words]) => words.test(name))?.[1] ?? other)?.id ?? '';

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

export type DailySeriesPoint = ReturnType<typeof dailySeries>[number];

export function dailySeries(days: number, xp: XPTransaction[], done: { date: string }[], timeEntries: TimeEntry[], metricLogs: MetricLog[]) {
  const rows = new Map(lastNDays(days).map((date) => [date, { date, xp: 0, habits: 0, time: 0, metrics: 0 }]));
  const at = (date: string) => rows.get(date);
  xp.forEach((item) => { const row = at(dateKey(item.createdAt)); if (row) row.xp += item.amount; });
  done.forEach((item) => { const row = at(item.date); if (row) row.habits += 1; });
  timeEntries.forEach((item) => { const row = at(dateKey(item.startTime)); if (row) row.time += item.durationMinutes; });
  metricLogs.forEach((item) => { const row = at(item.date); if (row) row.metrics += 1; });
  return Array.from(rows.values()).map((row) => ({ ...row, time: Math.round((row.time / 60) * 10) / 10 }));
}

/** The first day with any record at all, so an average never counts days before the person began. */
export function firstRecord(...dates: Iterable<string>[]) {
  let first = todayKey();
  dates.forEach((days) => { for (const day of days) if (day && day < first) first = day; });
  return first;
}

/** Minutes this week and at the same point last week. The week, and the comparison, are the ones Review uses. */
export function weekMinutes(entries: TimeEntry[], starts = weekStarts(), today = todayKey()) {
  const start = weekStartOf(today, starts), before = addDaysToKey(start, -7), point = addDaysToKey(today, -7);
  const sum = (from: string, to: string) => entries.reduce((all, entry) => { const day = dateKey(entry.startTime); return day >= from && day <= to ? all + entry.durationMinutes : all; }, 0);
  return { now: sum(start, today), before: sum(before, point) };
}

export function compareThisWeekLastWeek(entries: TimeEntry[], starts = weekStarts(), today = todayKey()) {
  const { now, before } = weekMinutes(entries, starts, today);
  if (!now && !before && entries.length) return 'No time tracked yet this week, and none at this point last week.';
  if (!now && !before) return 'Track a few sessions and this week is compared with the last one here.';
  if (!before) return `You tracked ${spell(now)} this week. There is nothing at this point last week to compare it with.`;
  const change = Math.round(((now - before) / before) * 100);
  return change ? `You tracked ${Math.abs(change)}% ${change > 0 ? 'more' : 'less'} time this week than at this point last week.` : 'You tracked as much time this week as at this point last week.';
}
