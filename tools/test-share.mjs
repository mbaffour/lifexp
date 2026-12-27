// Checks what a shared picture may hold. Run: node tools/test-share.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
const A = await server.ssrLoadModule('/src/share/ask.ts'), P = await server.ssrLoadModule('/src/share/picture.ts'), I = await server.ssrLoadModule('/src/utils/insights.ts');
const { addDaysToKey: plus } = await server.ssrLoadModule('/src/utils/dates.ts');
const today = '2026-06-15';
let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('ok', name); };
const metric = (id, more = {}) => ({ id, name: id, icon: 'Circle', color: '#336699', unit: 'times', type: 'number', logMode: 'both', quickLogEnabled: true, archived: false, ...more });
const log = (metricId, back, value = 1) => { const date = plus(today, -back); return { id: `${metricId}${back}`, metricId, date, value, tags: [], note: 'SECRET NOTE', timestamp: `${date}T08:00:00.000Z` }; };
const habit = (id, more = {}) => ({ id, name: id, icon: 'Circle', color: '#336699', unit: 'times', targetCount: 1, frequency: { type: 'daily' }, status: 'active', createdAt: `${plus(today, -60)}T12:00:00.000Z`, ...more });
const make = (data) => I.subjectsOf({ habits: [], habitCompletions: [], metricDefinitions: [], metricLogs: [], ...data }, today);
const one = (name, more) => make({ metricDefinitions: [metric(name, more)], metricLogs: [0, 1, 2, 3].map((back) => log(name, back, 70 + back)) })[0];

test('personal numbers are private, everyday ones are not', () => {
  for (const name of ['Weight', 'Mood', 'Stress', 'Money spent', 'Poop frequency', 'Blood pressure', 'Something new']) assert.ok(A.isPrivate(one(name)), name);
  for (const name of ['Steps', 'Water intake', 'Sleep hours', 'Pages read']) assert.ok(!A.isPrivate(one(name)), name);
});
test('habits that say something personal are private, drinking water is not', () => {
  const [pills, water, wine, read] = make({ habits: ['Take pills', 'Drink more water', 'One drink at most', 'Read'].map((name) => habit(name)) });
  assert.deepEqual([pills, water, wine, read].map(A.isPrivate), [true, false, true, false]);
});
test('a habit to break is always private', () => assert.ok(A.isPrivate({ ...one('Steps'), quit: { days: 4 } })));
test('thin data is not offered', () => {
  const [thin] = make({ metricDefinitions: [metric('Steps')], metricLogs: [log('Steps', 0), log('Steps', 1)] });
  assert.ok(!A.canShare(thin)); assert.ok(A.canShare(one('Steps')));
});
test('notes are never in a picture, and a private one says so', () => {
  const picture = P.pictureOf({ kind: 'subject', subject: one('Weight', { unit: 'kg', logMode: 'dailySummary' }), range: 30 }, today);
  assert.ok(!JSON.stringify(picture).includes('SECRET')); assert.match(picture.note, /your weight/);
});
test('awards that name a body metric are private', () => { assert.ok(A.isPrivateAward({ condition: 'poop_log_1' })); assert.ok(!A.isPrivateAward({ condition: 'streak_7' })); });
console.log(`${n} checks passed`);
await server.close();
