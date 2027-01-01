import type { MetricDefinition, Category, Habit, HabitFrequency } from '../types';
import { categoryIn } from '../utils/analytics';
import { todayKey } from '../utils/dates';

export interface HabitIdea { name: string; icon: string; color: string; category: string; unit?: string; target?: number; frequency?: HabitFrequency; kind?: Habit['kind'] }

/** Small habits to start from, in the setup and the New habit form. The first few are the easiest. */
export const HABIT_IDEAS: HabitIdea[] = [
  { name: 'Drink water', icon: 'Droplets', color: '#06b6d4', category: 'Health', unit: 'cups', target: 8 },
  { name: 'Exercise', icon: 'Dumbbell', color: '#ef4444', category: 'Fitness', frequency: { type: 'timesPerWeek', timesPerWeek: 3 } },
  { name: 'Sleep on time', icon: 'Moon', color: '#64748b', category: 'Rest' },
  { name: 'Read', icon: 'BookOpen', color: '#6d5dfc', category: 'Reading', unit: 'pages', target: 5 },
  { name: 'Take medicine', icon: 'Pill', color: '#ec4899', category: 'Health' },
  { name: 'Go for a walk', icon: 'Footprints', color: '#16a34a', category: 'Fitness' },
  { name: 'Brush teeth', icon: 'Sparkles', color: '#14b8a6', category: 'Health', target: 2 },
  { name: 'Meditate', icon: 'Leaf', color: '#22c55e', category: 'Health', unit: 'minutes', target: 5 },
  { name: 'Call family', icon: 'Phone', color: '#0ea5e9', category: 'Family', frequency: { type: 'timesPerWeek', timesPerWeek: 1 } },
  { name: 'Tidy up', icon: 'Home', color: '#84cc16', category: 'Chores', frequency: { type: 'specificDays', days: [6] } },
  { name: 'Water the plants', icon: 'Leaf', color: '#16a34a', category: 'Chores', frequency: { type: 'customInterval', intervalDays: 4 } },
  { name: 'Journal', icon: 'NotebookPen', color: '#f97316', category: 'Writing' },
];
export const QUIT_IDEAS: HabitIdea[] = [
  { name: 'Smoking', icon: 'CigaretteOff', color: '#64748b', category: 'Health', kind: 'quit' },
  { name: 'Alcohol', icon: 'WineOff', color: '#9f1239', category: 'Health', kind: 'quit' },
  { name: 'Sugar', icon: 'CandyOff', color: '#db2777', category: 'Health', kind: 'quit' },
  { name: 'Late-night scrolling', icon: 'Smartphone', color: '#6366f1', category: 'Rest', kind: 'quit' },
  { name: 'Takeaways', icon: 'Pizza', color: '#ea580c', category: 'Finance', kind: 'quit' },
  { name: 'Nail biting', icon: 'Hand', color: '#0d9488', category: 'Health', kind: 'quit' },
];

/** A habit record from an idea, ready to save. */
export function makeHabit(idea: HabitIdea, categories: Category[]): Habit {
  const now = new Date().toISOString();
  return {
    id: `habit_${crypto.randomUUID()}`, name: idea.name, description: '', categoryId: categoryIn(categories, idea.category)?.id ?? '',
    frequency: idea.frequency ?? { type: 'daily' }, targetCount: idea.target ?? 1, unit: idea.unit ?? 'times', difficulty: 'easy', xpReward: 20, icon: idea.icon, color: idea.color,
    status: 'active', kind: idea.kind ?? 'build', quitFrom: idea.kind === 'quit' ? todayKey() : undefined, createdAt: now, updatedAt: now,
  };
}

type MetricIdea = [name: string, unit: string, icon: string, color: string, more?: Partial<MetricDefinition>];
/** Everyday things to count one at a time, ready to add in one tap. Anything else can be added by name. */
export const COUNT_IDEAS: [group: string, ideas: MetricIdea[]][] = [
  ['Body', [
    ['Pees', 'times', 'Toilet', '#ca8a04'], ['Poops', 'times', 'SmilePlus', '#a16207'], ['Sex', 'times', 'Heart', '#db2777'], ['Headaches', 'times', 'Brain', '#e11d48'],
    ['Farts', 'times', 'Wind', '#65a30d'], ['Sneezes', 'times', 'Wind', '#0891b2'], ['Hot flushes', 'times', 'Thermometer', '#dc2626'], ['Night wakings', 'times', 'Moon', '#475569'], ['Naps', 'naps', 'BedDouble', '#6366f1'],
  ]],
  ['Food and drink', [
    ['Coffees', 'cups', 'Coffee', '#92400e'], ['Teas', 'cups', 'Coffee', '#4d7c0f'], ['Sodas', 'drinks', 'CupSoda', '#b91c1c'], ['Alcohol', 'drinks', 'Wine', '#9f1239'], ['Meals', 'meals', 'UtensilsCrossed', '#65a30d'],
    ['Snacks', 'times', 'Cookie', '#ea580c'], ['Sweets', 'times', 'Candy', '#db2777'], ['Takeaways', 'times', 'Pizza', '#ea580c'], ['Fruit and veg', 'portions', 'Apple', '#16a34a'],
  ]],
  ['Care', [
    ['Showers', 'showers', 'ShowerHead', '#0ea5e9'], ['Teeth brushed', 'times', 'Sparkles', '#14b8a6'], ['Pills', 'pills', 'Pill', '#ec4899'], ['Stretches', 'times', 'Activity', '#0d9488'], ['Walks', 'walks', 'Footprints', '#16a34a'],
  ]],
  ['Home', [['Laundry', 'loads', 'WashingMachine', '#2563eb'], ['Dishes', 'times', 'UtensilsCrossed', '#0284c7'], ['Dog walks', 'walks', 'Dog', '#a16207'], ['Nappies', 'times', 'Baby', '#0ea5e9'], ['Feeds', 'feeds', 'Milk', '#6366f1']]],
  ['People and mind', [
    ['Hugs', 'hugs', 'UsersRound', '#0d9488'], ['Kisses', 'kisses', 'Heart', '#e11d48'], ['Calls', 'calls', 'Phone', '#0ea5e9'], ['Laughs', 'times', 'Laugh', '#ca8a04'], ['Arguments', 'times', 'MessagesSquare', '#b91c1c'],
    ['Worries', 'times', 'Zap', '#7c3aed'], ['Cries', 'times', 'Droplets', '#3b82f6'], ['Prayers', 'times', 'Sparkles', '#7c3aed'],
  ]],
  ['Cutting down', [['Cigarettes', 'cigarettes', 'Cigarette', '#64748b'], ['Vapes', 'times', 'Wind', '#64748b'], ['Impulse buys', 'times', 'ShoppingBag', '#9333ea'], ['Swear words', 'times', 'MessagesSquare', '#475569'], ['Phone checks', 'times', 'Smartphone', '#6366f1']]],
];
/** Things kept in words or as a number. */
export const METRIC_IDEAS: MetricIdea[] = [
  ['Food', '', 'UtensilsCrossed', '#65a30d', { type: 'text' }],
  ['Blood pressure', '', 'HeartPulse', '#dc2626', { type: 'text' }],
  ['Bloating', '/10', 'CircleDot', '#c2410c', { type: 'scale' }],
  ['Stomach pain', '/10', 'Zap', '#be123c', { type: 'scale' }],
  ['Steps', 'steps', 'Footprints', '#16a34a', { logMode: 'dailySummary' }],
];
/** The idea with this name, of either sort. */
export const ideaFor = (name: string): MetricIdea | undefined => [...METRIC_IDEAS, ...COUNT_IDEAS.flatMap(([, ideas]) => ideas)].find(([idea]) => idea.toLowerCase() === name.trim().toLowerCase());
/** Icons to choose from for a metric. */
export const METRIC_ICONS = ['Activity', 'UtensilsCrossed', 'Pizza', 'Salad', 'Coffee', 'Droplets', 'Wine', 'Pill', 'Thermometer', 'HeartPulse', 'Zap', 'Brain', 'Smile', 'BatteryCharging', 'Moon', 'BedDouble', 'Scale', 'Toilet', 'CircleDot', 'Footprints', 'Dumbbell', 'Bike', 'Sun', 'BookOpen', 'Music', 'Gamepad2', 'WalletCards', 'Heart'];
