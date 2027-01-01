// Several LifeXP devices in one process, for tools/test-carry.mjs and tools/test-carry-random.mjs.
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import Dexie from 'dexie';
import { createServer } from 'vite';

/** Counts anything that tries to go online. Nothing should. */
export const net = { calls: 0 };
const store = new Map();
globalThis.localStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => { store.set(key, String(value)); }, removeItem: (key) => { store.delete(key); }, clear: () => store.clear() };
globalThis.window ??= globalThis;
globalThis.window.dispatchEvent ??= () => true;
globalThis.fetch = async () => { net.calls += 1; throw new TypeError('offline'); };

/** A device: its own copy of the app with its own database. */
export async function device(name) {
  Dexie.dependencies.indexedDB = new IDBFactory();
  Dexie.dependencies.IDBKeyRange = IDBKeyRange;
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error', cacheDir: `node_modules/.tmp/sync-${name}` });
  const load = (path) => server.ssrLoadModule(path), app = await load('/src/db/lifexpDb.ts');
  await app.db.open();
  return { name, server, app, db: app.db, act: await load('/src/utils/actions.ts'), track: await load('/src/sync/track.ts'), carry: await load('/src/sync/carry.ts'), tidy: await load('/src/sync/tidy.ts'), close: () => server.close() };
}
/** Everything the devices should agree on. */
export async function contents(dev) {
  const out = {};
  for (const table of dev.track.SHARED) out[table] = Object.fromEntries((await dev.db.table(table).toArray()).map((row) => [row.id ?? row.date, dev.track.shared(table, row)]));
  const { totalXP, coins, timeMinutesTracked } = await dev.db.userStats.get('stats');
  return { ...out, totals: { totalXP, coins, timeMinutesTracked } };
}
export const clean = (value) => JSON.parse(JSON.stringify(value));
