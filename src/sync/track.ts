/**
 * Notes every change to a record that is shared between devices, in the same transaction as the
 * change itself, so nothing can be saved here and forgotten there. Does nothing until sync is on.
 */
import Dexie, { type DBCore, type DBCoreMutateRequest, type DBCoreTable, type Middleware } from 'dexie';

/** In the order they are sent: what others point at goes first. */
export const SHARED = ['categories', 'settings', 'userProfile', 'habits', 'metricDefinitions', 'routines', 'achievements', 'rewards', 'quests', 'todoItems', 'timetableBlocks', 'timeEntries', 'habitCompletions', 'metricLogs', 'routineLogs', 'xpTransactions', 'dayNotes', 'reports'] as const;
export type SharedTable = (typeof SHARED)[number];
export type Row = Record<string, unknown>;

/** One change waiting to be sent. `base` is the record as the other devices know it, or null if they do not. */
export interface Waiting { key: string; table: SharedTable; id: string; stamp: string; base: Row | null }
export interface SyncState {
  id: 'sync';
  code: string;
  server: string;
  /** How far this device has read. */
  cursor: string;
  /** Names this device, and settles a tie between two changes in the same millisecond. */
  device: string;
  /** The latest moment seen on any device, so a clock that runs behind still comes after what it changed. */
  clock: number;
  /** The first upload has been done. */
  started?: boolean;
  syncedAt?: string;
  problem?: 'offline' | 'gone' | 'full' | 'update' | 'server' | 'long' | 'unfinished';
}

/** Another device in the same sync, for the list. */
export interface SyncDevice { id: `device:${string}`; name: string; seen: string }

/** Kept for passing a file between devices (carry.ts): who this is, and copies of the last files. */
export type Rows = Partial<Record<string, Row[]>>;
export interface CarryMe { id: 'me'; device: string; family: string; name: string; knows: string[]; /** Entries deleted here or elsewhere, and when that was noticed. */ gone?: Record<string, string>; sentAt?: string; tookAt?: string; tookFrom?: string }
export interface CarrySnap { id: `file:${string}`; file: string; at: number; rows: Rows }
export type Carried = CarryMe | CarrySnap;

/** What of the settings belongs to the person. The look, sounds and backup dates belong to the device. */
const SETTINGS = ['xpEnabled', 'weekStartsOn', 'units', 'weightUnit', 'timeFormat', 'dateFormat', 'dailyResetTime', 'dashboardWidgets', 'syncBase', 'questPicks', 'currency'];
export const shared = (table: string, row: Row | null | undefined): Row | null =>
  !row ? null : table === 'settings' ? { id: row.id, ...Object.fromEntries(SETTINGS.filter((name) => row[name] !== undefined).map((name) => [name, row[name]])) } : row;

/** Settings that arrived, put over the ones here. The look, sounds and backup dates stay. */
export const applySettings = (own: Row | undefined, arrived: Row): Row => ({ ...Object.fromEntries(Object.entries(own ?? {}).filter(([name]) => !SETTINGS.includes(name))), ...arrived });

/** Equal as saved records, whatever the order of their fields. A field set to undefined is a field not there. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Row, right = b as Row, names = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...names].every((name) => same(left[name], right[name]));
}

export const keyOf = (table: string, id: string) => `${table}:${id}`;
export const stampOf = (time: number, device: string) => `${String(time).padStart(15, '0')}-${device}`;
export const timeOf = (stamp: string) => Number(stamp.slice(0, 15));

let arrived = 0;
/** When records last came in from another device, so what was celebrated there is not celebrated again here. */
export const arrivedAt = () => arrived;
export const markArrival = () => { arrived = Date.now(); };

const listeners = new Set<() => void>();
/** Hear about changes made in this tab. */
export const onChange = (hear: () => void) => { listeners.add(hear); return () => { listeners.delete(hear); }; };
let telling = 0;
const tell = () => { if (!telling && listeners.size) telling = window.setTimeout(() => { telling = 0; listeners.forEach((hear) => hear()); }, 0); };

export const tracking: Middleware<DBCore> = {
  stack: 'dbcore', name: 'sync',
  create: (core) => {
    const isShared = (name: string): name is SharedTable => (SHARED as readonly string[]).includes(name);
    return {
      ...core,
      transaction: (stores, mode, options) => core.transaction(mode === 'readwrite' && stores.some(isShared) ? [...new Set([...stores, 'syncState', 'outbox'])] : stores, mode, options),
      table: (name) => {
        const table = core.table(name);
        if (!isShared(name)) return table;
        const { primaryKey } = table.schema;
        // Dexie promises keep the transaction open. An await on anything else would close it.
        const note = (request: DBCoreMutateRequest, mutate: DBCoreTable['mutate']) => {
          const { trans } = request, states = core.table('syncState'), outbox = core.table('outbox');
          return states.get({ trans, key: 'sync' }).then((state: SyncState | undefined) => {
            if (!state) return mutate(request);
            const keys: PromiseLike<string[]> = request.type === 'deleteRange'
              ? table.query({ trans, values: false, limit: Infinity, query: { index: primaryKey, range: request.range } }).then((found) => found.result as string[])
              : Dexie.Promise.resolve(request.type === 'delete' ? request.keys as string[] : request.values.map((row) => primaryKey.extractKey!(row) as string));
            return keys.then((ids) => {
              if (!ids.length) return mutate(request);
              const names = ids.map((id) => keyOf(name, id));
              return table.getMany({ trans, keys: ids }).then((before: (Row | undefined)[]) => outbox.getMany({ trans, keys: names }).then((waiting: (Waiting | undefined)[]) => {
                const olds = before.map((row) => (row ? structuredClone(shared(name, row)) : null));
                const news = request.type === 'add' || request.type === 'put' ? request.values.map((row) => shared(name, row as Row)) : ids.map(() => null);
                const changed = ids.map((_, i) => i).filter((i) => !same(olds[i], news[i]));
                if (!changed.length) return mutate(request);
                const time = Math.max(Date.now(), state.clock + 1), stamp = stampOf(time, state.device);
                return mutate(request).then((answer) => {
                  const values = changed.map((i): Waiting => ({ key: names[i], table: name, id: ids[i], stamp, base: waiting[i] ? waiting[i].base : olds[i] }));
                  return outbox.mutate({ type: 'put', trans, values }).then(() => states.mutate({ type: 'put', trans, values: [{ ...state, clock: time }] })).then(() => { tell(); return answer; });
                });
              }));
            });
          });
        };
        return { ...table, mutate: (request) => note(request, table.mutate) as ReturnType<DBCoreTable['mutate']> };
      },
    };
  },
};
