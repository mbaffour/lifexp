import { addDays, eachDayOfInterval, format, parseISO, subDays } from 'date-fns';

/** Minutes after midnight when a new day starts, and how clocks read. Both come from Settings (see useLifeData). */
let dayStart = 240;
let clock24 = false;
export function applyTimeSettings(settings?: { dailyResetTime?: string; timeFormat?: string }) {
  const [hours, minutes] = (settings?.dailyResetTime ?? '04:00').split(':').map(Number);
  const total = (hours || 0) * 60 + (minutes || 0);
  // Past noon it would mean tomorrow has already begun, which nobody is asking for.
  dayStart = total <= 720 ? total : 0;
  clock24 = settings?.timeFormat === '24h';
}

/** The day a moment belongs to. With a 4 AM start, 1 AM still counts as the evening before. */
export const dayOf = (moment: Date | string) => format(new Date((typeof moment === 'string' ? parseISO(moment) : moment).getTime() - dayStart * 60000), 'yyyy-MM-dd');
/** How far into the person's day a clock time is. With a 4 AM start, 1 AM comes after 11 PM. */
export const minutesIntoDay = (time: string) => { const [hours, minutes] = time.split(':').map(Number); return (hours * 60 + minutes - dayStart + 1440) % 1440; };
export const readsClock24 = () => clock24;
export const todayKey = () => dayOf(new Date());
/** A calendar date as a key. A full timestamp is a moment, so it follows the day start. */
export const dateKey = (date: Date | string) => (typeof date === 'string' ? (date.includes('T') ? dayOf(date) : date.slice(0, 10)) : format(date, 'yyyy-MM-dd'));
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
