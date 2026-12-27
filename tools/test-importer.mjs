// Checks reading exports from other apps, using small made-up files in the same layouts. Run: node tools/test-importer.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
const { firstTarget, likely } = await server.ssrLoadModule('/src/utils/importRows.ts');
const { readExport, readDate, parseCsv, capital, similar } = await server.ssrLoadModule('/src/utils/importer.ts');
const { entriesCsv } = await server.ssrLoadModule('/src/utils/export.ts');
const { reminderFile } = await server.ssrLoadModule('/src/utils/reminders.ts');
let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('ok', name); };
const find = (parsed, name) => parsed.series.find((series) => series.name === name);

test('Daylio: mood, activities and notes', () => {
  const p = readExport('\uFEFFfull_date,date,weekday,time,mood,activities,note_title,note\n2024-03-05,March 5,Tuesday,10:30 PM,good,"reading | gym","Good day","Ran, then ""slept""<br>early"\n2024-03-04,March 4,Monday,8:05 AM,awful,gym,,\n');
  assert.equal(p.from, 'Daylio'); assert.deepEqual(find(p, 'Mood').days[0], { date: '2024-03-05', time: '22:30', value: 8 });
  assert.equal(find(p, 'gym').days.length, 2); assert.equal(find(p, 'reading').kind, 'habit');
  assert.deepEqual(p.notes, [{ date: '2024-03-05', text: 'Good day\nRan, then "slept"\nearly' }]);
});
test('Daylio activities happen, they are not promised, and names are tidied', () => {
  const p = readExport('full_date,date,weekday,time,mood,activities,note_title,note\n2024-03-05,March 5,Tuesday,10:30 PM,good,"reading | gym",,\n'), reading = find(p, 'reading'), habit = (name, more = {}) => ({ id: name, name, status: 'active', ...more });
  assert.equal(reading.happens, true); assert.equal(find(p, 'Mood').happens, undefined); assert.equal(find(readExport('Date,Meditate\n2024-03-05,2\n2024-03-04,-1\n'), 'Meditate').happens, undefined);
  assert.equal(firstTarget(reading, []), 'metric'); assert.equal(firstTarget(reading, [habit('Reading')]), 'habit'); assert.equal(firstTarget(find(p, 'Mood'), []), 'metric');
  assert.deepEqual([capital('reading'), capital('iPhone games'), capital('good sleep')], ['Reading', 'iPhone games', 'Good sleep']);
  const own = ['Read', 'Go for a walk', 'Run', 'Exercise', 'Sleep hours'].map((name) => habit(name)), like = (name) => similar(name, own)?.name;
  assert.deepEqual(['reading', 'walking', 'running', 'runs', 'exercising', 'sleep', 'red wine', 'ready meal'].map(like), ['Read', 'Go for a walk', 'Run', 'Run', 'Exercise', undefined, undefined, undefined]);
  assert.equal(likely(reading, own, []).name, 'Read'); assert.equal(likely(reading, [...own, habit('reading')], []), undefined); assert.equal(likely(find(p, 'Mood'), [habit('Moods')], []), undefined);
});
test('Daylio, older layout with the year in its own column', () => {
  const p = readExport('year,date,weekday,time,mood,activities,note\n2020,March 5,Thursday,21:10,rad,walk,\n2020,5 April,Sunday,9:00,meh,,\n');
  assert.deepEqual(find(p, 'Mood').days.map((d) => [d.date, d.value]), [['2020-03-05', 10], ['2020-04-05', 6]]);
});
test('Loop: 2 is done, 3 is a skip, and what it filled in itself is not done', () => {
  const p = readExport('Date,Meditate,Run\n2024-03-05,2,-1\n2024-03-04,1,2\n2024-03-03,3,0\n');
  assert.equal(p.from, 'Loop Habit Tracker'); assert.deepEqual(find(p, 'Meditate').days.map((d) => d.date), ['2024-03-05']); assert.deepEqual(find(p, 'Meditate').skips, ['2024-03-03']); assert.equal(find(p, 'Run').days.length, 1);
});
test('Loop with words', () => {
  const p = readExport('Date,Meditate\n2024-03-05,YES_MANUAL\n2024-03-04,YES_AUTO\n2024-03-03,SKIP\n2024-03-02,UNKNOWN\n');
  assert.equal(find(p, 'Meditate').days.length, 1); assert.equal(find(p, 'Meditate').skips.length, 1);
});
test('a sheet with columns: ticks become habits, numbers become metrics', () => {
  const p = readExport('Date;Gym;Weight\n5/3/2024;x;81,5\n14/3/2024;;81,2\n');
  assert.equal(find(p, 'Gym').kind, 'habit'); assert.deepEqual(find(p, 'Weight').days, [{ date: '2024-03-05', time: undefined, value: 81.5 }, { date: '2024-03-14', time: undefined, value: 81.2 }]); assert.equal(p.unclearDates, false);
});
test('dates that could be read either way are pointed out', () => { const csv = 'date,habit\n3/4/2024,Run\n'; const p = readExport(csv); assert.equal(p.unclearDates, true); assert.equal(find(p, 'Run').days[0].date, '2024-03-04'); assert.equal(find(readExport(csv, true), 'Run').days[0].date, '2024-04-03'); });
test('bad dates are left out and counted', () => { const p = readExport('date,habit\n2024-02-31,Run\nsoon,Run\n2024-02-01,Run\n'); assert.equal(p.unread, 2); assert.equal(find(p, 'Run').days.length, 1); assert.equal(readDate('2024-13-01'), undefined); });
test('a file with no dates says so', () => { assert.throws(() => readExport('a,b\n1,2\n'), /no date column/); assert.throws(() => readExport(''), /no date column/); });
test('line breaks inside quotes stay in one cell', () => assert.deepEqual(parseCsv('a,b\r\n"x\ny",2\r\n'), [['a', 'b'], ['x\ny', '2']]));
test('what LifeXP exports, it can read back', () => {
  const at = '2024-03-05T09:30:00.000Z';
  const csv = entriesCsv({ habits: [{ id: 'h', name: 'Run', unit: 'times' }], metricDefinitions: [{ id: 'm', name: 'Weight', unit: 'kg' }], habitCompletions: [{ habitId: 'h', date: '2024-03-05', count: 1, completedAt: at, notes: '' }, { habitId: 'h', date: '2024-03-04', count: 0, skipped: true }], metricLogs: [{ metricId: 'm', date: '2024-03-05', timestamp: at, value: 80.5, tags: [], note: '=1+1' }], timeEntries: [], dayNotes: [{ date: '2024-03-05', text: 'Hello, world' }] });
  assert.ok(csv.includes(`"'=1+1"`));
  const p = readExport(csv); assert.equal(find(p, 'Run').days.length, 1); assert.equal(find(p, 'Run').skips.length, 1); assert.equal(find(p, 'Weight').kind, 'metric'); assert.equal(find(p, 'Weight').days[0].value, 80.5); assert.deepEqual(p.notes, [{ date: '2024-03-05', text: 'Hello, world' }]);
});
test('a calendar reminder repeats on the days of the habit', () => {
  const file = reminderFile({ id: 'h', name: 'Gym, legs; and a very long name that will not fit on a single line of the file, not even close', time: '07:30', frequency: { type: 'specificDays', days: [1, 3] }, url: 'https://x.y/#/app/habits' });
  assert.match(file, /RRULE:FREQ=WEEKLY;BYDAY=MO,WE\r\n/); assert.match(file, /DTSTART:\d{8}T073000\r\n/); assert.match(file, /SUMMARY:Gym\\, legs\\;/); assert.ok(file.split('\r\n').every((line) => Buffer.byteLength(line) <= 75));
});
console.log(`\n${n} checks passed`);
await server.close();
