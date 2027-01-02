// Checks the pure part of undo: joining changes, telling a step taken back, and what a step is called. Run: node tools/test-undo.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
const U = await server.ssrLoadModule('/src/utils/undo.ts');
let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('ok', name); };
const op = (table, key, before, after) => ({ table, key, before, after }), day = '2027-01-02';
const names = { habits: new Map([['h', { id: 'h', name: 'Read' }]]), metrics: new Map([['w', { id: 'w', name: 'Weight', type: 'number', unit: 'lbs' }], ['p', { id: 'p', name: 'Pees', type: 'number', unit: 'times' }]]) };
const say = (...ops) => U.say(ops, names, day);
const tick = (more = {}) => ({ id: 'c', habitId: 'h', date: day, count: 1, ...more }), log = (more = {}) => ({ id: 'l', metricId: 'w', date: day, value: 181, tags: [], note: '', ...more });
const todo = (more = {}) => ({ id: 't', title: 'Call mum', status: 'open', ...more });

test('first before, last after', () => {
  const ops = [];
  U.add(ops, op('todoItems', 't', todo(), todo({ title: 'a' }))); U.add(ops, op('todoItems', 't', todo({ title: 'a' }), todo({ title: 'b' })));
  assert.equal(ops.length, 1); assert.equal(ops[0].before.title, 'Call mum'); assert.equal(ops[0].after.title, 'b');
  U.add(ops, op('todoItems', 't', todo({ title: 'b' }), todo())); assert.equal(ops.length, 0);
});
test('a new time alone is no change', () => assert.equal(U.add([], op('todoItems', 't', todo({ updatedAt: 'a' }), todo({ updatedAt: 'b' }))).length, 0));
test('totals add up', () => {
  const ops = []; for (const by of [10, 5, -15]) U.add(ops, { table: 'userStats', key: 'totalXP', by });
  assert.equal(ops.length, 0);
});
test('one step is another taken back', () => {
  const made = [op('metricLogs', 'l', undefined, log()), { table: 'userStats', key: 'totalXP', by: 4 }];
  assert.ok(U.inverse([op('metricLogs', 'l', log(), undefined)], made));
  assert.ok(!U.inverse([op('metricLogs', 'l', log({ value: 2 }), undefined)], made));
  assert.ok(!U.inverse([{ table: 'userStats', key: 'totalXP', by: -4 }], [{ table: 'userStats', key: 'totalXP', by: 4 }]));
});
test('newer steps on the same record, but not on the totals', () => {
  const a = { ops: [op('metricLogs', 'l', undefined, log()), { table: 'userStats', key: 'totalXP', by: 4 }] }, b = { ops: [op('metricLogs', 'm', undefined, log()), { table: 'userStats', key: 'totalXP', by: 4 }] }, c = { ops: [op('metricLogs', 'l', log(), log({ note: 'x' }))] };
  assert.deepEqual(U.newer([a, b, c], a), [c]); assert.deepEqual(U.newer([a, b], a), []); c.off = 1; assert.deepEqual(U.newer([a, b, c], a), []);
});
test('what it is called', () => {
  assert.equal(say(op('habitCompletions', 'c', undefined, tick())), 'Logged Read');
  assert.equal(say(op('habitCompletions', 'c', undefined, tick({ date: '2027-01-01', count: 3 }))), 'Logged Read ×3 for yesterday');
  assert.equal(say(op('habitCompletions', 'c', undefined, tick({ skipped: true }))), 'Skipped Read');
  assert.equal(say(op('metricLogs', 'l', undefined, log())), 'Logged Weight, 181 lbs');
  assert.equal(say(op('metricLogs', 'l', log(), log({ value: 180 }))), 'Changed Weight from 181 lbs to 180 lbs');
  assert.equal(say(op('metricLogs', 'l', undefined, log({ metricId: 'p', value: 1 }))), 'Logged Pees');
  assert.equal(say(op('metricLogs', 'l', undefined, log({ metricId: 'p', value: 1 })), op('metricLogs', 'm', undefined, log({ metricId: 'p', value: 1 }))), 'Logged Pees ×2');
  assert.equal(say(op('habits', 'h', { name: 'Read', status: 'active' }, undefined), op('habitCompletions', 'c', tick(), undefined)), 'Deleted the habit Read');
  assert.equal(say(op('metricDefinitions', 'w', { name: 'Weight' }, undefined), op('metricLogs', 'l', log(), undefined)), 'Deleted Weight and its entries');
  assert.equal(say(op('metricDefinitions', 'm', undefined, { name: 'Meals' }), op('metricLogs', 'l', undefined, log({ metricId: 'm', value: 2 })), op('metricLogs', 'm', undefined, log())), 'Logged Meals, Weight');
  assert.equal(say(op('todoItems', 't', todo(), todo({ status: 'completed' })), op('todoItems', 'u', undefined, todo({ id: 'u', follows: 't' }))), 'Finished Call mum');
  assert.equal(say(op('todoItems', 't', todo(), undefined)), 'Deleted the to-do Call mum');
  assert.equal(say(op('categories', 'x', { name: 'Home' }, undefined), op('todoItems', 't', todo(), todo({ categoryId: 'y' }))), 'Deleted the category Home');
  assert.equal(say(op('settings', 'theme', 'dark', 'light')), 'Changed the settings');
  assert.equal(say(op('xpTransactions', 'x', undefined, { reason: 'Quest: Three habits' })), 'Quest: Three habits');
  assert.equal(say(op('habitCompletions', 'c', undefined, tick()), op('metricLogs', 'l', undefined, log())), 'Logged 2 things');
});
console.log(`${n} undo checks passed`);
await server.close();
