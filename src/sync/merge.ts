/**
 * What happens when a record changed on two devices before they met. Pure functions, checked by
 * tools/test-carry.mjs. Each field is judged by itself against the copy both started from, so a
 * new title here and a tick there both survive.
 */
import { same, type Row } from './track';

/** Lists where adding on one side and removing on the other should both count. */
const LISTS = ['taken', 'checklist', 'completedChecklist', 'tags', 'todoIds', 'dashboardWidgets', 'items', 'completedItems', 'marks'];

/** Items both kept, less what either took out, plus what either added. */
function mergeList(base: unknown[], mine: unknown[], theirs: unknown[]) {
  const has = (list: unknown[], item: unknown) => list.some((other) => same(other, item));
  return [...theirs.filter((item) => has(mine, item) || !has(base, item)), ...mine.filter((item) => !has(theirs, item) && !has(base, item))];
}

/** Two people's worth of words about the same day: keep all of them. */
function mergeText(base: string, mine: string, theirs: string) {
  if (theirs.includes(mine)) return theirs;
  if (mine.includes(theirs)) return mine;
  if (base && mine.startsWith(base) && theirs.startsWith(base)) return `${theirs.trimEnd()}\n${mine.slice(base.length).trim()}`;
  return `${theirs.trimEnd()}\n${mine.trimStart()}`;
}

export function mergeRow(table: string, base: Row | null, mine: Row | null, theirs: Row | null, mineIsNewer: boolean): Row | null {
  // Changed here and deleted there, or the other way round: the later of the two was meant.
  if (!mine || !theirs) return mineIsNewer ? mine : theirs;
  const from = base ?? {}, out: Row = {};
  for (const name of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const [was, here, there] = [from[name], mine[name], theirs[name]];
    if (same(here, there) || same(was, here)) out[name] = there;
    else if (same(was, there)) out[name] = here;
    else if (table === 'dayNotes' && name === 'text') out[name] = mergeText(String(was ?? ''), String(here ?? ''), String(there ?? ''));
    else if (table === 'reports' && name === 'payload') {
      const text = (value: unknown) => String((value as Row | undefined)?.text ?? '');
      out[name] = { ...(there as Row), text: mergeText(text(was), text(here), text(there)) };
    } else if (LISTS.includes(name) && Array.isArray(here) && Array.isArray(there)) out[name] = mergeList(Array.isArray(was) ? was : [], here, there);
    else if (name === 'unlockedAt' && here && there) out[name] = String(here) < String(there) ? here : there;
    else out[name] = mineIsNewer ? here : there;
    if (out[name] === undefined) delete out[name];
  }
  // Done and when it was done belong together, and done on either device is done.
  if (['todoItems', 'timetableBlocks'].includes(table) && !same(from.status, mine.status) && !same(from.status, theirs.status) && !same(mine.status, theirs.status)) {
    const done = [mine, theirs].find((row) => row.status === 'completed') ?? (mineIsNewer ? mine : theirs);
    out.status = done.status;
    if (done.completedAt === undefined) delete out.completedAt; else out.completedAt = done.completedAt;
  }
  // A challenge finished on either device is finished.
  if (table === 'quests' && !same(mine.status, theirs.status)) {
    const done = [mine, theirs].find((row) => row.status === 'completed');
    if (done) { out.status = done.status; out.title = done.title; if (done.doneAt !== undefined) out.doneAt = done.doneAt; }
  }
  if (table === 'rewards' && Array.isArray(out.taken)) out.taken = [...(out.taken as { at: string }[])].sort((a, b) => a.at.localeCompare(b.at));
  if (typeof mine.updatedAt === 'string' && typeof theirs.updatedAt === 'string') out.updatedAt = mine.updatedAt > theirs.updatedAt ? mine.updatedAt : theirs.updatedAt;
  return out;
}
