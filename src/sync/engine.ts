/**
 * Sync between devices. Each round reads what is new from the server, joins it with what changed
 * here, and sends that. Everything is locked before it leaves (see code.ts).
 */
import type { Table } from 'dexie';
import { APP_VERSION, SCHEMA_VERSION, db, exportAllData, forgetLocalState, importBackup, makeSyncSettings } from '../db/lifexpDb';
import type { BackupPayload, MetricLog, Settings } from '../types';
import { keysOf, lock, nameOf, newCode, unlock, type Keys } from './code';
import { mergeRow } from './merge';
import { addUp, baseNow, settle } from './tidy';
import { SHARED, applySettings, keyOf, markArrival, same, shared, stampOf, timeOf, type Row, type SharedTable, type SyncDevice, type SyncState, type Waiting } from './track';

/** Raised when a record changes in a way an older version would get wrong. */
const WIRE = 1;
interface Wire { v: number; t: SharedTable | 'device'; k: string; r: Row | null; /** The unit a weight was written in. */ u?: string }
interface Item { id: string; stamp: string; data: string }
type Problem = NonNullable<SyncState['problem']> | 'behind';
export class SyncError extends Error {
  problem: Problem;
  constructor(problem: Problem) { super(problem); this.problem = problem; }
}

const TABLES = [...SHARED.map((name) => db.table(name)), db.userStats, db.routineLogs, db.syncState, db.outbox, db.carried] as Table[];
const all = () => [...new Set(TABLES)];
export const stateNow = async () => (await db.syncState.get('sync')) as SyncState | undefined;

/** Change a little of the state, if sync is still on. */
const patch = (change: Partial<SyncState>) => db.transaction('rw', db.syncState, async () => { const now = await stateNow(); if (now) await db.syncState.put({ ...now, ...change }); });

/* ---------- The server ---------- */
async function call<T>(server: string, keys: Keys, method: string, path = '', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${server.replace(/\/+$/, '')}/v1/vaults/${keys.vault}${path}`, {
      method, cache: 'no-store', referrerPolicy: 'no-referrer', credentials: 'omit', signal: AbortSignal.timeout(25000),
      headers: { Authorization: `Bearer ${keys.token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new SyncError('offline'); }
  const answer = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (response.ok && answer) return answer;
  throw new SyncError(answer?.error === 'no-vault' ? 'gone' : answer?.error === 'full' ? 'full' : answer?.error === 'behind' ? 'behind' : 'server');
}

/** Keys are costly to make and never change, so they are made once. */
let ready: { code: string; keys: Promise<Keys> } | undefined;
const keysFor = (code: string) => (ready?.code === code ? ready : (ready = { code, keys: keysOf(code) })).keys;

async function read(state: Pick<SyncState, 'server' | 'cursor'>, keys: Keys) {
  const found = new Map<string, { wire: Wire; stamp: string }>();
  let { cursor } = state, latest = 0;
  for (;;) {
    const page = await call<{ items: Item[]; cursor: string; more: boolean }>(state.server, keys, 'GET', `/changes?since=${encodeURIComponent(cursor)}`);
    const rows = await Promise.all(page.items.map(async (item) => ({ stamp: item.stamp, wire: await unlock(keys, item.id, item.stamp, item.data).catch(() => null) as Wire | null })));
    for (const { wire, stamp } of rows) {
      if (!wire) continue; // Not made with this code, or damaged. Nothing here can use it.
      if (wire.v > WIRE) throw new SyncError('update');
      found.set(keyOf(wire.t, wire.k), { wire, stamp });
      latest = Math.max(latest, timeOf(stamp));
    }
    cursor = page.cursor;
    if (!page.more) return { found, cursor, latest };
  }
}

/* ---------- Joining what arrives with what is here ---------- */
const KG = 0.45359237, isWeight = (unit?: string) => /^(lbs?|kgs?)$/i.test(unit ?? ''), isKg = (unit: string) => /^k/i.test(unit);
const convert = (value: unknown, from: string, to: string) => (Number.isFinite(Number(value)) && value !== '' && isKg(from) !== isKg(to) ? Math.round((isKg(to) ? Number(value) * KG : Number(value) / KG) * 100) / 100 : value);
/** A weight as it arrived, in the unit this device keeps that metric in. */
export const inUnit = (row: Row, from: string | undefined, to: string | undefined): Row => (from && to && isWeight(from) && isWeight(to) && isKg(from) !== isKg(to) ? { ...row, value: convert(row.value, from, to) } : row);
const unitsNow = async () => new Map((await db.metricDefinitions.toArray()).map((metric) => [metric.id, metric.unit]));

/** Someone changed pounds to kilos on another device: the weights here follow, sent or not. */
async function follow(before: Map<string, string>) {
  for (const [id, unit] of await unitsNow()) {
    const from = before.get(id);
    if (!from || !isWeight(from) || !isWeight(unit) || isKg(from) === isKg(unit)) continue;
    const logs = await db.metricLogs.where('metricId').equals(id).toArray(), names = logs.map((log) => keyOf('metricLogs', log.id)), unsent = await db.outbox.bulkGet(names);
    await db.metricLogs.bulkPut(logs.map((log) => inUnit(log as unknown as Row, from, unit) as unknown as MetricLog));
    // Every weight is sent with its unit, so the ones the others have already are fine as they are.
    await db.outbox.bulkDelete(names.filter((_, i) => !unsent[i]));
    await db.outbox.bulkPut(unsent.flatMap((item) => (item ? [{ ...item, base: item.base && inUnit(item.base, from, unit) }] : [])));
  }
}

/** Must run in a transaction over every table. */
async function take(found: Map<string, { wire: Wire; stamp: string }>, latest: number) {
  const state = await stateNow();
  if (!state) return;
  if (latest > state.clock) await db.syncState.put({ ...state, clock: latest });
  const devices = [...found.values()].filter(({ wire }) => wire.t === 'device');
  await db.syncState.bulkPut(devices.filter(({ wire }) => wire.r).map(({ wire }) => ({ ...wire.r, id: `device:${wire.k}` }) as SyncDevice));
  await db.syncState.bulkDelete(devices.filter(({ wire }) => !wire.r).map(({ wire }) => `device:${wire.k}`));

  const records = [...found].filter(([, { wire }]) => (SHARED as readonly string[]).includes(wire.t));
  if (!records.length) return;
  const waiting = new Map((await db.outbox.bulkGet(records.map(([key]) => key))).flatMap((item) => (item ? [[item.key, item] as const] : [])));

  // Weights here are always in the unit of their metric, so remember it before that changes.
  const before = await unitsNow();
  const clean: string[] = [], joined = new Map<string, Row | null>(), ticked = new Set<string>();
  for (const table of SHARED) {
    const own = records.filter(([, { wire }]) => wire.t === table);
    if (!own.length) continue;
    const here = await db.table(table).bulkGet(own.map(([, { wire }]) => wire.k)) as (Row | undefined)[];
    const puts: Row[] = [], drops: string[] = [];
    const units = table === 'metricLogs' ? await unitsNow() : undefined;
    own.forEach(([key, { wire, stamp }], i) => {
      const mine = waiting.get(key), theirs = wire.r && units ? inUnit(wire.r, wire.u, units.get(String(wire.r.metricId))) : wire.r;
      // Our own words coming back, because the answer got lost on the way: nothing to join.
      const echo = stamp.endsWith(`-${state.device}`);
      const next = mine && echo ? shared(table, here[i]) : mine ? mergeRow(table, mine.base, shared(table, here[i]), theirs, mine.stamp > stamp) : theirs;
      if (same(next, theirs)) clean.push(key); else joined.set(key, theirs);
      if (next) puts.push(table === 'settings' ? applySettings(here[i], next) : next); else drops.push(wire.k);
      if (table === 'habitCompletions' && next) ticked.add(`${next.habitId}|${next.date}`);
    });
    await db.table(table).bulkPut(puts);
    await db.table(table).bulkDelete(drops);
    if (table === 'metricDefinitions') await follow(before);
  }
  // These are now as the others have them, so there is nothing to send. The joined ones go back out.
  await db.outbox.bulkDelete(clean);
  const back = await db.outbox.bulkGet([...joined.keys()]), after = await stateNow();
  const missing = [...joined].filter((_, i) => !back[i]);
  await db.outbox.bulkPut([
    ...back.flatMap((item) => (item ? [{ ...item, base: joined.get(item.key) ?? null, stamp: stampOf(Math.max(timeOf(item.stamp), latest + 1), state.device) }] : [])),
    ...missing.map(([key, theirs]): Waiting => { const { wire } = found.get(key)!; return { key, table: wire.t as SharedTable, id: wire.k, base: theirs, stamp: stampOf(Math.max(after?.clock ?? 0, latest) + 1, state.device) }; }),
  ]);
  // The next change here must come after these, or it would pass for one that was already sent.
  const last = await stateNow();
  if (last && latest + 1 > last.clock) await db.syncState.put({ ...last, clock: latest + 1 });
  await settle(ticked);
  await addUp();
  markArrival();
}

/* ---------- One round ---------- */
const BATCH = 100, BATCH_BYTES = 200_000, LONGEST = 280_000, SEEN = 6 * 3600_000;
const rank = (item: Waiting, gone: boolean) => (gone ? 1000 : 0) + SHARED.indexOf(item.table);

async function send(state: SyncState, keys: Keys) {
  const rows = new Map<string, Row | null>(), done: string[] = [];
  // Read in one go, so a record and its unit belong together.
  const { queue, units } = await db.transaction('r', all(), async () => {
    const waiting = await db.outbox.toArray();
    for (const table of SHARED) {
      const own = waiting.filter((item) => item.table === table);
      (await db.table(table).bulkGet(own.map((item) => item.id))).forEach((row, i) => rows.set(own[i].key, shared(table, row as Row | undefined)));
    }
    return { queue: waiting, units: await unitsNow() };
  });
  const me = (await db.syncState.get(`device:${state.device}`)) as SyncDevice | undefined, list: { waiting?: Waiting; wire: Wire; stamp: string }[] = [];
  for (const item of queue.sort((a, b) => rank(a, !rows.get(a.key)) - rank(b, !rows.get(b.key)))) {
    const row = rows.get(item.key) ?? null;
    // Changed and changed back: the others already have it like this.
    if (same(row, item.base) && (row || !item.base)) { done.push(item.key); continue; }
    const unit = item.table === 'metricLogs' && row ? units.get(String(row.metricId)) : undefined;
    list.push({ waiting: item, stamp: item.stamp, wire: { v: WIRE, t: item.table, k: item.id, r: row, ...(isWeight(unit) ? { u: unit } : {}) } });
  }
  await db.transaction('rw', db.outbox, async () => {
    const now = await db.outbox.bulkGet(done);
    await db.outbox.bulkDelete(now.flatMap((item) => (item && queue.some((old) => old.key === item.key && old.stamp === item.stamp) ? [item.key] : [])));
  });
  if (!me || !(Date.now() - Date.parse(me.seen) < SEEN)) {
    const seen = { name: me?.name ?? deviceName(), seen: new Date().toISOString() };
    list.push({ stamp: stampOf(Math.max(Date.now(), state.clock + 1), state.device), wire: { v: WIRE, t: 'device', k: state.device, r: seen } });
  }
  let after = Number(state.cursor.split(':')[0]), long = false;
  while (list.length) {
    const batch: typeof list = [], items: Item[] = [];
    let bytes = 0;
    while (list.length && batch.length < BATCH && bytes < BATCH_BYTES) {
      const next = list.shift()!, name = await nameOf(keys, keyOf(next.wire.t, next.wire.k)), data = await lock(keys, name, next.stamp, next.wire);
      // One endless note must not hold up everything else.
      if (data.length > LONGEST) { long = true; continue; }
      batch.push(next); items.push({ id: name, stamp: next.stamp, data }); bytes += data.length;
    }
    if (!items.length) break;
    after = (await call<{ seq: number }>(state.server, keys, 'POST', '/changes', { after, items })).seq;
    await db.transaction('rw', db.outbox, db.syncState, async () => {
      const now = await db.outbox.bulkGet(batch.flatMap((item) => (item.waiting ? [item.waiting.key] : [])));
      const sent = new Map(batch.flatMap((item) => (item.waiting ? [[item.waiting.key, item] as const] : [])));
      await db.outbox.bulkDelete(now.flatMap((item) => (item && item.stamp === sent.get(item.key)?.stamp ? [item.key] : [])));
      // Changed again while it was on its way: the others now have what was sent.
      await db.outbox.bulkPut(now.flatMap((item) => (item && item.stamp !== sent.get(item.key)?.stamp ? [{ ...item, base: sent.get(item.key)!.wire.r }] : [])));
      const mine = batch.find((item) => item.wire.t === 'device');
      if (mine?.wire.r) await db.syncState.put({ ...mine.wire.r, id: `device:${state.device}` } as SyncDevice);
      await patch({ cursor: `${after}:~` });
    });
  }
  return long;
}

export const deviceName = () => {
  const agent = navigator.userAgent, browser = /Edg\//.test(agent) ? 'Edge' : /Firefox|FxiOS/.test(agent) ? 'Firefox' : /Chrome|CriOS/.test(agent) ? 'Chrome' : /Safari/.test(agent) ? 'Safari' : 'Browser';
  const kind = /iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) ? 'iPad' : /Android/.test(agent) ? 'Android' : /Mac/.test(agent) ? 'Mac' : /Windows/.test(agent) ? 'Windows' : /CrOS/.test(agent) ? 'Chromebook' : /Linux/.test(agent) ? 'Linux' : 'Device';
  return `${kind}, ${browser}`;
};

/** One tab at a time, so two open tabs do not send the same thing twice. */
const alone = <T>(work: () => Promise<T>): Promise<T> => (navigator.locks ? navigator.locks.request('lifexp-sync', work) as Promise<T> : work());

async function round() {
  let long: boolean;
  for (let turn = 1; ; turn += 1) {
    const state = await stateNow();
    if (!state) return;
    const keys = await keysFor(state.code), { found, cursor, latest } = await read(state, keys);
    await db.transaction('rw', all(), async () => {
      if ((await stateNow())?.code !== state.code) return;
      await take(found, latest);
      await patch({ cursor });
    });
    const now = await stateNow();
    if (!now || now.code !== state.code) return;
    try { long = await send(now, keys); break; } catch (error) {
      // Another device wrote in between. Read that first, then try again.
      if (!(error instanceof SyncError && error.problem === 'behind') || turn > 7) throw error;
      await new Promise((wait) => setTimeout(wait, Math.random() * 300 * turn));
    }
  }
  await patch({ syncedAt: new Date().toISOString(), problem: long ? 'long' : undefined });
}

let running: Promise<void> | null = null, again = false;
/** Bring this device up to date. Never throws: what went wrong is kept with the state. */
export function syncNow(): Promise<void> {
  if (running) { again = true; return running; }
  running = alone(round).catch(async (error: unknown) => {
    const problem = error instanceof SyncError && error.problem !== 'behind' ? error.problem : 'server';
    if (!(error instanceof SyncError)) console.error('Sync stopped', error);
    await patch({ problem }).catch(() => undefined);
  }).finally(() => { running = null; if (again) { again = false; void syncNow(); } });
  return running;
}

/* ---------- Turning it on and off ---------- */
const newDevice = () => [...crypto.getRandomValues(new Uint8Array(6))].map((byte) => byte.toString(36).slice(-1)).join('');

/** Everything here still has to go out. Runs in a transaction over every table. */
async function markAll(stamp: string) {
  for (const table of SHARED) {
    const ids = await db.table(table).toCollection().primaryKeys() as string[];
    await db.outbox.bulkPut(ids.map((id): Waiting => ({ key: keyOf(table, id), table, id, stamp, base: null })));
  }
}

async function begin(server: string, code: string, family: string) {
  await alone(() => db.transaction('rw', all(), async () => {
    const device = newDevice(), clock = Math.max(Date.now(), ((await stateNow())?.clock ?? 0) + 1);
    await Promise.all([db.syncState.clear(), db.outbox.clear()]);
    await db.settings.update('settings', { syncBase: { ...(await baseNow()), family } });
    await db.syncState.put({ id: 'sync', code, server, cursor: '0:', device, clock });
    await markAll(stampOf(clock, device));
  }));
  await syncNow();
}

/** The first device. Returns the code the others need. */
export async function turnOn(server: string) {
  const code = newCode();
  await call(server, await keysFor(code), 'PUT');
  await begin(server, code, newCode());
  return code;
}

const LOGGED = ['habitCompletions', 'metricLogs', 'timeEntries', 'todoItems', 'timetableBlocks', 'dayNotes', 'reports', 'rewards'] as const;
/** Has this person logged anything here worth keeping? The sample does not count. */
export async function hasOwnData() {
  const settings = await db.settings.get('settings');
  if (!settings?.setupComplete || settings.demo) return false;
  if (await db.quests.where('type').anyOf('challenge', 'dare').count()) return true;
  return (await Promise.all(LOGGED.map((name) => db.table(name).count()))).some(Boolean);
}

/** Another device. What was logged here is kept and joined with the rest. */
export async function join(server: string, code: string) {
  const keys = await keysFor(code), { found, cursor, latest } = await read({ server, cursor: '0:' }, keys);
  // The list of devices is sent last, so without one the first device is still uploading.
  if (![...found.values()].some(({ wire }) => wire.t === 'device')) throw new SyncError('unfinished');
  const vault = [...found.values()].filter(({ wire }) => wire.r), theirBase = vault.find(({ wire }) => wire.t === 'settings')?.wire.r?.syncBase as Settings['syncBase'];
  const keep = await hasOwnData();
  await alone(() => db.transaction('rw', all(), async () => {
    const look = await db.settings.get('settings'), before = await stateNow(), own = await baseNow(), paidHere = await db.xpTransactions.toCollection().primaryKeys(), unitsHere = await unitsNow();
    // The same records under a new code: only what was not sent yet is news. Anything else that is
    // missing there was deleted on another device meanwhile.
    const rejoin = Boolean(before && theirBase?.family && look?.syncBase?.family === theirBase.family);
    const mine = keep && !rejoin ? await exportAllData() : undefined, unsent = rejoin ? await db.outbox.toArray() : [], rows = new Map<string, Row | null>();
    for (const item of unsent) rows.set(item.key, shared(item.table, await db.table(item.table).get(item.id) as Row | undefined));
    await Promise.all([db.syncState.clear(), db.outbox.clear()]);
    for (const table of SHARED) {
      await db.table(table).clear();
      const units = table === 'metricLogs' ? await unitsNow() : undefined;
      const arriving = vault.filter(({ wire }) => wire.t === table).map(({ wire }) => (units ? inUnit(wire.r!, wire.u, units.get(String(wire.r!.metricId))) : wire.r!));
      await db.table(table).bulkPut(table === 'settings' ? arriving.map((row) => ({ ...makeSyncSettings(), ...look, demo: undefined, ...row, setupComplete: true })) : arriving);
    }
    await db.syncState.bulkPut(vault.filter(({ wire }) => wire.t === 'device').map(({ wire }) => ({ ...wire.r, id: `device:${wire.k}` }) as SyncDevice));
    await addUp();
    // From here on every change is noted, so what this device adds goes out to the others.
    await db.syncState.put({ id: 'sync', code, server, cursor, device: newDevice(), clock: Math.max(Date.now(), latest) });
    for (const item of [...unsent].sort((x, y) => SHARED.indexOf(x.table) - SHARED.indexOf(y.table))) {
      const theirs = found.get(item.key), units = item.table === 'metricLogs' ? await unitsNow() : undefined, before = await unitsNow();
      const here = (row: Row | null | undefined, from?: string) => (row && units ? inUnit(row, from ?? unitsHere.get(String(row.metricId)), units.get(String(row.metricId))) : row ?? null);
      const next = mergeRow(item.table, here(item.base), here(rows.get(item.key)), here(theirs?.wire.r, theirs?.wire.u), !theirs || item.stamp > theirs.stamp);
      if (next) await db.table(item.table).put(item.table === 'settings' ? applySettings(await db.settings.get('settings') as unknown as Row, next) : next); else await db.table(item.table).delete(item.id);
      if (item.table === 'metricDefinitions') await follow(before);
    }
    if (mine) {
      // Moved here with a backup before? Then many records are the same ones. Keep the newer of each.
      const there = (table: string) => new Set(vault.filter(({ wire }) => wire.t === table).map(({ wire }) => wire.k));
      const paid = there('xpTransactions'), copied = paidHere.some((id) => paid.has(id));
      const [ticks, runs] = [there('habitCompletions'), there('routineLogs')];
      mine.habitCompletions = mine.habitCompletions.filter((row) => !ticks.has(row.id));
      mine.routineLogs = mine.routineLogs.filter((row) => !runs.has(row.id));
      mine.xpTransactions = mine.xpTransactions.filter((row) => !paid.has(row.id));
      await importBackup({ ...mine, schemaVersion: SCHEMA_VERSION, appVersion: APP_VERSION } as BackupPayload, 'merge');
      const theirs = { xp: 0, coins: 0, ...theirBase };
      const base = copied ? { xp: Math.max(theirs.xp, own.xp), coins: Math.max(theirs.coins, own.coins) } : { xp: theirs.xp + own.xp, coins: theirs.coins + own.coins };
      await db.settings.update('settings', { syncBase: { ...theirs, ...base } } as Partial<Settings>);
    }
    await settle();
    await addUp();
  }));
  if (!keep) forgetLocalState();
  markArrival();
  await syncNow();
}

/** Stop on this device. Its records stay here. With `erase`, the copy on the server goes too, for every device. */
export async function turnOff(erase = false) {
  const state = await stateNow();
  if (!state) return;
  if (erase) await syncNow();
  const keys = await keysFor(state.code);
  if (erase) await call(state.server, keys, 'DELETE').catch((error: unknown) => { if (!(error instanceof SyncError && error.problem === 'gone')) throw error; });
  else {
    // Take this device off the list. If that cannot be sent, it is only a name in a list.
    const stamp = stampOf(Math.max(Date.now(), state.clock + 1), state.device), name = await nameOf(keys, keyOf('device', state.device));
    await call(state.server, keys, 'POST', '/changes', { after: Number((await stateNow())?.cursor.split(':')[0]), items: [{ id: name, stamp, data: await lock(keys, name, stamp, { v: WIRE, t: 'device', k: state.device, r: null }) }] }).catch(() => undefined);
  }
  await alone(() => db.transaction('rw', db.syncState, db.outbox, async () => { await db.syncState.clear(); await db.outbox.clear(); }));
}

/** Call this device something the person recognises. */
export async function nameDevice(name: string) {
  const state = await stateNow();
  if (state) await db.syncState.put({ id: `device:${state.device}`, name: name.trim().slice(0, 40) || deviceName(), seen: '' });
  await syncNow();
}

/** A new code, for when a device is lost. The old copy is erased, so the old code opens nothing. */
export async function changeCode() {
  const code = newCode();
  for (let turn = 1; ; turn += 1) {
    await syncNow();
    const state = await stateNow();
    if (!state) return undefined;
    // Already erased: an earlier try got that far and no further.
    if (state.problem && !['gone', 'long'].includes(state.problem)) throw new SyncError(state.problem);
    await call(state.server, await keysFor(code), 'PUT');
    try {
      if (state.problem !== 'gone') await call(state.server, await keysOf(state.code), 'DELETE', `?after=${state.cursor.split(':')[0]}`);
    } catch (error) {
      if (error instanceof SyncError && error.problem === 'behind' && turn < 6) continue;
      if (!(error instanceof SyncError && error.problem === 'gone')) throw error;
    }
    await begin(state.server, code, (await db.settings.get('settings'))?.syncBase?.family ?? newCode());
    return code;
  }
}
