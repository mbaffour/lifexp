const SINGULAR: Record<string, string> = {
  times: 'time', pages: 'page', entries: 'entry', minutes: 'minute', hours: 'hour', dollars: 'dollar',
  cups: 'cup', glasses: 'glass', bottles: 'bottle', sessions: 'session', words: 'word', days: 'day', steps: 'step', lbs: 'lb', poops: 'poop', slips: 'slip', weeks: 'week', drinks: 'drink', showers: 'shower', loads: 'load', naps: 'nap',
};

/** The unit to print after a number: "1 page", "2 pages". Units people made up are left as typed. */
export function unitFor(value: number, unit = '') {
  return value === 1 ? SINGULAR[unit.toLowerCase()] ?? unit : unit;
}

/** A habit's daily target in words: "Once", "8 cups", "1 page". */
export function targetLabel(count: number, unit: string) {
  if (count === 1 && unit === 'times') return 'Once';
  return `${count} ${unitFor(count, unit)}`;
}

/** "1 plan", "3 plans". */
export function plural(count: number, noun: string) {
  return `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`;
}
