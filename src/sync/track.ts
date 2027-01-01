/** What devices share when a file goes from one to the other (carry.ts), and what each keeps for itself. */

/** In the order they are joined: what others point at goes first. */
export const SHARED = ['categories', 'settings', 'userProfile', 'habits', 'metricDefinitions', 'routines', 'achievements', 'rewards', 'quests', 'todoItems', 'timetableBlocks', 'timeEntries', 'habitCompletions', 'metricLogs', 'routineLogs', 'xpTransactions', 'dayNotes', 'reports'] as const;
export type SharedTable = (typeof SHARED)[number];
export type Row = Record<string, unknown>;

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

let arrived = 0;
/** When records last came in from another device, so what was celebrated there is not celebrated again here. */
export const arrivedAt = () => arrived;
export const markArrival = () => { arrived = Date.now(); };
