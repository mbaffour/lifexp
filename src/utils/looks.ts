export const COLORS = ['#f97316', '#ef4444', '#ec4899', '#8b5cf6', '#6d5dfc', '#0ea5e9', '#14b8a6', '#22c55e', '#f59e0b', '#64748b'];
/** The first colour the others do not have yet, so two new things do not look the same. */
export const freeColor = (used: string[]) => COLORS.find((color) => !used.includes(color)) ?? COLORS[used.length % COLORS.length];
