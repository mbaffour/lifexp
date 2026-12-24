import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`ok ${name}`); };
try {
  const { quickList, nameAndNumber } = await server.ssrLoadModule('/src/utils/quick.ts');
  const today = '2026-06-17'; // a Wednesday
  const habit = (id, name, more = {}) => ({ id, name, icon: 'Flame', color: '#000', status: 'active', targetCount: 1, unit: 'times', frequency: { type: 'daily' }, createdAt: '2026-01-01T12:00:00Z', kind: 'build', ...more });
  const metric = (id, name, unit, more = {}) => ({ id, name, unit, icon: 'Flame', color: '#000', type: 'number', logMode: 'both', ...more });
  const data = {
    habits: [habit('w', 'Drink water', { targetCount: 8, unit: 'cups' }), habit('e', 'Exercise'), habit('r', 'Read', { targetCount: 20, unit: 'pages' }), habit('s', 'Late-night scrolling', { kind: 'quit' })],
    metrics: [metric('kg', 'Weight', 'lbs', { logMode: 'dailySummary' }), metric('m', 'Mood', '/10', { type: 'scale' }), metric('p', 'Poop frequency', 'times'), metric('sl', 'Sleep hours', 'hours', { logMode: 'dailySummary' }), metric('wa', 'Water intake', 'cups')],
    marks: new Map([['e', new Map([[today, { count: 1, done: true, skipped: false, slips: 0 }]])]]), ctx: { off: new Set(), weekStartsOn: 'sunday', today },
    places: [{ to: '/app/reports', label: 'Review' }, { to: '/app/settings', label: 'Settings' }],
  };
  const first = (text) => quickList(text, data)[0];
  check('a name and a number, either way round', () => {
    assert.deepEqual(nameAndNumber('weight 181.2 lbs'), { name: 'weight', value: 181.2, unit: 'lbs' });
    assert.deepEqual(nameAndNumber('Gewicht 82,4'), { name: 'Gewicht', value: 82.4 });
    assert.deepEqual(nameAndNumber('2 cups of water'), { name: 'water', value: 2, unit: 'cups' });
    assert.deepEqual(nameAndNumber('mood 7/10'), { name: 'mood', value: 7 });
    assert.deepEqual(nameAndNumber('exercise'), { name: 'exercise' });
  });
  check('metrics with a number are logged', () => {
    assert.equal(first('weight 181.2').kind, 'log'); assert.equal(first('weight 181.2').value, 181.2);
    assert.equal(first('mood 7').hint, 'Log 7/10'); assert.equal(first('slept 7.5').metric.id, 'sl');
  });
  check('units are read, changed where they can be, and never guessed', () => {
    assert.equal(first('2 cups of water').kind, 'log'); assert.equal(first('2 cups of water').value, 2); assert.equal(first('2 glasses of water').value, 2);
    assert.equal(first('weight 82 kg').value, 180.78); assert.equal(first('82kg weight').value, 180.78); assert.equal(first('slept 450 min').value, 7.5); assert.equal(first('8h sleep').value, 8);
    assert.equal(first('water 500 ml').kind, 'open'); assert.equal(first('read 20 min').kind, 'go'); assert.equal(first('30 pages read').count, 30);
    assert.notEqual(first('weight 181 monday').kind, 'log'); assert.equal(first('read 0').kind, 'go');
  });
  check('a number that cannot be right opens the sheet', () => assert.equal(first('mood 70').kind, 'open'));
  check('without a number the sheet asks', () => { assert.equal(first('weight').kind, 'open'); assert.equal(first('poop').kind, 'open'); });
  check('habits: tick, add, open when done, slip', () => {
    assert.equal(first('drink').count, 1); assert.equal(first('read').count, 20); assert.equal(first('read 5').count, 5);
    assert.equal(first('gym').to, '/app/habits/e'); assert.equal(first('scrolling').kind, 'slip');
  });
  check('both kinds of water are offered', () => { const ids = quickList('2 cups of water', data).map((row) => row.id); assert.deepEqual(ids.sort(), ['h-w', 'm-wa', 'todo']); });
  check('anything else is a to-do, with its day', () => {
    const row = first('call the bank friday !'); assert.equal(row.kind, 'todo'); assert.equal(row.todo.title, 'call the bank'); assert.equal(row.todo.due, '2026-06-19');
    assert.equal(first('call mum at 5').kind, 'todo'); assert.equal(quickList('weight', data).at(-1).kind, 'todo');
  });
  check('timer, focus, note and pages', () => {
    assert.deepEqual([first('start reading').kind, first('start reading').name], ['timer', 'reading']);
    assert.equal(first('focus 50').minutes, 50); assert.equal(first('focus').minutes, 25); assert.equal(first('focus on thesis').name, 'thesis'); assert.deepEqual([first('focus thesis 45').name, first('focus thesis 45').minutes], ['thesis', 45]);
    assert.equal(first('note slept badly').text, 'slept badly'); assert.equal(first('reports').to, '/app/reports'); assert.equal(first('dark').to, '/app/settings');
  });
  check('nothing typed shows what is open today', () => assert.deepEqual(quickList('', data).map((row) => row.id), ['h-w', 'h-r']));
  console.log(`\n${passed} checks passed`);
} finally { await server.close(); }
