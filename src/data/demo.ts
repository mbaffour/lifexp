import type { Category, DayNote, Habit, HabitCompletion, MetricDefinition, MetricLog, Quest, Reward, TimeEntry } from '../types';
import { addDaysToKey, momentOn, todayKey } from '../utils/dates';
import { HABIT_IDEAS, QUIT_IDEAS, makeHabit } from './ideas';
import { cardOrder, ideaOf, worth } from '../utils/challenges';
import { convertWeight } from '../utils/units';
import { id } from './seed';

/** Eight weeks of made-up life, so every page has something real to show. The same each time. */
export function makeDemo(categories: Category[], metrics: MetricDefinition[]) {
  let seed = 11;
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Tags take their luck from elsewhere, so they change nothing else in the sample.
  let spare = 23;
  const maybe = (share: number) => (spare = (spare * 16807) % 2147483647) / 2147483647 < share;
  const today = todayKey(), START = 56, day = (back: number) => addDaysToKey(today, -back);
  const at = (date: string, hour: number, minute = Math.floor(chance() * 60)) => new Date(`${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`);
  const pick = (name: string) => [...HABIT_IDEAS, ...QUIT_IDEAS].find((idea) => idea.name === name)!;
  // A person who counts some things and set themselves a goal or some days for others.
  const own: Record<string, Partial<Habit>> = {
    Exercise: { tally: undefined, frequency: { type: 'timesPerWeek', timesPerWeek: 3 } }, Read: { tally: undefined, targetCount: 5, unit: 'pages' },
    'Call family': { tally: undefined, frequency: { type: 'timesPerWeek', timesPerWeek: 1 } }, 'Tidy up': { tally: undefined, frequency: { type: 'specificDays', days: [6] } },
  };
  const born = momentOn(day(START)).toISOString();
  const habits: Habit[] = ['Drink water', 'Exercise', 'Read', 'Sleep on time', 'Call family', 'Tidy up', 'Late-night scrolling'].map((name, i) => ({ ...makeHabit(pick(name), categories), ...own[name], createdAt: new Date(Date.parse(born) + i).toISOString(), quitFrom: name === 'Late-night scrolling' ? day(START) : undefined }));
  const write: Habit = { ...makeHabit({ name: 'Write', icon: 'PenLine', color: '#f97316', category: 'Writing', unit: 'minutes' }, categories), targetCount: 30, frequency: { type: 'specificDays', days: [1, 2, 3, 4, 5] }, createdAt: new Date(Date.parse(born) + 7).toISOString() };
  habits.splice(3, 0, write);
  const habit = (name: string) => habits.find((item) => item.name === name)!, metric = (name: string) => metrics.find((item) => item.name === name)!;
  // Kept in the unit this person uses, to one decimal as scales show it.
  const weigh = (pounds: number) => Math.round(convertWeight(pounds, 'lbs', metric('Weight').unit) * 10) / 10;
  const completions: HabitCompletion[] = [], logs: MetricLog[] = [], time: TimeEntry[] = [], now = new Date();
  const done = (name: string, date: string, hour: number, count = habit(name).targetCount, more: Partial<HabitCompletion> = {}) => {
    const when = at(date, hour);
    if (when > now) return;
    completions.push({ id: id('hc_'), habitId: habit(name).id, date, completedAt: when.toISOString(), count, target: habit(name).targetCount, notes: '', xpEarned: habit(name).xpReward, createdAt: when.toISOString(), ...more });
  };
  const log = (name: string, date: string, hour: number, value: number, tags = ['event'], note = '') => {
    const when = at(date, hour);
    if (when > now) return;
    logs.push({ id: id('ml_'), metricId: metric(name).id, timestamp: when.toISOString(), date, value, note, tags, createdAt: when.toISOString(), updatedAt: when.toISOString() });
  };
  for (let back = START; back >= 0; back -= 1) {
    const date = day(back), weekday = new Date(`${date}T12:00:00`).getDay(), moved = chance() > 0.52, scrolled = back === 41 || back === 19;
    if (moved) done('Exercise', date, 18);
    // A few cups, and a few more as the weeks go by.
    const cups = 2 + Math.round(chance() * 4 + (START - back) / 20);
    for (let i = 0; i < cups; i += 1) done('Drink water', date, 8 + i, 1, i ? { xpEarned: 0 } : {});
    if (chance() > 0.35) done('Read', date, 21);
    if (weekday > 0 && weekday < 6 && chance() > 0.25) done('Write', date, 9);
    if (chance() > 0.4) done('Sleep on time', date, 22);
    if (weekday === 0 && chance() > 0.2) done('Call family', date, 17);
    if (weekday === 6 && chance() > 0.3) done('Tidy up', date, 11);
    if (scrolled) done('Late-night scrolling', date, 23, 0, { skipped: true, slip: true, xpEarned: 0, target: undefined, notes: 'Could not sleep' });
    if (chance() > 0.15) log('Weight', date, 7, weigh(184 - (START - back) * 0.06 + (chance() - 0.5) * 1.8), ['daily-summary']);
    const poops = chance() < 0.12 ? 0 : chance() < 0.55 ? 1 : 2;
    for (let i = 0; i < poops; i += 1) log('Poop frequency', date, i ? 17 : 7, 1, ['event', `type:${[3, 4, 4, 4, 5, 2, 4][Math.floor(chance() * 7)]}`, ...(!i && maybe(0.6) ? ['tag:after coffee'] : [])]);
    log('Sleep hours', date, 8, Math.round((6.2 + chance() * 2) * 2) / 2, ['daily-summary']);
    const mood = Math.max(1, Math.min(10, Math.round((moved ? 7.4 : 5.7) + (chance() - 0.5) * 2.4))), out = maybe(weekday % 6 ? 0.22 : 0.45), late = weekday % 6 > 0 && maybe(0.4);
    log('Mood', date, 20, Math.min(10, mood + Number(out && !moved)), ['event', ...(out ? ['tag:with friends'] : []), ...(late ? ['tag:busy at work'] : [])]);
    for (let i = 0; i < 3 + chance() * 5; i += 1) log('Water intake', date, 8 + i * 2, 1);
    if (weekday > 0 && weekday < 6 && chance() > 0.3) {
      const start = at(date, 9 + (back % 4), 0), minutes = 45 + (back % 5) * 25, research = back % 2 === 0;
      if (new Date(start.getTime() + minutes * 60000) < now) time.push({ id: id('time_'), title: research ? 'Research block' : 'Coding sprint', categoryId: categories.find((item) => item.name === (research ? 'Research' : 'Coding'))!.id, tags: [], startTime: start.toISOString(), endTime: new Date(start.getTime() + minutes * 60000).toISOString(), durationMinutes: minutes, timerMode: 'focus', mode: 'focus', notes: '', createdAt: start.toISOString(), updatedAt: start.toISOString() } as TimeEntry);
    }
  }
  const notes: DayNote[] = [[1, 'Long walk after dinner. Felt clear-headed for the first time this week.'], [6, 'Too much coffee, slept badly.'], [19, 'Travel day.']].map(([back, text]) => ({ date: day(Number(back)), text: String(text), off: back === 19 || undefined, updatedAt: now.toISOString() }));
  const reward = (name: string, cost: number, icon: string, back = 0): Reward => ({ id: id('rw_'), name, cost, icon, taken: back ? [{ at: at(day(back), 20).toISOString(), cost }] : [], createdAt: now.toISOString(), updatedAt: now.toISOString() });
  const rewards = [reward('Film night', 60, 'Clapperboard', 9), reward('Takeaway', 100, 'UtensilsCrossed'), reward('A day out', 400, 'MapPin')];
  // One that is going on, a bingo card with three in a row, one the logs count, and one finished.
  const taken = (key: string, back: number, marks: string[], done?: number): Quest => {
    const idea = ideaOf(key)!, from = day(back), at0 = at(from, 8).toISOString();
    return { id: `ch_${key}_${from}`, type: 'challenge', key, title: idea.title, description: '', xpReward: worth(idea), coinReward: 0, status: done === undefined ? 'open' : 'completed', date: from, marks, doneAt: done === undefined ? undefined : at(day(done), 20).toISOString(), createdAt: at0, updatedAt: at0 };
  };
  const card = cardOrder(`ch_bingo-small_${day(4)}`);
  const quests = [
    taken('photo7', 5, [5, 4, 2, 1].map((back) => day(back))), taken('bingo-small', 4, [4, 5, 6, 9, 15].map((place, i) => `${card[place]}@${day(4 - Math.min(i, 3))}`)),
    taken('notes7', 6, []), taken('kind7', 16, [16, 15, 14, 12, 11, 10, 9].map((back) => day(back)), 9),
  ];
  return { habits, completions, logs, time, notes, rewards, quests };
}
