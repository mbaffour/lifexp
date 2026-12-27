import type { Category, Habit, HabitFrequency } from '../types';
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
