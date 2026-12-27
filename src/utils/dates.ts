import { addDays, eachDayOfInterval, format, parseISO, subDays } from 'date-fns';

/** Minutes after midnight when a new day starts, how clocks and dates read, and the first day of a week. All come from Settings (see useLifeData). */
let dayStart = 240;
let clock24 = false;
let order: 'month' | 'day' | 'year' = 'month';
let weekStart: 'sunday' | 'monday' = 'sunday';
export const weekStarts = () => weekStart;
export function applyTimeSettings(settings?: { dailyResetTime?: string; timeFormat?: string; dateFormat?: string; weekStartsOn?: string }) {
  const [hours, minutes] = (settings?.dailyResetTime ?? '04:00').split(':').map(Number);
  const total = (hours || 0) * 60 + (minutes || 0);
  // Past noon it would mean tomorrow has already begun, which nobody is asking for.
  dayStart = total <= 720 ? total : 0;
  clock24 = settings?.timeFormat === '24h';
  order = settings?.dateFormat === 'd MMM yyyy' ? 'day' : settings?.dateFormat === 'yyyy-MM-dd' ? 'year' : 'month';
  weekStart = settings?.weekStartsOn === 'monday' ? 'monday' : 'sunday';
}

/** The day a moment belongs to. With a 4 AM start, 1 AM still counts as the evening before. */
export const dayOf = (moment: Date | string) => format(new Date((typeof moment === 'string' ? parseISO(moment) : moment).getTime() - dayStart * 60000), 'yyyy-MM-dd');
export const todayKey = () => dayOf(new Date());
/** A calendar date as a key. A full timestamp is a moment, so it follows the day start. */
export const dateKey = (date: Date | string) => (typeof date === 'string' ? (date.includes('T') ? dayOf(date) : date.slice(0, 10)) : format(date, 'yyyy-MM-dd'));

/*
 * Every date the person reads goes through these. Names are always English, like the rest of the
 * app, and the order follows Settings. `toLocaleDateString` would mix in the browser's language.
 */
const asDate = (date: Date | string) => (typeof date === 'string' ? parseISO(date) : date);
const dayOrder = () => (order === 'day' ? 'd MMM' : 'MMM d');
/** "Nov 2, 2026", "2 Nov 2026" or "2026-11-02". */
export const prettyDate = (date: Date | string) => format(asDate(date), order === 'day' ? 'd MMM yyyy' : order === 'year' ? 'yyyy-MM-dd' : 'MMM d, yyyy');
/** "Nov 2" or "2 Nov". */
export const dayMonth = (date: Date | string) => format(asDate(date), dayOrder());
/** "Mon, Nov 2" or "Mon, 2 Nov". */
export const shortDay = (date: Date | string) => format(asDate(date), `EEE, ${dayOrder()}`);
/** "Monday, Nov 2" or "Monday, 2 Nov". */
export const longDay = (date: Date | string) => format(asDate(date), `EEEE, ${dayOrder()}`);
/** "November 2026". */
export const monthYear = (date: Date | string) => format(asDate(date), 'MMMM yyyy');
/** "Nov". */
export const monthShort = (date: Date | string) => format(asDate(date), 'MMM');
/** "Monday", "Mon" or "M". */
export const weekdayName = (date: Date | string, size: 'long' | 'short' | 'letter' = 'long') => format(asDate(date), size === 'long' ? 'EEEE' : size === 'short' ? 'EEE' : 'EEEEE');
/** "Nov 2 to 8", "Nov 28 to Dec 4", "2 to 8 Nov", with the year where `year` says so or the two differ. */
export function daySpan(from: string, to: string, year = false) {
  if (from === to) return year ? prettyDate(from) : dayMonth(from);
  if (from.slice(0, 4) !== to.slice(0, 4) || (year && order === 'year')) return `${prettyDate(from)} to ${prettyDate(to)}`;
  const same = from.slice(0, 7) === to.slice(0, 7), first = same && order === 'day' ? format(asDate(from), 'd') : dayMonth(from), last = same && order !== 'day' ? format(asDate(to), 'd') : dayMonth(to);
  return `${first} to ${last}${year ? `${order === 'day' ? '' : ','} ${to.slice(0, 4)}` : ''}`;
}
export const prettyTime = (moment: Date | string) => format(typeof moment === 'string' ? parseISO(moment) : moment, clock24 ? 'HH:mm' : 'h:mm a');
/** "14:30" the way this person reads clocks. */
export const prettyClock = (time: string) => (/^\d{1,2}:\d{2}$/.test(time) ? prettyTime(new Date(2020, 0, 1, Number(time.split(':')[0]), Number(time.split(':')[1]))) : time);

export function lastNDays(days: number) {
  const end = parseISO(todayKey());
  return eachDayOfInterval({ start: subDays(end, days - 1), end }).map((day) => dateKey(day));
}

/** Nothing is kept from before this. A slip in the year would otherwise make 2,000 years of days. */
export const FIRST_DAY = '1950-01-01';
/** A day that exists, and not February 31 or a year still being typed. */
export const isRealDay = (value: string | null | undefined, from = FIRST_DAY): value is string =>
  Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= from && new Date(`${value}T12:00:00Z`).toJSON()?.startsWith(value));

export function addDaysToKey(key: string, amount: number) {
  return dateKey(addDays(parseISO(key), amount));
}

/** A moment on the given day: now if it is today, otherwise that day at the current time of day, or noon if that would fall outside it. */
export function momentOn(key: string) {
  const now = new Date();
  if (key === todayKey()) return now;
  const moment = new Date(`${key}T${format(now, 'HH:mm:ss')}`);
  return dayOf(moment) === key ? moment : new Date(`${key}T12:00:00`);
}
