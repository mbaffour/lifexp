/** Bedtime and waking up, said one at a time, and the sleep between them. */
export interface Night { bed?: string; woke?: string }
const KEY = 'lifexp-night', LONG = 16 * 3600000;
export function getNight(): Night { try { const night = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return night && typeof night === 'object' ? night : {}; } catch { return {}; } }
export function setNight(night: Night) { try { localStorage.setItem(KEY, JSON.stringify(night)); } catch { /* Private mode: sleep can still be typed in hours. */ } }

const CLOCK = String.raw`(midnight|noon|(\d{1,2})(?::([0-5]\d))? ?(?:([ap])\.?m\.?)?)`;
/** The last time the clock showed it. Without am or pm, people go to bed in the evening and wake in the morning. */
function past(at: RegExpMatchArray, from: number, bed: boolean, now: Date) {
  const [whole, h, m = '0', half] = at.slice(from, from + 4);
  let hour = /^midnight/i.test(whole) ? 0 : /^noon/i.test(whole) ? 12 : Number(h);
  if (!(hour >= 0 && hour <= 23)) return undefined;
  if (half) hour = (hour % 12) + (half.toLowerCase() === 'p' ? 12 : 0);
  else if (h && bed) hour = hour === 12 ? 0 : hour >= 6 && hour < 12 ? hour + 12 : hour;
  const day = new Date(now); day.setHours(hour, Number(m), 0, 0);
  if (day > now) day.setDate(day.getDate() - 1);
  return day;
}
const TO_BED = String.raw`(?:went to (?:bed|sleep)|fell asleep|(?:got|was) in bed|slept)`, UP = String.raw`(?:woke up|woke|got up|was up|awake)`;
const clean = (typed: string) => typed.trim().replace(/\s+/g, ' ').replace(/[.!]+$/, '').replace(/^i(?:['’]m| am)? /i, '').replace(/ (?:last night|this morning|today)$/i, '');

/** "went to bed at 11", "good night", "woke up at 6:30", or both in one line. */
export function readNight(typed: string, now: Date): Night | undefined {
  const text = clean(typed);
  const both = text.match(new RegExp(`^${TO_BED} (?:at )?${CLOCK}(?:,| and|, and)? (?:then )?${UP} (?:at )?${CLOCK}$`, 'i'));
  if (both) {
    const woke = past(both, 5, false, now), bed = woke && past(both, 1, true, woke);
    return bed && woke ? { bed: bed.toISOString(), woke: woke.toISOString() } : undefined;
  }
  if (/^(?:going to (?:bed|sleep)|good ?night|heading to bed|off to bed)(?: now)?$/i.test(text)) return { bed: now.toISOString() };
  if (/^(?:good morning|just woke up|woke up(?: just)? now|awake)$/i.test(text)) return { woke: now.toISOString() };
  const bed = text.match(new RegExp(`^(?:went to (?:bed|sleep)|fell asleep|got in bed|bedtime(?: was)?) (?:at |around )?${CLOCK}$`, 'i')), up = text.match(new RegExp(`^(?:${UP}|wake ?up(?: time)?(?: was)?) (?:at |around )?${CLOCK}$`, 'i'));
  const at = bed ? past(bed, 1, true, now) : up ? past(up, 1, false, now) : undefined;
  return at ? { [bed ? 'bed' : 'woke']: at.toISOString() } : undefined;
}
/** Hours slept, once both ends are known and make one night. */
export function sleptBetween({ bed, woke }: Night) {
  if (!bed || !woke) return undefined;
  const time = new Date(woke).getTime() - new Date(bed).getTime();
  return time >= 20 * 60000 && time <= LONG ? Math.round(time / 36000) / 100 : undefined;
}
/** What was known and what was just said. A new bedtime after waking starts the next night. */
export function joinNight(known: Night, said: Night): Night {
  const both = { ...known, ...said };
  return sleptBetween(both) === undefined ? said : both;
}
