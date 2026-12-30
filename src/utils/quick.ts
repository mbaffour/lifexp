import type { Habit, MetricDefinition } from '../types';
import { plural, unitFor } from './format';
import { isDue, isQuit, type HabitContext, type HabitDays } from './habits';
import { addDaysToKey, prettyClock } from './dates';
import { isFood, isStool, isTap, nameKey } from './insights';
import { parseQuick, unreadDate, whenWords, type QuickContext, type QuickTodo } from './todos';
import { num } from './format';

export interface Place { to: string; label: string }
/** Pages without a place in the menu. */
export const MORE_PLACES: Place[] = [{ to: '/app/achievements/share', label: 'Share a picture' }, { to: '/app/reports?span=quarter', label: 'Quarter review' }, { to: '/app/reports?span=half', label: 'Half year review' }, { to: '/app/reports?span=health', label: 'Health log for a doctor' }];
/** When it happened, if not just now. */
export interface Moment { date: string; time?: string }
export type Quick = { id: string; title: string; hint: string; icon: string; color?: string; when?: Moment } & (

  | { kind: 'habit'; habit: Habit; count?: number }
  | { kind: 'slip'; habit: Habit }
  | { kind: 'log'; metric: MetricDefinition; value: number | boolean | string; tags?: string[] }
  | { kind: 'track'; metric: MetricDefinition; value?: number | boolean | string; tags?: string[] }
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
const ALSO: Record<string, string> = { slept: 'sleep', drank: 'water', pooped: 'poop', poo: 'poop', weigh: 'weight', weighed: 'weight', weighing: 'weight', coffee: 'caffeine', coffees: 'caffeine', spent: 'money', spend: 'money', workout: 'exercise', gym: 'exercise', exercised: 'exercise', trained: 'exercise', bloated: 'bloat', stressed: 'stress', anxious: 'anxi', tired: 'energy', ran: 'run', walked: 'walk', swam: 'swim', cycled: 'cycl', biked: 'bik', meditated: 'meditat', studied: 'stud', journaled: 'journal', stretched: 'stretch', napped: 'nap', felt: 'mood', feeling: 'mood', report: 'review', reports: 'review', awards: 'progress', level: 'progress', coins: 'progress', rewards: 'progress', export: 'backup', photo: 'picture', image: 'picture', post: 'share', theme: 'settings', dark: 'settings' };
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

function forHabit(habit: Habit, data: QuickData, said: Omit<Said, 'name'> = {}, day = data.ctx.today): Quick {
  const base = { id: `h-${habit.id}`, title: habit.name, icon: habit.icon, color: habit.color }, mark = data.marks.get(habit.id)?.get(day), today = day === data.ctx.today;
  if (isQuit(habit)) return { ...base, kind: 'slip', habit, hint: 'Log a slip' };
  const value = said.value === undefined ? undefined : inUnit(said.value, said.unit, habit.unit);
  if (mark?.done && value === undefined) return { ...base, kind: 'go', to: `/app/habits/${habit.id}`, hint: `Done ${today ? 'today' : 'yesterday'}. Open` };
  if (habit.targetCount <= 1) return { ...base, kind: 'habit', habit, hint: today ? 'Tick for today' : 'Tick' };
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

const MEAL = 'breakfast|brunch|lunch|dinner|supper|snack';
const TOLD = /^(?:i(?:['’]?ve|['’]?m| am| have)?\s+)?(?:(?:just|already)\s+)*((?:had|took|did|done|drank|went for|went to|feeling|feel|felt)\s+)?(?:(?:an?|the|my|some|another)\s+)*/i;
const HOURS = { morning: '09:00', afternoon: '15:00', evening: '20:00', night: '21:00' };
/**
 * What happened and when, out of "i had a poop yesterday at 8am". Only a time that has passed counts,
 * so a plan is left as it was typed. `told` is true when the words say that it is done.
 */
export function happened(typed: string, today: string, now = '') {
  let text = typed.replace(/\s+/g, ' ').trim(), when: Moment | undefined, time: string | undefined, rest = text;
  const clock = text.match(/\s(?:at |@ ?)?(\d{1,2})(?::(\d{2}))? ?([ap])\.?m\.?(?= yesterday$|$)/i);
  if (clock && +clock[1] >= 1 && +clock[1] <= 12 && +(clock[2] ?? 0) < 60) {
    time = `${String((+clock[1] % 12) + (clock[3].toLowerCase() === 'p' ? 12 : 0)).padStart(2, '0')}:${clock[2] ?? '00'}`;
    rest = text.replace(clock[0], '');
  }
  const back = rest.match(/(?:^|\s)(?:yesterday(?: (morning|afternoon|evening|night))?|(last night))(?=\s|$)/i);
  if (back) {
    text = rest.replace(back[0], ' ').replace(/\s+/g, ' ').trim();
    // Last night's sleep belongs to the morning it ended.
    const slept = Boolean(back[2]) && /\b(sle(ep|pt))/i.test(text), part = (back[1] ?? (back[2] ? 'night' : ''))?.toLowerCase() as keyof typeof HOURS;
    if (!slept) when = { date: addDaysToKey(today, -1), ...(time ?? HOURS[part] ? { time: time ?? HOURS[part] } : {}) };
  } else if (time && now && time <= now) { text = rest; when = { date: today, time }; }
  text = text.replace(/\s(?:this morning|earlier(?: today)?|just now)$/i, '');
  const lead = text.match(TOLD)!, told = Boolean(lead[1]) || Boolean(when) || /^(?:i(?:['’]?ve)? )?(?:just )?(?:ate|eaten) /i.test(text), after = text.slice(lead[0].length);
  if (told || /\d/.test(text)) text = text.replace(/\s(?:today)$/i, '');
  // "felt 7" is only a number without its first word.
  const bare = (/\p{L}/u.test(after) ? text.slice(lead[0].length) : text)
    .replace(/(\d+) ?(?:h|hrs?|hours?) ?(?:and )?([0-5]?\d) ?(?:m|mins?|minutes?)?$/i, (_, h, m) => `${Math.round((+h + +m / 60) * 100) / 100} h`)
    .replace(/(\d+)(?: and a half| 1\/2) (?=\p{L})/iu, '$1.5 ').replace(/\b(?:worked|working|work) out\b/i, 'workout');
  return { text, bare: bare || text, when, told, feel: /^feel|^felt/i.test(lead[1] ?? '') };
}

/** Things people score from 1 to 10. */
const FELT = /^(bloating|pain|headaches?|migraines?|cramps?|nausea|anxiety|stress|fatigue|tiredness|energy|mood|focus|hunger|itch(ing|iness)?|soreness|stiffness|heartburn|reflux|dizziness|motivation|happiness|sadness|anger|irritability|congestion|allergies|confidence|calm|joy|libido|.* pain|.* quality)$/i;
/** First words that ask for something to be done, so what follows is no measurement. */
const DO = /^(add|ask|bake|book|bring|buy|call|cancel|change|chapter|check|clean|collect|cook|do|draft|email|feed|find|finish|fix|get|give|go|grab|make|mail|meet|meeting|move|order|pack|pay|pick|plan|post|prepare|print|read|renew|rent|reply|return|review|room|save|see|sell|send|submit|take|talk|text|update|visit|wash|watch|win|write)$/i;
/** "bloating 6" as something new to keep track of, unless it reads like a thing to do. */
const DOING: Record<string, string> = { ran: 'Running', jogged: 'Running', walked: 'Walking', swam: 'Swimming', cycled: 'Cycling', biked: 'Cycling', meditated: 'Meditation', studied: 'Studying', napped: 'Nap', stretched: 'Stretching' };
function newMetric(said: Said, typed: string): { draft: NewMetric; value?: number; sure: boolean } | undefined {
  const own = said.name.split(/\s+/);
  const counted = said.value === undefined || said.unit ? undefined : { steps: ['Steps', 'steps'], miles: ['Distance', 'miles'], km: ['Distance', 'km'] }[said.name.toLowerCase()];
  if (counted) return { draft: { name: counted[0], type: 'number', unit: counted[1] }, value: said.value, sure: true };
  // "bloating" or "food" alone: nothing else it could sensibly be.
  if (said.value === undefined && (FELT.test(typed) || /^(food|meals?)$/i.test(typed))) return { draft: { name: typed[0].toUpperCase() + typed.slice(1), ...(FELT.test(typed) ? { type: 'scale' as const, unit: '/10' } : { type: 'text' as const, unit: '' }) }, sure: true };
  if (said.value === undefined || own.length > 3 || !/^\p{L}[\p{L}\s'-]{2,}$/u.test(said.name) || DO.test(own[0]) || /^(at|to|for|by|in|of|on|and|from|with|the|a)$/i.test(own[own.length - 1]) || (said.value >= 1900 && said.value < 2100 && !said.unit)) return undefined;
  const scale = !said.unit && Number.isInteger(said.value) && said.value >= 1 && said.value <= 10 && (FELT.test(said.name) || /\/\s*10$/.test(typed)), unit = said.unit ? unitNames[unitOf(said.unit)] ?? said.unit : 'times';
  return { draft: { name: DOING[said.name.toLowerCase()] ?? said.name[0].toUpperCase() + said.name.slice(1), type: scale ? 'scale' : 'number', unit: scale ? '/10' : unit }, value: said.value, sure: scale || Boolean(said.unit) };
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

  const past = happened(typed, today, data.read?.now), { when, told } = past, day = when?.date ?? today;
  const { name, value, unit } = nameAndNumber(past.bare), plain = name.replace(/\s+(yes|no|done)$/i, '');
  // "Take vitamins" is found by "take" as typed, and by "vitamins" out of "i took my vitamins".
  const ways = [plain, nameAndNumber(past.text).name, plain.replace(/\bworkout\b/i, 'work out')], fits = (own: string, change = (text: string) => text) => Math.max(...ways.map((way) => fit(change(way), own)));
  // Two coffees are not 2 mg.
  const said: Omit<Said, 'name'> = { value, unit }, heard = (metric: MetricDefinition) => (value !== undefined && value <= 12 && !unit && /^mg$/i.test(metric.unit) && /\b(coffees?|teas?|espressos?|lattes?)\b/i.test(name) ? {} : said);
  const found: { score: number; item: Quick }[] = [];
  const add = (score: number, item: Quick, bonus = 0) => { if (score > 0) found.push({ score: score + bonus, item }); };
  // A number means measuring more often than ticking, so metrics go first then.
  habits.forEach((habit) => add(Math.max(fits(habit.name), value === undefined ? 0 : fit(typed, habit.name)), forHabit(habit, data, said, day), value !== undefined ? 0 : data.marks.get(habit.id)?.get(day)?.done ? -0.5 : 0.2));
  metrics.forEach((metric) => add(fits(metric.name, nameKey), forMetric(metric, heard(metric), past.text), value === undefined ? 0 : 0.2));
  // Hidden ones are only offered when nothing they already use fits.
  if (!found.length) data.metrics.filter((metric) => metric.archived).forEach((metric) => {
    const shown = { ...metric, archived: false }, words = metric.type === 'text' ? wordsFor(metric, past.text) : '', item = forMetric(shown, heard(metric), past.text), logged = words || (item.kind === 'log' ? item.value : undefined);
    add(words ? 5 : fits(metric.name, nameKey), { id: item.id, title: item.title, icon: item.icon, color: item.color, kind: 'track', metric, value: logged, hint: logged === undefined ? 'Start tracking it' : `Start tracking it and ${words ? `log “${words}”` : item.hint.replace(/^L/, 'l')}` });
  });
  metrics.forEach((metric) => {
    const words = metric.type === 'text' ? wordsFor(metric, past.text) : '';
    if (words) add(5, { id: `t-${metric.id}`, title: metric.name, icon: metric.icon, color: metric.color, kind: 'log', metric, value: words, hint: `Log “${words}”` });
  });
  const kept = (of: (metric: MetricDefinition) => boolean) => data.metrics.filter(of).sort((a, b) => Number(a.archived) - Number(b.archived))[0];
  // Words for what was eaten: said outright, or with the meal beside it.
  const about = new RegExp(String.raw`^\S.*\s(?:for|as) (?:a |my )?(?:${MEAL})$`, 'i'), first = past.bare.split(' ')[0];
  const eaten = past.text.match(/^(?:i(?:['’]?ve)? )?(?:just )?(?:ate|eaten|eating)\s+(.+)$/i)?.[1].trim() ?? past.text.match(new RegExp(String.raw`^((?:${MEAL})(?::| was) ?\S.*)$`, 'i'))?.[1] ?? (about.test(past.bare) && (told || !DO.test(first)) ? past.bare : undefined);
  const maybe = eaten ? undefined : !found.length && /^(?:i )?(?:just )?had\s/i.test(past.text) && !/\d/.test(past.bare) ? past.bare : new RegExp(String.raw`^(?:${MEAL}) \S`, 'i').test(past.text) ? past.text : undefined;
  const food = kept((metric) => metric.type === 'text' && isFood(metric.name)), meal = (value: string): Quick => ({ id: 'ate', title: food?.name ?? 'Food', icon: food?.icon ?? 'UtensilsCrossed', color: food?.color, ...(food && !food.archived ? { kind: 'log' as const, metric: food, value, hint: `Log “${value}”` } : { ...(food ? { kind: 'track' as const, metric: food } : { kind: 'new' as const, draft: { name: 'Food', type: 'text' as const, unit: '' } }), value, hint: `Start tracking it and log “${value}”` }) });
  if (eaten) add(6, meal(eaten));
  const shape = past.text.match(/\btype ?([1-7])\b/i)?.[1], stool = shape && /\b(poo\w*|stools?|bowel)\b/i.test(past.text) ? kept((metric) => isStool(metric.name) && metric.type === 'number') : undefined;
  if (stool) add(7, { id: `m-${stool.id}`, title: stool.name, icon: stool.icon, color: stool.color, kind: stool.archived ? 'track' : 'log', metric: stool, value: 1, tags: [`type:${shape}`], hint: `${stool.archived ? 'Start tracking it and log' : 'Log'} one, type ${shape}` });
  // "181 lbs" can only be a weight, when weight is what they keep.
  const scales = value !== undefined && ['kg', 'lb'].includes(unitOf(name)) ? metrics.find((metric) => /weight/i.test(metric.name) && ['kg', 'lb'].includes(unitOf(metric.unit))) : undefined;
  if (scales) add(5, forMetric(scales, { value, unit: name }));
  const mood = past.feel && value === undefined && !found.length ? metrics.find((metric) => /\bmood\b/i.test(metric.name)) : undefined;
  if (mood) add(1, forMetric(mood));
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

  const ago = when ? [when.date === today ? '' : 'yesterday', when.time ? prettyClock(when.time) : ''].filter(Boolean).join(', ') : '';
  // The same thing found two ways is one row: the surest.
  const dated = (item: Quick): Quick => (when && ['habit', 'log', 'track', 'new', 'open'].includes(item.kind) && !(item.kind === 'habit' && when.date === today) ? { ...item, when, hint: item.kind === 'habit' ? `${item.hint} for yesterday` : `${item.hint}, ${ago}` } : item);
  const best = found.sort((a, b) => b.score - a.score).filter((row, i, all) => all.findIndex((other) => other.item.id === row.item.id) === i).slice(0, 6).map((row) => dated(row.item)), todo = parseQuick(typed, today, data.read);
  if (!todo.title) return best;
  const left = unreadDate(todo.title), due = whenWords(todo, todo.due ?? today, today).join(', ');
  const plan: Quick = { id: 'todo', kind: 'todo', todo, title: todo.title, icon: 'ListChecks', hint: `Add a to-do. ${due}${left ? `. “${left.words}” was not read as ${left.as}, so it stays in the name` : ''}` };
  const fresh = found.length || known || (todo.due && !told) || todo.repeat || todo.priority || left ? undefined : newMetric({ name, value, unit }, past.bare), sure = fresh?.sure || (told && value !== undefined);
  const track: Quick[] = fresh ? [dated({ id: 'new', kind: 'new', draft: fresh.draft, value: fresh.value, title: `Track ${fresh.draft.name}${fresh.value === undefined ? '' : `, ${show(fresh.value)}`}`, icon: 'Activity', hint: `New metric, ${fresh.draft.type === 'scale' ? 'from 1 to 10' : fresh.draft.type === 'text' ? 'in your own words' : `in ${fresh.draft.unit}`}` })] : maybe ? [dated(meal(maybe))] : [];
  // With a day in it, "food shopping tomorrow" is a plan before it is a meal.
  const planned = !eaten && !told && Boolean(todo.due || todo.repeat) && best[0]?.kind === 'log' && typeof best[0].value === 'string';
  return planned ? [plan, ...best] : sure ? [...best, ...track, plan] : [...best, plan, ...track];
}
