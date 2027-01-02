/**
 * The person's own words on an entry, such as "dairy" or "at work". They live in the same `tags` list
 * as what the app notes there itself (type:4, event, daily-summary), each with `tag:` in front, so
 * records without any, and versions of the app that do not know them, keep working.
 */
import type { MetricLog } from '../types';

const OWN = 'tag:', LONGEST = 60;
type Tagged = Pick<MetricLog, 'tags'>;

/** What was typed, tidied: no # in front, single spaces, not endless. */
export const cleanTag = (text: string) => text.replace(/\s+/g, ' ').replace(/^[#,\s]+|[,\s]+$/g, '').slice(0, LONGEST).trim();
/** "Dairy" and "dairy" are one tag. */
export const tagKey = (text: string) => cleanTag(text).toLowerCase();

/** The first of each, whatever the capitals. */
export function oneEach(names: string[]) {
  const seen = new Set<string>();
  return names.map(cleanTag).filter((name) => name && !seen.has(tagKey(name)) && seen.add(tagKey(name)));
}
export const tagsOf = (log: Tagged) => (log.tags?.some((tag) => tag.startsWith(OWN)) ? oneEach(log.tags.filter((tag) => tag.startsWith(OWN)).map((tag) => tag.slice(OWN.length))) : []);
export const hasTag = (log: Tagged, name: string) => tagsOf(log).some((own) => tagKey(own) === tagKey(name));
/** The same list with these as the person's own. Everything the app noted stays. */
export const withTags = (tags: string[] | undefined, names: string[]) => [...(tags ?? []).filter((tag) => !tag.startsWith(OWN)), ...oneEach(names).map((name) => OWN + name)];

export interface TagUse { key: string; name: string; count: number }
/** Every tag in these entries, the most used first, each spelled the way it is spelled most. */
export function tagUse(logs: Tagged[]): TagUse[] {
  const uses = new Map<string, Map<string, number>>();
  logs.forEach((log) => tagsOf(log).forEach((name) => { const own = uses.get(tagKey(name)) ?? new Map<string, number>(); own.set(name, (own.get(name) ?? 0) + 1); uses.set(tagKey(name), own); }));
  return [...uses].map(([key, names]) => ({ key, name: [...names].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0], count: [...names.values()].reduce((sum, n) => sum + n, 0) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
/** The tags to offer on a metric: the ones used on it, then the others. */
export function tagsFor(metricId: string, logs: MetricLog[], ideas: string[] = []) {
  const here = tagUse(logs.filter((log) => log.metricId === metricId)), known = new Set(here.map((tag) => tag.key));
  return oneEach([...here.map((tag) => tag.name), ...ideas, ...tagUse(logs).filter((tag) => !known.has(tag.key)).map((tag) => tag.name)]);
}
