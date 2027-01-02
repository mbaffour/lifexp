import { COUNT_IDEAS, ideaFor } from '../data/ideas';
import type { Habit, MetricDefinition } from '../types';
import { answer, type Library } from './answers';
import { plural, unitFor } from './format';
import { asksAmount, isDue, isQuit, isTally, type HabitContext, type HabitDays } from './habits';
import { addDaysToKey, dayWords, prettyClock, weekdayOf } from './dates';
import { everyday, isFamily, type Everyday } from './everyday';
import { hasTag, oneEach } from './tags';
import { mend, wonder, type Mend } from './wonder';
import { joinNight, readNight, sleptBetween, type Night } from './night';
import { isThanks, isUndo, onDays, spentTime, toBreak } from './spoken';
import { isCounter, isFood, wayOf, isPressure, isStool, readPressure, isTap, nameKey } from './insights';
import { parseQuick, unreadDate, whenWords, type QuickContext, type QuickTodo } from './todos';
import { num } from './format';

export interface Place { to: string; label: string }
/** Pages without a place in the menu. */
export const MORE_PLACES: Place[] = [{ to: '/app/achievements/share', label: 'Share a picture' }, { to: '/app/reports?span=quarter', label: 'Quarter review' }, { to: '/app/reports?span=half', label: 'Half year review' }, { to: '/app/reports?span=health', label: 'Health log for a doctor' }];
/** When it happened, if not just now. */
export interface Moment { date: string; time?: string }
export type Quick = { id: string; title: string; hint: string; icon: string; color?: string; when?: Moment; night?: Night } & (

  | { kind: 'habit'; habit: Habit; count?: number }
  | { kind: 'slip'; habit: Habit }
  | { kind: 'log'; metric: MetricDefinition; value: number | boolean | string; tags?: string[]; note?: string; own?: string[] }
  | { kind: 'track'; metric: MetricDefinition; value?: number | boolean | string; tags?: string[]; note?: string; own?: string[] }
  | { kind: 'new'; draft: NewMetric; value?: number | string; note?: string; own?: string[] }
  | { kind: 'open'; metric: MetricDefinition }
  | { kind: 'todo'; todo: QuickTodo }
  | { kind: 'timer'; name: string }
  | { kind: 'focus'; minutes: number; name: string }
  | { kind: 'note'; text: string }
  | { kind: 'spent'; name: string; minutes: number }
  | { kind: 'begin'; name: string; quit?: boolean; days?: number[]; count?: boolean }
  | { kind: 'night' }
  | { kind: 'mend'; fix: Mend }
  | { kind: 'undo' }
  | { kind: 'go'; to: string }
  | { kind: 'answer'; to?: string }
  | { kind: 'many'; parts: Part[]; left: string }
);
/** What can be one of several things said in one line. */
export type Part = Extract<Quick, { kind: 'habit' | 'log' | 'track' | 'new' | 'open' }>;
export interface QuickData { habits: Habit[]; metrics: MetricDefinition[]; marks: Map<string, HabitDays>; ctx: HabitContext; places: Place[]; read?: QuickContext; library?: () => Library; /** Now, and what is known of last night. */ at?: Date; night?: Night }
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
  if (isTally(habit)) {
    if ((value === undefined && asksAmount(habit)) || (said.value !== undefined && !value)) return { ...base, kind: 'go', to: `/app/habits/${habit.id}`, hint: 'Open' };
    return { ...base, kind: 'habit', habit, count: value ?? 1, hint: `Add ${show(value ?? 1)} ${unitFor(value ?? 1, habit.unit)}${mark?.count ? ` to ${show(mark.count)}` : ''}` };
  }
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
/** "Had pizza" is a meal. "Had a blackout" is not. */
const DISH = /\b(pizza|pasta|spaghetti|noodles|ramen|rice|jollof|fufu|banku|waakye|plantains?|beans|soup|stew|salad|sandwich|burgers?|burrito|tacos?|sushi|curry|chicken|beef|steak|pork|fish|salmon|shrimp|eggs?|omelet(?:te)?|toast|bread|bagel|cereal|oatmeal|oats|pancakes|waffles|fries|chips|wings|wrap|yogurt|smoothie|fruit|banana|apple|cheese|cake|cookies?|ice cream|chocolate|nuts|leftovers)\b/i;
const TOLD = /^(?:i(?:['’]?ve|['’]?m| am| have)?\s+)?(?:(?:just|already)\s+)*((?:had|took|did|done|drank|went for|went to|feeling|feel|felt)\s+)?(?:(?:an?|the|my|some|another)\s+)*/i;
const COUNT: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
/** "Slept from 11 to 7" in hours. Without am or pm it is the shorter way round the clock. */
function span(text: string) {
  const at = text.match(/^(?:i )?(sle(?:pt|ep)|napped)(?: from)? (\d{1,2})(?::([0-5]\d))? ?([ap]m)? ?(?:to|till?|until|-|–) ?(\d{1,2})(?::([0-5]\d))? ?([ap]m)?(?: last night| today)?$/i);
  if (!at || +at[2] > 24 || +at[5] > 24) return text;
  const clock = (h: string, m = '0', half = '') => (half ? (+h % 12) + (half.toLowerCase() === 'pm' ? 12 : 0) : +h) * 60 + +m, round = (at[4] && at[7]) || +at[2] > 12 || +at[5] > 12 ? 1440 : 720;
  const minutes = ((clock(at[5], at[6], at[7]) - clock(at[2], at[3], at[4])) % round + round) % round;
  return minutes ? `${at[1]} ${Math.round(minutes / 60 * 100) / 100} h` : text;
}
/** Told as done, not planned: "walked the dog", "woke up at 6". */
const DONE = /^(?:i )?(?:(?:just|already|finally) )?(?!(?:shred|embed|hundred)\b)(?:[a-z]{2,}[^\Wae]ed|ate|bought|broke|brought|built|caught|drove|fed|gave|hung|paid|sang|sent|sold|stood|taught|threw|won|wore|did|didn['’]?t|couldn['’]?t|drank|fell|felt|forgot|got|had|lost|made|met|ran|saw|skipped|slept|spoke|swam|took|went|woke|wrote)(?:\s|$)/i;
/** How it was, in a word and not a number: "slept badly", "energy low". */
const HOW = /\s(?:(?:is|was|were|very|really|so|pretty|quite|a bit|too|super|kind of)\s)*(?:good|great|well|fine|ok|okay|amazing|bad|badly|poor|poorly|terrible|terribly|awful|horrible|low|high|better|worse)$/i;
const HOURS = { morning: '09:00', afternoon: '15:00', evening: '20:00', night: '21:00' };
/**
 * What happened and when, out of "i had a poop yesterday at 8am". Only a time that has passed counts,
 * so a plan is left as it was typed. `told` is true when the words say that it is done.
 */
export function happened(typed: string, today: string, now = '') {
  let text = span(typed.replace(/\s+/g, ' ').trim()), when: Moment | undefined, time: string | undefined, rest = text;
  const clock = text.match(/\s(?:at |@ ?)?(\d{1,2})(?::(\d{2}))? ?([ap])\.?m\.?(?= yesterday$|$)/i);
  if (clock && +clock[1] >= 1 && +clock[1] <= 12 && +(clock[2] ?? 0) < 60) {
    time = `${String((+clock[1] % 12) + (clock[3].toLowerCase() === 'p' ? 12 : 0)).padStart(2, '0')}:${clock[2] ?? '00'}`;
    rest = text.replace(clock[0], '');
  }
  const back = rest.match(/(?:^|(?<!day before)\s)(?:yesterday(?: (morning|afternoon|evening|night))?|(last night))(?=\s|$)/i);
  if (back) {
    text = rest.replace(back[0], ' ').replace(/\s+/g, ' ').trim();
    // Last night's sleep belongs to the morning it ended.
    const slept = Boolean(back[2]) && /\b(sle(ep|pt))/i.test(text), part = (back[1] ?? (back[2] ? 'night' : ''))?.toLowerCase() as keyof typeof HOURS;
    if (!slept) when = { date: addDaysToKey(today, -1), ...(time ?? HOURS[part] ? { time: time ?? HOURS[part] } : {}) };
  } else if (time && now && time <= now) { text = rest; when = { date: today, time }; }
  // "Had coffee on sunday", "pooped 3 days ago": the day it was. "Coffee on friday" alone may be a plan.
  const ago = when ? undefined : rest.match(/\s(?:(\d{1,2}|two|three|four|five|six) days ago|(?:the )?(day before yesterday))$/i), named = when || ago ? undefined : rest.match(/\s(?:(on|last) )?((?:sun|mon|tues|wednes|thurs|fri|satur)day)$/i);
  const gone = ago ? (ago[2] ? 2 : COUNT[ago[1].toLowerCase()] ?? +ago[1]) : named && (/last/i.test(named[1] ?? '') || TOLD.exec(rest)?.[1] || DONE.test(rest)) ? (weekdayOf(today) - ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(named[2].toLowerCase()) + 7) % 7 || (/last/i.test(named[1] ?? '') ? 7 : 0) : 0;
  if (gone) { text = rest.replace((ago ?? named)![0], ''); when = { date: addDaysToKey(today, -gone), ...(time ? { time } : {}) }; }
  text = text.replace(/\s(?:this morning|earlier(?: today)?|just now)$/i, '');
  const lead = text.match(TOLD)!, told = Boolean(lead[1]) || Boolean(when) || /^(?:i(?:['’]?ve)? )?(?:just )?(?:ate|eaten) /i.test(text), after = text.slice(lead[0].length);
  if (told || /\d/.test(text)) text = text.replace(/\s(?:today)$/i, '');
  // "felt 7" is only a number without its first word.
  const bare = (/\p{L}/u.test(after) ? text.slice(lead[0].length) : text)
    .replace(/(\d+) ?(?:h|hrs?|hours?) ?(?:and )?([0-5]?\d) ?(?:m|mins?|minutes?)?$/i, (_, h, m) => `${Math.round((+h + +m / 60) * 100) / 100} h`)
    .replace(/(\d+)(?: and a half| 1\/2) (?=\p{L})/iu, '$1.5 ').replace(/\b(?:worked|working|work) out\b/i, 'workout')
    .replace(new RegExp(String.raw`\b(${Object.keys(COUNT).join('|')})(?= \p{L})`, 'iu'), (word) => String(COUNT[word.toLowerCase()])).replace(/\s(once|twice)$/i, (_, word) => (/once/i.test(word) ? ' 1 times' : ' 2 times'))
    .replace(/\sx ?(\d+)$/i, ' $1 times').replace(/^(glass|cup) of /i, '1 $1 of ').replace(/^(?:so|very|really|pretty|a bit|too|super) (?=\p{L}+$)/iu, '')
    .replace(/^(ran|jogged|walked|cycled|biked|swam) (\d+(?:\.\d+)?) ?k$/i, '$1 $2 km').replace(/^wrote (\d+) words$/i, 'words written $1').replace(/^read (\d+) pages?$/i, 'pages read $1')
    .replace(/^(spent|spend) [$€£]?(\d+(?:[.,]\d+)?)[$€£]?(?: (?:dollars|bucks|euros?|pounds))?(?: (?:on|at|for) .+)?$/i, '$1 $2')
    .replace(/^(weigh(?:ed|t)?)(?: myself)?(?: (?:is|was|now|up|down|at|to))* (?=\d)/i, '$1 ');
  return { text, bare: span(bare || text), when, told, feel: /^feel|^felt/i.test(lead[1] ?? '') };
}

/** Things people score from 1 to 10. */
const FELT = /^(bloating|pain|headaches?|migraines?|cramps?|nausea|anxiety|stress|fatigue|tiredness|energy|mood|focus|hunger|itch(ing|iness)?|soreness|stiffness|heartburn|reflux|dizziness|motivation|happiness|sadness|anger|irritability|congestion|allergies|confidence|calm|joy|libido|.* pain|.* quality)$/i;
/** First words that ask for something to be done, so what follows is no measurement. */
const DO = /^(add|ask|bake|book|bring|buy|call|cancel|change|chapter|check|clean|collect|cook|do|down|gained|lost|up|draft|email|feed|find|finish|fix|get|give|go|grab|make|mail|meet|meeting|move|order|pack|pay|pick|plan|post|prepare|print|read|renew|rent|reply|return|review|room|save|see|sell|send|submit|take|talk|text|update|visit|wash|watch|water|win|write)$/i;
/** "bloating 6" as something new to keep track of, unless it reads like a thing to do. */
const DOING: Record<string, string> = { ran: 'Running', jogged: 'Running', walked: 'Walking', swam: 'Swimming', cycled: 'Cycling', biked: 'Cycling', meditated: 'Meditation', studied: 'Studying', napped: 'Nap', stretched: 'Stretching', drove: 'Driving', wrote: 'Writing' };
function newMetric(said: Said, typed: string): { draft: NewMetric; value?: number; sure: boolean } | undefined {
  const own = said.name.split(/\s+/), practised = said.name.match(/^practi[cs]ed (.+)$/i)?.[1];
  if (practised) said = { ...said, name: `${practised} practice` };
  const counted = said.value === undefined || said.unit ? undefined : { steps: ['Steps', 'steps'], temp: ['Temperature', said.value! > 50 ? '°F' : '°C'], temperature: ['Temperature', said.value! > 50 ? '°F' : '°C'], miles: ['Distance', 'miles'], km: ['Distance', 'km'] }[said.name.toLowerCase()];
  if (counted) return { draft: { name: counted[0], type: 'number', unit: counted[1] }, value: said.value, sure: true };
  // "bloating" or "food" alone: nothing else it could sensibly be.
  if (said.value === undefined && (FELT.test(typed) || /^(food|meals?)$/i.test(typed))) return { draft: { name: typed[0].toUpperCase() + typed.slice(1), ...(FELT.test(typed) ? { type: 'scale' as const, unit: '/10' } : { type: 'text' as const, unit: '' }) }, sure: true };
  if (said.value === undefined || own.length > 3 || !/^\p{L}[\p{L}\s'-]{2,}$/u.test(said.name) || DO.test(own[0]) || /^(at|to|for|by|in|of|on|and|from|with|the|a)$/i.test(own[own.length - 1]) || (said.value >= 1900 && said.value < 2100 && !said.unit)) return undefined;
  const scale = !said.unit && Number.isInteger(said.value) && said.value >= 1 && said.value <= 10 && (FELT.test(said.name) || /\/\s*10$/.test(typed)), unit = said.unit ? unitNames[unitOf(said.unit)] ?? said.unit : 'times';
  return { draft: { name: DOING[said.name.toLowerCase()] ?? said.name[0].toUpperCase() + said.name.slice(1), type: scale ? 'scale' : 'number', unit: scale ? '/10' : unit }, value: said.value, sure: scale || (Boolean(said.unit) && unit !== 'times') };
}

const isPart = (item?: Quick): item is Part => Boolean(item) && ['habit', 'log', 'track', 'new', 'open'].includes(item!.kind);
const partWords = (part: Part) => (part.kind === 'new' ? `${part.draft.name}${part.value === undefined ? '' : ` ${typeof part.value === 'number' && !part.draft.unit.startsWith('/') ? `${show(part.value)} ${unitFor(part.value, part.draft.unit)}` : part.value}`}` : part.kind === 'habit' ? `${part.title}${part.count === undefined ? '' : ` ${show(part.count)} ${unitFor(part.count, part.habit.unit)}`}` : part.kind === 'open' || part.value === undefined || typeof part.value === 'boolean' ? part.title : `${part.title.replace(new RegExp(String.raw`\s${part.metric.unit}$`, 'i'), '')} ${typeof part.value === 'string' ? part.value : part.metric.unit.startsWith('/') ? `${show(part.value)}${part.metric.unit}` : `${show(part.value)} ${unitFor(part.value, part.metric.unit)}`}`);
/** "weight 181, slept 7 and mood 6" in its parts. Without commas each has to end in a number. */
function piecesOf(typed: string) {
  const marked = typed.split(/\s*(?:[;\n]|,(?!\d)|\s(?:and|&|\+|then)\s)\s*/i).map((piece) => piece.replace(/^(?:and|then)\s+/i, '').trim()).filter(Boolean);
  if (marked.length > 1) return marked;
  const run = [...typed.matchAll(/(\p{L}[\p{L}\s'’-]*?)\s+(\d+(?:[.,]\d+)?(?:\/10)?)(?:\s?(kgs?|lbs?|h|hrs?|hours?|mins?|minutes?|cups?|steps?|km|miles?|pages?|times|mg|ml|oz|%))?(?:\s+|$)/giu)];
  return run.length > 1 && run.map((match) => match[0]).join('') === typed ? run.map((match) => match[0].trim()) : [];
}
/** Several things in one line, when at least two of them are known here. */
function several(text: string, data: QuickData): Quick | undefined {
  let typed = text.trim().replace(/\s+/g, ' ');
  // One "yesterday" at either end is meant for all of them.
  const day = (typed.match(/\b(?:yesterday|today)\b/gi) ?? []).length === 1 ? typed.match(/^yesterday[,:]?\s+|\syesterday$/i)?.[0] : undefined;
  if (day) typed = typed.replace(day, '');
  const pieces = piecesOf(typed), parts: Part[] = [], left: string[] = [];
  if (pieces.length < 2 || pieces.length > 12) return undefined;
  // "Had 3 coffees and a beer": the beer was had, too.
  const verb = pieces[0].match(/^(?:i )?(?:just )?(had|ate|drank|took|did|watched|read|sent|made)\s/i)?.[1];
  for (const [i, piece] of pieces.entries()) {
    const whole = i && verb && everyday(`${verb} ${piece}`) && !isPart(meanings(piece, data)[0]) ? `${verb} ${piece}` : piece, [item] = meanings(day ? `${whole} yesterday` : whole, data);
    if (isPart(item)) parts.push(item); else left.push(piece);
  }
  // "Did laundry and buy milk": one that is done, and plans that stay in the box.
  const plans = parts.length === 1 && left.length > 0 && left.every((piece) => DO.test(piece.split(' ')[0]));
  if ((parts.length < 2 && !plans) || !parts.some((part) => part.kind !== 'open')) return undefined;
  // "Ate lunch and dinner" is two meals, not one meal twice.
  for (let i = parts.length - 1; i > 0; i--) {
    const part = parts[i], at = parts.findIndex((other) => other.kind === part.kind && other.title === part.title && other.id === part.id), same = parts[at];
    const adds = (one: Part) => ((one.kind === 'log' || one.kind === 'track') && one.metric.type === 'number' && wayOf(one.metric) === 'event') || (one.kind === 'new' && one.draft.type === 'number');
    if (at === i || !adds(part) || !adds(same) || !('value' in part) || !('value' in same) || typeof part.value !== 'number' || typeof same.value !== 'number' || (('tags' in part && part.tags?.length) || ('tags' in same && same.tags?.length))) continue;
    parts[at] = { ...same, value: same.value + part.value, note: [same.note, part.note].filter(Boolean).join(', ') || undefined } as Part; parts.splice(i, 1);
  }
  const said = parts.map(partWords), title = said.length === 1 ? said[0] : `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}`, rest = left.join(', ');
  return { id: 'many', kind: 'many', parts, left: rest, title, icon: 'ClipboardList', hint: `Log ${parts.length === 1 ? 'it' : parts.length === 2 ? 'both' : `all ${parts.length}`}${day ? ' for yesterday' : ''}${rest ? `. “${rest}” stays in the box` : ''}` };
}

/** What the text could mean, best first. Nothing typed gives what is still open today. */
export function quickList(text: string, data: QuickData, starters: MetricDefinition[] = []): Quick[] {
  const told = text.trim() && data.library ? wonder(text, data.library(), data.ctx, fit) ?? answer(text, data.library(), data.ctx, fit) : undefined, fix = text.trim() && data.library ? mend(text, data.library(), data.ctx, fit) : undefined;
  if (fix) return [{ id: 'mend', kind: 'mend', fix, title: fix.title, hint: fix.hint, icon: fix.icon, color: fix.color }, ...meanings(text, data, starters).filter((row) => row.kind === 'todo')];
  if (told) return [{ id: 'answer', kind: 'answer', ...told }, ...meanings(text, data, starters).filter((row) => row.kind === 'todo')];
  const rows = meanings(text, data, starters), all = /^(?:note|journal)[:\s]/i.test(text.trim()) ? undefined : several(text, data);
  // "Read and write" can be the name of one thing, and "pasta and salad" one meal.
  return !all ? rows : isPart(rows[0]) ? [rows[0], all, ...rows.slice(1)] : [all, ...rows];
}
/** "2 h", "45 min" or "1 h 15 min". */
export const long = (minutes: number) => [minutes >= 60 ? `${Math.floor(minutes / 60)} h` : '', minutes % 60 ? `${minutes % 60} min` : ''].filter(Boolean).join(' ');
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** "Snack: chips", "had chips as a snack", "movie: dune", and "had chips" once chips is something they have had: which one it was. */
function particular(text: string, told: boolean, data: QuickData): (Everyday & { what: string; rest: string }) | undefined {
  const shape = (name: string, unit: string, what: string, count = 1) => ({ name, unit, count, note: what, what, rest: '', kept: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
  const line = text.trim().replace(/[.!]+$/, ''), mine = data.metrics.filter((metric) => isCounter({ ...metric, archived: false, quickLogEnabled: true }));
  const snack = (line.match(/^(?:i )?(?:just )?(?:(?:had|ate|got|grabbed) )?(?!(?:buy|get|make|pack|bring|prep|need|pick)\b)(.+?) (?:as|for) (?:a |my |an )?(?:[a-z]+ )?snack$/i) ?? line.match(/^(?:i )?(?:just )?(?:had |ate )?(?:a |my )?(?:snack(?: ?:| was| of)|snacked on) ?(.+)$/i) ?? line.match(/^snack (?!(?:for|at|to|time|with|bar|bars|box|run|on|ideas?|shopping|list)\b)([\p{L}].+)$/iu))?.[1];
  if (snack) { const { name, value } = nameAndNumber(snack.replace(/^(?:an?|some) /i, '')); return shape('Snacks', 'times', name || snack, value && Number.isInteger(value) && value < 20 && name ? value : 1); }
  const pair = line.match(/^([\p{L}][\p{L}' -]{1,38}?) ?: ?([\p{L}].*)$/u);
  if (pair) {
    const metric = mine.filter((one) => fit(pair[1], nameKey(one.name)) > 0).sort((a, b) => Number(a.archived) - Number(b.archived) || fit(pair[1], nameKey(b.name)) - fit(pair[1], nameKey(a.name)))[0], idea = metric ? undefined : COUNT_IDEAS.flatMap(([, ideas]) => ideas).find(([name]) => [nameKey(name), nameKey(name).replace(/s$/, '')].includes(pair[1].toLowerCase()));
    if (metric || idea) return shape(metric?.name ?? idea![0], metric?.unit ?? idea![1], pair[2]);
  }
  // "Had chips" needs no "snack" the second time.
  const had = told || /^(?:i )?(?:had|ate|drank|watched|played|read|cooked|ordered) /i.test(line) ? nameAndNumber(line.replace(/^(?:i )?(?:just )?(?:had|ate|drank|watched|played|read|cooked|ordered) /i, '').replace(/^(?:an?|some|the) /i, '')) : undefined;
  if (!had?.name || had.unit || !data.library) return undefined;
  const again = data.library().subjects.find((subject) => subject.way === 'event' && mine.some((metric) => metric.id === subject.id && !metric.archived) && subject.logs.some((log) => hasTag(log, had.name)));
  return again && shape(again.name, again.unit, had.name, had.value && Number.isInteger(had.value) ? had.value : 1);
}
/** What a line could mean: first the sentences about time, habits and the last log, then everything else. */
function meanings(text: string, data: QuickData, starters: MetricDefinition[] = []): Quick[] {
  const typed = text.trim(), rows = readings(text, data, starters);
  if (!typed) return rows;
  if (isUndo(typed)) return [{ id: 'undo', kind: 'undo', title: 'Undo the last log', icon: 'RotateCcw', hint: 'Takes back what was logged last' }, ...rows];
  if (isThanks(typed)) return [{ id: 'note', kind: 'note', text: typed, title: typed, icon: 'PenLine', hint: "Add to today's note" }, ...rows.filter((row) => row.kind !== 'note')];
  const said = readNight(typed, data.at ?? new Date());
  if (said) {
    const night = joinNight(data.night ?? {}, said), hours = sleptBetween(night), clock = (iso: string) => { const at = new Date(iso); return prettyClock(`${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`); };
    if (hours === undefined) return [{ id: 'night', kind: 'night', night, title: said.bed ? `To bed at ${clock(said.bed)}` : `Up at ${clock(said.woke!)}`, icon: said.bed ? 'Moon' : 'Sun', hint: said.bed ? 'Say when you woke up, and your sleep is worked out' : 'Say when you went to bed, and your sleep is worked out' }, ...rows];
    const slept = readings(`slept ${hours} hours`, data, starters)[0], note = `${clock(night.bed!)} to ${clock(night.woke!)}`;
    if (isPart(slept)) return [{ ...slept, ...(slept.kind === 'log' || slept.kind === 'track' || slept.kind === 'new' ? { note } : {}), night: {}, hint: `${slept.hint}, ${note}` }, ...rows];
  }
  const live = data.habits.filter((habit) => habit.status === 'active'), has = (name: string) => live.some((habit) => habit.name.toLowerCase() === name.toLowerCase());
  const broken = toBreak(typed), own = broken ? live.find((habit) => isQuit(habit) && fit(broken, habit.name) > 0) : undefined;
  if (broken) return [own ? { id: `h-${own.id}`, kind: 'go', to: `/app/habits/${own.id}`, title: own.name, icon: own.icon, color: own.color, hint: 'You are breaking this one. Open' } : { id: 'begin', kind: 'begin', name: broken, quit: true, title: broken, icon: 'Flame', hint: 'Start a habit to break. It counts the days since' }, ...rows.filter((row) => row.id !== `h-${own?.id}`)];
  // "No coffee today" is how the day went, and no coffee was had.
  if (/^(?:no|didn['’]?t (?:have|drink|eat)(?: any)?) (?!more\b)\p{L}[\p{L} ]* (?:today|yesterday)$/iu.test(typed) || /^(?:saved [$£€]?\d[\d,.]*|(?:period|cycle) day \d+|(?:diarrh(?:o?ea)|constipated|constipation))$/i.test(typed)) return [{ id: 'note', kind: 'note', text: typed, title: typed, icon: 'PenLine', hint: "Add to today's note" }, ...rows.filter((row) => row.kind !== 'note')];
  // "Minipreps 4": so many of something.
  const many = typed.match(/^(\p{L}{3,}[^\Ws]s) (\d{1,3})$/iu);
  if (many && rows[0]?.kind === 'todo') return [{ id: 'new', kind: 'new', draft: { name: many[1][0].toUpperCase() + many[1].slice(1), type: 'number', unit: 'times' }, value: Number(many[2]), title: `Count ${many[1]}, ${many[2]}`, icon: 'PlusCircle', hint: `Gives it a button on Today. ${many[2]} so far` }, ...rows];
  const set = onDays(typed);
  if (set && !has(set.name)) return [{ id: 'begin', kind: 'begin', ...set, title: set.name, icon: 'CalendarCheck', hint: `New habit, on ${set.days.map((day) => DAY_NAMES[day]).join(', ').replace(/, (\w+)$/, ' and $1')}` }, ...rows];
  // "Track coffee", "count push-ups", "new habit: floss": something new with a button to tap.
  const fresh = typed.match(/^(?:(?:start )?(track|tracking|count|counting|tally|keep track of)|(?:start |add )?(?:an? )?(?:new )?habit:?) (?:my |the |how many )?(\p{L}[\p{L}' -]{1,40})$/iu);
  if (fresh && !has(fresh[2]) && !data.metrics.some((metric) => !metric.archived && nameKey(metric.name) === nameKey(ideaFor(fresh[2])?.[0] ?? fresh[2]))) {
    const idea = ideaFor(fresh[2]) ?? COUNT_IDEAS.flatMap(([, ideas]) => ideas).find((one) => nameKey(one[0]).replace(/s$/, '') === nameKey(fresh[2]).replace(/s$/, '')), name = idea?.[0] ?? fresh[2][0].toUpperCase() + fresh[2].slice(1);
    const row: Quick = { id: 'begin', kind: 'begin', name, count: true, title: name, icon: idea?.[2] ?? 'PlusCircle', color: idea?.[3], hint: 'Add a button to count it' };
    // "Track thesis" is a timer for most, unless it is a thing people count.
    return fresh[1] && /^track/i.test(fresh[1]) && !idea ? [rows[0], row, ...rows.slice(1)] : [row, ...rows];
  }
  // "Bench 135 x 5" is a set that was done.
  if (/^\p{L}[\p{L} ]+ \d+(?:\.\d+)? ?(?:kg|lbs?)? ?[x×] ?\d+(?: ?[x×] ?\d+)?$/iu.test(typed) && rows[0]?.kind === 'todo') return [{ id: 'note', kind: 'note', text: typed, title: typed, icon: 'PenLine', hint: "Add to today's note" }, ...rows];
  // "Breakfast" alone is a meal that was had.
  if (/^(?:breakfast|brunch|lunch|dinner|supper)$/i.test(typed) && rows[0]?.kind === 'todo') return [...readings(`had ${typed}`, data, starters).filter(isPart), ...rows];
  const past = happened(typed, data.ctx.today, data.read?.now), spent = spentTime(past.text);
  if (!spent) return rows;
  // A habit or metric of theirs that is kept in minutes or hours is where it belongs.
  const kept = [...live.filter((habit) => !isQuit(habit) && inUnit(spent.minutes, 'min', habit.unit) !== undefined && /^(h|min)$/.test(unitOf(habit.unit)) && fit(spent.title, habit.name) > 0).map((habit) => forHabit(habit, data, { value: spent.minutes, unit: 'min' }, past.when?.date)),
    ...data.metrics.filter((metric) => !metric.archived && metric.type === 'number' && /^(h|min)$/.test(unitOf(metric.unit)) && fit(spent.title, metric.name) > 0).map((metric) => forMetric(metric, { value: spent.minutes, unit: 'min' }))].map((item) => (past.when ? { ...item, when: past.when } : item));
  const back = past.when && past.when.date !== data.ctx.today;
  const time: Quick = { id: 'spent', kind: 'spent', name: spent.title, minutes: spent.minutes, title: spent.title, icon: 'Timer', hint: `Add ${long(spent.minutes)} to your time${back ? ` for ${dayWords(past.when!.date, data.ctx.today)}` : ''}`, ...(past.when ? { when: past.when } : {}) };
  const rest = rows.filter((row) => !kept.some((item) => item.id === row.id)), known = !spent.sure && isPart(rest[0]) && rest[0].kind !== 'new' && !(rest[0].kind === 'track' && rest[0].value === undefined) ? 1 : 0;
  return [...kept, ...rest.slice(0, known), time, ...rest.slice(known)];
}
function readings(text: string, data: QuickData, starters: MetricDefinition[] = []): Quick[] {
  // "Every day read bible" is "read bible every day".
  const typed = text.trim().replace(/^(every (?:day|night|morning|week|weekday|month)),? (\p{L}.+)$/iu, '$2 $1'), today = data.ctx.today;
  const habits = data.habits.filter((habit) => habit.status === 'active'), metrics = data.metrics.filter((metric) => !metric.archived);
  if (!typed) {
    const due = habits.filter((habit) => !isQuit(habit) && !data.marks.get(habit.id)?.get(today)?.done && isDue(habit, data.marks.get(habit.id) ?? new Map(), today, data.ctx));
    return [...due.slice(0, 4).map((habit) => forHabit(habit, data)), ...starters.slice(0, 4).map((metric) => forMetric(metric))];
  }
  const note = typed.match(/^(?:note|journal)[:\s]+(.+)$/isu)?.[1];
  if (note) return [{ id: 'note', kind: 'note', text: note.trim(), title: note.trim(), icon: 'PenLine', hint: "Add to today's note" }];

  const past = happened(typed, today, data.read?.now), { when, told } = past, day = when?.date ?? today, counted = nameAndNumber(past.bare);
  // "Walked 8000 steps" is about the steps.
  const { name, value, unit } = counted.unit && unitOf(counted.unit) === 'step' ? { name: 'steps', value: counted.value, unit: undefined } : counted, plain = name.replace(/\s+(yes|no|done)$/i, '');
  // "Take vitamins" is found by "take" as typed, and by "vitamins" out of "i took my vitamins".
  const ways = [plain, nameAndNumber(past.text).name, plain.replace(/\bworkout\b/i, 'work out')], fits = (own: string, change = (text: string) => text) => Math.max(...ways.map((way) => fit(change(way), own)));
  // Two coffees are not 2 mg.
  const said: Omit<Said, 'name'> = { value, unit }, heard = (metric: MetricDefinition) => (value !== undefined && value <= 12 && !unit && /^mg$/i.test(metric.unit) && /\b(coffees?|teas?|espressos?|lattes?)\b/i.test(name) ? {} : said);
  const found: { score: number; item: Quick }[] = [];
  const add = (score: number, item: Quick, bonus = 0) => { if (score > 0) found.push({ score: score + bonus, item }); };
  // A number means measuring more often than ticking, so metrics go first then.
  habits.forEach((habit) => add(Math.max(fits(habit.name), value === undefined ? 0 : fit(typed, habit.name)), forHabit(habit, data, said, day), value !== undefined ? 0 : data.marks.get(habit.id)?.get(day)?.done ? -0.5 : 0.2));
  metrics.forEach((metric) => add(fits(metric.name, nameKey), forMetric(metric, heard(metric), past.text), value === undefined ? 0 : 0.2));
  // "Slept badly" has no number to log, so the sheet asks for one.
  const how = value === undefined && !found.length ? past.bare.replace(HOW, '').trim() : past.bare;
  if (how && how !== past.bare) for (const metric of data.metrics.filter((metric) => metric.type !== 'text').sort((a, b) => Number(a.archived) - Number(b.archived))) {
    const score = fit(how, nameKey(metric.name)) + (/quality/i.test(metric.name) ? 0.3 : 0), same = found.some((row) => row.item.kind === 'open');
    if (fit(how, nameKey(metric.name)) > 0 && !(metric.archived && same)) add(score, metric.archived ? { id: `m-${metric.id}`, title: metric.name, icon: metric.icon, color: metric.color, kind: 'track', metric, hint: 'Start tracking it' } : { ...forMetric(metric), kind: 'open', metric, hint: 'Log it' });
  }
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
  const eaten = past.text.match(/^(?:i(?:['’]?ve)? )?(?:just )?(?:ate|eaten|eating)\s+(?!(?:once|twice|out|\d+ times|(?:my |a )?(?:breakfast|brunch|lunch|dinner|supper|snack))\b(?:\s(?:and|today)\b|[,;]|$))(.+)$/i)?.[1].trim() ?? past.text.match(new RegExp(String.raw`^((?:${MEAL})(?::| was) ?\S.*)$`, 'i'))?.[1] ?? (about.test(past.bare) && (told || !DO.test(first)) ? past.bare : undefined) ?? (!found.length && /^(?:i )?(?:just )?had\s/i.test(past.text) && DISH.test(past.bare) && !/\d/.test(past.bare) ? past.bare : undefined);
  const maybe = eaten ? undefined : !found.length && /^(?:i )?(?:just )?had\s/i.test(past.text) && !/\d/.test(past.bare) ? past.bare : new RegExp(String.raw`^(?:${MEAL}) \S`, 'i').test(past.text) ? past.text : undefined;
  const food = kept((metric) => metric.type === 'text' && isFood(metric.name)), meal = (value: string): Quick => ({ id: 'ate', title: food?.name ?? 'Food', icon: food?.icon ?? 'UtensilsCrossed', color: food?.color, ...(food && !food.archived ? { kind: 'log' as const, metric: food, value, hint: `Log “${value}”` } : { ...(food ? { kind: 'track' as const, metric: food } : { kind: 'new' as const, draft: { name: 'Food', type: 'text' as const, unit: '' } }), value, hint: `Start tracking it and log “${value}”` }) });
  if (eaten) add(6, meal(eaten));
  const shape = past.text.match(/\btype ?([1-7])\b/i)?.[1], stool = shape && /\b(poo\w*|stools?|bowel)\b/i.test(past.text) ? kept((metric) => isStool(metric.name) && metric.type === 'number') : undefined;
  if (stool) add(7, { id: `m-${stool.id}`, title: stool.name, icon: stool.icon, color: stool.color, kind: stool.archived ? 'track' : 'log', metric: stool, value: 1, tags: [`type:${shape}`], hint: `${stool.archived ? 'Start tracking it and log' : 'Log'} one, type ${shape}` });
  // "181 lbs" can only be a weight, when weight is what they keep.
  const scales = value !== undefined && ['kg', 'lb'].includes(unitOf(name)) ? metrics.find((metric) => /weight/i.test(metric.name) && ['kg', 'lb'].includes(unitOf(metric.unit))) : undefined;
  if (scales) add(5, forMetric(scales, { value, unit: name }));
  const pressure = typed.match(/^(?:my )?(?:bp|blood pressure)(?: is| was|:)? ?(\d{2,3}) ?(?:\/|over) ?(\d{2,3})$/i);
  const pair = pressure && readPressure(`${pressure[1]}/${pressure[2]}`), named = kept((metric) => /^(bp|blood pressure)$/i.test(metric.name.trim()));
  // Someone who keeps only one number of it in a metric of their own goes on doing that.
  if (pair && (!named || isPressure(named))) {
    const words = pair.join('/'), own = named, base = { title: own?.name ?? 'Blood pressure', icon: own?.icon ?? 'HeartPulse', color: own?.color, value: words };
    add(8, own ? { ...base, id: `m-${own.id}`, kind: own.archived ? 'track' : 'log', metric: own, hint: `${own.archived ? 'Start tracking it and log' : 'Log'} ${words}` } : { ...base, id: 'bp', kind: 'new', draft: { name: 'Blood pressure', type: 'text', unit: '' }, hint: `Start tracking it and log ${words}` });
  }
  const mood = (past.feel || /^(?:good|great|bad|rough|hard|awful|terrible|lovely|amazing) (?:day|morning|night|evening)$/i.test(past.bare)) && value === undefined && !found.length ? metrics.find((metric) => /\bmood\b/i.test(metric.name)) : undefined;
  if (mood) add(1, forMetric(mood));
  // "Did two loads of laundry", "gave a presentation at lab meeting": one more of something that happens.
  // Someone who keeps caffeine in mg means that by a coffee.
  const meant = stool ? undefined : particular(past.text, told, data) ?? everyday(past.text), event = meant?.name === 'Coffees' && (meant.count > 12 || metrics.some((metric) => /caffeine/i.test(metric.name))) ? undefined : meant;
  if (event) {
    const { count } = event, note = event.rest ?? event.note, own1 = event.what ? oneEach(event.what.split(',')) : [], called = (name: string) => event.kept.test(name) || nameKey(name) === nameKey(event.name), log = (unit: string) => `${show(count)} ${unitFor(count, unit)}${own1.length ? `, ${own1.join(', ')}` : ''}${note ? `, “${note}”` : ''}`;
    const own = habits.find((habit) => !asksAmount(habit) && (called(habit.name) || (event.name === 'Calls' && isFamily(event.note) && /call/i.test(habit.name) && isFamily(habit.name))));
    const counter = data.metrics.filter((metric) => isCounter({ ...metric, archived: false, quickLogEnabled: true }) && called(metric.name)).sort((a, b) => Number(a.archived) - Number(b.archived))[0];
    if (counter && !counter.archived) add(9, { id: `m-${counter.id}`, title: counter.name, icon: counter.icon, color: counter.color, kind: 'log', metric: counter, value: count, note, own: own1, hint: `Log ${log(counter.unit)}` });
    else if (own) add(9, forHabit(own, data, own.targetCount > 1 || isTally(own) ? { value: count } : {}, day));
    else if (counter) add(9, { id: `m-${counter.id}`, title: counter.name, icon: counter.icon, color: counter.color, kind: 'track', metric: counter, value: count, note, own: own1, hint: `Start counting it. ${log(counter.unit)}` });
    else add(9, { id: 'new', title: event.name, icon: ideaFor(event.name)?.[2] ?? 'Activity', color: ideaFor(event.name)?.[3], kind: 'new', draft: { name: event.name, type: 'number', unit: event.unit }, value: count, note, own: own1, hint: `Start counting it. ${log(event.unit)}` });
  }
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

  const ago = when ? [when.date === today ? '' : dayWords(when.date, today), when.time ? prettyClock(when.time) : ''].filter(Boolean).join(', ') : '';
  // The same thing found two ways is one row: the surest.
  const dated = (item: Quick): Quick => (when && ['habit', 'log', 'track', 'new', 'open'].includes(item.kind) && !(item.kind === 'habit' && when.date === today) ? { ...item, when, hint: item.kind === 'habit' ? `${item.hint} for ${dayWords(when.date, today)}` : `${item.hint}, ${ago}` } : item);
  const best = found.sort((a, b) => b.score - a.score).filter((row, i, all) => all.findIndex((other) => other.item.id === row.item.id) === i).slice(0, 6).map((row) => dated(row.item)), todo = parseQuick(typed, today, data.read);
  if (!todo.title) return best;
  const left = unreadDate(todo.title), due = whenWords(todo, todo.due ?? today, today).join(', ');
  const plan: Quick = { id: 'todo', kind: 'todo', todo, title: todo.title, icon: 'ListChecks', hint: `Add a to-do. ${due}${left ? `. “${left.words}” was not read as ${left.as}, so it stays in the name` : ''}` };
  const idea = found.length || known || value !== undefined || (todo.due && !told) || todo.repeat || todo.priority ? undefined : COUNT_IDEAS.flatMap(([, ideas]) => ideas).find((one) => (/^\S+$/.test(past.bare) ? fits(one[0]) > 0 : one[0].toLowerCase() === past.bare.toLowerCase())), fresh = idea ? { draft: { name: idea[0], type: 'number' as const, unit: idea[1] }, value: 1, sure: told || /^(pee|sex|headache|nap|fart|sneeze|hug|kiss)/i.test(past.bare) } : found.length || known || (todo.due && !told) || todo.repeat || todo.priority || (left && !past.bare.endsWith(' h')) ? undefined : newMetric({ name, value, unit }, past.bare), sure = fresh?.sure || (told && value !== undefined);
  const track: Quick[] = fresh ? [dated({ id: 'new', kind: 'new', draft: fresh.draft, value: fresh.value, title: `Track ${fresh.draft.name}${fresh.value === undefined ? '' : `, ${show(fresh.value)}`}`, icon: 'Activity', hint: `New metric, ${fresh.draft.type === 'scale' ? 'from 1 to 10' : fresh.draft.type === 'text' ? 'in your own words' : `in ${fresh.draft.unit}`}` })] : maybe ? [dated(meal(maybe))] : [];
  // With a day in it, "food shopping tomorrow" is a plan before it is a meal.
  // What is over goes in the note of the day before it is made a to-do.
  const over: Quick | undefined = !best.length && (!track.length || Boolean(maybe && /^(?:i )?(?:just )?had\s/i.test(past.text))) && ((told && (!when || Boolean(TOLD.exec(typed)?.[1]))) || DONE.test(typed) || (Boolean(maybe) && track.length > 0) || (/\s(?:accepted|rejected|arrived|passed|failed|broke|died)$/i.test(typed) && !DO.test(typed.split(' ')[0]))) ? { id: 'note', kind: 'note', text: typed, title: typed, icon: 'PenLine', ...(when && when.date !== today ? { text: past.text, when, hint: `Add to the note for ${dayWords(when.date, today)}` } : { hint: "Add to today's note" }) } : undefined;
  // Anything that was done can be counted from now on: "passaged cells", "missed the bus".
  const again = past.bare.replace(/\b(?:the|my|an?|some) /gi, '').replace(/[.!]+$/, ''), tally: Quick[] = over && /^\p{L}[\p{L}' -]{2,30}$/u.test(again) && again.split(' ').length <= 4 && !/n['’]?t\b|^(?:had|got|felt|was|were)\b/i.test(again) ? [{ id: 'new', kind: 'new', draft: { name: again[0].toUpperCase() + again.slice(1), type: 'number', unit: 'times' }, value: 1, title: `Count “${again}”`, icon: 'PlusCircle', hint: 'Gives it a button on Today. 1 so far' }] : [];
  if (over) return [over, ...track, ...tally, plan];
  const planned = !eaten && !told && Boolean(todo.due || todo.repeat) && best[0]?.kind === 'log' && typeof best[0].value === 'string';
  return planned ? [plan, ...best] : sure ? [...best, ...track, plan] : [...best, plan, ...track];
}
