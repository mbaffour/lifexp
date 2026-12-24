// Checks that the day's quests stay put, and that dates still being typed are refused. Run: node tools/test-quests.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
const P = await server.ssrLoadModule('/src/utils/progression.ts');
const D = await server.ssrLoadModule('/src/utils/dates.ts');
const I = await server.ssrLoadModule('/src/utils/insights.ts');
let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('ok', name); };
const at = (day) => `${day}T12:00:00.000`;
const todo = (id, day, done) => ({ id, status: done ? 'completed' : 'open', createdAt: at(D.addDaysToKey(day, -3)), completedAt: done ? at(day) : undefined });
const data = (more = {}) => ({ habits: [], habitCompletions: [], timeEntries: [], metricLogs: [], metricDefinitions: [{ id: 'm', name: 'Mood' }, { id: 'w', name: 'Water intake' }], todoItems: [], timetableBlocks: [], xpTransactions: [], categories: [], ...more });
const days = Array.from({ length: 60 }, (_, i) => D.addDaysToKey('2026-03-01', i)), keys = (quests) => quests.map((quest) => quest.key);

test('finishing the last to-do does not take its quest away', () => {
  let seen = 0;
  for (const day of days) {
    const before = keys(P.dailyQuests(data({ todoItems: [todo('a', day), todo('b', day)] }), day));
    if (!before.includes('todos2')) continue;
    seen += 1;
    const after = P.dailyQuests(data({ todoItems: [todo('a', day, true), todo('b', day, true)] }), day, before);
    assert.deepEqual(keys(after), before);
    assert.equal(after.find((quest) => quest.key === 'todos2').done, true);
  }
  assert.ok(seen > 5);
});
test('planning a block during the day does not swap a quest', () => days.forEach((day) => {
  const before = keys(P.dailyQuests(data(), day));
  assert.deepEqual(keys(P.dailyQuests(data({ timetableBlocks: [{ id: 'b', date: day, status: 'planned', createdAt: at(day) }] }), day, before)), before);
}));
test('a claimed quest stays even if the picks were lost', () => days.forEach((day) => {
  const quests = keys(P.dailyQuests(data({ xpTransactions: [{ sourceType: 'quest', sourceId: `${day}:block1`, amount: 40 }] }), day));
  assert.ok(quests.includes('block1')); assert.equal(quests.length, 3);
}));
test('a quest that can no longer be done is replaced', () => {
  const quests = P.dailyQuests(data({ metricDefinitions: [] }), '2026-03-05', ['mood', 'focus25', 'plan']);
  assert.equal(quests.length, 3); assert.ok(!keys(quests).includes('mood'));
});
test('a quest is never more than there is to do', () => assert.ok(days.every((day) => !keys(P.dailyQuests(data(), day)).some((key) => key.startsWith('habits')))));
test('days that cannot be meant are refused', () => {
  ['2026-02-31', '0002-12-20', '0202-01-01', '12025-01-01', '2026-13-01', '', null, 'x'].forEach((day) => assert.equal(D.isRealDay(day), false, String(day)));
  ['2024-02-29', '1998-06-01', '2026-12-31'].forEach((day) => assert.equal(D.isRealDay(day), true, day));
});
test('one record from the year 202 does not make a million days', () => {
  const log = { id: 'l', metricId: 'm', date: '0202-01-01', timestamp: '0202-01-01T12:00:00.000Z', value: 1, tags: [] };
  const metric = { id: 'm', name: 'Coffee', type: 'number', unit: 'cups', logMode: 'event', icon: '', color: '' };
  const started = Date.now();
  assert.ok(I.subjectsOf({ habits: [], habitCompletions: [], metricDefinitions: [metric], metricLogs: [log] }, '2026-03-01')[0].days.length < 30000);
  assert.ok(Date.now() - started < 3000);
});
console.log(n, 'checks passed');
await server.close();
