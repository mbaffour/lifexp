import { differenceInCalendarDays, parseISO } from 'date-fns';

/** Shared Recharts styling so every chart follows the theme. */
export const axisTick = { fontSize: 12, fill: 'var(--text-3)' };

const NOON = 'T12:00:00Z';
/** A day as a number, one higher for each day, so a chart can place it where it belongs in time. */
export const dayNumber = (key: string) => Math.round(Date.parse(`${key}${NOON}`) / 86400000 - 0.5);
export const dayFrom = (value: number) => new Date((value + 0.5) * 86400000).toISOString().slice(0, 10);

/** Days without a reading that are too many to draw a plain line across: over a week, and well over what is usual here. */
export function longGap(dates: string[]) {
  const gaps = dates.slice(1).map((date, i) => differenceInCalendarDays(parseISO(date), parseISO(dates[i]))).sort((a, b) => a - b);
  return Math.max(8, (gaps[Math.floor(gaps.length / 2)] ?? 1) * 4);
}

/** Up to four days along the bottom, evenly spread, first and last included. */
export function dayTicks(from: number, to: number, most = 4) {
  const steps = Math.min(most - 1, Math.max(1, to - from));
  return [...new Set(Array.from({ length: steps + 1 }, (_, i) => Math.round(from + ((to - from) * i) / steps)))];
}

/**
 * The y-axis for a measure: around its readings. A goal near them is part of it. One far away would
 * press the readings flat, so it stays out and is named at the edge it lies beyond.
 */
export function fitAxis(values: number[], goal?: number) {
  const low = Math.min(...values), high = Math.max(...values), room = Math.max((high - low) * 0.6, Math.abs(high) * 0.02, 1);
  const beyond = goal === undefined ? undefined : goal < low - room ? 'below' as const : goal > high + room ? 'above' as const : undefined;
  const all = goal === undefined || beyond ? [low, high] : [low, high, goal];
  // Round steps, so the labels read 180, 181, 182 and not 180.7.
  const bottom = Math.min(...all), top = Math.max(...all), span = Math.max(top - bottom, 1), ten = 10 ** Math.floor(Math.log10(span / 4));
  const step = [1, 2, 5, 10].map((n) => n * ten).find((size) => span / size <= 4)!;
  const from = Math.floor(bottom / step + 1e-9), to = Math.max(from + 1, Math.ceil(top / step - 1e-9));
  const ticks = Array.from({ length: to - from + 1 }, (_, i) => Math.round((from + i) * step * 1000) / 1000);
  return { ticks, domain: [ticks[0], ticks[ticks.length - 1]] as [number, number], beyond };
}

/** Every step from the first point to the last, so a column stands where its day is. Steps nobody logged have no value. */
export function withBlanks<T extends { date: string }>(points: T[], limit = 400): (T | { date: string })[] {
  if (points.length < 2) return points;
  const days = points.map((point) => dayNumber(point.date)), step = days.every((day) => (day - days[0]) % 7 === 0) ? 7 : 1;
  if (days.some((day, i) => i > 0 && day <= days[i - 1]) || (days[days.length - 1] - days[0]) / step > limit) return points;
  const known = new Map(points.map((point, i) => [days[i], point]));
  return Array.from({ length: (days[days.length - 1] - days[0]) / step + 1 }, (_, i) => known.get(days[0] + i * step) ?? { date: dayFrom(days[0] + i * step) });
}
