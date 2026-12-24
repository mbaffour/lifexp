// Checks repeating to-dos, quick add and the running timers. Run: node tools/test-todos.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
const T = await server.ssrLoadModule('/src/utils/todos.ts');
const C = await server.ssrLoadModule('/src/utils/timer.ts');
const today = '2026-06-17'; // a Wednesday
let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('ok', name); };
const quick = (text, want) => assert.deepEqual(T.parseQuick(text, today), want);

test('a late repeat comes back in the future, not late again', () => {
  assert.equal(T.nextDue('2026-06-10', 'daily', today), '2026-06-18');
  assert.equal(T.nextDue('2026-06-01', 'weekly', today), '2026-06-22'); // still a Monday
  assert.equal(T.nextDue('2026-03-05', 'monthly', today), '2026-07-05');
});
test('done early, the next one follows the date it was for', () => { assert.equal(T.nextDue('2026-06-19', 'weekly', today), '2026-06-26'); assert.equal(T.nextDue('2026-06-19', 'daily', today), '2026-06-20'); });
test('weekdays skip the weekend', () => assert.equal(T.nextDue('2026-06-19', 'weekdays', '2026-06-19'), '2026-06-22'));
test('the 31st stays the 31st', () => {
  assert.equal(T.nextDue('2026-01-31', 'monthly', '2026-01-31'), '2026-02-28');
  assert.equal(T.nextDue('2026-02-28', 'monthly', '2026-02-28', '2026-01-31'), '2026-03-31');
  assert.equal(T.nextDue('2024-02-29', 'yearly', '2024-02-29'), '2025-02-28');
});
test('quick add reads the end of the line', () => {
  quick('Call the bank tomorrow', { title: 'Call the bank', due: '2026-06-18' });
  quick('Bins every monday', { title: 'Bins', due: '2026-06-22', repeat: 'weekly' });
  quick('Pay rent friday every month !!', { title: 'Pay rent', due: '2026-06-19', repeat: 'monthly', priority: 'urgent' });
  quick('Dentist in 2 weeks !', { title: 'Dentist', due: '2026-07-01', priority: 'high' });
  quick('Report by Thursday', { title: 'Report', due: '2026-06-18' });
  quick('Water plants every day', { title: 'Water plants', repeat: 'daily' });
  quick('Gym on Wednesday', { title: 'Gym', due: '2026-06-24' });
});
test('quick add leaves ordinary words alone', () => {
  for (const title of ['Buy Friday mug', 'Tomorrow', 'friday', 'Watch the sun', 'Ask who sat', 'Read monologue', 'Plan the money', 'Finish it!', 'Buy 2% milk']) quick(title, { title });
});
test('left over, today, later and someday', () => {
  const todo = (id, dueDate, more = {}) => ({ id, dueDate, status: 'open', priority: 'normal', createdAt: id, ...more });
  const s = T.sortTodos([todo('a', '2026-06-10'), todo('b', today, { priority: 'low' }), todo('c', today, { priority: 'urgent' }), todo('d', '2026-06-20'), todo('e'), todo('f', '2026-06-10', { status: 'completed', completedAt: `${today}T10:00:00` })], today, (at) => at.slice(0, 10));
  assert.deepEqual([s.left, s.today, s.later, s.someday, s.doneToday].map((list) => list.map((item) => item.id).join('')), ['a', 'cb', 'd', 'e', 'f']);
});
test('days named the way people say them', () => assert.deepEqual([0, 1, -1, 2, 6, 7].map((by) => T.dayWord(`2026-06-${17 + by}`, today)), ['Today', 'Tomorrow', 'Yesterday', 'Friday', 'Tuesday', 'Wed, Jun 24']));
test('days to copy a plan from', () => assert.deepEqual(T.daysToCopy([{ date: '2026-06-10' }, { date: '2026-06-15' }, { date: '2026-06-20' }], today), ['2026-06-15', '2026-06-10']));
test('timers read the clock', () => {
  const now = 1e12, focus = { phase: 'focus', endAt: now + 90000, left: 5 };
  assert.equal(C.focusLeft(focus, now), 90); assert.equal(C.focusLeft(focus, now + 1e9), 0); assert.equal(C.focusLeft({ ...focus, phase: 'paused' }, now), 5);
  assert.equal(C.stopwatchSeconds({ elapsed: 60, running: true, start: new Date(now).toISOString() }, now + 30000), 90);
  assert.deepEqual([C.clock(65), C.clock(3725), C.spell(45), C.spell(120), C.spell(105)], ['01:05', '1:02:05', '45 min', '2 h', '1 h 45 min']);
});
console.log(`\n${n} checks passed`);
await server.close();
