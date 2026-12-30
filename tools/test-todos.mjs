// Checks repeating to-dos, quick add and the running timers. Run: node tools/test-todos.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
const T = await server.ssrLoadModule('/src/utils/todos.ts');
const C = await server.ssrLoadModule('/src/utils/timer.ts');
const today = '2026-06-17'; // a Wednesday
let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('ok', name); };
const quick = (text, want, more) => assert.deepEqual(T.parseQuick(text, today, more), want, text);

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
test('quick add reads dates the way people write them', () => {
  const due = (text, title, day, more) => quick(text, { title, due: day }, more);
  due('return books next friday', 'return books', '2026-06-26'); due('return books this friday', 'return books', '2026-06-19'); due('Call mum next wednesday', 'Call mum', '2026-06-24');
  due('Call mum next sunday', 'Call mum', '2026-06-28', { weekStartsOn: 'monday' }); due('Call mum next sunday', 'Call mum', '2026-06-21', { weekStartsOn: 'sunday' });
  for (const day of ['sep 15', '15 sep', 'september 15th', '15th of September', 'Sep 15, 2026', '15 september 2026', 'tuesday sep 15', '9/15', '2026-09-15', '15/9', '9/15/26', '15.9.2026']) due(`lab report due ${day}`, 'lab report', '2026-09-15');
  due('submit form 9/20', 'submit form', '2026-09-20'); due('submit form 20/9', 'submit form', '2026-09-20');
  due('Dentist 3/4', 'Dentist', '2027-03-04'); due('Dentist 3/4', 'Dentist', '2027-04-03', { dateFormat: 'dd/MM/yyyy' }); due('Dentist on 9/10', 'Dentist', '2026-09-10');
  due('Call bob, tomorrow', 'Call bob', '2026-06-18'); due('Post it the day after tomorrow', 'Post it', '2026-06-19'); due('Buy cake for friday', 'Buy cake', '2026-06-19');
  due('pay rent on the 1st', 'pay rent', '2026-07-01'); due('pay rent on the 31st', 'pay rent', '2026-07-31'); due('pay rent by the 17th', 'pay rent', today);
  due('water plants in 3 days', 'water plants', '2026-06-20'); due('see Ann in 2 weeks', 'see Ann', '2026-07-01'); due('see Ann in two weeks', 'see Ann', '2026-07-01'); due('see Ann in a month', 'see Ann', '2026-07-17');
  due('plan trip next week', 'plan trip', '2026-06-22'); due('plan trip next month', 'plan trip', '2026-07-01'); due('clean the shed this weekend', 'clean the shed', '2026-06-20'); due('clean the shed next weekend', 'clean the shed', '2026-06-27'); due('wash up tonight', 'wash up', today); due('invoice by the end of the month', 'invoice', '2026-06-30');
  due('Leap day party feb 29', 'Leap day party', '2028-02-29'); due('Taxes jan 5', 'Taxes', '2027-01-05'); due('Call mum tomorrow evening', 'Call mum in the evening', '2026-06-18');
});
test('and times', () => {
  const at = (text, title, due, time, more) => quick(text, { title, due, time }, more);
  at('meeting tuesday 3pm', 'meeting', '2026-06-23', '15:00'); at('meeting tuesday at 3:30 pm', 'meeting', '2026-06-23', '15:30'); at('meeting at 3pm on tuesday', 'meeting', '2026-06-23', '15:00');
  at('call mum at 6pm', 'call mum', today, '18:00'); at('call mum at 6pm', 'call mum', today, '18:00', { now: '12:00' }); at('call mum at 6pm', 'call mum', '2026-06-18', '18:00', { now: '19:00' });
  at('take pill at 1am', 'take pill', today, '01:00', { now: '22:00' });
  at('train 18:30', 'train', today, '18:30'); at('lunch with Jo noon', 'lunch with Jo', today, '12:00'); at('call at 5:30', 'call', today, '17:30'); at('call at 5:30', 'call', today, '05:30', { clock24: true }); at('call mum at 8 tonight', 'call mum', today, '20:00'); at('call mum tonight at 8', 'call mum', today, '20:00');
  at('call mum tomorrow at 5', 'call mum', '2026-06-18', '17:00'); at('call mum at 5 tomorrow', 'call mum', '2026-06-18', '17:00'); at('dentist friday at 9', 'dentist', '2026-06-19', '09:00'); at('dinner with Jo friday at 8', 'dinner with Jo', '2026-06-19', '20:00'); at('call mum tomorrow at 5', 'call mum', '2026-06-18', '05:00', { clock24: true }); at('remind me to call mum tomorrow at 12', 'call mum', '2026-06-18', '12:00');
  at('Sprint review sep 18 14:00', 'Sprint review', '2026-09-18', '14:00'); at('brunch sat 11am', 'brunch', '2026-06-20', '11:00');
});
test('and repeats', () => {
  quick('laundry every 2 weeks', { title: 'laundry', repeat: 'weekly', every: 2 }); quick('laundry every other friday', { title: 'laundry', repeat: 'weekly', every: 2, due: '2026-06-19' }); quick('laundry every second week', { title: 'laundry', repeat: 'weekly', every: 2 });
  quick('stand up every weekday at 9am', { title: 'stand up', repeat: 'weekdays', time: '09:00', due: today }); quick('water cactus every 10 days', { title: 'water cactus', repeat: 'daily', every: 10 }); quick('backup every month on the 1st', { title: 'backup', repeat: 'monthly', due: '2026-07-01' }); quick('rent on the 1st of every month', { title: 'rent', repeat: 'monthly', due: '2026-07-01' });
  quick('yoga on mondays', { title: 'yoga', repeat: 'weekly', due: '2026-06-22' }); quick('stretch every morning', { title: 'stretch in the morning', repeat: 'daily' });
  assert.equal(T.nextDue('2026-06-05', 'weekly', today, '2026-06-05', 2), '2026-06-19'); assert.equal(T.nextDue('2026-06-19', 'weekly', '2026-06-19', '2026-06-05', 2), '2026-07-03'); assert.equal(T.nextDue('2026-06-10', 'daily', today, '2026-06-10', 3), '2026-06-19');
  assert.equal(T.repeatLabel('weekly', 2), 'Every 2 weeks'); assert.equal(T.repeatLabel('weekly'), 'Every week');
});
test('names that only look like dates are kept, and nothing is said about them', () => {
  for (const title of ['Read chapter 9/10', 'Call May', 'book 1984', 'review Q3 notes in march folder', 'Support 24/7', 'Watch Apollo 13', 'Read page 5/12', 'Finish it!', 'Stir the sun-dried tomatoes']) { quick(title, { title }); assert.equal(T.unreadDate(title), undefined, title); }
});
test('names keep their words, and what was not read is said', () => {
  const kept = { 'Finish draft before friday': 'before friday', 'buy 2 sep jars': '2 sep', 'Move the meeting to monday': 'to monday', 'Shop Black Friday': 'Friday', 'gym every mon and thu': 'every mon and thu', 'submit form 9/10': '9/10', 'report feb 30': 'feb 30', 'talk to Ann from 3pm to 4pm': 'from 3pm', 'call mum at 5': 'at 5', 'Read John 3:16': '3:16', 'renew passport in march': 'in march', 'leave in 20 minutes': 'in 20 minutes', 'Pay tax jan 5 2020': 'jan 5 2020', 'tomorrow call the bank': 'tomorrow', 'see her a week from friday': 'from friday', 'meet mon 18 sep': '18 sep', 'party last friday': 'last friday' };
  for (const [title, words] of Object.entries(kept)) { quick(title, { title }); assert.equal(T.unreadDate(title)?.words, words, title); }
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

/* The timetable. The day starts at 4 AM here, as it does at first. */
const B = await server.ssrLoadModule('/src/utils/blocks.ts');
const block = (id, date, startTime, endTime, more = {}) => ({ id, date, startTime, endTime, title: id, description: '', categoryId: 'c', todoIds: [], repeat: 'none', status: 'planned', xpReward: 30, notes: '', createdAt: 'x', updatedAt: 'x', ...more });
test('a block over midnight', () => {
  const night = block('night', today, '22:00', '06:00'), late = block('late', today, '01:00', '03:00'), eve = block('eve', today, '18:00', '19:00');
  assert.equal(B.blockMinutes(night), 480); assert.equal(B.blockMinutes(late), 120); assert.equal(B.blockEnd(night), '6:00 AM next day'); assert.equal(B.blockTimes(late), '1:00 AM to 3:00 AM');
  assert.deepEqual([late, night, eve].sort(B.byDayOrder).map((b) => b.id), ['eve', 'night', 'late']);
  assert.ok(B.isNow(late, today, '01:30')); assert.ok(!B.isNow(late, today, '13:30')); assert.ok(B.isNow(night, today, '23:00')); assert.ok(B.isNow(night, today, '02:00')); assert.ok(B.isNow(night, '2026-06-18', '05:00')); assert.ok(!B.isNow(night, '2026-06-18', '06:00')); assert.ok(!B.isNow(night, today, '05:00'));
  assert.ok(B.overlaps(night, late)); assert.ok(B.overlaps(night, block('am', '2026-06-18', '05:30', '07:00'))); assert.ok(!B.overlaps(night, block('am', '2026-06-18', '06:00', '07:00'))); assert.ok(!B.overlaps(night, eve));
  assert.ok(B.runsOver(night)); assert.ok(!B.runsOver(late)); assert.ok(!B.runsOver(eve));
});
const apply = (rows, { put, remove }) => [...rows.filter((row) => !remove.includes(row.id) && !put.some((item) => item.id === row.id)), ...put];
const seen = (rows, to = '2026-07-05') => B.expandBlocks(rows, to).sort(B.byDayOrder).map((b) => `${b.date.slice(5)} ${b.title}`);
const fields = (title, more = {}) => ({ title, description: '', categoryId: 'c', startTime: '09:00', endTime: '10:00', todoIds: [], xpReward: 30, ...more });
test('a series shows on its days', () => {
  const rows = [B.startSeries(block('A', today, '09:00', '10:00'), [1, 3], today)];
  assert.deepEqual(seen(rows), ['06-17 A', '06-22 A', '06-24 A', '06-29 A', '07-01 A']);
  const ids = B.expandBlocks(rows, '2026-07-05').map((b) => b.id); assert.equal(new Set(ids).size, 5); assert.ok(ids.includes('A@2026-06-22'));
  // One begun on a day that is over is not filled in backwards.
  assert.deepEqual(seen([B.startSeries(block('A', '2026-06-10', '09:00', '10:00'), B.EVERY_DAY, today)], '2026-06-19'), ['06-10 A', '06-17 A', '06-18 A', '06-19 A']);
});
test('one day done, changed, moved or taken out leaves the rest', () => {
  const head = B.startSeries(block('A', today, '09:00', '10:00'), B.EVERY_DAY, today), at = (day) => B.expandBlocks([head], '2026-06-21').find((b) => b.on === day);
  const rows = [{ ...head, title: 'first' }, { ...at('2026-06-18'), title: 'B' }, { ...at('2026-06-19'), gone: true, status: 'skipped' }, { ...at('2026-06-20'), date: '2026-06-21', title: 'moved' }];
  assert.deepEqual(seen(rows, '2026-06-22').sort(), ['06-17 first', '06-18 B', '06-21 A', '06-21 moved', '06-22 A']);
});
test('this and later: the past, what is done and what was changed by hand stay', () => {
  const head = B.startSeries(block('A', '2026-06-15', '09:00', '10:00'), B.EVERY_DAY, '2026-06-15'), day = (rows, on) => B.expandBlocks(rows, '2026-07-05').find((b) => b.on === on);
  let rows = [head]; rows.push({ ...day(rows, '2026-06-16'), status: 'completed' }, { ...day(rows, '2026-06-20'), title: 'mine' }, { ...day(rows, '2026-06-19'), gone: true, status: 'skipped' }, day(rows, '2026-06-21'));
  const before = structuredClone(rows);
  rows = apply(rows, B.changeFrom(rows, day(rows, '2026-06-18'), { fields: fields('N'), days: B.EVERY_DAY }, 'now'));
  assert.deepEqual(seen(rows, '2026-06-21'), ['06-15 A', '06-16 A', '06-17 A', '06-18 N', '06-20 mine', '06-21 N']);
  // Again from an earlier day: there is still one block a day.
  const twice = apply(rows, B.changeFrom(rows, day(rows, '2026-06-17'), { fields: fields('M'), days: [3, 4, 5, 6] }, 'now'));
  assert.deepEqual(seen(twice, '2026-06-25'), ['06-15 A', '06-16 A', '06-17 M', '06-18 M', '06-20 mine', '06-24 M', '06-25 M']);
  assert.equal(B.ruleFor(twice, day(twice, '2026-06-16')).title, 'A');
  // Stop it.
  assert.deepEqual(seen(apply(twice, B.changeFrom(twice, day(twice, '2026-06-18'), undefined, 'now'))), ['06-15 A', '06-16 A', '06-17 M']);
  assert.deepEqual(rows.filter((row) => row.on === '2026-06-16'), before.filter((row) => row.on === '2026-06-16'));
  // Deleted from its first day, nothing is left but what was done.
  assert.deepEqual(seen(apply(before, B.changeFrom(before, head, undefined, 'now'))), ['06-16 A']);
});
test('a class can end with the term, and be on every other week', () => {
  const head = B.startSeries(block('A', '2026-06-17', '09:00', '10:00'), [1, 3], '2026-06-17', { ends: '2026-07-13', every: 2 }), list = (rows) => seen(rows, '2026-09-01').map((text) => text.slice(0, 5));
  assert.deepEqual(list([head]), ['06-17', '06-29', '07-01', '07-13']);
  const at = (rows, on) => B.expandBlocks(rows, '2026-09-01').find((b) => b.on === on);
  assert.equal(B.ruleFor([head], { ...head, on: '2026-07-15' }), undefined);
  // Changed from one of its days on: it keeps its turn, its end can move, and what came before stays.
  const later = apply([head], B.changeFrom([head], at([head], '2026-06-29'), { fields: fields('N'), days: [1, 3], turns: { ends: '2026-07-20', every: 2 } }, 'now'));
  assert.deepEqual(seen(later, '2026-09-01'), ['06-17 A', '06-29 N', '07-01 N', '07-13 N', '07-15 N']);
  const open = apply([head], B.changeFrom([head], at([head], '2026-06-29'), { fields: fields('N'), days: [1], turns: {} }, 'now'));
  assert.deepEqual(seen(open, '2026-07-14'), ['06-17 A', '06-29 N', '07-06 N', '07-13 N']);
  assert.match(B.ruleLabel(head.rule), /^Mon, Wed, every 2 weeks, until /);
});
test('a series that moves to another day, stops repeating, or was changed on two devices', () => {
  const head = B.startSeries(block('A', '2026-06-15', '09:00', '10:00'), [1], '2026-06-15'), rows = [head], second = B.expandBlocks(rows, '2026-07-05').find((b) => b.on === '2026-06-22');
  assert.deepEqual(B.shiftDays([1], '2026-06-22', '2026-06-23'), [2]); assert.deepEqual(B.shiftDays([1, 3], '2026-06-22', '2026-06-23'), [1, 3]);
  assert.deepEqual(seen(apply(rows, B.changeFrom(rows, second, { fields: fields('A'), days: [2], date: '2026-06-23' }, 'now'))), ['06-15 A', '06-23 A', '06-30 A']);
  assert.deepEqual(seen(apply(rows, B.changeFrom(rows, second, { fields: fields('A'), days: [6], date: '2026-06-20' }, 'now'))), ['06-15 A', '06-20 A', '06-27 A', '07-04 A']);
  assert.deepEqual(seen(apply(rows, B.changeFrom(rows, second, { fields: fields('last'), days: [] }, 'now'))), ['06-15 A', '06-22 last']);
  const one = B.changeFrom(rows, second, { fields: fields('one'), days: [1] }, 'now').put, two = B.changeFrom(rows, { ...second, id: 'A@2026-06-29', on: '2026-06-29', date: '2026-06-29' }, { fields: fields('two'), days: [1] }, 'now').put;
  assert.deepEqual(seen([two[0], ...one.slice(1), ...two.slice(1)]), ['06-15 A', '06-22 one', '06-29 two']);
});
test('days of a series in words', () => assert.deepEqual([B.EVERY_DAY, [5, 4, 3, 2, 1], [0, 3, 1], []].map(B.daysLabel), ['Every day', 'Weekdays', 'Mon, Wed, Sun', '']));
console.log(`\n${n} checks passed`);
await server.close();
