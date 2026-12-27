/**
 * The timetable: how long a block is, where it falls in the person's day, and blocks that repeat.
 * Pure functions, checked by tools/test-todos.mjs.
 *
 * A series is one saved block with a `rule`. Its other days are worked out when they are read, and
 * a day is only saved once something happened to it: done, skipped, changed or taken out. Such a
 * day always gets the same id, so two devices that touch it end up with one record, not two.
 */
import type { BlockRule, TimetableBlock } from '../types';
import { addDaysToKey, dayMonth, minutesIntoDay, prettyClock } from './dates';

type Times = Pick<TimetableBlock, 'startTime' | 'endTime'>;
type Placed = Times & Pick<TimetableBlock, 'date'>;

export function toMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}
/** An end before the start is on the next day. */
export const overnight = (block: Times) => toMinutes(block.endTime) < toMinutes(block.startTime);
export const blockMinutes = (block: Times) => (toMinutes(block.endTime) - toMinutes(block.startTime) + 1440) % 1440;
export const blockEnd = (block: Times) => `${prettyClock(block.endTime)}${overnight(block) ? ' next day' : ''}`;
export const blockTimes = (block: Times) => `${prettyClock(block.startTime)} to ${blockEnd(block)}`;

/** In the order of the person's day, so 1 AM comes after 6 PM when the day starts at 4 AM. */
export const byDayOrder = (a: Placed, b: Placed) => a.date.localeCompare(b.date) || minutesIntoDay(a.startTime) - minutesIntoDay(b.startTime) || blockMinutes(a) - blockMinutes(b);

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86400000;
const spanOf = (block: Placed) => { const start = dayNumber(block.date) * 1440 + minutesIntoDay(block.startTime); return [start, start + blockMinutes(block)]; };
export const overlaps = (a: Placed, b: Placed) => { const [from, to] = spanOf(a), [start, end] = spanOf(b); return from < end && to > start; };
/** Is it going on? `today` is the person's day, `clock` the time on the wall. */
export const isNow = (block: Placed, today: string, clock: string) => { const [from, to] = spanOf(block), at = dayNumber(today) * 1440 + minutesIntoDay(clock); return at >= from && at < to; };
/** Does it run past the moment the person's day ends? */
export const runsOver = (block: Times) => minutesIntoDay(block.startTime) + blockMinutes(block) > 1440;

/* ---------- Repeating ---------- */
export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6], WEEKDAYS = [1, 2, 3, 4, 5];
const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const has = (days: number[], all: number[]) => days.length === all.length && all.every((day) => days.includes(day));
export function daysLabel(days: number[]) {
  if (!days.length) return '';
  if (has(days, EVERY_DAY)) return 'Every day';
  if (has(days, WEEKDAYS)) return 'Weekdays';
  return [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((day) => NAMES[day]).join(', ');
}
const repeatOf = (days: number[]): TimetableBlock['repeat'] => (!days.length ? 'none' : has(days, EVERY_DAY) ? 'daily' : has(days, WEEKDAYS) ? 'weekdays' : 'weekly');
export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
/** The first day from here that is one of these weekdays. */
export function firstOn(day: string, days: number[]) {
  let at = day;
  for (let i = 0; i < 7 && days.length && !days.includes(weekdayOf(at)); i += 1) at = addDaysToKey(at, 1);
  return at;
}
const idOn = (root: string, day: string) => `${root}@${day}`;
const spot = (root: string, day: string) => `${root}|${day}`;

/** Weeks begin on Monday here, so that a week on and a week off is the same for everyone. */
const weekNumber = (day: string) => Math.floor((dayNumber(day) + 3) / 7);
const inTurn = (rule: BlockRule, day: string) => !rule.every || rule.every < 2 || (weekNumber(day) - weekNumber(rule.from)) % rule.every === 0;
const lastOf = (rule: BlockRule) => [rule.until, rule.ends].filter(Boolean).sort()[0];
export type Turns = Pick<BlockRule, 'ends' | 'every'>;
/** "Mon, Wed, every 2 weeks, until Dec 18". */
export const ruleLabel = (rule: BlockRule) => [daysLabel(rule.days), (rule.every ?? 1) > 1 ? `every ${rule.every} weeks` : '', rule.ends ? `until ${dayMonth(rule.ends)}` : ''].filter(Boolean).join(', ');

/** Every saved block that is still there, and every day of the repeating ones up to `to`. */
export function expandBlocks(rows: TimetableBlock[], to: string): TimetableBlock[] {
  const heads = rows.filter((row) => row.rule && row.root);
  const out = rows.filter((row) => !row.gone);
  if (!heads.length) return out;
  const taken = new Set(rows.filter((row) => row.root && row.on).map((row) => spot(row.root!, row.on!)));
  // Where two rules cover a day, which two devices can bring about, the one that starts later counts.
  heads.sort((a, b) => b.on!.localeCompare(a.on!)).forEach((head) => {
    const rule = head.rule!, root = head.root!, stop = lastOf(rule), last = stop && stop < to ? stop : to;
    for (let at = Date.parse(`${rule.from}T00:00:00Z`), end = Date.parse(`${last}T00:00:00Z`); at <= end; at += 86400000) {
      const date = new Date(at);
      if (!rule.days.includes(date.getUTCDay())) continue;
      const day = date.toISOString().slice(0, 10);
      if (taken.has(spot(root, day)) || !inTurn(rule, day)) continue;
      taken.add(spot(root, day));
      out.push({
        id: idOn(root, day), root, on: day, date: day, title: rule.title, description: rule.description, categoryId: rule.categoryId, startTime: rule.startTime, endTime: rule.endTime,
        xpReward: rule.xpReward, repeat: repeatOf(rule.days), todoIds: [], status: 'planned', notes: '', createdAt: head.createdAt, updatedAt: head.updatedAt,
      });
    }
  });
  return out;
}

/** The rule a day of a series follows, if the series still goes on then. */
export function ruleFor(rows: TimetableBlock[], block: TimetableBlock): BlockRule | undefined {
  if (!block.root || !block.on) return undefined;
  const rule = rows.filter((row) => row.rule && row.root === block.root && row.on! <= block.on!).sort((a, b) => b.on!.localeCompare(a.on!))[0]?.rule;
  return rule && block.on <= (lastOf(rule) ?? block.on) ? rule : undefined;
}

export type BlockFields = Pick<TimetableBlock, 'title' | 'description' | 'categoryId' | 'startTime' | 'endTime' | 'todoIds' | 'xpReward'>;
const RULED = ['title', 'description', 'categoryId', 'startTime', 'endTime', 'xpReward'] as const;
const ruleOf = (fields: BlockFields, days: number[], from: string, { ends, every }: Turns = {}): BlockRule => ({ from, days, ...(ends ? { ends } : {}), ...((every ?? 1) > 1 ? { every } : {}), ...(Object.fromEntries(RULED.map((name) => [name, fields[name]])) as Pick<BlockFields, (typeof RULED)[number]>) });
const plain = (row: TimetableBlock) => { const next = { ...row }; delete next.rule; return next; };
/** A saved day that is just as its rule says, like one that was skipped and taken back, so nobody changed it by hand. */
const untouched = (row: TimetableBlock, rule?: BlockRule) => row.status === 'planned' && !row.gone && row.date === row.on && !row.todoIds.length && !row.notes && RULED.every((name) => rule?.[name] === row[name]);

/** Make a plain block the first of a series. Days before `today` are never filled in. */
export const startSeries = (block: TimetableBlock, days: number[], today: string, turns?: Turns): TimetableBlock =>
  ({ ...block, root: block.id, on: block.date, repeat: repeatOf(days), rule: ruleOf(block, days, block.date < today ? today : block.date, turns) });

/**
 * Change or end a series from one of its days on. `rows` are the saved blocks, `block` the day it
 * was asked on, `next` what the days become (with `date` if it moves), or nothing to end it there.
 * Days before it, days that are done and later days changed by hand stay as they are.
 */
export function changeFrom(rows: TimetableBlock[], block: TimetableBlock, next: { fields: BlockFields; days: number[]; date?: string; turns?: Turns } | undefined, now: string): { put: TimetableBlock[]; remove: string[] } {
  const from = block.on!, root = block.root!, own = rows.filter((row) => row.root === root), put = new Map<string, TimetableBlock>(), remove = new Set<string>();
  const first = next ? (next.days.length ? firstOn(next.date ?? from, next.days) : from) : from, cut = first < from ? first : from;
  own.filter((row) => row.rule).forEach((row) => {
    const rule = row.rule!;
    if (row.on! < cut) { if (!rule.until || rule.until >= cut) put.set(row.id, { ...row, rule: { ...rule, until: addDaysToKey(cut, -1) }, updatedAt: now }); }
    else if (row.on! > from && untouched(row, rule)) remove.add(row.id);
    else put.set(row.id, { ...plain(row), updatedAt: now });
  });
  own.filter((row) => !row.rule && row.on! > from && untouched(row, ruleFor(own, row))).forEach((row) => remove.add(row.id));
  const drop = (row: TimetableBlock) => { put.delete(row.id); remove.add(row.id); };
  const add = (row: TimetableBlock) => { remove.delete(row.id); put.set(row.id, { ...row, updatedAt: now }); };
  if (!next) own.filter((row) => row.on === from || (row.on! > from && row.date >= from)).filter((row) => row.status !== 'completed').forEach(drop);
  else {
    const { fields, days, turns } = next, self = plain(own.find((row) => row.on === from) ?? block);
    if (first === from) add({ ...self, ...fields, date: next.date ?? self.date, repeat: repeatOf(days), ...(days.length ? { rule: ruleOf(fields, days, from, turns) } : {}) });
    else {
      // The series now starts on another day, and the day it was asked on is not one of its days any more.
      if (self.status !== 'completed') drop(self);
      const there = own.find((row) => row.on === first && !remove.has(row.id));
      add({ ...(there ? plain(there) : { ...fields, id: idOn(root, first), root, on: first, date: first, status: 'planned', notes: '', createdAt: block.createdAt, updatedAt: now }), repeat: repeatOf(days), rule: ruleOf(fields, days, first, turns) });
    }
  }
  return { put: [...put.values()], remove: [...remove] };
}

/** Weekdays that go with a new date: a block on Mondays that moves to a Tuesday is on Tuesdays. */
export const shiftDays = (days: number[], from: string, to: string) => (days.length === 1 && days[0] === weekdayOf(from) ? [weekdayOf(to)] : days);
