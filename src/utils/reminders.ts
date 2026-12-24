import type { HabitFrequency } from '../types';
import { addDaysToKey, todayKey } from './dates';

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const text = (value: string) => value.replace(/\\/g, '\\\\').replace(/([;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
/** Lines over 75 bytes must be folded, and names here can hold any script. */
const fold = (line: string) => {
  const out: string[] = [];
  let part = '', size = 0;
  for (const char of line) {
    const bytes = new TextEncoder().encode(char).length;
    if (size + bytes > 73) { out.push(part); part = ' '; size = 1; }
    part += char; size += bytes;
  }
  return [...out, part].join('\r\n');
};

export function ruleOf(frequency: HabitFrequency) {
  if (frequency.type === 'specificDays' && frequency.days?.length) return `FREQ=WEEKLY;BYDAY=${[...frequency.days].sort().map((day) => DAYS[day]).join(',')}`;
  if (frequency.type === 'customInterval' && (frequency.intervalDays ?? 1) > 1) return `FREQ=DAILY;INTERVAL=${frequency.intervalDays}`;
  if (frequency.type === 'weekly' || (frequency.type === 'timesPerWeek' && frequency.timesPerWeek === 1)) return 'FREQ=WEEKLY';
  return 'FREQ=DAILY';
}

/**
 * A repeating calendar event with an alert. LifeXP has no server, so it cannot send notifications
 * while it is closed. The phone's own calendar can, and it needs nothing from us.
 */
export function reminderFile({ id, name, time, frequency, url, now = new Date() }: { id: string; name: string; time: string; frequency: HabitFrequency; url: string; now?: Date }) {
  let day = todayKey();
  if (frequency.type === 'specificDays' && frequency.days?.length) while (!frequency.days.includes(new Date(`${day}T12:00:00`).getDay())) day = addDaysToKey(day, 1);
  const at = `${day.replace(/-/g, '')}T${time.replace(':', '')}00`;
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LifeXP//Reminders//EN', 'BEGIN:VEVENT',
    `UID:${id}@lifexp`, `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART:${at}`, 'DURATION:PT5M', `RRULE:${ruleOf(frequency)}`,
    `SUMMARY:${text(name)}`, `DESCRIPTION:${text(`Log it in LifeXP: ${url}`)}`, 'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(name)}`, 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}
