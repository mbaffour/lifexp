// Checks periods, what they are compared with, and the review of one. Run: node tools/test-review.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
const R = await server.ssrLoadModule('/src/utils/review.ts'), C = await server.ssrLoadModule('/src/data/challenges.ts'), D = await server.ssrLoadModule('/src/utils/day.ts');
const today = '2026-06-17'; // a Wednesday
let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('ok', name); };
const at = (day, time = '12:00:00') => `${day}T${time}.000`;
const habit = (id, more = {}) => ({ id, name: id, unit: 'times', targetCount: 1, frequency: { type: 'daily' }, status: 'active', createdAt: at('2026-05-01'), ...more });
const did = (habitId, date) => ({ id: habitId + date, habitId, date, count: 1, createdAt: at(date) });
const spent = (date, minutes, title = 'Work', categoryId = 'c') => ({ id: date + title, title, categoryId, startTime: at(date), durationMinutes: minutes });
const data = (more = {}) => ({ habits: [], habitCompletions: [], metricDefinitions: [], metricLogs: [], timeEntries: [], todoItems: [], timetableBlocks: [], xpTransactions: [], achievements: [], categories: [{ id: 'c', name: 'Admin', color: '#000' }], dayNotes: [], quests: [], settings: { weekStartsOn: 'sunday' }, ...more });

test('periods start and end where people expect', () => {
  const sunday = R.periodOf('week', today, 'sunday', today), monday = R.periodOf('week', today, 'monday', today);
  assert.deepEqual([sunday.start, sunday.end, sunday.through, sunday.days, sunday.open, sunday.label], ['2026-06-14', '2026-06-20', today, 4, true, 'This week']);
  assert.equal(monday.start, '2026-06-15');
  assert.equal(R.periodOf('month', '2026-02-11', 'sunday', today).end, '2026-02-28');
  assert.equal(R.periodOf('year', '2025-02-11', 'sunday', today).days, 365);
  assert.equal(R.periodOf('week', '2026-06-08', 'sunday', today).label, 'Last week');
  assert.equal(R.periodOf('week', '2026-01-01', 'sunday', today).label, 'Dec 28, 2025 to Jan 3, 2026');
});
test('steps go back for ever and stop at today', () => {
  const now = R.periodOf('month', today, 'sunday', today);
  assert.equal(R.stepPeriod(now, 1, 'sunday', today), undefined);
  assert.equal(R.stepPeriod(now, -1, 'sunday', today).start, '2026-05-01');
});
test('a period still going on is held against as many days, not the whole one before', () => {
  assert.deepEqual(R.periodBefore(R.periodOf('week', today, 'sunday', today)), { start: '2026-06-07', end: '2026-06-10', name: 'this point last week' });
  assert.deepEqual(R.periodBefore(R.periodOf('month', '2026-05-09', 'sunday', today)), { start: '2026-04-01', end: '2026-04-30', name: 'April' });
  // March 31 has no match in February, so it stops at the end of it.
  assert.equal(R.periodBefore(R.periodOf('month', '2026-03-31', 'sunday', '2026-03-31')).end, '2026-02-28');
});
test('chosen dates work in either order and never reach past today', () => {
  const period = R.datesPeriod('2027-01-01', '2026-06-10', today);
  assert.deepEqual([period.start, period.end, period.days], ['2026-06-10', today, 8]);
  assert.deepEqual(R.periodBefore(period), { start: '2026-06-02', end: '2026-06-09', name: 'the 8 days before' });
});
test('nothing logged says so and never prints a zero percent', () => {
  const now = R.reviewOf(data(), R.periodOf('week', today, 'sunday', today), today);
  assert.equal(now.title, 'Nothing yet this week'); assert.equal(now.before, undefined); assert.equal(now.habits.length, 0);
  assert.equal(R.reviewOf(data(), R.periodOf('month', '2026-01-01', 'sunday', today), today).title, 'A quiet month');
});
test('counts, comparison and the best day add up', () => {
  const habits = [habit('a'), habit('b')];
  const rows = [did('a', '2026-06-08'), did('a', '2026-06-09'), did('a', '2026-06-14'), did('b', '2026-06-14'), did('a', '2026-06-15'), did('b', '2026-06-16'), did('a', '2026-06-12')];
  const r = R.reviewOf(data({ habits, habitCompletions: rows, timeEntries: [spent('2026-06-14', 95), spent('2026-06-15', 30, 'work')] }), R.periodOf('week', today, 'sunday', today), today);
  // June 12 is after this point last week, so it is left out.
  assert.equal(r.now.habits, 4); assert.equal(r.before.habits, 2); assert.equal(r.now.active, 3); assert.equal(r.title, 'More logged than by this point last week');
  assert.equal(r.best.date, '2026-06-14'); assert.equal(r.words, '4 habits done and 2 h 5 min tracked, on 3 of 4 days so far.');
  assert.deepEqual(r.activities, [{ title: 'Work', minutes: 125, times: 2 }]);
  assert.deepEqual(r.series.map((day) => day.value), [2, 1, 1, 0]);
});
test('a habit that rarely happens is named once, gently, and only after a fair number of tries', () => {
  const r = R.reviewOf(data({ habits: [habit('a'), habit('b')], habitCompletions: [did('a', '2026-05-12'), ...Array.from({ length: 20 }, (_, i) => did('b', `2026-05-${String(i + 5).padStart(2, '0')}`))] }), R.periodOf('month', '2026-05-01', 'sunday', today), today);
  assert.equal(r.tight.habit.id, 'a'); assert.equal(r.habits[0].habit.id, 'b'); assert.equal(r.habits[0].cells.length, 31);
});
test('paused habits keep what was done and are never said to have missed', () => {
  const r = R.reviewOf(data({ habits: [habit('a', { status: 'paused' }), habit('gone', { status: 'archived' })], habitCompletions: [did('a', '2026-05-12')] }), R.periodOf('month', '2026-05-01', 'sunday', today), today);
  assert.deepEqual(r.habits.map((line) => [line.habit.id, line.done, line.asked]), [['a', 1, undefined]]); assert.equal(r.tight, undefined);
});
test('a year is read by month', () => {
  const r = R.reviewOf(data({ habits: [habit('a')], habitCompletions: [did('a', '2026-05-12'), did('a', '2026-06-12')] }), R.periodOf('year', today, 'sunday', today), today);
  assert.equal(r.monthly, true); assert.equal(r.series.length, 6); assert.deepEqual(r.series.slice(4).map((row) => row.value), [1, 1]);
  assert.equal(r.habits[0].cells[0].share, null);
  // Someone who began in May is not told they missed January to April.
  assert.equal(r.days, 37); assert.equal(r.since, '2026-05-12'); assert.equal(r.title, 'Your 2026 so far');
});
test('a quarter and a half year begin and end where people expect', () => {
  const q = R.periodOf('quarter', today, 'sunday', today), h = R.periodOf('half', '2025-11-02', 'sunday', today);
  assert.deepEqual([q.start, q.end, q.through, q.days, q.open, q.label], ['2026-04-01', '2026-06-30', today, 78, true, 'April to June']);
  assert.deepEqual([h.start, h.end, h.days, h.open, h.label], ['2025-07-01', '2025-12-31', 184, false, 'July to December 2025']);
  assert.equal(R.stepPeriod(q, 1, 'sunday', today), undefined); assert.equal(R.stepPeriod(q, -1, 'sunday', today).start, '2026-01-01');
  assert.equal(R.stepPeriod(h, 1, 'sunday', today).start, '2026-01-01');
  assert.deepEqual(R.periodBefore(q), { start: '2026-01-01', end: '2026-03-19', name: 'this point last quarter' });
  assert.deepEqual(R.periodBefore(h), { start: '2025-01-01', end: '2025-06-30', name: 'January to June' });
});
test('a quarter is drawn by day with a mark a month, and a year that has just begun has no marks for days to come', () => {
  const all = data({ habits: [habit('a')], habitCompletions: [did('a', '2026-05-12'), did('a', '2026-06-12')] });
  const q = R.reviewOf(all, R.periodOf('quarter', today, 'sunday', today), today), y = R.reviewOf(all, R.periodOf('year', '2027-01-05', 'sunday', '2027-01-05'), '2027-01-05');
  assert.equal(q.series.length, 78); assert.equal(q.monthly, false); assert.equal(q.cellMonths, true); assert.equal(q.habits[0].cells.length, 3);
  assert.equal(q.title, 'Your April to June so far'); assert.equal(y.habits[0].cells.length, 1);
  assert.equal(R.reviewOf(all, R.periodOf('half', today, 'sunday', today), today).series.length, 6);
});
test('metrics compare averages, with today left out of counts still going', () => {
  const metric = { id: 'm', name: 'Coffee', type: 'number', unit: 'times', logMode: 'both', archived: false };
  const log = (date, value) => ({ id: `${date}${value}`, metricId: 'm', date, value, timestamp: at(date), tags: [] });
  const r = R.reviewOf(data({ metricDefinitions: [metric], metricLogs: [log('2026-06-07', 1), log('2026-06-08', 1), log('2026-06-09', 1), log('2026-06-14', 3), log('2026-06-15', 1), log('2026-06-17', 9)] }), R.periodOf('week', today, 'sunday', today), today);
  assert.equal(r.metrics[0].average, 2); assert.equal(r.metrics[0].before, 1);
});
test('challenges and dares are remembered, and their days count as active', () => {
  const ch = (id, key, more) => ({ id, type: 'challenge', key, date: '2026-06-01', marks: [], status: 'completed', ...more });
  const quests = [ch('a', 'KEY', { doneAt: at('2026-06-15'), marks: ['2026-06-14', '2026-06-15'] }), ch('b', 'KEY', { doneAt: at('2026-06-02') }), ch('c', 'later-version', { doneAt: at('2026-06-15') }), { id: 'd', type: 'dare', title: 'Sing', date: '2026-06-16', status: 'completed' }, { id: 'e', type: 'dare', title: 'Hum', date: '2026-06-17', status: 'open' }]
    .map((row) => (row.key === 'KEY' ? { ...row, key: C.CHALLENGES.find((idea) => idea.list && !idea.cells).key } : row));
  const r = R.reviewOf(data({ quests }), R.periodOf('week', today, 'sunday', today), today);
  assert.deepEqual(r.challenges.map((row) => [row.id, row.day]), [['a', '2026-06-15']]);
  assert.equal(r.dares, 1); assert.equal(r.now.active, 3);
  const own = D.dayPlans({ ...data({ quests }) }, '2026-06-15')[0], idea = C.CHALLENGES.find((row) => row.list && !row.cells);
  assert.deepEqual([own.title, own.rows.length, own.rows[0].name, own.rows[0].value], ['Challenges', 1, `${idea.title}: ${idea.list[1]}`, 'Finished']);
  assert.deepEqual(D.dayPlans(data({ quests }), '2026-06-16')[0].rows, [{ id: 'd', name: 'Sing', value: 'Dare done' }]);
  assert.equal(D.lastDayBefore(today, data({ quests })), '2026-06-16');
});
await server.close();
console.log(`\n${n} checks passed`);
