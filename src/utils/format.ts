const SINGULAR: Record<string, string> = {
  times: 'time', pages: 'page', entries: 'entry', minutes: 'minute', hours: 'hour', dollars: 'dollar', miles: 'mile',
  cups: 'cup', glasses: 'glass', bottles: 'bottle', sessions: 'session', words: 'word', days: 'day', steps: 'step', lbs: 'lb', poops: 'poop', slips: 'slip', weeks: 'week', drinks: 'drink', showers: 'shower', loads: 'load', naps: 'nap',
  meals: 'meal', calls: 'call', feeds: 'feed', trips: 'trip', visits: 'visit', walks: 'walk', runs: 'run', meetings: 'meeting', emails: 'email', papers: 'paper', classes: 'class', exams: 'exam', applications: 'application', interviews: 'interview', dates: 'date',
  hugs: 'hug', kisses: 'kiss', drives: 'drive', rides: 'ride', flights: 'flight', movies: 'movie', episodes: 'episode', games: 'game', books: 'book', cigarettes: 'cigarette', pills: 'pill', portions: 'portion', 'push-ups': 'push-up', 'sit-ups': 'sit-up', 'pull-ups': 'pull-up', squats: 'squat',
};

/** The unit to print after a number: "1 page", "2 pages". Units people made up are left as typed. */
export function unitFor(value: number, unit = '') {
  return value === 1 ? SINGULAR[unit.toLowerCase()] ?? unit : unit;
}

/** A habit's daily target in words: "Once", "8 cups", "1 page". */
export function targetLabel(count: number, unit: string) {
  if (count === 1 && unit === 'times') return 'Once';
  return `${num(count, 2)} ${unitFor(count, unit)}`;
}

/** Every number the person reads: "1,250" and "92.4", never the browser's own style beside English words. */
export const num = (value: number, digits = 1) => value.toLocaleString('en-US', { maximumFractionDigits: digits });
/** What was typed as a number, with a comma or a point. "92,4" is 92.4 and "1,250" is 1250. NaN if it is not one. */
export function readNumber(text: string) {
  const plain = text.trim().replace(/[\s\u00a0']/g, '');
  if (!plain) return NaN;
  // Commas that group thousands: "1,250", "10,000.5". A single comma with one, two or four digits after it is a decimal.
  if (/^-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(plain)) return Number(plain.replace(/,/g, ''));
  return Number(plain.replace(',', '.'));
}

/** "1 plan", "3 plans". */
export function plural(count: number, noun: string) {
  return `${num(count)} ${noun}${count === 1 ? '' : 's'}`;
}
