import type { Achievement, Settings, UserStats } from '../types';
import type { Progress } from '../hooks/useProgress';
import { rateOf } from '../utils/habits';
import { patterns, subjectsOf, type Subject } from '../utils/insights';
import { addDaysToKey } from '../utils/dates';
import { periodOf, reviewOf, type ReviewData } from '../utils/review';
import { ENOUGH, canShare, isPrivate, isPrivateAward, type ShareAsk } from './ask';
import { busyDays, inWords } from './picture';

export interface Offer { id: string; name: string; note: string; ask: ShareAsk; subject?: Subject }

/** The pictures this person has enough for today, best first. What people keep to themselves is in `personal`, never among the others. */
export function offersFor(data: ReviewData & { stats?: UserStats; settings?: Settings; achievements: Achievement[] }, progress: Progress): { open: Offer[]; personal: Offer[] } {
  const { streak, today } = progress, open: Offer[] = [], personal: Offer[] = [];
  const subjects = subjectsOf(data, today), active = new Set(data.habits.filter((habit) => habit.status === 'active').map((habit) => habit.id));
  const busy = busyDays(progress.input).size;
  if (busy >= 7) open.push({ id: 'year', name: busy >= 113 ? 'My year' : 'My days so far', note: 'A square for each day', ask: { kind: 'year', input: progress.input, best: streak.best } });
  if (streak.current >= ENOUGH) open.push({ id: 'streak', name: 'Streak', note: `${streak.current} days in a row`, ask: { kind: 'streak', current: streak.current, best: streak.best, active: progress.active, frozen: streak.frozenDays } });
  if (progress.xpEnabled && progress.level.level >= 2) open.push({ id: 'level', name: `Level ${progress.level.level}`, note: progress.level.currentRank, ask: { kind: 'level', xp: data.stats?.totalXP ?? 0 } });
  const starts = data.settings?.weekStartsOn, month = reviewOf(data, periodOf('month', today, starts, today), today), week = reviewOf(data, periodOf('week', addDaysToKey(today, -7), starts, today), today);
  const good = month.now.active >= 7 ? month : week.now.active >= ENOUGH ? week : undefined;
  if (good) open.push({ id: 'review', name: good.period.span === 'month' ? `My ${good.period.label.split(' ')[0]}` : 'Last week', note: 'Your review', ask: { kind: 'review', review: good, xp: progress.xpEnabled } });

  const kept = subjects.filter((subject) => canShare(subject) && (!subject.habit || active.has(subject.id)));
  const rate = (subject: Subject) => (subject.habit ? rateOf(subject.habit.habit, subject.habit.marks, subject.habit.ctx, 90)?.pct ?? 0 : 0);
  const habits = kept.filter((subject) => subject.habit && !subject.quit).sort((a, b) => rate(b) - rate(a) || b.days.length - a.days.length), metrics = kept.filter((subject) => !subject.habit && subject.days[subject.days.length - 1].date > addDaysToKey(today, -60)).sort((a, b) => b.days.length - a.days.length);
  const offer = (subject: Subject, note: string, range = 90): Offer => ({ id: subject.id, name: subject.name, note, subject, ask: { kind: 'subject', subject, range } });
  open.push(...habits.filter((subject) => !isPrivate(subject)).slice(0, 4).map((subject) => offer(subject, 'Habit')), ...metrics.filter((subject) => !isPrivate(subject)).slice(0, 4).map((subject) => offer(subject, 'Last 30 days', 30)));

  const secret = new Set(subjects.filter(isPrivate).map((subject) => subject.id)), tone = (id: string) => subjects.find((subject) => subject.id === id)?.color ?? '#6d5dfc';
  patterns(subjects, today).forEach((pattern, i) => {
    const hidden = pattern.private || pattern.ids.some((id) => secret.has(id)), row: Offer = { id: `pattern-${i}`, name: 'What goes together', note: hidden ? `This one names ${inWords(pattern.cause.name)} and ${inWords(pattern.effect)}.` : `${pattern.cause.name} and ${inWords(pattern.effect)}`, ask: { kind: 'insight', pattern: { ...pattern, private: hidden }, tone: tone(pattern.ids[1]) } };
    if (hidden) personal.push(row); else if (!open.some((other) => other.id.startsWith('pattern'))) open.push(row);
  });
  const award = data.achievements.filter((item) => item.unlockedAt && !isPrivateAward(item)).sort((a, b) => b.xpReward - a.xpReward)[0];
  if (award) open.push({ id: 'award', name: award.name, note: 'Award', ask: { kind: 'award', award } });
  const track = [...progress.tracks].sort((a, b) => b.tier - a.tier)[0];
  if (track && track.tier >= 1) open.push({ id: 'tier', name: track.name, note: 'Mastery', ask: { kind: 'tier', name: track.name, icon: track.icon, tier: track.tier, value: track.value, unit: track.unit } });

  personal.unshift(
    ...metrics.filter(isPrivate).map((subject) => offer(subject, `This one shows your ${inWords(subject.name)}.`, 30)),
    ...habits.filter(isPrivate).map((subject) => offer(subject, 'This one shows how often you do it.')),
    ...kept.filter((subject) => subject.quit).map((subject) => offer(subject, 'This one names what you are leaving behind.')),
  );
  return { open, personal };
}
