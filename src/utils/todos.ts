import { addDays, addMonths, addWeeks, addYears, format, parseISO } from 'date-fns';
import type { Category, TimetableBlock, TodoItem, TodoPriority, TodoRepeat } from '../types';
import { addDaysToKey, isRealDay, minutesIntoDay, prettyClock, prettyDate, readsClock24, shortDay } from './dates';
import { categoryIn } from './analytics';

export const REPEATS: [TodoRepeat, string][] = [
  ['daily', 'Every day'], ['weekdays', 'Weekdays'], ['weekly', 'Every week'], ['monthly', 'Every month'], ['yearly', 'Every year'],
];
const EACH: Record<TodoRepeat, string> = { daily: 'day', weekdays: 'weekday', weekly: 'week', monthly: 'month', yearly: 'year' };
export const repeatLabel = (repeat?: TodoRepeat, every = 1) => (repeat && every > 1 ? `Every ${every} ${EACH[repeat]}s` : REPEATS.find(([value]) => value === repeat)?.[1] ?? '');
export const PRIORITY_XP: Record<TodoPriority, number> = { low: 15, normal: 25, high: 40, urgent: 60 };

const key = (date: Date) => format(date, 'yyyy-MM-dd');
const weekday = (day: string) => parseISO(day).getDay();
const open = (todo: TodoItem) => todo.status !== 'completed' && todo.status !== 'archived';
/** The day a to-do is for. Someday has none. */
export const dueOf = (todo: TodoItem) => todo.dueDate || todo.scheduledDate || '';

/**
 * The next time a repeating to-do is due: always after today, so one that was late never comes back
 * already late. `anchor` is the first date, which keeps the 31st from drifting to the 28th.
 */
export function nextDue(due: string, repeat: TodoRepeat, today: string, anchor = due, every = 1) {
  const after = due > today ? due : today, from = parseISO(anchor);
  if (repeat === 'daily' && every <= 1) return addDaysToKey(after, 1);
  if (repeat === 'weekdays') {
    let day = addDaysToKey(after, 1);
    while ([0, 6].includes(weekday(day))) day = addDaysToKey(day, 1);
    return day;
  }
  const step = repeat === 'daily' ? addDays : repeat === 'weekly' ? addWeeks : repeat === 'monthly' ? addMonths : addYears, by = Math.max(1, every);
  let count = by;
  while (key(step(from, count)) <= after) count += by;
  return key(step(from, count));
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const dayIndex = (word: string) => { const low = word.toLowerCase(); return low === 'weds' ? 3 : DAYS.findIndex((day) => day === low || day.slice(0, 3) === low || (low.length > 3 && day.startsWith(low))); };
const nextWeekday = (index: number, today: string) => addDaysToKey(today, (index - weekday(today) + 7) % 7 || 7);
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthOf = (word: string) => MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1;
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const countOf = (word?: string) => (!word || /^an?$/i.test(word) ? 1 : /^(other|second)$/i.test(word) ? 2 : /^third$/i.test(word) ? 3 : /^\d/.test(word) ? parseInt(word, 10) : NUMBERS.indexOf(word.toLowerCase()));
const PARTS: Record<string, string> = { morning: 'in the morning', afternoon: 'in the afternoon', evening: 'in the evening', night: 'at night' };

/* The pieces the patterns below are made of. */
const BY = String.raw`(?:(?:due )?(?:on|by|for) |due )?`, MONTH = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const WEEKDAY = 'sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?', TH = '(?:st|nd|rd|th)', COUNT = String.raw`\d{1,2}|an?|two|three|four|five|six|seven|eight|nine|ten`;
const end = (pattern: string) => new RegExp(String.raw`\s${pattern}$`, 'i');
/** After these words a day is part of the sentence: "before friday", "Black Friday", "move it to monday". */
const NEAR_DAY = new RegExp(String.raw`\s(?:today|tomorrow|tmrw?|${WEEKDAY})$`, 'i'), AT_NIGHT = /\b(dinner|supper|drinks|party|movie|cinema|concert|show|gig|game night|date night|bar|theat(?:er|re))\b/i;
const HOLDS = /(?:^|\s)(?:before|after|until|till?|since|from|past|than|to|and|or|vs\.?|about|the|a|an|last|every|each|not|no|between|black|good|super|ash|cyber|easter|palm|holy|happy|casual|week|of|not|[-–—+&/])$/i;
const TWO_DAYS = new RegExp(String.raw`(?:^|\s)(?:${WEEKDAY})s?,?$`, 'i');
/** 9/10 after one of these is a score or a page, not September 10. */
const COUNTED = /(?:^|\s)(?:chapters?|ch\.?|pages?|parts?|episodes?|ep\.?|lessons?|units?|weeks?|days?|steps?|sets?|rounds?|levels?|scores?|scored|rated?|rating|versions?|seasons?|volumes?|vol\.?|sections?|questions?|problems?|exercises?|modules?|lectures?|tasks?|books?|size|mood|pain|about|gate|room|track|no\.?|#)$/i;

export interface QuickTodo { title: string; due?: string; priority?: TodoPriority; repeat?: TodoRepeat; every?: number; time?: string }
/** What reading a date depends on: the clock now, and how this person writes dates, weeks and times. */
export interface QuickContext { now?: string; dateFormat?: string; weekStartsOn?: 'sunday' | 'monday'; clock24?: boolean }

export const readingOf = (settings?: { dateFormat?: string; weekStartsOn?: 'sunday' | 'monday' }): QuickContext => ({ now: format(new Date(), 'HH:mm'), dateFormat: settings?.dateFormat, weekStartsOn: settings?.weekStartsOn, clock24: readsClock24() });

/** The next time a day of the year comes round, or that day of that year. Nothing if it does not exist or is over. */
function dayIn(month: number, day: number, today: string, year?: number) {
  for (let at = year ?? Number(today.slice(0, 4)), i = 0; i < (year ? 1 : 9); i += 1, at += 1) {
    const found = `${at}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (isRealDay(found) && found >= today) return found;
  }
  return undefined;
}
/** The next 1st, 15th or 31st, from `from` on. */
function dateInMonth(day: number, from: string) {
  for (let i = 0; i < 12 && day >= 1 && day <= 31; i += 1) {
    const found = `${key(addMonths(parseISO(`${from.slice(0, 7)}-01`), i)).slice(0, 7)}-${String(day).padStart(2, '0')}`;
    if (isRealDay(found) && found >= from) return found;
  }
  return undefined;
}
const clockOf = (hour: number, minute: number) => (hour < 24 && minute < 60 ? `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` : undefined);

/**
 * "Pay rent friday every month !" as a to-do. Only words at the end count, so "Buy Friday mug" keeps
 * its name, and what was understood is shown before anything is saved. A rule that is not sure leaves
 * the words alone, and `unreadDate` then finds them.
 */
export function parseQuick(text: string, today: string, { now, dateFormat = '', weekStartsOn = 'monday', clock24 = false }: QuickContext = {}): QuickTodo {
  const out: QuickTodo = { title: text.trim().replace(/\s+/g, ' ').replace(/^(?:remind me to|remember to|don['’]?t forget to|i (?:need|have) to|todo:?|to-do:?) (?=\S)/i, '') };
  let part = '', partWord = '', tonight = false;
  // Each rule says what is left of the title, or false when it does not apply.
  type Rule = [RegExp, (match: RegExpMatchArray, before: string) => string | false];
  const setDue = (due: string | undefined, before: string) => {
    if (!due || out.due) return false;
    // "friday sep 18": the two have to agree.
    const named = before.match(new RegExp(String.raw`\s${BY}(${WEEKDAY}),?$`, 'i'));
    if (named && dayIndex(named[1]) !== weekday(due)) return false;
    const rest = named ? before.slice(0, named.index) : before;
    if (HOLDS.test(rest)) return false;
    out.due = due;
    return rest;
  };
  const setTime = (time: string | undefined, before: string) => { if (!time || out.time || HOLDS.test(before)) return false; out.time = time; return before; };
  const setRepeat = (repeat: TodoRepeat, every: number, before: string) => { if (out.repeat || every < 1 || HOLDS.test(before)) return false; out.repeat = repeat; if (every > 1) out.every = every; return before; };
  const rules: Rule[] = [
    [/\s(!{1,2})$/, ([, marks], before) => { if (out.priority) return false; out.priority = marks === '!!' ? 'urgent' : 'high'; return before; }],

    [end(String.raw`(?:on )?the (\d{1,2})${TH} of (?:every|each) month`), ([, day], before) => { const rest = out.repeat ? false : setDue(dateInMonth(+day, today), before); return rest === false ? false : setRepeat('monthly', 1, rest); }],
    [end(String.raw`(?:(?:every|each) ?day|daily)`), (_, before) => setRepeat('daily', 1, before)],
    [end(String.raw`(?:(?:every|each) weekday|(?:on )?weekdays)`), (_, before) => setRepeat('weekdays', 1, before)],
    [end(String.raw`(?:every|each) (?:(${COUNT}|other|second|third|\d{1,2}(?:nd|rd|th)) )?(day|week|month|year)s?`), ([, count, unit], before) => setRepeat(unit.toLowerCase() === 'day' ? 'daily' : `${unit.toLowerCase()}ly` as TodoRepeat, countOf(count), before)],
    [end('(?:every fortnight|fortnightly)'), (_, before) => setRepeat('weekly', 2, before)],
    [end('(week|month|year)ly'), ([, unit], before) => setRepeat(`${unit.toLowerCase()}ly` as TodoRepeat, 1, before)],
    [end('annually'), (_, before) => setRepeat('yearly', 1, before)],
    [end(String.raw`(?:on|(?:every|each)(?: (other|second))?) (${WEEKDAY})(s?)`), ([all, other, word, many], before) => {
      const index = dayIndex(word), every = /every|each/i.test(all);
      if ((!every && !many) || out.repeat || out.due) return false;
      out.due = index === weekday(today) ? today : nextWeekday(index, today);
      return setRepeat('weekly', other ? 2 : 1, before);
    }],

    // A part of the day has no hour, so it stays in the name: "Stretch in the morning".
    [end(`(this|every|each|today|tomorrow|tmrw?|${WEEKDAY}) (morning|afternoon|evening|night)`), ([, day, word], before) => {
      if (part || out.time) return false;
      const low = day.toLowerCase(), each = low === 'every' || low === 'each';
      if (each ? out.repeat : out.due) return false;
      part = PARTS[word.toLowerCase()]; partWord = word;
      if (each) { out.repeat = 'daily'; return before; }
      if (low === 'this') { out.due = today; return before; }
      return `${before} ${day}`;
    }],

    [end(String.raw`(?:(?:due )?(?:at|by|for) |due |@ ?)?(\d{1,2})(?:[:.](\d{2}))? ?([ap])\.?m\.?`), ([, hour, minute = '0', half], before) => (+hour < 1 || +hour > 12 ? false : setTime(clockOf((+hour % 12) + (half.toLowerCase() === 'p' ? 12 : 0), +minute), before))],
    [end(String.raw`((?:due )?(?:at|by) |@ ?)?(\d{1,2}):(\d{2})`), ([, at, hour, minute], before) => {
      if (!at && (hour.length < 2 || COUNTED.test(before))) return false;
      // Half past five without am or pm is in the afternoon, unless this person reads a 24-hour clock.
      const afternoon = !clock24 && hour.length < 2 && +hour >= 1 && +hour <= 6;
      return setTime(clockOf(+hour + (afternoon ? 12 : 0), +minute), before);
    }],
    [end('(?:(?:due )?(?:at|by) )?noon'), (match, before) => (/\s(at|by) /i.test(match[0]) || !/\shigh$/i.test(before) ? setTime('12:00', before) : false)],
    [end('(?:due )?(?:at|by) midnight'), (_, before) => setTime('00:00', before)],
    [end(String.raw`(?:at|by) (\d{1,2})`), ([, hour], before) => {
      const dark = tonight || /\stonight$/i.test(before), h = +hour;
      if (h < 1 || h > 12 || (dark && h > 11)) return false;
      if (dark) return setTime(clockOf(h + 12, 0), before);
      // Next to a day, "at 5" is a time: 1 to 6 in the afternoon, and 7 to 11 in the evening for what people do then.
      if (!out.due && !NEAR_DAY.test(before)) return false;
      return setTime(clockOf(!clock24 && (h <= 6 || (h <= 11 && AT_NIGHT.test(before))) ? h + 12 : h, 0), before);
    }],

    [end(`${BY}(?:the )?day after tomorrow`), (_, before) => setDue(addDaysToKey(today, 2), before)],
    [end(`${BY}(today|tonight|tomorrow|tmrw?)`), ([, word], before) => { const low = word.toLowerCase(), rest = setDue(/^t(?:omorrow|mr)/.test(low) ? addDaysToKey(today, 1) : today, before); if (rest !== false && low === 'tonight') tonight = true; return rest; }],
    [end(`${BY}next week`), (_, before) => setDue(nextWeekday(1, today), before)],
    [end(`${BY}next month`), (_, before) => setDue(`${key(addMonths(parseISO(today), 1)).slice(0, 7)}-01`, before)],
    [end(`${BY}(?:at )?(?:the )?end of (?:the |this )?month`), (_, before) => setDue(addDaysToKey(`${key(addMonths(parseISO(`${today.slice(0, 7)}-01`), 1))}`, -1), before)],
    [end(`(?:(?:due )?(?:on|by|for|over|at) )?(?:(next)|this|the) weekend`), ([, next], before) => { const at = (weekday(today) + 6) % 7, saturday = addDaysToKey(today, 5 - at); return setDue(next ? addDaysToKey(saturday, 7) : saturday < today ? today : saturday, before); }],
    [end(String.raw`(?:due )?in (${COUNT}|\d{3}) (day|week|month|year)s?`), ([, count, unit], before) => { const step = { day: addDays, week: addWeeks, month: addMonths, year: addYears }[unit.toLowerCase() as 'day']; return setDue(key(step(parseISO(today), countOf(count))), before); }],
    [end(String.raw`(${COUNT}) (day|week|month)s? from (?:now|today)`), ([, count, unit], before) => { const step = { day: addDays, week: addWeeks, month: addMonths }[unit.toLowerCase() as 'day']; return setDue(key(step(parseISO(today), countOf(count))), before); }],
    [end(String.raw`${BY}(\d{4})-(\d{1,2})-(\d{1,2})`), ([, year, month, day], before) => setDue(dayIn(+month, +day, today, +year), before)],
    [end(String.raw`${BY}(?:the )?(\d{1,2})${TH}?(?: of)? (${MONTH})\.?(?:,? (\d{4}))?`), ([, day, month, year], before) => setDue(dayIn(monthOf(month), +day, today, year ? +year : undefined), before)],
    [end(String.raw`${BY}(${MONTH})\.? (?:the )?(\d{1,2})${TH}?(?:,? (\d{4}))?`), ([, month, day, year], before) => setDue(dayIn(monthOf(month), +day, today, year ? +year : undefined), before)],
    [end(String.raw`(${BY})(\d{1,2})([/.-])(\d{1,2})(?:\3(\d{4}|\d{2}))?`), ([, by, a, mark, b, year], before) => {
      if ((mark !== '/' && year?.length !== 4) || (!by && !year && (COUNTED.test(before) || (+b === 10 && +a <= 10) || `${a}/${b}` === '1/2')) || `${a}/${b}` === '24/7') return false;
      const dayFirst = +a > 12 || (+b <= 12 && (/^d/i.test(dateFormat) || mark === '.')), [day, month] = dayFirst ? [+a, +b] : [+b, +a];
      return setDue(dayIn(month, day, today, year ? (+year < 100 ? 2000 : 0) + +year : undefined), before);
    }],
    [end(String.raw`(?:(?:due )?(?:on|by|for) |due )the (\d{1,2})${TH}(?: of (?:the|this) month)?`), ([, day], before) => setDue(dateInMonth(+day, today), before)],
    [end(String.raw`the (\d{1,2})${TH} of (?:the|this) month`), ([, day], before) => setDue(dateInMonth(+day, today), before)],
    [end(String.raw`(?:(?:due )?(?:on|by) )?the (\d{1,2})${TH} of next month`), ([, day], before) => setDue(dateInMonth(+day, `${key(addMonths(parseISO(today), 1)).slice(0, 7)}-01`), before)],
    [end(`(${BY})(?:(this|next) )?(${WEEKDAY})`), ([, by, which, word], before) => {
      // "Watch the sun" and "Ask who sat" are not about days.
      if (['sun', 'sat', 'wed'].includes(word) && !by && !which && !out.time && !part) return false;
      if (TWO_DAYS.test(before) || HOLDS.test(before)) return false;
      const index = dayIndex(word), start = weekStartsOn === 'monday' ? 1 : 0;
      if (which?.toLowerCase() === 'next') return setDue(addDaysToKey(today, 7 - ((weekday(today) - start + 7) % 7) + ((index - start + 7) % 7)), before);
      return setDue(which ? addDaysToKey(today, (index - weekday(today) + 7) % 7) : nextWeekday(index, today), before);
    }],
  ];
  for (let again = true; again;) {
    again = rules.some(([pattern, use]) => {
      const match = out.title.match(pattern);
      if (!match) return false;
      const rest = use(match, out.title.slice(0, match.index));
      if (rest === false) return false;
      out.title = rest.replace(/(?:[\s,;:]|\s[-–—])+$/, '');
      return true;
    });
  }
  if (part) out.title += ` ${out.due || out.repeat ? part : partWord}`;
  // A time by itself is the next time the clock says so.
  if (out.time && !out.due) out.due = now && minutesIntoDay(out.time) < minutesIntoDay(now) ? addDaysToKey(today, 1) : today;
  return out;
}

const LEFT: [RegExp, string][] = [
  [new RegExp(String.raw`\b(?:(?:before|after|until|till|from|since|this|next|last|every|each|by|on|to|and) )*(?:${DAYS.join('|')}|today|tonight|tomorrow)s?\b`, 'i'), 'a day'],
  [new RegExp(String.raw`\b(?:(?:before|after|until|till|from|since|by|on|to) )?(?:(?:${MONTH})\.? \d{1,2}${TH}?(?:,? \d{4})?|\d{1,2}${TH}?(?: of)? (?:${MONTH}))\b`, 'i'), 'a day'],
  [/\b(?:(?:before|after|until|till|from|since|by|on|to) )?(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})\b/i, 'a day'],
  [new RegExp(String.raw`\b(?:(?:before|after|until|till|on|by|due|every) the \d{1,2}${TH}\b|the \d{1,2}${TH}$)`, 'i'), 'a day'],
  [/\b(?:before |after |until |till |by )?(?:this|next|end of(?: the)?) (?:week|month|year|weekend)\b/i, 'a day'],
  [new RegExp(String.raw`\bin (?:${MONTH})$`, 'i'), 'a day'],
  [/\bin (?:\d+|an?|half an) (?:min(?:ute)?|hour|day|week|month|year)s?$/i, 'a time'],
  [new RegExp(String.raw`\b(?:every|each) (?:\S+ ){0,3}?(?:\d+\S*|${WEEKDAY}|morning|afternoon|evening|night|hour|quarter|day|week|month|year)s?$`, 'i'), 'a repeat'],
  [/(?:\b(?:before|after|until|till|from|to|at|by) )?\b\d{1,2}(?:[:.]\d{2})? ?[ap]\.?m\b\.?/i, 'a time'],
  [/(?:\b(?:before|after|until|till|from|to|at|by) \d{1,2}(?::\d{2})?|\b\d{1,2}:\d{2})$/i, 'a time'],
];
/** Words in a name that look like a day or a time but were not read as one, so the person can be told. */
export function unreadDate(title: string): { words: string; as: string } | undefined {
  for (const [pattern, as] of LEFT) { const found = title.match(pattern); if (found) return { words: found[0].trim(), as }; }
  const slash = title.match(/(?:^|\s)((?:(?:before|after|until|till|by|on|to) )?(\d{1,2})\/(\d{1,2}))$/i);
  return slash && !COUNTED.test(title.slice(0, slash.index)) && slash[1] !== '24/7' ? { words: slash[1], as: 'a day' } : undefined;
}

/** Everything about when a to-do is for, in the words the lists use: "Friday", "3:00 PM", "Every 2 weeks". */
export const whenWords = (todo: QuickTodo, due: string, today: string) =>
  [due ? dayWord(due, today) : 'Someday', due && todo.time ? prettyClock(todo.time) : '', repeatLabel(todo.repeat, todo.every), todo.priority ? `${todo.priority[0].toUpperCase()}${todo.priority.slice(1)} priority` : ''].filter(Boolean);
/** "tomorrow, 3:00 PM" for a message. */
export const forDay = (due: string, today: string, time?: string) => `${dayWord(due, today).replace(/^(Today|Tomorrow)$/, (word) => word.toLowerCase())}${time ? `, ${prettyClock(time)}` : ''}`;

/** Where something goes until the person says otherwise: with others of the same name, or under Admin. */
export const plainCategory = (categories: Category[], title = '', like: { title: string; categoryId: string }[] = []) =>
  (title && like.find((item) => item.title.toLowerCase() === title.trim().toLowerCase())?.categoryId) || categoryIn(categories, 'Admin')?.id || '';

/** The colour of a block: its category's, and without one a colour of its own that every block of that name shares. */
const OWN = ['#6d5dfc', '#0ea5e9', '#f97316', '#ec4899', '#22c55e', '#f59e0b', '#8b5cf6', '#ef4444', '#14b8a6', '#64748b'];
export function blockColor(block: { title: string; categoryId: string }, categories: Category[]) {
  const kind = categories.find((item) => item.id === block.categoryId);
  if (kind && kind.id !== plainCategory(categories)) return kind.color;
  return OWN[[...block.title.trim().toLowerCase()].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 9973, 7) % OWN.length];
}

/** "Today", "Tomorrow", "Friday", "Jan 4". */
export function dayWord(day: string, today: string) {
  if (day === today) return 'Today';
  if (day === addDaysToKey(today, 1)) return 'Tomorrow';
  if (day === addDaysToKey(today, -1)) return 'Yesterday';
  if (day > today && day <= addDaysToKey(today, 6)) return format(parseISO(day), 'EEEE');
  return day.slice(0, 4) === today.slice(0, 4) ? shortDay(day) : prettyDate(day);
}

const rank = { low: 1, normal: 2, high: 3, urgent: 4 };
/** Timed ones in the order of the day, before those that can be done whenever. */
const clockRank = (todo: TodoItem) => (todo.dueTime ? minutesIntoDay(todo.dueTime) : 1440);
const byWeight = (a: TodoItem, b: TodoItem) => Number(b.status === 'inProgress') - Number(a.status === 'inProgress') || rank[b.priority] - rank[a.priority] || clockRank(a) - clockRank(b) || a.createdAt.localeCompare(b.createdAt);

/** To-dos in the order a person looks for them. */
export function sortTodos(todos: TodoItem[], today: string, dayOfDone: (at: string) => string) {
  const live = todos.filter(open), dated = live.filter((todo) => dueOf(todo));
  return {
    left: dated.filter((todo) => dueOf(todo) < today).sort((a, b) => dueOf(a).localeCompare(dueOf(b)) || byWeight(a, b)),
    today: dated.filter((todo) => dueOf(todo) === today).sort(byWeight),
    later: dated.filter((todo) => dueOf(todo) > today).sort((a, b) => dueOf(a).localeCompare(dueOf(b)) || byWeight(a, b)),
    someday: live.filter((todo) => !dueOf(todo)).sort(byWeight),
    doneToday: todos.filter((todo) => todo.status === 'completed' && todo.completedAt && dayOfDone(todo.completedAt) === today),
    done: todos.filter((todo) => todo.status === 'completed').sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')),
    open: live.length,
  };
}

/** Earlier days worth copying onto an empty one: the last day with blocks, and the same day last week. */
export function daysToCopy(blocks: TimetableBlock[], date: string) {
  const days = new Set(blocks.map((block) => block.date)), last = [...days].filter((day) => day < date).sort().pop(), week = addDaysToKey(date, -7);
  return [...new Set([last, days.has(week) ? week : undefined])].filter((day): day is string => Boolean(day));
}
