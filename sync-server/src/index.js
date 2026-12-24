/**
 * LifeXP sync server: a mailbox for scrambled records.
 *
 * Devices encrypt every record before sending it, with a key made from the sync code. This server
 * never sees the code or the key. It stores, for each vault (one person), opaque items with an
 * opaque id and the moment they changed, and hands them to devices that know the vault's token.
 */
const MAX_BODY = 1_000_000, MAX_ITEMS = 250, MAX_ITEM = 400_000, PAGE_ITEMS = 250, PAGE_BYTES = 400_000, MAX_VAULT = 60_000_000;
const ID = /^[A-Za-z0-9_-]{16,64}$/, STAMP = /^\d{15}-[a-z0-9]{4,12}$/, TOKEN = /^[A-Za-z0-9_-]{32,128}$/;

const TABLES = [
  "CREATE TABLE IF NOT EXISTS vaults (id TEXT PRIMARY KEY, token TEXT NOT NULL, seq INTEGER NOT NULL DEFAULT 0, last TEXT NOT NULL DEFAULT '', full INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL) WITHOUT ROWID",
  'CREATE TABLE IF NOT EXISTS items (vault TEXT NOT NULL, id TEXT NOT NULL, stamp TEXT NOT NULL, data TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (vault, id)) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS items_seq ON items (vault, seq, id)',
];

class Refuse extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

const hash = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/** Which site may call this from a browser. Set ALLOWED_ORIGINS to your own, or to * for any. */
function cors(request, env) {
  const origin = request.headers.get('Origin') ?? '', allowed = (env.ALLOWED_ORIGINS || '*').split(',').map((item) => item.trim());
  const ok = allowed.includes('*') || allowed.includes(origin);
  return ok ? { 'Access-Control-Allow-Origin': allowed.includes('*') ? '*' : origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } : { Vary: 'Origin' };
}

/** A wrong token and a vault that is not there look the same from outside. */
async function open(env, id, token) {
  const vault = await env.DB.prepare('SELECT id, token, seq, full FROM vaults WHERE id = ?').bind(id).first();
  if (!vault || vault.token !== (await hash(token))) throw new Refuse(404, 'no-vault');
  return vault;
}

async function create(env, id, token) {
  if (env.ALLOW_NEW === 'false') throw new Refuse(403, 'closed');
  const made = await env.DB.prepare('INSERT OR IGNORE INTO vaults (id, token, created) VALUES (?, ?, ?)').bind(id, await hash(token), new Date().toISOString().slice(0, 10)).run();
  // Asking twice, because the first answer got lost, is fine for the same device.
  if (!made.meta.changes) await open(env, id, token);
  return { ok: true };
}

/** Items after a cursor, oldest first. A cursor is "seq:id", the last item already seen. */
async function pull(env, id, token, cursor) {
  const vault = await open(env, id, token), found = /^(\d{1,15}):([A-Za-z0-9_~-]{0,64})$/.exec(cursor || '0:');
  if (!found) throw new Refuse(400, 'bad-cursor');
  const seq = Number(found[1]), last = found[2];
  // Most checks find nothing new, and this answers them without touching the items.
  if (seq > vault.seq || (seq === vault.seq && last === '~')) return { items: [], cursor: `${vault.seq}:~`, more: false };
  const { results } = await env.DB.prepare('SELECT id, stamp, data, seq FROM items WHERE vault = ?1 AND (seq > ?2 OR (seq = ?2 AND id > ?3)) ORDER BY seq, id LIMIT ?4').bind(id, seq, last, PAGE_ITEMS + 1).all();
  let bytes = 0, count = 0;
  while (count < results.length && count < PAGE_ITEMS && (count === 0 || bytes + results[count].data.length <= PAGE_BYTES)) { bytes += results[count].data.length; count += 1; }
  const more = count < results.length, page = results.slice(0, count), end = page[page.length - 1];
  return { items: page.map(({ id: item, stamp, data }) => ({ id: item, stamp, data })), cursor: more ? `${end.seq}:${end.id}` : `${Math.max(vault.seq, end?.seq ?? 0)}:~`, more };
}

async function push(env, id, token, body) {
  const vault = await open(env, id, token), items = body?.items;
  if (!Number.isInteger(body?.after)) throw new Refuse(400, 'bad-items');
  if (vault.full) throw new Refuse(507, 'full');
  if (!Array.isArray(items) || !items.length || items.length > MAX_ITEMS) throw new Refuse(400, 'bad-items');
  for (const item of items) if (!ID.test(item?.id) || !STAMP.test(item?.stamp) || typeof item?.data !== 'string' || item.data.length > MAX_ITEM) throw new Refuse(400, 'bad-items');
  // One transaction. It only counts if the device has read everything so far (`after`), so what
  // another device wrote a moment ago is always joined in and never written over unseen.
  const mark = crypto.randomUUID();
  const [, counted] = await env.DB.batch([
    env.DB.prepare('UPDATE vaults SET seq = seq + 1, last = ?3 WHERE id = ?1 AND seq = ?2').bind(id, body.after, mark),
    env.DB.prepare('SELECT seq, last FROM vaults WHERE id = ?').bind(id),
    env.DB.prepare(`INSERT INTO items (vault, id, stamp, data, seq)
      SELECT ?1, value ->> 'id', value ->> 'stamp', value ->> 'data', (SELECT seq FROM vaults WHERE id = ?1) FROM json_each(?2) WHERE EXISTS (SELECT 1 FROM vaults WHERE id = ?1 AND last = ?3)
      ON CONFLICT (vault, id) DO UPDATE SET stamp = excluded.stamp, data = excluded.data, seq = excluded.seq`).bind(id, JSON.stringify(items.map(({ id: item, stamp, data }) => ({ id: item, stamp, data }))), mark),
  ]);
  const { seq, last } = counted.results[0] ?? {};
  if (last !== mark) throw new Refuse(409, 'behind');
  // Now and then, make sure one vault is not filling the whole database.
  if (seq % 100 === 0) {
    const size = await env.DB.prepare('SELECT SUM(LENGTH(data)) AS bytes FROM items WHERE vault = ?').bind(id).first();
    if ((size?.bytes ?? 0) > MAX_VAULT) await env.DB.prepare('UPDATE vaults SET full = 1 WHERE id = ?').bind(id).run();
  }
  return { seq };
}

/** With `after`, only if nothing was written since, so a device never erases what it has not read. */
async function remove(env, id, token, after) {
  const vault = await open(env, id, token);
  if (after !== null && Number(after) !== vault.seq) throw new Refuse(409, 'behind');
  await env.DB.batch([env.DB.prepare('DELETE FROM items WHERE vault = ?').bind(id), env.DB.prepare('DELETE FROM vaults WHERE id = ?').bind(id)]);
  return { ok: true };
}

async function readBody(request) {
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY) throw new Refuse(413, 'too-big');
  const text = await request.text();
  if (text.length > MAX_BODY) throw new Refuse(413, 'too-big');
  try { return JSON.parse(text); } catch { throw new Refuse(400, 'bad-json'); }
}

async function route(request, env) {
  const url = new URL(request.url), found = /^\/v1\/vaults\/([A-Za-z0-9_-]{16,64})(\/changes)?$/.exec(url.pathname);
  if (url.pathname === '/' && request.method === 'GET') return { name: 'lifexp-sync', version: 1 };
  if (!found) throw new Refuse(404, 'not-found');
  const [, id, changes] = found, token = (request.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
  if (!TOKEN.test(token)) throw new Refuse(404, 'no-vault');
  if (changes && request.method === 'GET') return pull(env, id, token, url.searchParams.get('since'));
  if (changes && request.method === 'POST') return push(env, id, token, await readBody(request));
  if (!changes && request.method === 'PUT') return create(env, id, token);
  if (!changes && request.method === 'DELETE') return remove(env, id, token, url.searchParams.get('after'));
  throw new Refuse(405, 'bad-method');
}

export default {
  async fetch(request, env) {
    const headers = { ...cors(request, env), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    const answer = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const copy = request.body ? request.clone() : request;
    try {
      return answer(await route(request, env));
    } catch (error) {
      if (error instanceof Refuse) return answer({ error: error.code }, error.status);
      // The very first request finds an empty database, so the tables are made then and there.
      if (/no such table/i.test(String(error?.message))) {
        try {
          await env.DB.batch(TABLES.map((sql) => env.DB.prepare(sql)));
          return answer(await route(copy, env));
        } catch (again) {
          if (again instanceof Refuse) return answer({ error: again.code }, again.status);
          error = again;
        }
      }
      console.error(String(error?.message ?? error));
      return answer({ error: 'server' }, 503);
    }
  },
};
