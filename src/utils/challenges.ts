/**
 * Challenges the person has taken on. They are kept in the `quests` table, which backups and sync
 * already cover. A record holds only when it began and what was ticked. Everything else is worked
 * out here from that and the logs, so nothing can drift. Checked by tools/test-challenges.mjs.
 */
import type { Quest } from '../types';
import { CHALLENGES, DARES, type ChallengeIdea, type Counted, type Summed } from '../data/challenges';
import { addDaysToKey, dateKey, todayKey } from './dates';
import { allMarks, contextOf, isDue, isQuit } from './habits';
import type { ProgressInput } from './progression';

/** More than this at once is a to-do list, not a game. */
export const MOST = 5;
export const DARE_XP = 15;
const SIDE = 4;

const byKey = new Map(CHALLENGES.map((idea) => [idea.key, idea]));
export const ideaOf = (key: string | undefined) => byKey.get(key ?? '');

/** What finishing one is worth: a little more than the daily quests would pay for the same days. */
export const worth = (idea: ChallengeIdea) => (idea.cells ? 100 : idea.sum ? 150 : Math.max(50, Math.round((idea.goal * 14) / 10) * 10));
export const lengthOf = (idea: ChallengeIdea) => (idea.cells ? 'Four in a row' : idea.sum ? `In ${idea.sum.within} days` : `${idea.goal} days`);

/** A tick is the day it was made on. On a bingo card the square stands in front: "7@2027-01-01". */
export const dayOfMark = (mark: string) => mark.slice(mark.indexOf('@') + 1);
const squareOf = (mark: string) => Number(mark.slice(0, mark.indexOf('@')));
/** Days something was ticked, which count as days on which the person showed up. */
export const challengeDays = (quests: Quest[] = []) => quests.flatMap((row) => (row.type === 'challenge' ? (row.marks ?? []).map(dayOfMark) : row.type === 'dare' && row.status === 'completed' ? [row.date] : []));

/** What was ticked, finished or dared on a day, in words. */
export function challengesOn(quests: Quest[], day: string): { id: string; name: string; value: string }[] {
  return quests.flatMap((row) => {
    if (row.type === 'dare') return row.status === 'completed' && row.date === day ? [{ id: row.id, name: row.title, value: 'Dare done' }] : [];
    const idea = row.type === 'challenge' ? ideaOf(row.key) : undefined;
    if (!idea) return [];
    const marks = [...new Set(row.marks ?? [])].sort((a, b) => dayOfMark(a).localeCompare(dayOfMark(b))), here = marks.filter((mark) => dayOfMark(mark) === day);
    const ended = row.status !== 'open' && row.doneAt && dateKey(row.doneAt) === day;
    if (!here.length && !ended) return [];
    const did = idea.cells ? here.map((mark) => idea.cells![squareOf(mark)]).filter(Boolean).join(', ') : here.length ? idea.list?.[marks.indexOf(here[0])] : '';
    return [{ id: row.id, name: did ? `${idea.title}: ${did}` : idea.title, value: ended ? 'Finished' : 'Ticked' }];
  });
}

const hash = (text: string) => { let h = 2166136261; for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0; };
/** Where each square lies, mixed by when the card was taken, so the next card is another one. */
export const cardOrder = (id: string, count = SIDE * SIDE) => Array.from({ length: count }, (_, i) => i).sort((a, b) => hash(`${id}:${a}`) - hash(`${id}:${b}`) || a - b);

const LINES = (() => {
  const line = Array.from({ length: SIDE }, (_, i) => i);
  return [...line.map((row) => line.map((col) => row * SIDE + col)), ...line.map((col) => line.map((row) => row * SIDE + col)), line.map((i) => i * SIDE + i), line.map((i) => i * SIDE + SIDE - 1 - i)];
})();

/** What the logs say about each day from `from` to `to`, each list gone through once. */
function counter(input: ProgressInput, what: Counted | Summed, from: string, to: string) {
  const inside = (day: string) => day >= from && day <= to, per = new Map<string, number>();
  const add = (day: string, amount = 1) => { if (inside(day)) per.set(day, (per.get(day) ?? 0) + amount); };
  const logs = (name: string) => { const id = input.metricDefinitions.find((row) => row.name === name)?.id; return id ? input.metricLogs.filter((row) => row.metricId === id) : []; };
  if (what === 'mood') logs('Mood').forEach((row) => add(row.date));
  else if (what === 'sleep') logs('Sleep hours').forEach((row) => add(row.date, Number(row.value) || 0));
  else if (what === 'water') logs('Water intake').forEach((row) => add(row.date, Number(row.value) || 0));
  else if (what === 'metrics3' || what === 'metrics') input.metricLogs.forEach((row) => add(row.date));
  else if (what === 'note') input.dayNotes?.forEach((row) => { if (row.text.trim()) add(row.date); });
  else if (what === 'focus') input.timeEntries.forEach((row) => add(dateKey(row.startTime), row.durationMinutes));
  else if (what === 'todo' || what === 'todos') input.todoItems.forEach((row) => { if (row.completedAt) add(dateKey(row.completedAt)); });
  else if (what === 'plan') {
    input.todoItems.forEach((row) => { const made = dateKey(row.createdAt), next = addDaysToKey(made, 1); if (row.dueDate === next || row.scheduledDate === next) add(made); });
    input.timetableBlocks.forEach((row) => { const made = dateKey(row.createdAt); if (row.date === addDaysToKey(made, 1)) add(made); });
  } else {
    const marks = allMarks(input.habits, input.habitCompletions), building = input.habits.filter((habit) => !isQuit(habit));
    if (what !== 'everyHabit') building.forEach((habit) => marks.get(habit.id)?.forEach((mark, day) => { if (mark.done) add(day); }));
    else {
      const ctx = contextOf(input, to), active = building.filter((habit) => habit.status === 'active');
      for (let day = from; day <= to; day = addDaysToKey(day, 1)) {
        const due = active.filter((habit) => dateKey(habit.createdAt) <= day && isDue(habit, marks.get(habit.id)!, day, ctx));
        if (due.length && due.every((habit) => marks.get(habit.id)?.get(day)?.done)) add(day);
      }
    }
  }
  return per;
}
/** How much of it makes a day count. */
const ENOUGH: Record<Counted, number> = { mood: 1, sleep: 7, water: 6, note: 1, habit2: 2, focus: 25, metrics3: 3, todo: 1, plan: 1, everyHabit: 1 };

export interface ChallengeState {
  row: Quest; idea: ChallengeIdea; xp: number;
  /** How far it is, never more than `goal`. */
  value: number; goal: number;
  /** Everything asked for is there. It still waits for the person to collect it. */
  ready: boolean;
  /** It had a time limit, and that has passed. */
  over: boolean;
  /** Ticked, or counted by the logs, today. */
  today: boolean;
  /** The logs answer it, so there is nothing to tick. */
  byLogs: boolean;
  /** What today asks for: today's own once it is ticked, otherwise the next one. */
  task: string;
  /** Last day of one with a limit. */
  ends?: string;
  /** For a bingo card: its squares in the order they lie, and those in a finished line. */
  card?: { square: number; text: string; on: boolean; inLine: boolean }[];
}

export function stateOf(row: Quest, input: ProgressInput, today = todayKey()): ChallengeState | null {
  const idea = ideaOf(row.key);
  if (!idea) return null;   // from a newer version of the app
  const base = { row, idea, xp: row.xpReward, over: false, byLogs: false, task: idea.text };
  if (idea.cells) {
    const ticked = new Set((row.marks ?? []).map(squareOf)), order = cardOrder(row.id, idea.cells.length);
    const on = order.map((square) => ticked.has(square)), best = Math.max(...LINES.map((line) => line.filter((place) => on[place]).length));
    const won = new Set(LINES.filter((line) => line.every((place) => on[place])).flat());
    return { ...base, value: best, goal: SIDE, ready: best >= SIDE, today: (row.marks ?? []).some((mark) => dayOfMark(mark) === today), card: order.map((square, place) => ({ square, text: idea.cells![square], on: on[place], inLine: won.has(place) })) };
  }
  if (idea.sum) {
    const ends = addDaysToKey(row.date, idea.sum.within - 1), per = counter(input, idea.sum.of, row.date, ends < today ? ends : today);
    const all = [...per.values()].reduce((sum, amount) => sum + amount, 0), ready = all >= idea.goal;
    return { ...base, byLogs: true, value: Math.min(idea.goal, Math.floor(all)), goal: idea.goal, ready, over: !ready && today > ends, today: Boolean(per.get(today)), ends };
  }
  if (idea.count) {
    const need = ENOUGH[idea.count], days = [...counter(input, idea.count, row.date, today)].filter(([, amount]) => amount >= need).map(([day]) => day);
    return { ...base, byLogs: true, value: Math.min(idea.goal, days.length), goal: idea.goal, ready: days.length >= idea.goal, today: days.includes(today) };
  }
  const days = [...new Set(row.marks ?? [])].filter((day) => day <= today).sort(), done = days.includes(today);
  const step = Math.min(idea.goal - 1, done ? days.indexOf(today) : days.length);
  return { ...base, value: Math.min(idea.goal, days.length), goal: idea.goal, ready: days.length >= idea.goal, today: done, task: idea.list?.[step] ?? idea.text };
}

const taken = (quests: Quest[], open: boolean) => quests.filter((row) => row.type === 'challenge' && (row.status === 'open') === open);
/** The ones going on, oldest first. */
export const openChallenges = (quests: Quest[], input: ProgressInput, today = todayKey()) =>
  taken(quests, true).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).flatMap((row) => stateOf(row, input, today) ?? []);
/** The finished ones, newest first. They keep their own title, so they stay even if the idea goes. */
export const finished = (quests: Quest[]) => taken(quests, false).sort((a, b) => (b.doneAt ?? b.date).localeCompare(a.doneAt ?? a.date));

/** Needs something the person has: a metric to log, habits to finish. */
function possible(idea: ChallengeIdea, input: ProgressInput) {
  const has = (name: string) => input.metricDefinitions.some((row) => row.name === name && !row.archived), habits = input.habits.filter((row) => row.status === 'active' && !isQuit(row)).length;
  if (idea.count === 'mood') return has('Mood');
  if (idea.count === 'sleep') return has('Sleep hours');
  if (idea.count === 'water') return has('Water intake');
  if (idea.count === 'metrics3' || idea.sum?.of === 'metrics') return input.metricDefinitions.some((row) => !row.archived);
  if (idea.count === 'habit2') return habits >= 2;
  if (idea.count === 'everyHabit') return habits >= 1;
  if (idea.sum?.of === 'habits') return habits >= 4;
  return true;
}
/** What can still be taken on. One that is going on is not offered again. */
export const choices = (quests: Quest[], input: ProgressInput) => { const going = new Set(taken(quests, true).map((row) => row.key)); return CHALLENGES.filter((idea) => !going.has(idea.key) && possible(idea, input)); };

/** A few to look at first, other ones each day and no two of a kind. Ones already finished come last. */
export function pickedFor(quests: Quest[], input: ProgressInput, today = todayKey(), count = 6) {
  const before = new Set(finished(quests).map((row) => row.key)), groups = new Set<string>();
  const order = choices(quests, input).sort((a, b) => Number(before.has(a.key)) - Number(before.has(b.key)) || hash(`${today}:${a.key}`) - hash(`${today}:${b.key}`));
  const first = order.filter((idea) => !groups.has(idea.group) && groups.add(idea.group));
  return [...first, ...order.filter((idea) => !first.includes(idea))].slice(0, count);
}

const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86400000);
/** Steps through every dare before one comes again. */
const dareFor = (day: string) => ((dayNumber(day) * 37) % DARES.length + DARES.length) % DARES.length;
export interface Dare { id: string; date: string; title: string; done: boolean; swapped: boolean; row?: Quest }
/** The same dare on every device. Once it is swapped or done it is written down, and then the record speaks. */
export function dareOn(quests: Quest[], day = todayKey()): Dare {
  const id = `dare_${day}`, row = quests.find((item) => item.id === id);
  return { id, date: day, title: row?.title ?? DARES[dareFor(day)], done: row?.status === 'completed', swapped: Boolean(row?.swapped), row };
}
/** The one offered instead: far from today's, and not one of the coming days. */
export const otherDare = (day = todayKey()) => DARES[(dareFor(day) + Math.floor(DARES.length / 2)) % DARES.length];
