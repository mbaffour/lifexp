/**
 * Keeping devices the same with a file, and nothing in between. The file is an ordinary backup with a
 * few words about where it came from. Each device keeps copies of the last files it sent and took in.
 * A copy the other side also knows shows what each has changed since, so an entry deleted there is
 * deleted here, and not taken for one it has never seen. Checked by tools/test-carry.mjs.
 */
import type { Table } from 'dexie';
import { db, exportAllData, forgetLocalState, importBackup, makeSyncSettings, validateBackupPayload } from '../db/lifexpDb';
import { quiet } from '../utils/undo';
import { makeStats } from '../data/seed';
import type { BackupPayload, Settings } from '../types';
import { dateKey } from '../utils/dates';
import { mergeRow } from './merge';
import { addUp, baseNow, settle } from './tidy';
import { SHARED, applySettings, keyOf, markArrival, same, shared, type Carried, type CarryMe, type CarrySnap, type Row, type Rows, type SharedTable } from './track';

/** Raised when the file changes in a way an older version would get wrong. */
const KIND = 1, SNAPS = 6, KNOWS = 60, GONE = 4000;
interface Label { v: number; family: string; device: string; name: string; id: string; knows: string[]; gone?: Record<string, string> }
type CarryFile = BackupPayload & { carry?: Label };
export class CarryError extends Error {
  problem: 'own' | 'newer' | 'broken' | 'sample';
  constructor(problem: CarryError['problem']) { super(problem); this.problem = problem; }
}

/** A name nobody else has: device, file or family. */
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => (byte & 31).toString(32)).join('').toUpperCase();
const deviceName = () => {
  const agent = navigator.userAgent, browser = /Edg\//.test(agent) ? 'Edge' : /Firefox|FxiOS/.test(agent) ? 'Firefox' : /Chrome|CriOS/.test(agent) ? 'Chrome' : /Safari/.test(agent) ? 'Safari' : 'Browser';
  const kind = /iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) ? 'iPad' : /Android/.test(agent) ? 'Android' : /Mac/.test(agent) ? 'Mac' : /Windows/.test(agent) ? 'Windows' : /CrOS/.test(agent) ? 'Chromebook' : /Linux/.test(agent) ? 'Linux' : 'Device';
  return `${kind}, ${browser}`;
};

const LOGGED = ['habitCompletions', 'metricLogs', 'timeEntries', 'todoItems', 'timetableBlocks', 'dayNotes', 'reports', 'rewards'] as const;
/** Has this person logged anything here worth keeping? The sample does not count. */
async function hasOwnData() {
  const settings = await db.settings.get('settings');
  if (!settings?.setupComplete || settings.demo) return false;
  if (await db.quests.where('type').anyOf('challenge', 'dare').count()) return true;
  return (await Promise.all(LOGGED.map((name) => db.table(name).count()))).some(Boolean);
}

const KG = 0.45359237, isWeight = (unit?: string) => /^(lbs?|kgs?)$/i.test(unit ?? ''), isKg = (unit: string) => /^k/i.test(unit);
const convert = (value: unknown, from: string, to: string) => (Number.isFinite(Number(value)) && value !== '' && isKg(from) !== isKg(to) ? Math.round((isKg(to) ? Number(value) * KG : Number(value) / KG) * 100) / 100 : value);
/** A weight as it arrived, in the unit this device keeps that metric in. */
const inUnit = (row: Row, from: string | undefined, to: string | undefined): Row => (from && to && isWeight(from) && isWeight(to) && isKg(from) !== isKg(to) ? { ...row, value: convert(row.value, from, to) } : row);

const tables = () => [...new Set([...SHARED.map((name) => db.table(name)), db.userStats, db.routineLogs, db.carried])] as Table[];
const me = async () => (await db.carried.get('me')) as CarryMe | undefined;
const snaps = async () => ((await db.carried.toArray()) as Carried[]).filter((row): row is CarrySnap => row.id !== 'me').sort((a, b) => b.at - a.at);
const keyName = (table: string) => db.table(table).schema.primKey.keyPath as string;
const rowsOf = (data: BackupPayload): Rows => Object.fromEntries(SHARED.map((table) => [table, ((data[table as keyof BackupPayload] as unknown as Row[] | undefined) ?? []).map((row) => shared(table, row)!)]));

/** What the copies kept here have and this device no longer has was deleted. A device that never saw those copies is told so. */
async function missing(known: Record<string, string> = {}) {
  const out = { ...known }, at = new Date().toISOString(), old = await snaps();
  for (const table of SHARED) {
    const key = keyName(table), here = new Set(await db.table(table).toCollection().primaryKeys() as string[]);
    old.forEach(({ rows }) => (rows[table] ?? []).forEach((row) => { if (!here.has(String(row[key]))) out[keyOf(table, String(row[key]))] ??= at; }));
    here.forEach((id) => { delete out[keyOf(table, id)]; });
  }
  return Object.fromEntries(Object.entries(out).sort(([, a], [, b]) => b.localeCompare(a)).slice(0, GONE));
}

/** Remember a file that went out or came in, and what its sender knew. */
async function remember(own: CarryMe, id: string, rows: Rows, knows: string[] = []) {
  const old = await snaps();
  await db.carried.put({ id: `file:${id}`, file: id, at: Math.max(Date.now(), (old[0]?.at ?? 0) + 1), rows });
  await db.carried.bulkDelete(old.slice(SNAPS - 1).map((row) => row.id));
  await db.carried.put({ ...own, gone: await missing(own.gone), knows: [...new Set([id, ...own.knows, ...knows])].slice(0, KNOWS) });
}

/** What the totals hold beyond the records, written down once, so adding up again loses nothing. */
async function ground(family: string) {
  const settings = await db.settings.get('settings');
  if (settings && !settings.syncBase) await db.settings.update('settings', { syncBase: { ...(await baseNow()), family } });
}

/** Everything here as one file. `sent` is to be called once it is on its way. */
export async function pack() {
  if ((await db.settings.get('settings'))?.demo) throw new CarryError('sample');
  const { data, own } = await db.transaction('rw', tables(), async () => {
    let own = await me();
    if (!own) { own = { id: 'me', device: newId(), family: newId(), name: deviceName(), knows: [] }; await db.carried.put(own); }
    await ground(own.family);
    own = { ...own, gone: await missing(own.gone) };
    await db.carried.put(own);
    return { own, data: await exportAllData() };
  });
  const id = newId(), carry: Label = { v: KIND, family: own.family, device: own.device, name: own.name, id, knows: [id, ...own.knows], gone: own.gone };
  const text = JSON.stringify({ ...data, carry });
  // A plain text file: browsers refuse to hand a .json over to other apps.
  const file = new File([text], `lifexp-${dateKey(data.exportedAt)}.txt`, { type: 'text/plain' });
  return { file, sent: () => db.transaction('rw', tables(), async () => { const now = await me(); if (now) await remember({ ...now, sentAt: new Date().toISOString() }, id, rowsOf(data)); }) };
}

const time = (row: Row) => String(row.updatedAt ?? row.createdAt ?? '');
/** The same answer on both devices, whichever of them asks. */
const newer = (mine: Row, theirs: Row) => (time(mine) === time(theirs) ? JSON.stringify(mine) > JSON.stringify(theirs) : time(mine) > time(theirs));

export function joinRow(table: string, base: Row | null, mine: Row | null, theirs: Row | null): Row | null {
  if (same(mine, theirs) || same(theirs, base)) return mine;
  if (same(mine, base)) return theirs;
  // Changed on one side and deleted on the other: an entry too many is easier to put right than one too few.
  if (!mine || !theirs) return mine ?? theirs;
  return mergeRow(table, base, mine, theirs, newer(mine, theirs));
}

const unitsOf = (rows: Row[] = []) => new Map(rows.map((row) => [String(row.id), row.unit as string | undefined]));

/** Both sides have met before: work out what each changed since, and keep all of it. */
async function joinAll(common: CarrySnap | undefined, theirs: Rows, goneHere: Record<string, string>, goneThere: Record<string, string>) {
  const base = common?.rows, since = common ? new Date(common.at).toISOString() : '';
  const unitsHere = unitsOf(await db.metricDefinitions.toArray() as unknown as Row[]);
  for (const table of SHARED) {
    const key = keyName(table), store = db.table(table), here = await store.toArray() as Row[];
    let now: Map<string, string | undefined> | undefined;
    if (table === 'metricLogs') now = unitsOf(await db.metricDefinitions.toArray() as unknown as Row[]);
    const index = (rows: Row[] = [], units?: Map<string, string | undefined>) => new Map(rows.map((row) => [String(row[key]), now && units ? inUnit(row, units.get(String(row.metricId)), now.get(String(row.metricId))) : row]));
    const mine = index(here.map((row) => shared(table, row)!), unitsHere), arriving = index(theirs[table], unitsOf(theirs.metricDefinitions)), was = index(base?.[table], unitsOf(base?.metricDefinitions));
    const puts: Row[] = [], drops: string[] = [], raw = new Map(here.map((row) => [String(row[key]), row]));
    for (const id of new Set([...mine.keys(), ...arriving.keys()])) {
      const old = raw.get(id), own = mine.get(id) ?? null, other = arriving.get(id) ?? null, from = was.get(id) ?? null, name = keyOf(table, id);
      // No copy in common has it. Then the lists of what was deleted tell a deleted entry from a new one.
      // Deleted before that copy means both knew, and one of them wanted it after all.
      const dropped = !from && (!own || !other) && (own ? goneThere : goneHere)[name], next = dropped && dropped > since && dropped > time(own ?? other!) ? null : joinRow(table, from, own, other);
      if (!next) drops.push(id);
      else if (!old || !same(next, shared(table, old))) puts.push(table === 'settings' ? applySettings(old, next) : next);
    }
    await store.bulkPut(puts);
    await store.bulkDelete(drops);
  }
}

/** The first meeting. This device takes over the other one's records, and what was logged here is added to them. */
async function adopt(theirs: Rows, keep: boolean) {
  const look = await db.settings.get('settings'), own = await baseNow(), mine = keep ? await exportAllData() : undefined;
  const has = (table: SharedTable | 'routineLogs') => new Set((theirs[table] ?? []).map((row) => String(row.id)));
  for (const table of SHARED) {
    await db.table(table).clear();
    await db.table(table).bulkPut(table === 'settings' ? (theirs.settings ?? []).map((row) => ({ ...makeSyncSettings(), ...look, demo: undefined, ...row, setupComplete: true })) : theirs[table] ?? []);
  }
  if (!(await db.settings.count())) await db.settings.put({ ...makeSyncSettings(), ...look, demo: undefined, setupComplete: true });
  if (!(await db.userStats.count())) await db.userStats.put(makeStats());
  await addUp();
  if (!mine) return;
  // Moved here with a backup before? Then many records are the same ones.
  const paid = has('xpTransactions'), copied = mine.xpTransactions.some((row) => paid.has(row.id)), ticks = has('habitCompletions');
  await importBackup({ ...mine, habitCompletions: mine.habitCompletions.filter((row) => !ticks.has(row.id)), xpTransactions: mine.xpTransactions.filter((row) => !paid.has(row.id)), quests: mine.quests.filter((row) => !has('quests').has(row.id)) }, 'merge');
  const before = { xp: 0, coins: 0, ...(theirs.settings?.[0]?.syncBase as Settings['syncBase']) };
  const base = copied ? { xp: Math.max(before.xp, own.xp), coins: Math.max(before.coins, own.coins) } : { xp: before.xp + own.xp, coins: before.coins + own.coins };
  await db.settings.update('settings', { syncBase: { ...before, ...base } } as Partial<Settings>);
}

export function readCarry(text: string): CarryFile {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new CarryError('broken'); }
  let valid: CarryFile;
  try { valid = validateBackupPayload(parsed) as CarryFile; } catch { throw new CarryError((parsed as { schemaVersion?: unknown } | null)?.schemaVersion && !String((parsed as { schemaVersion: unknown }).schemaVersion).match(/^[12345]$/) ? 'newer' : 'broken'); }
  const { carry } = valid;
  if (!carry) return valid;
  if (typeof carry.v === 'number' && carry.v > KIND) throw new CarryError('newer');
  if (![carry.family, carry.device, carry.id].every((word) => typeof word === 'string' && word) || !Array.isArray(carry.knows) || (carry.gone && typeof carry.gone !== 'object')) throw new CarryError('broken');
  return valid;
}

export interface Taken { from: string; added: number; /** False if something was written since: going back would take that along. */ undo: () => Promise<boolean> }

/** Join a file from another device with what is here. Nothing changes if any of it fails. */
export const takeIn = (text: string) => quiet(() => join(text));
async function join(text: string): Promise<Taken> {
  const file = readCarry(text), { carry } = file, keep = await hasOwnData();
  if (carry && carry.device === (await me())?.device) throw new CarryError('own');
  const all = tables(), before = new Map<string, unknown[]>();
  const count = async () => { let sum = 0; for (const name of ['habitCompletions', 'metricLogs', 'timeEntries', 'todoItems', 'timetableBlocks', 'dayNotes']) sum += await db.table(name).count(); return sum; };
  const added = await db.transaction('rw', all, async () => {
    for (const table of all) before.set(table.name, await table.toArray());
    const had = keep ? await count() : 0, theirs = rowsOf(file);
    if (keep) await ground('');
    if (!carry) {
      // An ordinary backup says nothing about what was deleted.
      if (keep) await importBackup(file, 'merge'); else { await importBackup(file, 'replace'); await ground(''); }
    } else {
      const own = await me(), id = own?.device ?? newId(), name = own?.name ?? deviceName();
      const mine: CarryMe = { ...own, id: 'me', device: id, name, family: carry.family, knows: own?.knows ?? [], tookAt: new Date().toISOString(), tookFrom: String(carry.name ?? '').slice(0, 40) };
      if (own?.family === carry.family && keep) {
        const known = new Set(carry.knows), base = (await snaps()).find((row) => known.has(row.file));
        const gone = await missing(own.gone), there = carry.gone ?? {};
        await joinAll(base, theirs, gone, there);
        await remember({ ...mine, gone: { ...there, ...gone } }, carry.id, theirs, carry.knows);
      } else if (own && keep && own.family < carry.family) {
        // Both sent first. One of the two gives way, and both pick the same one.
        await importBackup(file, 'merge');
        await db.carried.put({ ...mine, family: own.family });
      } else {
        await adopt(theirs, keep);
        await db.carried.clear();
        await remember({ ...mine, knows: [], gone: carry.gone }, carry.id, theirs, carry.knows);
      }
    }
    await settle();
    await addUp();
    return (await count()) - had;
  });
  if (!keep) forgetLocalState();
  markArrival();
  // What a person writes. Awards and totals may still be settling by themselves.
  const written = async () => JSON.stringify(await Promise.all(SHARED.filter((name) => !['settings', 'achievements', 'xpTransactions'].includes(name)).map(async (name) => (name === 'quests' ? db.quests.where('type').anyOf('challenge', 'dare').toArray() : db.table(name).toArray()))));
  const after = await written();
  const undo = () => quiet(() => db.transaction('rw', all, async () => {
    if (await written() !== after) return false;
    for (const table of all) { await table.clear(); await table.bulkPut(before.get(table.name) ?? []); }
    return true;
  }));
  return { from: String(carry?.name ?? '').slice(0, 40), added, undo };
}
