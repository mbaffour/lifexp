// Several LifeXP devices and the real sync server in one process, for tools/test-sync.mjs.
import { DatabaseSync } from 'node:sqlite';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import Dexie from 'dexie';
import { createServer } from 'vite';
import worker from '../sync-server/src/index.js';

/** Cloudflare's D1, as far as the server uses it, on Node's own SQLite. */
function d1() {
  const sqlite = new DatabaseSync(':memory:');
  const statement = (sql, values = []) => ({
    bind: (...next) => statement(sql, next),
    go() {
      const names = [...new Set(sql.match(/\?\d+/g) ?? [])], ready = sqlite.prepare(sql);
      const input = names.length ? [Object.fromEntries(names.map((name) => [name, values[Number(name.slice(1)) - 1]]))] : values;
      if (/^\s*SELECT/i.test(sql)) return { results: ready.all(...input), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(ready.run(...input).changes) } };
    },
    async first() { return this.go().results[0] ?? null; },
    async all() { return this.go(); },
    async run() { return this.go(); },
  });
  return {
    sqlite, prepare: (sql) => statement(sql),
    async batch(list) {
      sqlite.exec('BEGIN');
      try { const out = list.map((item) => item.go()); sqlite.exec('COMMIT'); return out; } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
}

export const URL_ = 'https://sync.test';
export const net = { env: { DB: d1(), ALLOWED_ORIGINS: '*' }, calls: 0, log: [], fault: null, during: null };
const store = new Map();
globalThis.localStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => { store.set(key, String(value)); }, removeItem: (key) => { store.delete(key); }, clear: () => store.clear() };
globalThis.window ??= globalThis;
globalThis.window.dispatchEvent ??= () => true;
globalThis.fetch = async (url, options = {}) => {
  net.calls += 1;
  if (options.body) net.log.push(options.body);
  const fault = net.fault?.(url, options);
  if (fault === 'before') throw new TypeError('offline');
  const answer = await worker.fetch(new Request(url, { method: options.method, headers: options.headers, body: options.body }), net.env);
  // Something else happens on the device while the answer is on its way.
  await net.during?.(options);
  if (fault === 'after') throw new TypeError('the answer got lost');
  return answer;
};

/** A device: its own copy of the app with its own database. */
export async function device(name) {
  Dexie.dependencies.indexedDB = new IDBFactory();
  Dexie.dependencies.IDBKeyRange = IDBKeyRange;
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error', cacheDir: `node_modules/.tmp/sync-${name}` });
  const load = (path) => server.ssrLoadModule(path), app = await load('/src/db/lifexpDb.ts');
  await app.db.open();
  return { name, server, app, db: app.db, act: await load('/src/utils/actions.ts'), eng: await load('/src/sync/engine.ts'), track: await load('/src/sync/track.ts'), code: await load('/src/sync/code.ts'), carry: await load('/src/sync/carry.ts'), tidy: await load('/src/sync/tidy.ts'), close: () => server.close() };
}
/** Everything the devices should agree on. */
export async function contents(dev) {
  const out = {};
  for (const table of dev.track.SHARED) out[table] = Object.fromEntries((await dev.db.table(table).toArray()).map((row) => [row.id ?? row.date, dev.track.shared(table, row)]));
  const { totalXP, coins, timeMinutesTracked } = await dev.db.userStats.get('stats');
  return { ...out, totals: { totalXP, coins, timeMinutesTracked } };
}
export const clean = (value) => JSON.parse(JSON.stringify(value));
