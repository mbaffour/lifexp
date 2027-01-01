import type { Achievement } from '../types';
import type { Pattern, Subject } from '../utils/insights';
import type { ProgressInput } from '../utils/progression';
import type { Review } from '../utils/review';

/** What to make a picture of. The page that has the data says so, and `picture.ts` turns it into words and points. */
export type ShareAsk =
  | { kind: 'subject'; subject: Subject; range: number }
  | { kind: 'streak'; current: number; best: number; active: Set<string>; frozen: string[] }
  | { kind: 'level'; xp: number }
  | { kind: 'award'; award: Achievement; eyebrow?: string }
  | { kind: 'tier'; name: string; icon: string; tier: number; value: number; unit: string }
  | { kind: 'year'; input: ProgressInput; best: number }
  | { kind: 'insight'; pattern: Pattern; tone: string }
  | { kind: 'review'; review: Review; xp: boolean };

/** Fewer days than this say nothing, so no picture is offered. */
export const ENOUGH = 3;
const EVERYDAY = /\b(water|hydration|steps?|walk(s|ed|ing)?|run(s|ning)?|ran|cycl(e|ing)|bik(e|ing)|swim(ming)?|distance|pages?|read(ing)?|books?|words?|writ(e|ing|ten)|cod(e|ing)|stud(y|ied|ying)|practi[cs]e|music|guitar|piano|workouts?|exercise|training|push-?ups?|pull-?ups?|sleep|sun(light)?|chess|languages?|lessons?|garden(ing)?|photos?)\b/i;
const PERSONAL = /\b(poops?|stools?|bowels?|pee(s|ing)?|weigh(t|ed|-in)?|bmi|fat|waist|calories?|diet|fast(ing)?|moods?|stress|anxi\w*|depress\w*|panic|energy|pain|migraines?|headaches?|symptoms?|sick\w*|ill(ness)?|blood|pressure|glucose|insulin|heart|pulse|periods?|cycle|ovulat\w*|pregnan\w*|fertil\w*|sex\w*|intima\w*|condoms?|medic\w*|meds?|pills?|tablets?|vitamins?|supplements?|therap\w*|counsel\w*|doctors?|alcohol|drinks?|beers?|wine|smok\w*|cigarettes?|vap(e|es|ing)|weed|cannabis|drugs?|sober\w*|gambl\w*|porn\w*|money|spen[dt]\w*|sav(e|ed|ing|ings)|debts?|income|budgets?|pray\w*|church|mosque|temple|confess\w*|quran|bible|journal\w*|diary)\b/i;

/**
 * Is this something people often keep to themselves? A number is private unless it is plainly an everyday
 * one, because nobody can list every private thing. A habit is private when its name says so.
 */
export function isPrivate(subject: Subject) {
  if (subject.quit || subject.weight || subject.stool || PERSONAL.test(subject.name.replace(/\b(drink\w*|drank)( \w+)? water\b/gi, 'water')) || ['Pill', 'HeartPulse', 'Heart', 'Weight', 'Toilet'].includes(subject.icon)) return true;
  return subject.habit ? false : !EVERYDAY.test(subject.name);
}
/** Awards whose name gives away what was logged. */
export const isPrivateAward = (award: Achievement) => ['poop_log_1', 'weight_5', 'body_5'].includes(award.condition);

/** Is there enough to be worth a picture? */
export function canShare(subject: Subject) {
  if (subject.pressure) return false;   // a picture would show half of it
  if (subject.quit) return subject.quit.days >= 1;
  return subject.days.filter((day) => (subject.way === 'done' ? day.value : true)).length >= ENOUGH && (subject.way !== 'event' || subject.days.filter((day) => day.value).length >= ENOUGH);
}
