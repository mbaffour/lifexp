/**
 * Turns what was asked for into everything a picture needs: words, numbers and points. No canvas and no
 * React, so tools/test-share.mjs can check what may and may not end up on a picture.
 */
import { format, parseISO } from 'date-fns';
import { addDaysToKey, dateKey, todayKey } from '../utils/dates';
import { num, plural, unitFor } from '../utils/format';
import { money } from '../utils/region';
import { getLevelInfo, rankColors, ranks } from '../utils/gamification';
import { doneDays, milestoneName, streakOf, strengthOf, weekStartOf } from '../utils/habits';
import { averageOf, forChart, fullDays, lastDays, smoothed, type Subject } from '../utils/insights';
import { TIERS, flameFor, type ProgressInput } from '../utils/progression';
import { rangeWords } from '../utils/review';
import { spell } from '../utils/timer';
import { isPrivate, type ShareAsk } from './ask';
import { mix } from './ink';

export type Fact = [label: string, value: string];
/** `share` is 0 to 1, or null for a day nobody can say anything about. */
export type Cell = { date: string; share: number | null };
export interface Amount { value: string; unit: string }
/** The switches a picture has besides shape and look. */
export type Switch = 'numbers' | 'name' | 'extra';

interface Base { tone: string; /** The background of the Colour look, when the thing's own colour would drown it. */ wash?: string; icon?: string; file: string; title: string; alt: string; switches: [Switch, string][]; note?: string }
export type Picture = Base & (
  | { kind: 'metric'; name: string; hero: Amount; heroNote: string; when: string; line: boolean; points: { date: string; value: number; smooth?: number }[]; facts: Fact[] }
  | { kind: 'habit'; name: string; hero: Amount; heroNote: string; when: string; cells: Cell[]; year: boolean; monday: boolean; facts: Fact[] }
  | { kind: 'quit'; name: string; days: number; dots: number; of: number; each: string; facts: Fact[]; saved?: Fact }
  | { kind: 'streak'; days: number; stage: number; flame: string; best: number; week: { active: boolean; frozen: boolean }[] }
  | { kind: 'level'; level: number; rank: string; rankIndex: number; xp: string }
  | { kind: 'award'; name: string; words: string; date?: string; tier: number; eyebrow: string }
  | { kind: 'year'; heading: string; hero: Amount; heroNote: string; cells: Cell[]; /** Whole weeks in a row, not months. */ weeks: boolean; monday: boolean; facts: Fact[] }
  | { kind: 'insight'; before: string; cause: string; after: string; effect: string; more: boolean; high: { value: number; label: string }; low: { value: number; label: string }; when: string; other: string; days: string }
  | { kind: 'review'; heading: string; when: string; hero: Amount; heroNote: string; series: { date: string; value: number }[]; monthly: boolean; facts: Fact[]; rows: { name: string; pct: number; color: string }[] }
);

const slug = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const file = (kind: string, name = '') => `lifexp-${[kind, slug(name)].filter(Boolean).join('-')}-${todayKey()}.png`;
const short = (value: number, digits = 1) => (Math.abs(value) >= 1e7 ? value.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 }) : value.toLocaleString('en-US', { maximumFractionDigits: Math.abs(value) >= 1000 ? 0 : digits }));
const sized = (value: number, unit: string): Amount => ({ value: short(value), unit: unitFor(value, unit) });
const joined = ({ value, unit }: Amount) => (/^[/%]/.test(unit) ? `${value}${unit}` : `${value} ${unit}`.trim());
const accent = () => (typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()) || '#6d5dfc';
const daysFrom = (from: string, to: string) => { const out: string[] = []; for (let day = from; day <= to; day = addDaysToKey(day, 1)) out.push(day); return out; };

/** Twelve whole months ending with this one, or this calendar year once a good part of it has gone by. */
export function yearSpan(today = todayKey()) {
  const thisYear = `${today.slice(0, 4)}-01-01`;
  if (today >= `${today.slice(0, 4)}-04-01`) return { from: thisYear, to: `${today.slice(0, 4)}-12-31`, name: today.slice(0, 4), calendar: true };
  const month = parseISO(`${today.slice(0, 7)}-01`), from = dateKey(new Date(month.getFullYear(), month.getMonth() - 11, 1)), to = dateKey(new Date(month.getFullYear(), month.getMonth() + 1, 0));
  return { from, to, name: 'the last 12 months', calendar: false };
}

function metricPicture(subject: Subject, range: number, today: string): Picture {
  let days = lastDays(subject.days, range, today);
  // A range with next to nothing in it gives way to everything there is.
  if (days.length < 3) days = subject.days;
  const full = fullDays(subject, days, today), values = full.map((day) => day.value), average = averageOf(full) ?? 0, total = days.reduce((sum, day) => sum + day.value, 0), latest = days[days.length - 1];
  const high = Math.max(...values), low = Math.min(...values), measure = subject.way === 'measure', known = days.filter((day) => day.value).length;
  // What adds up is proudest as a total. Hours and what has a limit read better as a day's worth.
  const adds = !measure && !/^(h|hours?)$/i.test(subject.unit) && subject.goalKind !== 'limit';
  const unit = subject.unit === 'times' ? '' : subject.unit, when = rangeWords(days[0].date, latest.date, today);
  const hero = subject.weight ? sized(latest.value, unit) : adds ? sized(total, unit || 'times') : sized(average, unit);
  const heroNote = subject.weight ? 'latest reading' : adds ? `in ${plural(days.length, 'day')}` : measure ? 'on average' : 'a day on average';
  const facts: Fact[] = subject.weight ? [['Average', short(average)], ['Highest', short(high)], ['Lowest', short(low)]]
    : adds ? [['Average a day', short(average)], ['Highest day', short(high)], ['Days logged', num(known)]]
      : [['Highest', short(high)], ['Lowest', short(low)], ['Days logged', num(days.length)]];
  const { points: read, weekly } = forChart(full);
  // Years of weeks are too thin to see on a phone, so they become months.
  const byMonth = new Map<string, number[]>();
  if (weekly && !measure && read.length > 60) full.forEach((day) => { const month = `${day.date.slice(0, 7)}-01`; byMonth.set(month, [...(byMonth.get(month) ?? []), day.value]); });
  const points = byMonth.size ? [...byMonth].map(([date, own]) => ({ date, value: own.reduce((sum, value) => sum + value, 0) / own.length })) : read;
  return {
    kind: 'metric', tone: subject.color, icon: subject.icon, name: subject.name, file: file('metric', isPrivate(subject) ? '' : subject.name), title: subject.name, hero, heroNote, when, line: measure,
    points: measure && !weekly && points.length >= (subject.weight ? 7 : 14) ? smoothed(points) : points, facts: points.length > 1 ? facts : [], switches: [['numbers', 'Numbers'], ['name', 'Name']], alt: `${subject.name}: ${joined(hero)} ${heroNote}, ${when}.`,
  };
}

function habitPicture(subject: Subject, range: number, today: string): Picture {
  const { habit, marks, ctx } = subject.habit!, streak = streakOf(habit, marks, ctx), strength = strengthOf(habit, marks, ctx).score;
  const total = [...marks.values()].filter((mark) => mark.done).length, first = subject.days[0].date, known = new Map(subject.days.map((day) => [day.date, day.value]));
  const span = yearSpan(today), lived = daysFrom(first, today).length;
  const year = (range === 0 || range >= 365) && lived > 180;
  const all = Math.round(daysFrom(weekStartOf(first, ctx.weekStartsOn), addDaysToKey(weekStartOf(today, ctx.weekStartsOn), 6)).length / 7);
  const weeks = Math.max(5, Math.min(all, range && range <= 30 ? 6 : range && range <= 90 ? 13 : 26));
  const from = year ? span.from : addDaysToKey(weekStartOf(today, ctx.weekStartsOn), -7 * (weeks - 1)), to = year ? span.to : addDaysToKey(weekStartOf(today, ctx.weekStartsOn), 6);
  const cells = daysFrom(from, to).map((date): Cell => ({ date, share: date > today || date < first ? null : known.get(date) ?? null }));
  // A run is the headline once it is one. Before that, the count that never goes down.
  const run = streak.current >= 5, streakUnit = streak.unit === 'times' ? 'in a row' : `${unitFor(streak.current, streak.unit)} in a row`;
  const hero = run ? { value: num(streak.current), unit: streakUnit } : { value: num(total), unit: `${unitFor(total, 'times')} done` };
  const best: Fact = ['Best streak', streak.unit === 'times' ? num(streak.best) : `${num(streak.best)} ${unitFor(streak.best, streak.unit)}`];
  const facts: Fact[] = run ? [['Times done', num(total)], best, ['Strength', `${strength}%`]] : [best, ['Strength', `${strength}%`], ...(streak.current > 1 ? [['In a row now', num(streak.current)] as Fact] : [])];
  return {
    kind: 'habit', tone: subject.color, icon: subject.icon, name: subject.name, file: file('habit', isPrivate(subject) ? '' : subject.name), title: subject.name, hero, heroNote: '', year, monday: ctx.weekStartsOn === 'monday', cells, facts,
    when: year ? (span.calendar ? span.name : 'Last 12 months') : `Last ${weeks} weeks`, switches: [['numbers', 'Numbers'], ['name', 'Name']], alt: `${subject.name}: ${joined(hero)}. A square for each day.`,
  };
}

function quitPicture(subject: Subject): Picture {
  const quit = subject.quit!, { days } = quit;
  // A dot for each day, until there are more than an eye can take in. Then each dot is a week or a month.
  const size = days <= 1100 ? 1 : days <= 7700 ? 7 : 30, goal = quit.next && quit.next <= 365 ? Math.max(7, quit.next) : days;
  const saved: Fact | undefined = quit.saved ? ['Saved', money(quit.saved)] : undefined;
  return {
    kind: 'quit', tone: subject.color, icon: subject.icon, name: subject.name, file: file('days-without'), title: subject.name, days, dots: Math.max(1, Math.floor(days / size)), of: Math.max(1, Math.floor(goal / size)), each: size === 1 ? 'day' : size === 7 ? 'week' : 'month',
    facts: [['Best run', `${num(quit.best)} ${unitFor(quit.best, 'days')}`], ...(quit.next ? [['Next', milestoneName(quit.next)] as Fact] : [])], saved,
    switches: [['name', 'Name'], ...(saved ? [['extra', 'Money saved'] as [Switch, string]] : [])], alt: `${plural(days, 'day')} without ${subject.name}.`,
  };
}

/** How much was logged on each day. Only how much, never what. */
export function busyDays(input: ProgressInput) {
  const days = new Map<string, number>(), add = (day?: string) => { if (day) days.set(day, (days.get(day) ?? 0) + 1); };
  doneDays(input.habits, input.habitCompletions).forEach((row) => add(row.date));
  input.metricLogs.forEach((row) => add(row.date));
  input.timeEntries.forEach((row) => add(dateKey(row.startTime)));
  input.todoItems.forEach((row) => { if (row.completedAt) add(dateKey(row.completedAt)); });
  input.timetableBlocks.forEach((row) => { if (row.status === 'completed') add(row.date); });
  return days;
}

function yearPicture(input: ProgressInput, best: number, today: string): Picture {
  const busy = busyDays(input), first = [...busy.keys()].sort()[0] ?? today, lived = daysFrom(first, today).length, starts = input.settings?.weekStartsOn, full = yearSpan(today);
  // Someone who began this autumn gets the days they have, drawn large, and not nine empty months.
  const weeks = lived <= 112, young = first > full.from && lived <= 240, end = parseISO(today);
  const span = weeks ? { ...full, from: weekStartOf(first, starts), to: addDaysToKey(weekStartOf(today, starts), 6) } : young ? { ...full, from: `${first.slice(0, 7)}-01`, to: dateKey(new Date(end.getFullYear(), end.getMonth() + 1, 0)) } : full;
  const own = [...busy].filter(([day]) => day >= span.from && day <= today), sorted = own.map(([, n]) => n).sort((a, b) => a - b);
  // Quarters of the person's own days, so one huge day does not wash the rest out.
  const step = (n: number) => (sorted.length < 4 ? 1 : 0.25 * (1 + [0.25, 0.5, 0.75].filter((q) => n > sorted[Math.floor(q * (sorted.length - 1))]).length));
  const cells = daysFrom(span.from, span.to).map((date): Cell => ({ date, share: date > today || date < first ? null : busy.has(date) ? step(busy.get(date)!) : 0 }));
  const months = new Map<string, number>();
  own.forEach(([day]) => months.set(day.slice(0, 7), (months.get(day.slice(0, 7)) ?? 0) + 1));
  const top = [...months].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0];
  const things = own.reduce((sum, [, n]) => sum + n, 0);
  return {
    kind: 'year', tone: accent(), file: file('my-year'), title: 'My year', weeks, monday: starts === 'monday', heading: young || weeks ? `My first ${plural(lived, 'day').replace(' ', '\u00a0')}` : span.calendar ? `My ${span.name}` : 'My last 12 months', hero: { value: num(own.length), unit: unitFor(own.length, 'days') }, heroNote: 'I showed up',
    cells, facts: [...(best > 1 && best !== own.length ? [['Longest streak', `${num(best)} ${unitFor(best, 'days')}`] as Fact] : []), ...(top && months.size > 1 ? [['Fullest month', format(parseISO(`${top[0]}-01`), 'MMMM')] as Fact] : []), ['Things logged', num(things)]],
    switches: [['numbers', 'Numbers']], alt: `A square for each day, darker for more. ${plural(own.length, 'day')} active.`,
  };
}

/** A name in the middle of a sentence. */
export const inWords = (name: string) => (/^\p{Lu}\p{Ll}/u.test(name) ? name[0].toLowerCase() + name.slice(1) : name);

export function pictureOf(ask: ShareAsk, today = todayKey()): Picture {
  if (ask.kind === 'subject') return { ...(ask.subject.quit ? quitPicture(ask.subject) : ask.subject.habit && ask.subject.way === 'done' ? habitPicture(ask.subject, ask.range, today) : metricPicture(ask.subject, ask.range, today)), ...(isPrivate(ask.subject) ? { note: `This shows ${ask.subject.quit ? 'something you are leaving behind' : ask.subject.habit ? 'a personal habit' : `your ${inWords(ask.subject.name)}`}. Check who you send it to.` } : {}) };
  if (ask.kind === 'year') return yearPicture(ask.input, ask.best, today);
  if (ask.kind === 'streak') {
    const flame = flameFor(ask.current);
    return { kind: 'streak', tone: ['#f2672a', '#e8401c', '#3b9ad9', '#d99a0b'][flame.index], file: file('streak'), title: 'Your streak', days: ask.current, best: ask.best, stage: flame.index, flame: flame.name, week: daysFrom(addDaysToKey(today, ask.active.has(today) ? -6 : -7), addDaysToKey(today, ask.active.has(today) ? 0 : -1)).map((day) => ({ active: ask.active.has(day), frozen: ask.frozen.includes(day) })), switches: ask.best > ask.current ? [['extra', 'Best streak']] : [], alt: `A flame and ${plural(ask.current, 'day')} in a row.` };
  }
  if (ask.kind === 'level') {
    const info = getLevelInfo(ask.xp);
    return { kind: 'level', tone: rankColors[info.rankIndex], wash: mix(rankColors[info.rankIndex], '#000000', info.rankIndex === 8 ? 0.2 : 0.55), file: file('level'), title: 'Your level', level: info.level, rank: ranks[info.rankIndex], rankIndex: info.rankIndex, xp: num(ask.xp), switches: [['extra', 'XP']], alt: `Level ${info.level}, ${ranks[info.rankIndex]}.` };
  }
  if (ask.kind === 'award') return { kind: 'award', tone: '#d99a0b', wash: accent(), icon: ask.award.icon, file: file('award', ask.award.name), title: ask.award.name, name: ask.award.name, words: ask.award.description, date: ask.award.unlockedAt ? format(parseISO(dateKey(ask.award.unlockedAt)), 'MMMM d, yyyy') : undefined, tier: 2, eyebrow: ask.eyebrow ?? 'Award unlocked', switches: ask.award.unlockedAt ? [['extra', 'Date']] : [], alt: `Award: ${ask.award.name}. ${ask.award.description}` };
  if (ask.kind === 'tier') return { kind: 'award', tone: ['#b0703a', '#7f8a99', '#d99a0b', '#3f9c95'][ask.tier], wash: accent(), icon: ask.icon, file: file('mastery', ask.name), title: `${TIERS[ask.tier]} ${ask.name}`, name: ask.name, words: `${num(ask.value)} ${ask.unit}`, tier: ask.tier, eyebrow: `${TIERS[ask.tier]} mastery`, switches: [], alt: `${TIERS[ask.tier]} mastery: ${ask.name}, ${num(ask.value)} ${ask.unit}.` };
  if (ask.kind === 'insight') {
    const { pattern } = ask, { cause, effect, unit, high, low, days } = pattern, more = high > low, say = (value: number) => joined(sized(value, unit === 'times' ? '' : unit));
    const { next } = pattern, said = cause.how === 'tag' || cause.how === 'word';
    const before = next ? (cause.how === 'done' ? 'The day after I do' : cause.how === 'slip' ? 'The day after I slip on' : 'The day after') : cause.how === 'done' ? 'On days I do' : cause.how === 'slip' ? 'On days I slip on' : said ? 'On days with' : 'On days when';
    return {
      kind: 'insight', tone: ask.tone, file: file('what-goes-together'), title: 'What goes together', before, cause: cause.name, after: cause.how === 'above' ? `is above ${cause.at},` : '', effect, more,
      high: { value: high, label: say(high) }, low: { value: low, label: say(low) }, when: cause.how === 'done' || said ? `${next ? 'After days' : 'Days'} with ${cause.name}` : cause.how === 'slip' ? `${next ? 'After days' : 'Days'} with a slip` : `${next ? 'After days above' : 'Above'} ${cause.at}`, other: next ? 'After other days' : 'Other days', days: `${plural(days, 'day')} compared`, switches: [['numbers', 'Numbers']], alt: pattern.text,
      note: pattern.private ? 'This picture names something people often keep to themselves. Check who you send it to.' : undefined,
    };
  }
  const { review } = ask, { period, now } = review;
  const near = /^(This|Last) week/.test(period.label);
  const rows = review.habits.filter((line) => line.pct !== undefined && !isPrivateName(line.habit.name, line.habit.icon)).map((line) => ({ name: line.habit.name, pct: line.pct!, color: line.habit.color }));
  const facts: Fact[] = [['Active days', `${now.active} of ${review.days}`], ...(now.minutes ? [['Time tracked', spell(now.minutes)] as Fact] : []), ...(now.todos ? [['To-dos done', num(now.todos)] as Fact] : []), ...(ask.xp && now.xp ? [['XP earned', num(now.xp)] as Fact] : [])];
  const lead = now.habits ? { hero: { value: num(now.habits), unit: `${now.habits === 1 ? 'habit' : 'habits'} done` }, heroNote: '' } : { hero: { value: num(now.active), unit: `active ${unitFor(now.active, 'days')}` }, heroNote: '' };
  return {
    kind: 'review', tone: accent(), file: file(`review-${period.span}`), title: 'Your review', heading: near ? 'My week' : period.span === 'month' ? `My ${format(parseISO(period.start), 'MMMM')}` : period.span === 'year' ? `My ${period.label}` : period.span === 'quarter' || period.span === 'half' ? `My ${period.label.replace(/ \d{4}$/, '')}` : period.span === 'week' ? 'My week' : `My ${plural(period.days, 'day')}`,
    when: rangeWords(period.start, period.through, today), ...lead, series: review.series, monthly: review.monthly, facts: now.habits ? facts : facts.slice(1), rows,
    switches: [['numbers', 'Numbers'], ...(rows.length ? [['name', 'Habit names'] as [Switch, string]] : [])], alt: `A review of ${rangeWords(period.start, period.through, today)}: ${plural(now.habits, 'habit')} done on ${plural(now.active, 'day')}.`,
  };
}
const isPrivateName = (name: string, icon: string) => isPrivate({ name, icon, habit: {} } as Subject);
