import type { Habit, MetricDefinition } from '../types';
import { plural, unitFor } from './format';
import { isDue, isQuit, type HabitContext, type HabitDays } from './habits';
import { isStool, isTap } from './insights';
import { dayWord, parseQuick, repeatLabel, type QuickTodo } from './todos';

export interface Place { to: string; label: string }
/** Pages without a place in the menu. */
export const MORE_PLACES: Place[] = [{ to: '/app/achievements/share', label: 'Share a picture' }];
export type Quick = { id: string; title: string; hint: string; icon: string; color?: string } & (
  | { kind: 'habit'; habit: Habit; count?: number }
  | { kind: 'slip'; habit: Habit }
  | { kind: 'log'; metric: MetricDefinition; value: number | boolean }
  | { kind: 'open'; metric: MetricDefinition }
  | { kind: 'todo'; todo: QuickTodo }
  | { kind: 'timer'; name: string }
  | { kind: 'focus'; minutes: number; name: string }
  | { kind: 'note'; text: string }
  | { kind: 'go'; to: string }
);
export interface QuickData { habits: Habit[]; metrics: MetricDefinition[]; marks: Map<string, HabitDays>; ctx: HabitContext; places: Place[] }

/** What people type, and the word that is in the name. */
const ALSO: Record<string, string> = { slept: 'sleep', drank: 'water', pooped: 'poop', poo: 'poop', weigh: 'weight', weighed: 'weight', weighing: 'weight', coffee: 'caffeine', coffees: 'caffeine', spent: 'money', spend: 'money', workout: 'exercise', gym: 'exercise', felt: 'mood', feeling: 'mood', report: 'review', reports: 'review', awards: 'progress', level: 'progress', coins: 'progress', rewards: 'progress', export: 'backup', photo: 'picture', image: 'picture', post: 'share', theme: 'settings', dark: 'settings' };
const SMALL = new Set(['of', 'a', 'an', 'the', 'my', 'log', 'at', 'is', 'was', 'for', 'in']);
const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** How well typed words fit a name: every one must begin a word of it. 0 is no fit. */
export function fit(typed: string, name: string) {
  const own = words(name), asked = words(typed).filter((word) => !SMALL.has(word));
  if (!asked.length) return 0;
  let score = 0;
  for (const word of asked) {
    const at = own.findIndex((part) => part.startsWith(word));
    if (at >= 0) score += own[at] === word ? 3 : 2;
    else if (ALSO[word] && own.some((part) => part.startsWith(ALSO[word]))) score += 1.5;
    else return 0;
  }
  return score / asked.length + asked.length / own.length;
}

/** Units as people write them, and one spelling for each. */
const UNITS: Record<string, string> = Object.fromEntries(Object.entries({
  kg: 'kg kgs kilo kilos kilogram kilograms', lb: 'lb lbs pound pounds', min: 'min mins minute minutes', h: 'h hr hrs hour hours', cup: 'cup cups glass glasses',
  ml: 'ml', l: 'l litre litres liter liters', oz: 'oz ounce ounces', mg: 'mg', g: 'g gram grams', page: 'page pages', time: 'time times x', step: 'step steps', km: 'km', mile: 'mile miles mi', word: 'word words',
}).flatMap(([unit, forms]) => forms.split(' ').map((form) => [form, unit])));
const unitOf = (word: string) => UNITS[word.toLowerCase()] ?? word.toLowerCase().replace(/s$/, '');
const RATES: Record<string, number> = { 'kg>lb': 1 / 0.45359237, 'lb>kg': 0.45359237, 'min>h': 1 / 60, 'h>min': 60 };
/** A typed amount in the unit something is kept in. Undefined when the two do not go together. */
export function inUnit(value: number, typed: string | undefined, own: string) {
  if (!typed) return value;
  const from = unitOf(typed), to = unitOf(own);
  if (from === to) return value;
  const rate = RATES[`${from}>${to}`];
  return rate ? Math.round(value * rate * 100) / 100 : undefined;
}

const NOT_A_UNIT = /^(sun|mon|tues?|wed(nes)?|thu(rs?)?|fri|sat(ur)?)(day)?$|^(today|tonight|tomorrow|am|pm)$/i;
export interface Said { name: string; value?: number; unit?: string }
/** "weight 181.2 lbs", "2 cups of water" and "mood 7" as a name, a number and a unit. */
export function nameAndNumber(text: string): Said {
  const clean = text.trim(), num = String.raw`(\d+(?:[.,]\d+)?)`;
  const end = clean.match(new RegExp(String.raw`^(.*?\D)\s*${num}\s*(?:\/\s*10|%|([a-z]{1,9}))?$`, 'iu')), start = clean.match(new RegExp(String.raw`^${num}\s*(\D.*)$`, 'u'));
  const read = (value: string) => Number(value.replace(',', '.'));
  if (end && end[1].trim() && !NOT_A_UNIT.test(end[3] ?? '')) return { name: end[1].trim(), value: read(end[2]), ...(end[3] ? { unit: end[3] } : {}) };
  if (start) {
    const [, unit, rest] = start[2].match(/^(\p{L}+)\s+(?:of\s+)?(.+)$/iu) ?? [];
    return unit && UNITS[unit.toLowerCase()] ? { name: rest.trim(), value: read(start[1]), unit } : { name: start[2].trim(), value: read(start[1]) };
  }
  return { name: clean };
}

const topOf = (metric: MetricDefinition) => Number(metric.unit.match(/^\/(\d+)$/)?.[1] ?? (metric.type === 'rating' ? 5 : 10));
const show = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 2 });

function forHabit(habit: Habit, data: QuickData, said: Omit<Said, 'name'> = {}): Quick {
  const base = { id: `h-${habit.id}`, title: habit.name, icon: habit.icon, color: habit.color }, mark = data.marks.get(habit.id)?.get(data.ctx.today);
  if (isQuit(habit)) return { ...base, kind: 'slip', habit, hint: 'Log a slip' };
  const value = said.value === undefined ? undefined : inUnit(said.value, said.unit, habit.unit);
  if (mark?.done && value === undefined) return { ...base, kind: 'go', to: `/app/habits/${habit.id}`, hint: 'Done today. Open' };
  if (habit.targetCount <= 1) return { ...base, kind: 'habit', habit, hint: 'Tick for today' };
  // 20 minutes of something kept in pages: ask, do not guess.
  if (said.value !== undefined && !value) return { ...base, kind: 'go', to: `/app/habits/${habit.id}`, hint: 'Open' };
  const count = value ?? (habit.targetCount <= 12 ? 1 : habit.targetCount - (mark?.count ?? 0));
  return { ...base, kind: 'habit', habit, count, hint: `Add ${show(count)} ${unitFor(count, habit.unit)}${mark?.count ? ` to ${show(mark.count)}` : ''}` };
}

function forMetric(metric: MetricDefinition, amount: Omit<Said, 'name'> = {}, said = ''): Quick {
  const base = { id: `m-${metric.id}`, title: metric.name, icon: metric.icon, color: metric.color }, scale = metric.type === 'scale' || metric.type === 'rating';
  const value = amount.value === undefined ? undefined : inUnit(amount.value, amount.unit, metric.unit);
  if (metric.type === 'boolean') {
    const answer = /\b(yes|done|no)$/i.exec(said)?.[1].toLowerCase();
    if (answer) return { ...base, kind: 'log', metric, value: answer !== 'no', hint: `Log ${answer === 'no' ? 'no' : 'yes'}` };
  } else if (metric.type !== 'text' && metric.type !== 'time') {
    if (value !== undefined && (!scale || (value >= 1 && value <= topOf(metric)))) return { ...base, kind: 'log', metric, value, hint: scale ? `Log ${show(value)}${metric.unit.startsWith('/') ? metric.unit : ''}` : `Log ${show(value)} ${unitFor(value, metric.unit)}` };
    if (amount.value === undefined && isTap(metric) && !isStool(metric.name)) return { ...base, kind: 'log', metric, value: 1, hint: `Log 1 ${unitFor(1, metric.unit)}` };
  }
  return { ...base, kind: 'open', metric, hint: 'Log it' };
}

/** What the text could mean, best first. Nothing typed gives what is still open today. */
export function quickList(text: string, data: QuickData, starters: MetricDefinition[] = []): Quick[] {
  const typed = text.trim(), today = data.ctx.today;
  const habits = data.habits.filter((habit) => habit.status === 'active'), metrics = data.metrics.filter((metric) => !metric.archived);
  if (!typed) {
    const due = habits.filter((habit) => !isQuit(habit) && !data.marks.get(habit.id)?.get(today)?.done && isDue(habit, data.marks.get(habit.id) ?? new Map(), today, data.ctx));
    return [...due.slice(0, 4).map((habit) => forHabit(habit, data)), ...starters.slice(0, 4).map((metric) => forMetric(metric))];
  }
  const note = typed.match(/^(?:note|journal)[:\s]+(.+)$/isu)?.[1];
  if (note) return [{ id: 'note', kind: 'note', text: note.trim(), title: note.trim(), icon: 'PenLine', hint: "Add to today's note" }];

  const { name, value, unit } = nameAndNumber(typed), plain = name.replace(/\s+(yes|no|done)$/i, '');
  const found: { score: number; item: Quick }[] = [];
  const add = (score: number, item: Quick, bonus = 0) => { if (score > 0) found.push({ score: score + bonus, item }); };
  // A number means measuring more often than ticking, so metrics go first then.
  habits.forEach((habit) => add(Math.max(fit(plain, habit.name), value === undefined ? 0 : fit(typed, habit.name)), forHabit(habit, data, { value, unit }), value !== undefined ? 0 : data.marks.get(habit.id)?.get(today)?.done ? -0.5 : 0.2));
  metrics.forEach((metric) => add(fit(plain, metric.name), forMetric(metric, { value, unit }, typed), value === undefined ? 0 : 0.2));

  const verb = typed.match(/^(start|timer|track|focus)(?:\s+(.*))?$/i);
  if (verb) {
    const rest = nameAndNumber(verb[2] ?? ''), only = Number((verb[2] ?? '').replace(',', '.'));
    if (/focus/i.test(verb[1])) {
      const minutes = Math.min(600, Math.max(1, Math.round((only || rest.value) ?? 25))), about = only ? '' : rest.name.replace(/\b(on|for|min|minutes)\b/gi, '').trim();
      add(9, { id: 'focus', kind: 'focus', minutes, name: about, title: about ? `Focus on ${about}` : 'Focus', icon: 'Brain', hint: `Start ${plural(minutes, 'minute')}` });
    } else if (verb[2]?.trim()) add(4, { id: 'timer', kind: 'timer', name: verb[2].trim(), title: verb[2].trim(), icon: 'Timer', hint: 'Start a timer' });
  }
  data.places.forEach((place) => add(fit(typed, place.label) * 0.9, { id: place.to, kind: 'go', to: place.to, title: place.label, icon: 'MapPin', hint: 'Go to page' }));

  const best = found.sort((a, b) => b.score - a.score).slice(0, 6).map((row) => row.item), todo = parseQuick(typed, today);
  const when = [todo.due ? dayWord(todo.due, today) : 'Today', repeatLabel(todo.repeat), todo.priority ? `${todo.priority} priority` : ''].filter(Boolean).join(', ');
  return todo.title ? [...best, { id: 'todo', kind: 'todo', todo, title: todo.title, icon: 'ListChecks', hint: `Add a to-do. ${when}` }] : best;
}
