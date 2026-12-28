import type { Habit, MetricDefinition } from '../types';
import { plural, unitFor } from './format';
import { isDue, isQuit, type HabitContext, type HabitDays } from './habits';
import { isFood, isStool, isTap, nameKey } from './insights';
import { parseQuick, unreadDate, whenWords, type QuickContext, type QuickTodo } from './todos';
import { num } from './format';

export interface Place { to: string; label: string }
/** Pages without a place in the menu. */
export const MORE_PLACES: Place[] = [{ to: '/app/achievements/share', label: 'Share a picture' }, { to: '/app/reports?span=quarter', label: 'Quarter review' }, { to: '/app/reports?span=half', label: 'Half year review' }, { to: '/app/reports?span=health', label: 'Health log for a doctor' }];
export type Quick = { id: string; title: string; hint: string; icon: string; color?: string } & (
  | { kind: 'habit'; habit: Habit; count?: number }
  | { kind: 'slip'; habit: Habit }
  | { kind: 'log'; metric: MetricDefinition; value: number | boolean | string }
  | { kind: 'track'; metric: MetricDefinition; value?: number | boolean | string }
  | { kind: 'new'; draft: NewMetric; value?: number | string }
  | { kind: 'open'; metric: MetricDefinition }
  | { kind: 'todo'; todo: QuickTodo }
  | { kind: 'timer'; name: string }
  | { kind: 'focus'; minutes: number; name: string }
  | { kind: 'note'; text: string }
  | { kind: 'go'; to: string }
);
export interface QuickData { habits: Habit[]; metrics: MetricDefinition[]; marks: Map<string, HabitDays>; ctx: HabitContext; places: Place[]; read?: QuickContext }
export interface NewMetric { name: string; type: 'number' | 'scale' | 'text'; unit: string }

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
/** The same units as metrics write them. */
const unitNames: Record<string, string> = { kg: 'kg', lb: 'lbs', min: 'minutes', h: 'hours', cup: 'cups', page: 'pages', time: 'times', step: 'steps', word: 'words', mile: 'miles' };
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
const show = (value: number) => num(value, 2);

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

/** "food pasta with cream" for a metric that takes words: what comes after its name. */
function wordsFor(metric: MetricDefinition, typed: string) {
  if (typed.toLowerCase() === metric.name.trim().toLowerCase()) return '';
  const name = [metric.name.trim(), metric.name.trim().split(/\s+/)[0]].find((word) => word.length > 2 && typed.toLowerCase().startsWith(word.toLowerCase()) && /^[\s:]/.test(typed.slice(word.length)));
  return name ? typed.slice(name.length).replace(/^[\s:]+/, '') : '';
}

/** Things people score from 1 to 10. */
const FELT = /^(bloating|pain|headaches?|migraines?|cramps?|nausea|anxiety|stress|fatigue|tiredness|energy|mood|focus|hunger|itch(ing|iness)?|soreness|stiffness|heartburn|reflux|dizziness|motivation|happiness|sadness|anger|irritability|congestion|allergies|confidence|calm|joy|libido|.* pain|.* quality)$/i;
/** First words that ask for something to be done, so what follows is no measurement. */
const DO = /^(add|ask|bake|book|bring|buy|call|cancel|change|chapter|check|clean|collect|cook|do|draft|email|feed|find|finish|fix|get|give|go|grab|make|mail|meet|meeting|move|order|pack|pay|pick|plan|post|prepare|print|read|renew|rent|reply|return|review|room|save|see|sell|send|submit|take|talk|text|update|visit|wash|watch|win|write)$/i;
/** "bloating 6" as something new to keep track of, unless it reads like a thing to do. */
function newMetric(said: Said, typed: string): { draft: NewMetric; value?: number; sure: boolean } | undefined {
  const own = said.name.split(/\s+/);
  // "bloating" or "food" alone: nothing else it could sensibly be.
  if (said.value === undefined && (FELT.test(typed) || /^(food|meals?)$/i.test(typed))) return { draft: { name: typed[0].toUpperCase() + typed.slice(1), ...(FELT.test(typed) ? { type: 'scale' as const, unit: '/10' } : { type: 'text' as const, unit: '' }) }, sure: true };
  if (said.value === undefined || own.length > 3 || !/^\p{L}[\p{L}\s'-]{2,}$/u.test(said.name) || DO.test(own[0]) || /^(at|to|for|by|in|of|on|and|from|with|the|a)$/i.test(own[own.length - 1]) || (said.value >= 1900 && said.value < 2100 && !said.unit)) return undefined;
  const scale = !said.unit && Number.isInteger(said.value) && said.value >= 1 && said.value <= 10 && (FELT.test(said.name) || /\/\s*10$/.test(typed)), unit = said.unit ? unitNames[unitOf(said.unit)] ?? said.unit : 'times';
  return { draft: { name: said.name[0].toUpperCase() + said.name.slice(1), type: scale ? 'scale' : 'number', unit: scale ? '/10' : unit }, value: said.value, sure: scale || Boolean(said.unit) };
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
  metrics.forEach((metric) => add(fit(nameKey(plain), metric.name), forMetric(metric, { value, unit }, typed), value === undefined ? 0 : 0.2));
  // Hidden ones are only offered when nothing they already use fits.
  if (!found.length) data.metrics.filter((metric) => metric.archived).forEach((metric) => {
    const shown = { ...metric, archived: false }, words = metric.type === 'text' ? wordsFor(metric, typed) : '', item = forMetric(shown, { value, unit }, typed), logged = words || (item.kind === 'log' ? item.value : undefined);
    add(words ? 5 : fit(nameKey(plain), metric.name), { id: item.id, title: item.title, icon: item.icon, color: item.color, kind: 'track', metric, value: logged, hint: logged === undefined ? 'Start tracking it' : `Start tracking it and ${words ? `log “${words}”` : item.hint.replace(/^L/, 'l')}` });
  });
  metrics.forEach((metric) => {
    const words = metric.type === 'text' ? wordsFor(metric, typed) : '';
    if (words) add(5, { id: `t-${metric.id}`, title: metric.name, icon: metric.icon, color: metric.color, kind: 'log', metric, value: words, hint: `Log “${words}”` });
  });
  const eaten = typed.match(/^(?:i )?(?:ate|eaten|eating)\s+(.+)$/i)?.[1].trim(), food = eaten ? data.metrics.filter((metric) => metric.type === 'text' && isFood(metric.name)).sort((a, b) => Number(a.archived) - Number(b.archived))[0] : undefined;
  if (eaten) add(6, { id: 'ate', title: food?.name ?? 'Food', icon: food?.icon ?? 'UtensilsCrossed', color: food?.color, ...(food && !food.archived ? { kind: 'log' as const, metric: food, value: eaten, hint: `Log “${eaten}”` } : { ...(food ? { kind: 'track' as const, metric: food } : { kind: 'new' as const, draft: { name: 'Food', type: 'text' as const, unit: '' } }), value: eaten, hint: `Start tracking it and log “${eaten}”` }) });
  const known = found.length > 0;

  const verb = typed.match(/^(start|timer|track|focus)(?:\s+(.*))?$/i);
  if (verb) {
    const rest = nameAndNumber(verb[2] ?? ''), only = Number((verb[2] ?? '').replace(',', '.'));
    if (/focus/i.test(verb[1])) {
      const minutes = Math.min(600, Math.max(1, Math.round((only || rest.value) ?? 25))), about = only ? '' : rest.name.replace(/\b(on|for|min|minutes)\b/gi, '').trim();
      add(9, { id: 'focus', kind: 'focus', minutes, name: about, title: about ? `Focus on ${about}` : 'Focus', icon: 'Brain', hint: `Start ${plural(minutes, 'minute')}` });
    } else if (verb[2]?.trim()) add(4, { id: 'timer', kind: 'timer', name: verb[2].trim(), title: verb[2].trim(), icon: 'Timer', hint: 'Start a timer' });
  }
  data.places.forEach((place) => add(fit(typed, place.label) * 0.9, { id: place.to, kind: 'go', to: place.to, title: place.label, icon: 'MapPin', hint: 'Go to page' }));

  const best = found.sort((a, b) => b.score - a.score).slice(0, 6).map((row) => row.item), todo = parseQuick(typed, today, data.read);
  if (!todo.title) return best;
  const left = unreadDate(todo.title), when = whenWords(todo, todo.due ?? today, today).join(', ');
  const plan: Quick = { id: 'todo', kind: 'todo', todo, title: todo.title, icon: 'ListChecks', hint: `Add a to-do. ${when}${left ? `. “${left.words}” was not read as ${left.as}, so it stays in the name` : ''}` };
  const fresh = known || todo.due || todo.repeat || todo.priority || left ? undefined : newMetric({ name, value, unit }, typed);
  const track: Quick[] = fresh ? [{ id: 'new', kind: 'new', draft: fresh.draft, value: fresh.value, title: `Track ${fresh.draft.name}${fresh.value === undefined ? '' : `, ${show(fresh.value)}`}`, icon: 'Activity', hint: `New metric, ${fresh.draft.type === 'scale' ? 'from 1 to 10' : fresh.draft.type === 'text' ? 'in your own words' : `in ${fresh.draft.unit}`}` }] : [];
  // With a day in it, "food shopping tomorrow" is a plan before it is a meal.
  const planned = Boolean(todo.due || todo.repeat) && best[0]?.kind === 'log' && typeof best[0].value === 'string';
  return planned ? [plan, ...best] : fresh?.sure ? [...best, ...track, plan] : [...best, plan, ...track];
}
