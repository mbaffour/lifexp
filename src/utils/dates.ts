import { addDays, eachDayOfInterval, format, parseISO, subDays } from 'date-fns';

/** Minutes after midnight when a new day starts, and how clocks read. Both come from Settings (see useLifeData). */
let dayStart = 240;
let clock24 = false;
/** The day of every moment asked about, because the same thousands are asked about on every change. */
const days = new Map<string, string>();
let zone: number | undefined, rule = 0;
/** Changes whenever moments move to other days, for anything that keeps what it worked out. */
export const dayRule = () => rule;
const two = (value: number) => String(value).padStart(2, '0');
/** The local calendar date of a Date. Written out by hand: it runs for every record. */
function keyOf(date: Date) {
  const year = date.getFullYear();
  return year > 999 && year < 10000 ? `${year}-${two(date.getMonth() + 1)}-${two(date.getDate())}` : format(date, 'yyyy-MM-dd');
}
export function applyTimeSettings(settings?: { dailyResetTime?: string; timeFormat?: string }) {
  const [hours, minutes] = (settings?.dailyResetTime ?? '04:00').split(':').map(Number);
  const total = (hours || 0) * 60 + (minutes || 0);
  // Past noon it would mean tomorrow has already begun, which nobody is asking for.
  const start = total <= 720 ? total : 0;
  const away = new Date().getTimezoneOffset();
  // Another day start, or another time zone, moves moments to other days.
  if (start !== dayStart || away !== zone) { days.clear(); rule += 1; }
  dayStart = start;
  zone = away;
  clock24 = settings?.timeFormat === '24h';
}

/** The day a moment belongs to. With a 4 AM start, 1 AM still counts as the evening before. */
export function dayOf(moment: Date | string) {
  if (typeof moment !== 'string') return keyOf(new Date(moment.getTime() - dayStart * 60000));
  let key = days.get(moment);
  if (!key) {
    key = keyOf(new Date((moment.includes('T') ? Date.parse(moment) : parseISO(moment).getTime()) - dayStart * 60000));
    if (days.size > 200000) days.clear();
    days.set(moment, key);
  }
  return key;
}
/** How far into the person's day a clock time is. With a 4 AM start, 1 AM comes after 11 PM. */
export const minutesIntoDay = (time: string) => { const [hours, minutes] = time.split(':').map(Number); return (hours * 60 + minutes - dayStart + 1440) % 1440; };
export const readsClock24 = () => clock24;
export const todayKey = () => dayOf(new Date());
/** A calendar date as a key. A full timestamp is a moment, so it follows the day start. */
export const dateKey = (date: Date | string) => (typeof date === 'string' ? (date.includes('T') ? dayOf(date) : date.slice(0, 10)) : keyOf(date));
export const prettyDate = (date: Date | string) => format(typeof date === 'string' ? parseISO(date) : date, 'MMM d, yyyy');
export const prettyTime = (moment: Date | string) => format(typeof moment === 'string' ? parseISO(moment) : moment, clock24 ? 'HH:mm' : 'h:mm a');
/** "14:30" the way this person reads clocks. */
export const prettyClock = (time: string) => (/^\d{1,2}:\d{2}$/.test(time) ? prettyTime(new Date(2020, 0, 1, Number(time.split(':')[0]), Number(time.split(':')[1]))) : time);
export const longDay = (key: string) => format(parseISO(key), 'EEEE, MMM d');

export function lastNDays(days: number) {
  const end = parseISO(todayKey());
  return eachDayOfInterval({ start: subDays(end, days - 1), end }).map((day) => dateKey(day));
}

/** Nothing is kept from before this. A slip in the year would otherwise make 2,000 years of days. */
export const FIRST_DAY = '1950-01-01';
/** A day that exists, and not February 31 or a year still being typed. */
export const isRealDay = (value: string | null | undefined, from = FIRST_DAY): value is string =>
  Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= from && new Date(`${value}T12:00:00Z`).toJSON()?.startsWith(value));

/** A key as a UTC date, where every day is 24 hours, or undefined for the odd ones. */
const plain = (key: string) => (key.length === 10 && key > '1000' ? new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)))) : undefined);
/** 0 for Sunday to 6 for Saturday. */
export const weekdayOf = (key: string) => plain(key)?.getUTCDay() ?? parseISO(key).getDay();

export function addDaysToKey(key: string, amount: number) {
  const date = plain(key);
  if (date) {
    date.setUTCDate(date.getUTCDate() + amount);
    return date.toISOString().slice(0, 10);
  }
  return dateKey(addDays(parseISO(key), amount));
}

/** A moment on the given day: now if it is today, otherwise that day at the current time of day, or noon if that would fall outside it. */
export function momentOn(key: string) {
  const now = new Date();
  if (key === todayKey()) return now;
  const moment = new Date(`${key}T${format(now, 'HH:mm:ss')}`);
  return dayOf(moment) === key ? moment : new Date(`${key}T12:00:00`);
}
