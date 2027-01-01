// Checks challenges, bingo cards and the dare of the day. Run: node --no-warnings tools/test-challenges.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
const C = await server.ssrLoadModule('/src/utils/challenges.ts');
const { CHALLENGES, DARES, GROUPS } = await server.ssrLoadModule('/src/data/challenges.ts');
const P = await server.ssrLoadModule('/src/utils/progression.ts');
const D = await server.ssrLoadModule('/src/utils/dates.ts');
const M = await server.ssrLoadModule('/src/sync/merge.ts');
const Icons = (await import('node:fs')).readFileSync('src/components/Icon.tsx', 'utf8');
let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('ok', name); };
const T = '2026-06-10', back = (k) => D.addDaysToKey(T, -k), at = (day) => `${day}T12:00:00.000`;
const METRICS = ['Mood', 'Sleep hours', 'Water intake'].map((name) => ({ id: name, name }));
const data = (more = {}) => ({ habits: [], habitCompletions: [], timeEntries: [], metricLogs: [], metricDefinitions: METRICS, todoItems: [], timetableBlocks: [], xpTransactions: [], categories: [], dayNotes: [], ...more });
const row = (key, from, marks = [], more = {}) => ({ id: `ch_${key}_${from}`, type: 'challenge', key, title: key, description: '', xpReward: 100, coinReward: 0, status: 'open', date: from, marks, createdAt: at(from), ...more });
const log = (metricId, date, value = 1) => ({ id: `${metricId}${date}${Math.random()}`, metricId, date, value, tags: [] });
const state = (r, more, day = T) => C.stateOf(r, data(more), day);

test('the catalogue is sound', () => {
  assert.ok(CHALLENGES.length >= 80); assert.equal(new Set(CHALLENGES.map((c) => c.key)).size, CHALLENGES.length); assert.equal(new Set(CHALLENGES.map((c) => c.title)).size, CHALLENGES.length);
  for (const c of CHALLENGES) {
    assert.ok(GROUPS.includes(c.group), c.key); assert.ok(new RegExp(`\\b${c.icon},`).test(Icons), `${c.icon} of ${c.key}`);
    assert.ok(c.goal > 0 && c.text.length < 90 && /[.?!]$/.test(c.text), c.key); assert.ok(C.worth(c) >= 50 && C.worth(c) <= 450, c.key);
    if (c.list) assert.ok(c.list.length === c.goal && new Set(c.list).size === c.goal, c.key);
    if (c.cells) { assert.equal(new Set(c.cells).size, 16, c.key); assert.ok(c.cells.every((cell) => cell.length <= 32), c.key); }
  }
  assert.equal(new Set(DARES).size, DARES.length); assert.ok(DARES.length >= 90);
});
test('a tick a day, gaps cost nothing', () => {
  const s = state(row('kind7', back(9), [back(9), back(5), back(1)]));
  assert.equal(s.value, 3); assert.equal(s.today, false); assert.equal(s.ready, false); assert.equal(s.task, s.idea.list[3]);
});
test('ticked today still shows what today was', () => {
  const s = state(row('kind7', back(2), [back(2), T]));
  assert.equal(s.today, true); assert.equal(s.task, s.idea.list[1]);
});
test('the last one finishes it, and the same day twice is one', () => {
  assert.equal(state(row('bed3', back(2), [back(2), back(2), T])).ready, false);
  const s = state(row('bed3', back(2), [back(2), back(1), T])); assert.equal(s.ready, true); assert.equal(s.value, 3);
});
test('a mark from the future does not count yet', () => assert.equal(state(row('bed3', T, [T, D.addDaysToKey(T, 1)])).value, 1));
test('logs count from the day it began', () => {
  const s = state(row('moods7', back(2)), { metricLogs: [log('Mood', back(3)), log('Mood', back(2)), log('Mood', back(2)), log('Mood', T)] });
  assert.equal(s.value, 2); assert.equal(s.today, true); assert.equal(s.byLogs, true);
});
test('sleep needs seven hours, water six cups in all', () => {
  assert.equal(state(row('sleep7', back(2)), { metricLogs: [log('Sleep hours', back(1), 6.5), log('Sleep hours', T, 7)] }).value, 1);
  assert.equal(state(row('water7', T), { metricLogs: Array.from({ length: 6 }, () => log('Water intake', T, 1)) }).value, 1);
  assert.equal(state(row('water7', T), { metricLogs: [log('Water intake', T, 5)] }).value, 0);
});
test('a total has a last day, and then it is over', () => {
  const time = (day, minutes) => ({ id: day, startTime: at(day), durationMinutes: minutes });
  const r = row('focus300', back(6)); assert.equal(state(r, { timeEntries: [time(back(6), 200), time(T, 99)] }).ready, false); assert.equal(state(r, { timeEntries: [time(back(6), 200), time(T, 99)] }).over, false);
  assert.equal(state(r, { timeEntries: [time(back(6), 200), time(T, 120)] }).ready, true);
  const late = state(row('focus300', back(7)), { timeEntries: [time(back(6), 200), time(T, 120)] }); assert.equal(late.over, true); assert.equal(late.value, 200);
});
test('habits: two a day, and all that were due', () => {
  const habit = (id) => ({ id, name: id, status: 'active', frequency: { type: 'daily' }, targetCount: 1, createdAt: at(back(20)) }), done = (habitId, date) => ({ id: habitId + date, habitId, date, count: 1, target: 1, createdAt: at(date) });
  const more = { habits: [habit('a'), habit('b')], habitCompletions: [done('a', back(1)), done('b', back(1)), done('a', T)] };
  assert.equal(state(row('double7', back(3)), more).value, 1); assert.equal(state(row('clean5', back(3)), more).value, 1); assert.equal(state(row('habits25', back(3)), more).value, 3);
});
test('planning tomorrow counts on the day it was planned', () => assert.equal(state(row('plan5', back(1)), { todoItems: [{ id: 't', createdAt: at(back(1)), dueDate: T }, { id: 'u', createdAt: at(back(1)), dueDate: back(1) }] }).value, 1));
test('bingo: a line wins, whichever way, and cards differ', () => {
  const id = `ch_bingo-out_${T}`, order = C.cardOrder(id);
  assert.deepEqual([...order].sort((a, b) => a - b), Array.from({ length: 16 }, (_, i) => i)); assert.notDeepEqual(order, C.cardOrder('other'));
  const card = (places) => state(row('bingo-out', T, places.map((p) => `${order[p]}@${T}`)));
  for (const line of [[0, 1, 2, 3], [1, 5, 9, 13], [0, 5, 10, 15], [3, 6, 9, 12]]) { const s = card(line); assert.equal(s.ready, true); assert.deepEqual(s.card.flatMap((c, i) => (c.inLine ? [i] : [])), line); }
  const near = card([0, 1, 2, 4, 5, 6]); assert.equal(near.ready, false); assert.equal(near.value, 3);
});
test('ticks and dares are days somebody showed up', () => {
  const quests = [row('bed3', back(2), [back(2)]), row('bingo-out', back(1), [`12@${back(1)}`]), { id: `dare_${T}`, type: 'dare', status: 'completed', date: T }, { id: 'old', type: 'daily', status: 'open', date: back(9) }, { id: `dare_${back(5)}`, type: 'dare', status: 'open', date: back(5) }];
  assert.deepEqual([...P.activityDates(data({ quests }))].sort(), [back(2), back(1), T]);
  assert.equal(P.buildContext(data({ quests }), T).streak.current, 3);
});
test('finishing them climbs a mastery track', () => {
  const quests = [row('bed3', back(2), [], { status: 'completed' }), row('sky3', T)];
  assert.equal(P.masteryTracks(P.buildContext(data({ quests }), T)).find((t) => t.id === 'challenges').value, 1);
});
test('what is going on or cannot be done is not offered', () => {
  const free = C.choices([row('bed3', T), row('sky3', back(9), [], { status: 'completed' })], data({ metricDefinitions: [] })).map((c) => c.key);
  assert.ok(!free.includes('bed3') && free.includes('sky3') && !free.includes('moods7') && !free.includes('clean5') && free.includes('notes7'));
});
test('the picks differ by day and by kind, and leave out what was done', () => {
  const quests = CHALLENGES.slice(0, 40).map((c) => row(c.key, back(9), [], { status: 'completed' })), picks = C.pickedFor(quests, data(), T);
  assert.equal(picks.length, 6); assert.equal(new Set(picks.map((c) => c.group)).size, 6);
  assert.notDeepEqual(C.pickedFor([], data(), T).map((c) => c.key), C.pickedFor([], data(), back(1)).map((c) => c.key));
});
test('no dare comes back before all have been', () => {
  const seen = Array.from({ length: DARES.length }, (_, i) => C.dareOn([], D.addDaysToKey('2026-12-01', i)).title);
  assert.equal(new Set(seen).size, DARES.length);
  for (let i = 0; i < 30; i += 1) { const day = D.addDaysToKey(T, i); assert.notEqual(C.otherDare(day), C.dareOn([], day).title); }
});
test('one from a newer version is left alone', () => { assert.equal(state(row('not-yet', T)), null); assert.equal(C.openChallenges([row('not-yet', T), row('bed3', T)], data(), T).length, 1); });
test('two devices: ticks of both are kept, and finished stays finished', () => {
  const base = row('kind7', back(3), [back(3)], { updatedAt: '1' });
  const both = M.mergeRow('quests', base, { ...base, marks: [back(3), back(2)], updatedAt: '2' }, { ...base, marks: [back(3), T], updatedAt: '3' }, false);
  assert.deepEqual([...both.marks].sort(), [back(3), back(2), T].sort());
  const done = M.mergeRow('quests', base, { ...base, status: 'completed', doneAt: 'x', updatedAt: '2' }, { ...base, marks: [], updatedAt: '3' }, false);
  assert.equal(done.status, 'completed'); assert.equal(done.doneAt, 'x');
  const dare = { id: 'dare_1', type: 'dare', title: 'A', status: 'open' };
  const met = M.mergeRow('quests', null, { ...dare, status: 'completed', title: 'A', updatedAt: '1' }, { ...dare, title: 'B', swapped: true, updatedAt: '2' }, false);
  assert.equal(met.status, 'completed'); assert.equal(met.title, 'A');
});
console.log(`${n} checks passed`);
await server.close();
