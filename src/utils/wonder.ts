import { answerDay, type Answer, type Library } from './answers';
import { addDaysToKey, dayWords } from './dates';
import { amount, type Subject } from './insights';
import type { MetricLog } from '../types';
import type { HabitContext } from './habits';

/** Questions about a day, a week or the list, and "show coffee". Undefined when it is something else. */
export function wonder(typed: string, library: Library, ctx: HabitContext, fit: (typed: string, name: string) => number): Answer | undefined {
  const { today } = ctx, text = typed.trim().replace(/\s+/g, ' ').replace(/[?.!]+$/, '').toLowerCase().replace(/’/g, "'"), to = (span: string, at = '') => `/app/reports?span=${span}${at ? `&at=${at}` : ''}`;
  if (/^(?:help|what can i (?:type|say|do|write|ask)(?: here)?|how does this work|examples)$/.test(text)) return { title: 'Write it the way you would say it', hint: '“2 coffees”, “slept 7 hours”, “worked on thesis for 2 hours”, “buy milk tomorrow”. Ask “when did I last do laundry”. Fix with “change coffee to 4” or “undo”.', icon: 'CircleDot', to: '/guide' };
  const due = text.match(/^(?:what(?:'s| is| do i have| should i do| have i got)|whats|my|show(?: me)?(?: my)?)(?: (?:due|on|planned|plan|plans|to-?dos?|tasks?|my list|the plan|to do))*(?: (?:for|on))?(?: (today|tomorrow))?$/);
  if (due && (due[1] || /\b(?:due|plan|plans|planned|to-?dos?|tasks?|list)$/.test(text)) && !/^(?:what is|what's|whats|my|show(?: me)?(?: my)?) (?:today|tomorrow)$/.test(text)) {
    const day = due[1] === 'tomorrow' ? addDaysToKey(today, 1) : today, list = library.todos.filter((todo) => !todo.completedAt && todo.dueDate && (day === today ? todo.dueDate <= today : todo.dueDate === day)), when = due[1] === 'tomorrow' ? 'tomorrow' : 'today';
    return { title: list.length ? `${list.length} to do ${when}` : `Nothing to do ${when}`, hint: list.length ? `${list.slice(0, 5).map((todo) => todo.title).join(', ')}${list.length > 5 ? ` and ${list.length - 5} more` : ''}` : 'Your list is clear', to: '/app/planner', icon: 'ListChecks' };
  }
  if (/^(?:how (?:am i|have i been) doing(?: this week)?|how (?:was|is) my week|(?:show )?(?:my |this )?week(?:'s)?(?:ly)?(?: (?:summary|review|report|recap))?|compare (?:this week (?:to|with|and|vs) last week|weeks)|this week vs last week)$/.test(text)) return { title: 'Your week', hint: 'What you did, and how it compares with the week before', to: to('week'), icon: 'ClipboardList' };
  const span = text.match(/^(?:show |how was )?(?:my |the )?(last )?(week|month|quarter|year)(?:ly)?(?: (?:summary|review|report|recap))?$/);
  if (span) return { title: `Your ${span[1] ?? ''}${span[2]}`, hint: 'Open the summary', to: to(span[2], span[1] ? addDaysToKey(today, -{ week: 7, month: Number(today.slice(8)), quarter: 92, year: 365 }[span[2] as 'week']) : ''), icon: 'ClipboardList' };
  const month = text.match(/^(?:show |my )?(january|february|march|april|may|june|july|august|september|october|november|december) (?:summary|review|report|recap)$/)?.[1];
  if (month) {
    const at = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'].indexOf(month) + 1, year = Number(today.slice(0, 4)) - (at > Number(today.slice(5, 7)) ? 1 : 0), first = `${year}-${String(at).padStart(2, '0')}-01`;
    return { title: `Your ${month[0].toUpperCase()}${month.slice(1)}`, hint: 'Open the summary', to: to('month', first), icon: 'ClipboardList' };
  }
  if (/^(?:(?:does|do) .+ (?:affect|change|help|hurt)s? .+|do i .+ (?:better|worse|more|less|longer) (?:with|without|when|after|on|if) .+|(?:is|are) .+ (?:linked|related) .+)$/.test(text)) return { title: 'See what goes together', hint: 'Analytics compares your days once there are enough of them', to: '/app/analytics', icon: 'Activity' };
  const day = answerDay(text, library, ctx); if (day) return day;
  const show = text.match(/^(?:show(?: me)?|see|open|graph|chart|plot|trend|history)(?: (?:of|for))?(?: (?:my|the))? (.+)$/)?.[1] ?? text.match(/^(?:my )?(.+?) (?:stats|statistics|chart|graph|trend|history|log|logs|entries)$/)?.[1];
  const subject = show ? best(show.replace(/ (?:stats|chart|graph|trend|history)$/, ''), library.subjects, fit) : undefined;
  return subject ? { title: subject.name, hint: 'See how it changed over time', to: subject.path, icon: subject.icon, color: subject.color } : undefined;
}
const best = (said: string, subjects: Subject[], fit: (typed: string, name: string) => number) => subjects.map((item) => ({ item, score: fit(said, item.name) })).filter((row) => row.score > 0).sort((a, b) => b.score - a.score)[0]?.item;

export interface Mend { log: MetricLog; value?: number; title: string; hint: string; icon: string; color?: string }
/** "Change coffee to 4", "no that was 4", "delete last coffee": about the entry made last, of that name if one is given. */
export function mend(typed: string, { subjects }: Library, { today }: HabitContext, fit: (typed: string, name: string) => number): Mend | undefined {
  const text = typed.trim().replace(/\s+/g, ' ').replace(/[.!]+$/, ''), n = String.raw`(\d+(?:[.,]\d+)?)(?: ?[a-z]+)?`;
  const change = text.match(new RegExp(`^(?:change|make|correct|fix|set|update) (?:my |the )?(?:last )?(.+?) (?:to|into) ${n}$`, 'i')) ?? text.match(new RegExp(`^(?:(?:no|sorry|oops|actually|i meant)[, ]+)+(?:(?:that|it) (?:was|is|should be) )?()${n}$`, 'i')), gone = change ? undefined : (text.match(/^(?:delete|erase) (?:my |the |that )?(?:last )?(.+?)(?: (?:entry|log))?$/i) ?? text.match(/^remove (?:my |the |that )?last (.+?)(?: (?:entry|log))?$/i));
  if (!change && !gone) return undefined;
  const name = (change ?? gone)![1].trim(), own = subjects.filter((subject) => subject.path.startsWith('/app/metrics/') && !subject.pressure), from = name && !/^(?:it|that|last|one|entry)$/i.test(name) ? [best(name, own, fit)].filter((one) => one !== undefined) : own;
  const rows = from.flatMap((subject) => subject.logs.filter((log) => log.date <= today && (!change || typeof log.value === 'number')).map((log) => ({ subject, log }))).sort((a, b) => a.log.createdAt.localeCompare(b.log.createdAt)), row = rows[rows.length - 1];
  // An entry from long ago is changed where it can be seen.
  if (!row || row.log.date < addDaysToKey(today, -6)) return undefined;
  const { subject, log } = row, when = dayWords(log.date, today), was = typeof log.value === 'number' ? amount(log.value, subject.unit) : String(log.value), base = { log, icon: subject.icon, color: subject.color };
  return change ? { ...base, value: Number(change[2].replace(',', '.')), title: `${subject.name}: ${amount(Number(change[2].replace(',', '.')), subject.unit)}`, hint: `Instead of ${was}, ${when}` } : { ...base, title: `Delete ${subject.name}, ${was}`, hint: `The last one, ${when}` };
}
