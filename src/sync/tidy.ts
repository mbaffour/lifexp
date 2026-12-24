/**
 * After records from another device arrive: settle what two devices did twice, and add up the
 * totals again. Every device does the same sums on the same records, so all of them agree.
 */
import { db } from '../db/lifexpDb';
import { getLevelInfo } from '../utils/gamification';
import { dateKey } from '../utils/dates';
import type { HabitCompletion, XPTransaction } from '../types';

const first = <T extends { createdAt: string; id: string }>(rows: T[]) => [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))[0];
function groups<T>(rows: T[], name: (row: T) => string | undefined) {
  const out = new Map<string, T[]>();
  rows.forEach((row) => { const key = name(row); if (key) out.set(key, [...(out.get(key) ?? []), row]); });
  return [...out.values()].filter((group) => group.length > 1);
}

/** These are paid once for each thing they are for. */
const ONCE = ['quest', 'achievement', 'todo', 'timetable', 'time', 'focus'];

/** `ticked` are the habit days ("habitId|date") that arrived, or undefined to look at all of them. */
export async function settle(ticked?: Set<string>) {
  // The same habit ticked off on two devices is one tick, not two.
  const day = (row: HabitCompletion) => `${row.habitId}|${row.date}`;
  const ticks = (await db.habitCompletions.toArray()).filter((row) => !row.slip && !row.skipped && (!ticked || ticked.has(day(row))));
  const twice = groups(ticks, (row) => (row.xpEarned > 0 || (row.target ?? 1) <= 1 ? day(row) : undefined));
  await db.habitCompletions.bulkDelete(twice.flatMap((group) => { const keep = first(group); return group.filter((row) => row !== keep).map((row) => row.id); }));

  const paid = await db.xpTransactions.toArray();
  const repeats = groups(paid, (row: XPTransaction) => (ONCE.includes(row.sourceType) ? `${row.sourceType}|${row.sourceId}` : row.sourceType === 'habit' && row.amount > 0 ? `habit|${row.sourceId}|${dateKey(row.createdAt)}` : undefined));
  await db.xpTransactions.bulkDelete(repeats.flatMap((group) => { const keep = first(group); return group.filter((row) => row !== keep).map((row) => row.id); }));

  // A repeating to-do finished on two devices leaves one next, not two.
  const next = groups(await db.todoItems.toArray(), (row) => row.follows);
  await db.todoItems.bulkDelete(next.flatMap((group) => {
    const keep = first(group.filter((row) => row.status === 'completed')) ?? first(group);
    return group.filter((row) => row !== keep && row.status === 'open').map((row) => row.id);
  }));

  // Filed under a category that the other device removed meanwhile.
  const categories = (await db.categories.toArray()).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const known = new Set(categories.map((row) => row.id)), home = categories.find((row) => row.name === 'Custom') ?? categories[0];
  if (home) for (const table of [db.habits, db.metricDefinitions, db.routines, db.timeEntries, db.todoItems, db.timetableBlocks]) {
    const lost = await db.table(table.name).filter((row: { categoryId: string }) => !known.has(row.categoryId)).primaryKeys();
    if (lost.length) await db.table(table.name).where('id').anyOf(lost).modify({ categoryId: home.id });
  }
}

/** XP and coins as the records add up to, without what came from before records were kept. */
export async function sums() {
  let xp = 0, coins = 0;
  (await db.xpTransactions.toArray()).forEach((row) => { xp += row.amount; coins += Math.max(0, Math.floor(row.amount / 10)); });
  (await db.rewards.toArray()).forEach((row) => row.taken.forEach((item) => { coins -= item.cost; }));
  return { xp, coins };
}

/** Totals from before: what the stats say beyond what the records add up to. */
export async function baseNow() {
  const stats = await db.userStats.get('stats'), sum = await sums();
  return { xp: (stats?.totalXP ?? 0) - sum.xp, coins: (stats?.coins ?? 0) - sum.coins };
}

export async function addUp() {
  const stats = await db.userStats.get('stats'), base = (await db.settings.get('settings'))?.syncBase ?? { xp: 0, coins: 0 }, sum = await sums();
  if (!stats) return;
  const totalXP = Math.max(0, base.xp + sum.xp), { level, currentRank } = getLevelInfo(totalXP);
  await db.userStats.put({
    ...stats, totalXP, currentLevel: level, currentRank, coins: Math.max(0, base.coins + sum.coins),
    timeMinutesTracked: (await db.timeEntries.toArray()).reduce((all, row) => all + row.durationMinutes, 0),
    metricsLogged: await db.metricLogs.count(), achievementsUnlocked: await db.achievements.filter((row) => Boolean(row.unlockedAt)).count(),
    updatedAt: new Date().toISOString(),
  });
}
