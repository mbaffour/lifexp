export const ranks = [
  'Newcomer',
  'Initiate',
  'Builder',
  'Tracker',
  'Strategist',
  'Optimizer',
  'Champion',
  'Master',
  'Legend',
  'Life Architect',
];

/** One colour per rank for the crest. These are art, not interface colours. */
export const rankColors = [
  '#9a8f86', // Newcomer: stone
  '#b0763f', // Initiate: bronze
  '#8e9aa8', // Builder: silver
  '#d4a017', // Tracker: gold
  '#3fa58a', // Strategist: jade
  '#3b82c4', // Optimizer: sapphire
  '#7b61d1', // Champion: amethyst
  '#c2415b', // Master: ruby
  '#2f2f3a', // Legend: obsidian
  '#e0a92e', // Life Architect: sun gold
];

export const LEVELS_PER_RANK = 4;

export function xpForLevel(level: number) {
  if (level <= 1) return 0;
  return Math.round(75 * Math.pow(level, 1.55) + (level - 1) * 35);
}

export function rankIndexForLevel(level: number) {
  return Math.min(ranks.length - 1, Math.floor((level - 1) / LEVELS_PER_RANK));
}

export function getLevelInfo(totalXP: number) {
  let level = 1;
  while (xpForLevel(level + 1) <= totalXP) level += 1;
  const currentFloor = xpForLevel(level);
  const nextLevelXP = xpForLevel(level + 1);
  const progress = ((totalXP - currentFloor) / (nextLevelXP - currentFloor)) * 100;
  const rankIndex = rankIndexForLevel(level);
  const currentRank = ranks[rankIndex];
  return {
    level,
    currentLevel: level,
    currentRank,
    rankIndex,
    rankColor: rankColors[rankIndex],
    nextRank: ranks[rankIndex + 1],
    nextRankLevel: rankIndex + 1 < ranks.length ? (rankIndex + 1) * LEVELS_PER_RANK + 1 : undefined,
    currentFloor,
    nextLevelXP,
    xpIntoLevel: totalXP - currentFloor,
    xpForThisLevel: nextLevelXP - currentFloor,
    progress: Math.max(0, Math.min(100, progress)),
  };
}

export function difficultyMultiplier(difficulty: string) {
  return { easy: 1, medium: 1.25, hard: 1.55, heroic: 2 }[difficulty] ?? 1;
}

export function friendlyInsight(value: number, noun: string) {
  if (value <= 0) return `No ${noun} yet. Tiny action, quick log, done.`;
  if (value < 3) return `You have ${value} ${noun}. A small streak is forming.`;
  return `${value} ${noun} logged. The pattern is starting to show.`;
}
