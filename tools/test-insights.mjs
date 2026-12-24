// Checks the analytics maths. Run: node tools/test-insights.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
const I = await server.ssrLoadModule('/src/utils/insights.ts');
const { addDaysToKey: plus } = await server.ssrLoadModule('/src/utils/dates.ts');
const today = '2026-06-15';
let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('ok', name); };
const metric = (id, more = {}) => ({ id, name: id, icon: '', color: '', unit: 'times', type: 'number', logMode: 'both', quickLogEnabled: true, archived: false, ...more });
const log = (metricId, back, value = 1, hour = 8, tags = []) => { const date = plus(today, -back); return { id: Math.random() + '', metricId, date, value, tags, note: '', timestamp: new Date(`${date}T${String(hour).padStart(2, '0')}:00:00`).toISOString() }; };
const habit = (id, back) => ({ id, name: id, icon: '', color: '', unit: 'times', targetCount: 1, frequency: { type: 'daily' }, status: 'active', createdAt: `${plus(today, -back)}T12:00:00.000Z` });
const done = (habitId, back, skipped = false) => ({ habitId, date: plus(today, -back), count: 1, skipped });
const make = (data) => I.subjectsOf({ habits: [], habitCompletions: [], metricDefinitions: [], metricLogs: [], ...data }, today);
const stat = (subject, range, label) => I.statsFor(subject, range, today).find((row) => row.label === label);
const lbs = { unit: 'lbs', logMode: 'dailySummary' }, scale = { type: 'scale', unit: '/10' };

test('two weigh-ins in a day are averaged, never added', () => {
  const [w] = make({ metricDefinitions: [metric('Weight', lbs)], metricLogs: [log('Weight', 0, 180), log('Weight', 0, 182)] });
  assert.deepEqual(w.days, [{ date: today, value: 181 }]);
});
test('poops add up in a day, and a day with other logs but none counts as 0', () => {
  const [p] = make({ metricDefinitions: [metric('Poop frequency'), metric('Mood', scale)], metricLogs: [log('Poop frequency', 3), log('Poop frequency', 3), log('Mood', 2, 6), log('Poop frequency', 1)] });
  assert.deepEqual(p.days.map((d) => d.value), [2, 0, 1]);
});
test('a day when nothing at all was logged is left out, not counted as 0', () => {
  const [p] = make({ metricDefinitions: [metric('Poop frequency')], metricLogs: [log('Poop frequency', 9), log('Poop frequency', 1)] });
  assert.equal(p.days.length, 2); assert.equal(stat(p, 30, 'A day, on average').value, '1');
});
test('today does not drag an average down while it is still going', () => {
  const [p] = make({ metricDefinitions: [metric('Coffee')], metricLogs: [log('Coffee', 2, 3), log('Coffee', 1, 3), log('Coffee', 0, 1)] });
  assert.equal(stat(p, 7, 'A day, on average').value, '3');
});
test('a missing night of sleep is unknown, not 0 hours', () => {
  const [s] = make({ metricDefinitions: [metric('Sleep', { unit: 'hours', logMode: 'dailySummary' }), metric('Mood', scale)], metricLogs: [log('Sleep', 2, 8), log('Mood', 1, 5), log('Sleep', 0, 6)] });
  assert.equal(stat(s, 7, 'A day, on average').value, '7 hours');
});
test('weight change and weekly rate have the right sign', () => {
  const [w] = make({ metricDefinitions: [metric('Weight', { ...lbs, targetMax: 175 })], metricLogs: Array.from({ length: 29 }, (_, i) => log('Weight', 28 - i, 184 - i / 7)) });
  assert.equal(stat(w, 30, 'Change').value, '−4 lbs'); assert.equal(stat(w, 30, 'Change').note, 'About 1 lb down a week'); assert.equal(stat(w, 30, 'Goal').note, '5 lbs to go');
});
test('no weekly rate from a few readings', () => {
  const [w] = make({ metricDefinitions: [metric('Weight', lbs)], metricLogs: [log('Weight', 20, 180), log('Weight', 1, 170)] });
  assert.equal(stat(w, 30, 'Change').note, undefined);
});
test('usual time, last one and longest wait', () => {
  const [p] = make({ metricDefinitions: [metric('Poop frequency')], metricLogs: [log('Poop frequency', 8, 1, 7), log('Poop frequency', 7, 1, 8), log('Poop frequency', 4, 1, 9), log('Poop frequency', 3, 1, 7), log('Poop frequency', 2, 1, 20)] });
  assert.equal(stat(p, 30, 'Usual time').value, 'Morning'); assert.equal(stat(p, 30, 'Last one').value, '2 days ago'); assert.equal(stat(p, 30, 'Longest wait').value, '3 days');
});
test('daily totals say nothing about the time of day', () => assert.equal(I.usualTime(Array.from({ length: 9 }, (_, i) => log('x', i, 2, 8, ['daily-summary']))), undefined));
test('stool types are counted, and logs without one are ignored', () => assert.deepEqual(I.stoolCounts([log('p', 1, 1, 8, ['event', 'type:4']), log('p', 1, 1, 8, ['type:4']), log('p', 1), log('p', 1, 1, 8, ['type:7'])]), [0, 0, 0, 2, 0, 0, 1]));
test('a new habit is judged on the days it has existed', () => {
  const [h] = make({ habits: [habit('Floss', 4)], habitCompletions: [done('Floss', 4), done('Floss', 3), done('Floss', 1)] });
  assert.deepEqual([stat(h, 30, 'Done').value, stat(h, 30, 'Done').note], ['75%', '3 of 4']);
});
test('a skip or an unfinished today does not break a streak', () => {
  const [h] = make({ habits: [habit('Floss', 5)], habitCompletions: [done('Floss', 4), done('Floss', 3), done('Floss', 2, true), done('Floss', 1)] });
  assert.equal(stat(h, 30, 'Streak').value, '3 days');
});
test('one tap is for counted things only', () => {
  assert.equal(I.isTap(metric('Poop frequency')), true); assert.equal(I.isTap(metric('Weight', lbs)), false); assert.equal(I.isTap(metric('Mood', scale)), false); assert.equal(I.isTap(metric('Caffeine', { unit: 'mg' })), false);
});
const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
test('a real link is found, with the right numbers', () => {
  const next = seeded(7), habitCompletions = [], metricLogs = [];
  for (let i = 1; i <= 40; i++) { const did = i % 2 === 0; if (did) habitCompletions.push(done('Exercise', i)); metricLogs.push(log('Mood', i, (did ? 8 : 5) + Math.round(next()))); }
  const [p] = I.patterns(make({ habits: [habit('Exercise', 40)], habitCompletions, metricDefinitions: [metric('Mood', scale)], metricLogs }), today);
  assert.match(p.text, /^On days you do “Exercise”, Mood averages 8\.\d\/10\. On other days it is 5\.\d\/10\.$/); assert.equal(p.note, '20 days against 20');
});
test('random logs almost never produce a pattern', () => {
  let false_ = 0;
  for (let run = 1; run <= 40; run++) {
    const next = seeded(run * 991), names = ['Aa', 'Bb', 'Cc', 'Dd', 'Ee', 'Ff'], metricLogs = [], habitCompletions = [], hs = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'];
    for (let i = 1; i <= 60; i++) { names.forEach((m) => metricLogs.push(log(m, i, 1 + Math.floor(next() * 10)))); hs.forEach((h) => { if (next() > 0.5) habitCompletions.push(done(h, i)); }); }
    false_ += I.patterns(make({ habits: hs.map((h) => habit(h, 60)), habitCompletions, metricDefinitions: names.map((m) => metric(m, scale)), metricLogs }), today).length;
  }
  assert.ok(false_ <= 4, `${false_} in 40 runs`);
});
test('the same thing tracked twice is not a pattern', () => {
  const metricLogs = [], habitCompletions = [];
  for (let i = 1; i <= 40; i++) { if (i % 2) habitCompletions.push(done('Drink water', i)); metricLogs.push(log('Water intake', i, i % 2 ? 8 : 2)); }
  assert.equal(I.patterns(make({ habits: [habit('Drink water', 40)], habitCompletions, metricDefinitions: [metric('Water intake', { unit: 'cups' })], metricLogs }), today).length, 0);
});
console.log(`\n${n} checks passed`);
await server.close();
