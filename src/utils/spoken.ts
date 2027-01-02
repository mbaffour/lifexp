import { QUIT_IDEAS } from '../data/ideas';

/** Sentences that are about time, a habit to begin or one to break, or the last thing logged. */
const up = (text: string) => text[0].toUpperCase() + text.slice(1);
const AMOUNT = String.raw`(?:(\d+(?:[.,]\d+)?|an?|half an?|one|two|three|four|five|six) ?(hours?|hrs?|h|minutes?|mins?|min|m)(?: (?:and )?(\d{1,2}) ?(?:minutes?|mins?|min|m))?)`;
const WORTH: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
function minutesOf(much: string, unit: string, more = '') {
  const hours = /^h/i.test(unit), half = /^half/i.test(much), value = half ? 0.5 : WORTH[much.toLowerCase()] ?? Number(much.replace(',', '.'));
  const minutes = Math.round(value * (hours ? 60 : 1)) + Number(more || 0);
  return minutes >= 1 && minutes <= 1440 ? minutes : 0;
}
const clean = (text: string) => text.replace(/^(?:on|with|doing|in|at|to|for|the|my|a|some)\s+/i, '').replace(/^(?:on|the|my|a)\s+/i, '').replace(/[.!,]+$/, '').trim();

export interface Spent { title: string; minutes: number; /** The words say it was time spent, so nothing else is meant. */ sure: boolean }
/** What people say they did for a while, and the name that time goes under without more words. */
const DID: [RegExp, string, boolean][] = [[/^worked$/i, 'Work', true], [/^studied$/i, 'Studying', true], [/^read$/i, 'Reading', false], [/^(?:wrote|drafted)$/i, 'Writing', false], [/^(?:cleaned|tidied)(?: up)?$/i, 'Cleaning', false], [/^(?:coded|programmed)$/i, 'Coding', false], [/^(?:edited|revised|watched|played|practi[cs]ed|prepped|prepared|organi[sz]ed|analy[sz]ed|scrolled)$/i, '', true]];
/** "worked on my thesis for 2 hours", "spent 30 min on instagram", "played guitar for an hour". Only what is over. */
export function spentTime(text: string): Spent | undefined {
  const typed = text.trim().replace(/\s+/g, ' ').replace(/^i(?:['’]?ve| have)? /i, '').replace(/^just /i, '');
  const made = (title: string, much: string, unit: string, more: string | undefined, sure: boolean): Spent | undefined => {
    const name = clean(title), minutes = minutesOf(much, unit, more);
    return minutes && name.length > 1 && name.length <= 60 && /^\p{L}/u.test(name) ? { title: up(name), minutes, sure } : undefined;
  };
  const first = typed.match(new RegExp(String.raw`^(?:spent|put in) (?:about |around |over )?${AMOUNT} (?:on |with |doing |in |at )?(.+)$`, 'i'));
  if (first) return made(first[4], first[1], first[2], first[3], true);
  const last = typed.match(new RegExp(String.raw`^(.+?) (?:for )?(?:about |around |over )?${AMOUNT}$`, 'i'));
  if (!last) return undefined;
  const on = last[1].match(/^(?:worked|studied) (?:on |for )?(.+)$/i);
  if (on && !/^(?:out|late|from home|for|on)$/i.test(on[1])) return made(on[1], last[2], last[3], last[4], true);
  // "Worked 8 hours", "watched netflix 2 hours", "cleaned my room 30 min".
  const did = last[1].match(/^(\p{L}+(?: up(?= |$))?)(?: (.+))?$/iu), row = did && DID.find(([word]) => word.test(did[1]));
  if (row && !(did[2] && /^(?:out|late|from home|\d)/i.test(did[2]))) {
    const title = did[2] && (row[2] || !row[1]) ? did[2].replace(/^(?:through|for|on) /i, '') : row[1];
    return title ? made(title, last[2], last[3], last[4], row[2]) : undefined;
  }
  // "Played guitar for an hour" is over, "play guitar for an hour" is a plan.
  const said = new RegExp(String.raw` for (?:about |around |over )?${AMOUNT}$`, 'i').test(typed) && /^(?!(?:need|feed|speed|bed)\b)(?:[a-z]{2,}ed|read|wrote|sat|drove|swam|taught|built|did|drew|sang|made|ran|slept|went|had)\b/i.test(last[1]);
  return said && !/^(?:slept|napped|walked|ran|waited)$/i.test(last[1]) ? made(last[1], last[2], last[3], last[4], false) : undefined;
}

/** "stop smoking", "no more late night snacks". Undefined for "stop by the bank". */
export function toBreak(text: string) {
  const said = text.trim().replace(/[.!]+$/, '').match(/^(?:i (?:want|need) to |i['’]?m going to |trying to )?(stop|quit|give up|cut out|no more) (?:the |my )?(\p{L}[\p{L}' -]{2,40})$/iu);
  if (!said || said[2].split(' ').length > 4 || /\b(?:by|at|tomorrow|today|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|job|membership|subscription)\b/i.test(said[2])) return undefined;
  const idea = QUIT_IDEAS.find((one) => one.name.toLowerCase() === said[2].toLowerCase());
  // Said of something to get done, "stop the delivery" stays a to-do.
  const sure = Boolean(idea) || !/^(?:stop|no more)$/i.test(said[1]) || /^\p{L}+ing\b/iu.test(said[2]);
  return sure ? idea?.name ?? up(said[2]) : undefined;
}

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/** "gym every monday and thursday": a habit on those days. One day alone is a to-do that repeats. */
export function onDays(text: string): { name: string; days: number[] } | undefined {
  const day = String.raw`(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:days?)?`;
  const said = text.trim().replace(/\s+/g, ' ').match(new RegExp(String.raw`^(\p{L}[\p{L}' -]{1,40}?) (?:every|on|each) ((?:${day})(?:(?:,? and |, ?| & |/| )(?:${day}))+)$`, 'iu'));
  if (!said) return undefined;
  const days = [...new Set((said[2].toLowerCase().match(/[a-z]+/g) ?? []).map((word) => DAYS.indexOf(word.slice(0, 3))).filter((at) => at >= 0))];
  return days.length > 1 ? { name: up(said[1]), days: days.sort((a, b) => a - b) } : undefined;
}

export const isUndo = (text: string) => /^(?:undo(?: (?:that|it|last|the last one))?|oops|delete (?:that|last|the last one)|take (?:that|it) back)[.!]?$/i.test(text.trim());
export const isThanks = (text: string) => /^(?:i['’]?m |i am |feeling |so )*(?:grateful|thankful) (?:for|that|to) \S/i.test(text.trim());
