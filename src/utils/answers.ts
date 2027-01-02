import type { DayNote, TimeEntry, TodoItem } from '../types';
import { dateKey, addDaysToKey, longDay, prettyDate, prettyTime, weekdayOf } from './dates';
import { num, plural, unitFor } from './format';
import { streakOf, weekStartOf, type HabitContext } from './habits';
import { tagKey, tagUse, tagsOf } from './tags';
import { ago, amount, averageOf, fullDays, pressures, showValue, type Subject } from './insights';

export interface Library { subjects: Subject[]; notes: DayNote[]; todos: TodoItem[]; time?: TimeEntry[] }
export interface Answer { title: string; hint: string; to?: string; icon: string; color?: string }
type Span = { from: string; to: string; words: string };
type Ask = 'last' | 'count' | 'average' | 'highest' | 'lowest' | 'streak' | 'next' | 'did';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const last = <T,>(items: T[]) => items[items.length - 1];
const monthEnd = (month: string) => dateKey(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0, 12));

/** "this month", "last 10 days" or "in march", cut out of the question. */
function spanOf(text: string, ctx: Pick<HabitContext, 'today' | 'weekStartsOn'>): { rest: string; span?: Span } {
  const { today } = ctx, year = Number(today.slice(0, 4)), month = today.slice(0, 7), week = weekStartOf(today, ctx.weekStartsOn), cut = (re: RegExp) => text.replace(re, ' ').replace(/\s+/g, ' ').trim();
  const named = text.match(/\b(today|yesterday|last night|(?:this|last|past) (?:week|month|year))\b/i);
  if (named) {
    const words = named[1].toLowerCase().replace('past', 'last'), before = dateKey(new Date(year, Number(today.slice(5, 7)) - 2, 1, 12));
    const [from, to] = ({
      today: [today, today], 'last night': [today, today], yesterday: [addDaysToKey(today, -1), addDaysToKey(today, -1)], 'this week': [week, today], 'last week': [addDaysToKey(week, -7), addDaysToKey(week, -1)],
      'this month': [`${month}-01`, today], 'last month': [before, monthEnd(before)], 'this year': [`${year}-01-01`, today], 'last year': [`${year - 1}-01-01`, `${year - 1}-12-31`],
    } as Record<string, [string, string]>)[words];
    return { rest: cut(/\b(?:in |over |for |during )?(?:the )?(?:today|yesterday|last night|(?:this|last|past) (?:week|month|year))\b/i), span: { from, to, words } };
  }
  const back = text.match(/\b(?:in |over |for |during )?(?:the )?(?:last|past) (\d{1,3}) (day|week|month)s?\b/i);
  if (back && Number(back[1])) {
    const days = Number(back[1]) * { day: 1, week: 7, month: 30 }[back[2].toLowerCase() as 'day' | 'week' | 'month'];
    return { rest: cut(new RegExp(back[0], 'i')), span: { from: addDaysToKey(today, 1 - days), to: today, words: `in the last ${plural(Number(back[1]), back[2].toLowerCase())}` } };
  }
  const named2 = text.match(new RegExp(String.raw`\b(?:in|during) (${MONTHS.join('|')})(?: (20\d\d))?\b`, 'i'));
  if (named2) {
    const at = MONTHS.indexOf(named2[1].toLowerCase()) + 1, own = Number(named2[2]) || (`${year}-${String(at).padStart(2, '0')}` <= month ? year : year - 1), from = `${own}-${String(at).padStart(2, '0')}-01`;
    return { rest: cut(new RegExp(named2[0], 'i')), span: { from, to: monthEnd(from) < today ? monthEnd(from) : today, words: `in ${named2[1][0].toUpperCase()}${named2[1].slice(1).toLowerCase()}${own === year ? '' : ` ${own}`}` } };
  }
  // "On friday" in a question is the last one.
  const week1 = text.match(/\b(?:on |last |this )?((?:sun|mon|tues|wednes|thurs|fri|satur)day)\b/i);
  if (week1) {
    const gap = (weekdayOf(today) - ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(week1[1].toLowerCase()) + 7) % 7, day = addDaysToKey(today, -(gap || (/last/i.test(week1[0]) ? 7 : 0)));
    return { rest: cut(new RegExp(week1[0], 'i')), span: { from: day, to: day, words: `on ${longDay(day)}` } };
  }
  return { rest: text };
}

/** "What did I do yesterday", "how was friday": the day itself, and what is in it. */
export function answerDay(typed: string, { subjects, notes, todos, time = [] }: Library, ctx: HabitContext): Answer | undefined {
  const { rest, span } = spanOf(typed, ctx);
  if (!span || !/^(?:what (?:did i (?:do|log|get done|track)|happened|have i (?:done|logged))|how was(?: my)?|show(?: me)?|my day|see)$/i.test(rest)) return undefined;
  const within = (date: string) => date >= span.from && date <= span.to, one = span.from === span.to, say = span.words[0].toUpperCase() + span.words.slice(1);
  const parts = [
    ...subjects.filter((subject) => !subject.quit).flatMap((subject) => { const days = subject.days.filter((day) => within(day.date) && day.value); return !days.length ? [] : subject.way === 'done' || subject.text ? [subject.name] : subject.way === 'measure' ? [`${subject.name} ${amount(days.reduce((sum, day) => sum + day.value, 0) / days.length, subject.unit)}`] : [`${subject.name} ${amount(days.reduce((sum, day) => sum + day.value, 0), subject.unit)}`]; }),
    ...[...new Set(time.filter((row) => within(dateKey(row.endTime))).map((row) => row.title))], ...todos.filter((todo) => todo.completedAt && within(dateKey(todo.completedAt))).map((todo) => todo.title), ...(one && notes.some((note) => note.date === span.from && note.text) ? ['a note'] : []),
  ];
  const to = one ? `/app/day/${span.from}` : `/app/reports?span=${/month/.test(span.words) ? 'month' : /year/.test(span.words) ? 'year' : 'week'}&at=${span.to}`;
  return { title: parts.length ? `${say}: ${plural(parts.length, 'thing')}` : `${say}: nothing logged`, hint: parts.length ? `${parts.slice(0, 6).join(', ')}${parts.length > 6 ? ` and ${parts.length - 6} more` : ''}` : one ? 'Open the day to add something' : 'Open the summary', to, icon: 'Calendar' };
}

/** What is asked, and the words left to find it by. Undefined when it is no question. */
const ASKS: [RegExp, Ask][] = [
  [/^when(?:['’]?s| is| do i have)(?: (?:my|the))?(?: next)? /i, 'next'],
  [/^(?:when (?:did|was|have|were)|how long (?:since|ago|has it been)|(?:how many )?days since|(?:when was )?(?:the )?last time|last|latest|(?:what(?:['’]?s| is| was) )?my (?:last|latest|current)) /i, 'last'],
  [/^(?:(?:what(?:['’]?s| is| was)|show)(?: me)?(?: my)? )?(?:average|avg|mean|usual) /i, 'average'],
  [/^(?:(?:what(?:['’]?s| is| was)|show)(?: me)?(?: my)? )?(?:highest|most|max|biggest|heaviest|best|longest) /i, 'highest'],
  [/^(?:(?:what(?:['’]?s| is| was)|show)(?: me)?(?: my)? )?(?:lowest|least|min|lightest|worst|shortest) /i, 'lowest'],
  [/^(?:did|have|has) i (?:already |ever )?/i, 'did'],
  [/^how (?:many|often|much|long) /i, 'count'],
  [/^total /i, 'count'],
  [/^what(?:['’]?s| is| was| did) (?:my|i) /i, 'last'],
];
const FILLER = new Set('a an the i my me mine did do does was were is are am have has had i\'ve it been go went gone get got take took taken since ago last latest current time times often per day days on of in at to for with that this and been any much many since drank drink ate eat eaten spend spent make made see saw log logged when what how average total'.split(' '));
const MEASURES = new Set('hours hour minutes cups cup glasses glass pages steps miles lbs pounds kg money dollars'.split(' '));
const wordsOf = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(Boolean);

function asked(typed: string, ctx: Pick<HabitContext, 'today' | 'weekStartsOn'>) {
  const text = typed.replace(/\?+$/, '').replace(/\s+/g, ' ').trim(), streak = text.match(/^(?:(?:what(?:['’]?s| is)|how long is)(?: my)? )?(?:(?:my|best|longest|current) )*(.*?)\s*streak$/i);
  if (streak?.[1]) return { ask: 'streak' as Ask, rest: streak[1], open: true };
  const { rest, span } = spanOf(text, ctx), found = ASKS.find(([re]) => re.test(`${rest} `));
  return found && { ask: found[1], rest: `${rest} `.replace(found[0], '').trim(), span, open: /^(when|how|what|did i|have i)|\?$/i.test(typed.trim()) };
}

const clockOf = (log: Subject['logs'][number]) => (log.tags?.includes('daily-summary') ? '' : `, ${prettyTime(log.timestamp)}`);

function about(subject: Subject, ask: Ask, span: Span | undefined, ctx: HabitContext): Answer {
  const { today } = ctx, base = { to: subject.path, icon: subject.icon, color: subject.color }, name = subject.name, say = (title: string, hint: string): Answer => ({ ...base, title: `${name}: ${title}`, hint });
  const within = <T extends { date: string }>(rows: T[]) => rows.filter((row) => row.date <= today && (!span || (row.date >= span.from && row.date <= span.to)));
  const days = within(subject.days), logs = within(subject.logs), when = span ? ` ${span.words}` : '', known = days.filter((day) => subject.way !== 'event' || day.value > 0);
  const nothing = say(`nothing logged${when}`, subject.logs.length || subject.habit ? 'Open it to see the rest' : 'Log one to start');
  if (ask === 'streak' && subject.habit && subject.way === 'done') {
    const streak = streakOf(subject.habit.habit, subject.habit.marks, ctx), unit = streak.unit === 'times' ? 'times' : streak.unit;
    return say(`${streak.current} ${unitFor(streak.current, unit)} in a row`, `Best ${streak.best}`);
  }
  if (ask === 'did') {
    const on = days.filter((day) => day.value > 0), latest = last(subject.days.filter((day) => day.value > 0 && day.date <= today)), total = on.reduce((sum, day) => sum + day.value, 0), before = latest ? `The last was ${ago(latest.date, today).toLowerCase()}` : 'Nothing logged yet';
    if (!on.length) return say(`not ${span?.words ?? 'yet'}`, before);
    return say(`yes${subject.way === 'event' && !subject.text ? `, ${amount(total, subject.unit || 'times')}` : ''}${when}`, on.length > 1 ? `On ${plural(on.length, 'day')}` : before);
  }
  if (subject.way === 'done') {
    const done = days.filter((day) => day.value), first = last(done);
    if (ask === 'last' || ask === 'next') return first ? say(`done ${ago(first.date, today).toLowerCase()}`, prettyDate(first.date)) : nothing;
    return days.length ? say(`done ${done.length} of ${plural(days.length, 'day')}${when}`, `${Math.round(done.length / days.length * 100)}%`) : nothing;
  }
  // Scores and weights have no total, so "how much do I weigh" is the latest.
  if (ask === 'last' || ask === 'next' || ask === 'streak' || (ask === 'count' && subject.way === 'measure' && !subject.pressure)) {
    const log = last(logs); if (!log) return nothing;
    if (subject.pressure) { const pair = last(pressures(subject, 0, today)); return pair ? say(`${pair.upper}/${pair.lower}`, `${ago(pair.date, today)}, ${prettyDate(pair.date)}`) : nothing; }
    const whole = subject.way === 'daily' ? last(days) : undefined, value = subject.text ? showValue(log) : subject.way === 'event' ? '' : whole ? amount(whole.value, subject.unit) : typeof log.value === 'string' ? showValue(log) : amount(last(days)?.value ?? 0, subject.unit);
    return say(`${value ? `${value}, ` : ''}${value ? ago(log.date, today).toLowerCase() : ago(log.date, today)}${clockOf(log)}`, prettyDate(log.date));
  }
  if (ask === 'count') {
    if (subject.text) return logs.length ? say(`${logs.length} ${logs.length === 1 ? 'entry' : 'entries'}${when}`, `On ${plural(new Set(logs.map((log) => log.date)).size, 'day')}`) : nothing;
    if (!days.length) return nothing;
    const total = days.reduce((sum, day) => sum + day.value, 0), each = averageOf(fullDays(subject, days, today));
    return say(`${amount(total, subject.unit)}${when}`, `On ${plural(known.length, 'day')}${days.length > 1 && each !== undefined ? `. ${amount(each, subject.unit)} a day on average` : ''}`);
  }
  if (subject.text || !known.length) return nothing;
  if (subject.pressure) { const all = pressures(subject, 0, today).filter((row) => !span || (row.date >= span.from && row.date <= span.to)), mean = (pick: (row: typeof all[number]) => number) => Math.round(all.reduce((sum, row) => sum + pick(row), 0) / all.length); return all.length ? say(`${mean((row) => row.upper)}/${mean((row) => row.lower)} on average${when}`, plural(all.length, 'reading')) : nothing; }
  if (ask === 'average') return say(`${amount(averageOf(fullDays(subject, days, today))!, subject.unit)}${subject.way === 'measure' ? '' : ' a day'} on average${when}`, `From ${plural(days.length, 'day')}`);
  const top = known.reduce((best, day) => ((ask === 'highest' ? day.value >= best.value : day.value <= best.value) ? day : best));
  return say(`${ask} ${amount(top.value, subject.unit)}${subject.way === 'measure' ? '' : ' in a day'}${when}`, `${ago(top.date, today)}, ${prettyDate(top.date)}`);
}

/** The latest place the words were written: what was eaten, a note, or a to-do that is done. */
function written(words: string[], { subjects, notes, todos }: Library, span: Span | undefined, today: string) {
  const has = (text?: string) => { const own = wordsOf(text ?? ''); return words.every((word) => own.some((part) => part.startsWith(word.length > 3 ? word.replace(/s$/, '') : word))); };
  const rows = [
    ...subjects.filter((subject) => !subject.quit).flatMap((subject) => subject.logs.filter((log) => has(subject.text ? `${log.value} ${log.note}` : log.note)).map((log) => ({ date: log.date, text: subject.text && has(String(log.value)) ? String(log.value) : log.note, where: subject.name, to: `/app/day/${log.date}`, icon: subject.icon, color: subject.color }))),
    ...notes.filter((note) => has(note.text)).map((note) => ({ date: note.date, text: (note.text ?? '').split(/\n|(?<=[.!?])\s/).find(has) ?? note.text ?? '', where: 'Your note', to: `/app/day/${note.date}`, icon: 'PenLine', color: undefined })),
    ...todos.filter((todo) => todo.completedAt && has(todo.title)).map((todo) => ({ date: dateKey(todo.completedAt!), text: todo.title, where: 'Done', to: `/app/day/${dateKey(todo.completedAt!)}`, icon: 'ListChecks', color: undefined })),
  ].filter((row) => row.date <= today && (!span || (row.date >= span.from && row.date <= span.to)));
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

/** "How long did I work on my thesis this week", "time on instagram". Undefined when no time was kept under that name. */
function timeSpent(typed: string, { time = [] }: Library, ctx: HabitContext, fit: (typed: string, name: string) => number): Answer | undefined {
  const { rest, span } = spanOf(typed.replace(/\?+$/, '').replace(/\s+/g, ' ').trim(), ctx);
  // "How much did I work last week" and "how long did I study".
  const own = rest.match(/^how (?:much|long|many hours) (?:did|have|do) i (work|stud|read|writ|cod|clean)(?:e|y|ed|ied|ing|ten)?$/i)?.[1], kept = own ? time.filter((row) => row.title.toLowerCase().includes(own.toLowerCase())) : [];
  const said = own && kept.length ? ['', own] : rest.match(/^(?:how (?:long|much time|many hours) (?:did|have|do|has) i (?:been )?(?:spend|spent|work(?:ed|ing)?|put in|track(?:ed)?|log(?:ged)?)?|(?:total |my )?time(?: spent)?(?= (?:on|with|in)\b)|(?:total )?time (?:tracked|logged))(?: (?:on|with|in|at|doing))?(?: (?:my|the))?(?: (.+))?$/i);
  if (!said) return undefined;
  const name = said[1]?.trim(), all = !name && /track|log|spen[dt]|work/i.test(rest), rows = time.filter((row) => dateKey(row.startTime) <= ctx.today && (kept.length ? kept.includes(row) : all || (name && fit(name, row.title) > 0)) && (!span || (dateKey(row.endTime) >= span.from && dateKey(row.endTime) <= span.to)));
  if (!rows.length) return undefined;
  const minutes = Math.round(rows.reduce((sum, row) => sum + row.durationMinutes, 0)), h = Math.floor(minutes / 60), m = minutes % 60, names = [...new Set(rows.map((row) => row.title))], days = new Set(rows.map((row) => dateKey(row.endTime))), latest = [...days].sort().pop()!;
  return { title: `${names.length === 1 ? names[0] : name ? name[0].toUpperCase() + name.slice(1) : 'Your time'}: ${[h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ') || '0 min'}${span ? ` ${span.words}` : ''}`, hint: `On ${plural(days.size, 'day')}, last ${ago(latest, ctx.today).toLowerCase()}`, to: '/app/time', icon: 'Timer' };
}

/** Answers "when did I last have pizza" and "average sleep this month" from what is kept here. */
/** What kinds there were and how many of each, the most first. */
export function kindsIn(logs: Subject['logs']) {
  const by = new Map(tagUse(logs).map(({ key, name }) => [key, { name, count: 0 }]));
  logs.forEach((log) => tagsOf(log).forEach((tag) => { by.get(tagKey(tag))!.count += Number(log.value) || 1; }));
  return [...by.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
/** "What snacks did I have this week", "which movies". */
function whichOnes(typed: string, { subjects }: Library, ctx: HabitContext, fit: (typed: string, name: string) => number): Answer | undefined {
  const { rest, span } = spanOf(typed.replace(/\?+$/, '').trim(), ctx), said = rest.match(/^(?:what|which)(?: (?:kinds?|types?|sorts?) of)? (.+?)(?: (?:did|have|do) i(?: [a-z]+)?)?$/i)?.[1];
  if (!said || /^(?:did|do|have|is|was|are|should|can|time|day)\b/i.test(said)) return undefined;
  const subject = subjects.filter((item) => item.way === 'event' && !item.text && !item.quit).map((item) => ({ item, score: fit(said, item.name) })).filter((row) => row.score > 0).sort((a, b) => b.score - a.score)[0]?.item;
  if (!subject) return undefined;
  const logs = subject.logs.filter((log) => log.date <= ctx.today && (!span || (log.date >= span.from && log.date <= span.to))), kinds = kindsIn(logs), when = span ? ` ${span.words}` : '';
  return { title: `${subject.name}${when}: ${kinds.length ? kinds.slice(0, 5).map((kind) => (kind.count > 1 ? `${kind.name} ${num(kind.count)}` : kind.name)).join(', ') : logs.length ? `${amount(logs.reduce((sum, log) => sum + (Number(log.value) || 1), 0), subject.unit || 'times')}, not named` : 'nothing logged'}`, hint: kinds.length > 5 ? `And ${kinds.length - 5} more` : kinds.length ? 'Open it to see when' : 'Tap “What was it?” after you log one to name it', to: subject.path, icon: subject.icon, color: subject.color };
}

export function answer(typed: string, library: Library, ctx: HabitContext, fit: (typed: string, name: string) => number): Answer | undefined {
  const spent = timeSpent(typed, library, ctx, fit); if (spent) return spent;
  const list = whichOnes(typed, library, ctx, fit); if (list) return list;
  const question = asked(typed, ctx); if (!question) return undefined;
  const { ask, span } = question, all = wordsOf(question.rest).filter((word) => !FILLER.has(word)), words = all.some((word) => !MEASURES.has(word)) ? all.filter((word) => !MEASURES.has(word)) : all, looked = words.join(' ');
  // "How much did I sleep" has no other word than one in the list.
  const said = looked || wordsOf(question.rest).filter((word) => /^(drank|drink|ate|eat|eaten|spend|spent)$/.test(word)).join(' ');
  if (!said) return undefined;
  if (ask === 'next') {
    const todo = library.todos.filter((item) => !item.completedAt && item.dueDate && item.dueDate >= ctx.today && words.every((word) => wordsOf(item.title).some((part) => part.startsWith(word)))).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))[0];
    if (todo) return { title: `${todo.title}: ${todo.dueDate === ctx.today ? 'today' : prettyDate(todo.dueDate!)}`, hint: 'On your to-do list', to: '/app/planner', icon: 'ListChecks' };
  }
  // "How many experiments failed": the notes say which.
  const noted = ask === 'count' && words.length === 2 ? words.flatMap((word, i) => library.subjects.filter((item) => !item.text && fit(word, item.name) > 0).map((item) => ({ item, other: words[1 - i], logs: item.logs.filter((log) => log.date <= ctx.today && (!span || (log.date >= span.from && log.date <= span.to)) && [...wordsOf(log.note), ...tagsOf(log).flatMap(wordsOf)].includes(words[1 - i])) }))).find((row) => row.logs.length) : undefined;
  if (noted) return { title: `${noted.item.name}: ${noted.logs.length} with “${noted.other}”${span ? ` ${span.words}` : ''}`, hint: `The last was ${ago(last(noted.logs).date, ctx.today).toLowerCase()}`, to: noted.item.path, icon: noted.item.icon, color: noted.item.color };
  const subject = library.subjects.map((item) => ({ item, score: Math.max(fit(said, item.name), item.stool && /^(poo\w*|stools?|bowel)/.test(said) ? 1 : 0) })).filter((row) => row.score > 0).sort((a, b) => b.score - a.score)[0]?.item;
  if (subject) return about(subject, ask, span, ctx);
  // "How many times did I have chips": one kind of something that is counted.
  const same = (log: Subject['logs'][number]) => tagsOf(log).some((tag) => wordsOf(tag).join(' ').replace(/s$/, '') === said.replace(/s$/, '')), of = library.subjects.find((item) => item.way === 'event' && item.logs.some(same));
  if (of) {
    const every = of.logs.filter((log) => log.date <= ctx.today && same(log)), logs = every.filter((log) => !span || (log.date >= span.from && log.date <= span.to)), latest = last(every), name = said[0].toUpperCase() + said.slice(1), in1 = span ? ` ${span.words}` : '', total = logs.reduce((sum, log) => sum + (Number(log.value) || 1), 0), base = { to: of.path, icon: of.icon, color: of.color };
    if (latest && ask === 'last') return { ...base, title: `${name}: ${ago(latest.date, ctx.today)}${clockOf(latest)}`, hint: `In ${of.name}, ${prettyDate(latest.date)}` };
    if (latest && ['count', 'did'].includes(ask)) return { ...base, title: `${name}: ${ask === 'did' ? (total ? 'yes, ' : 'not ') : ''}${ask === 'did' && !total ? span?.words ?? 'yet' : `${amount(total, 'times')}${in1}`}`, hint: `In ${of.name}. The last was ${ago(latest.date, ctx.today).toLowerCase()}` };
  }
  const rows = ['last', 'count', 'next', 'did'].includes(ask) && words.length ? written(words, library, span, ctx.today) : [], row = last(rows), when = span ? ` ${span.words}` : '';
  if (row) return { title: ask === 'count' ? `${plural(new Set(rows.map((one) => one.date)).size, 'day')} with “${looked}”${when}` : `${ago(row.date, ctx.today)}: ${row.text.trim().slice(0, 90)}`, hint: `${ask === 'count' ? `Last ${ago(row.date, ctx.today).toLowerCase()}` : row.where}, ${prettyDate(row.date)}`, to: row.to, icon: row.icon, color: row.color };
  return question.open && ask !== 'next' && ['last', 'count', 'average'].includes(ask) ? { title: `Nothing here about “${looked || said}”${when}`, hint: 'Not in your logs, notes or finished to-dos', icon: 'CircleDot' } : undefined;
}
