// Checks the analytics maths. Run: node tools/test-insights.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
const I = await server.ssrLoadModule('/src/utils/insights.ts');
const { addDaysToKey: plus } = await server.ssrLoadModule('/src/utils/dates.ts');
const A = await server.ssrLoadModule('/src/utils/analytics.ts'), C = await server.ssrLoadModule('/src/utils/chart.ts');
const F = await server.ssrLoadModule('/src/utils/format.ts'), R = await server.ssrLoadModule('/src/utils/region.ts'), D = await server.ssrLoadModule('/src/utils/dates.ts');
const T = await server.ssrLoadModule('/src/utils/tags.ts');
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
test('a chart keeps days apart, parts at a long gap and leaves a far goal out', () => {
  assert.equal(C.dayNumber('2026-03-30') - C.dayNumber('2026-03-28'), 2); assert.equal(C.dayFrom(C.dayNumber('2026-11-01')), '2026-11-01');
  assert.equal(C.longGap(['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-20']), 8);
  assert.equal(C.longGap(['2026-06-01', '2026-06-08', '2026-06-15']), 28);
  assert.deepEqual(C.withBlanks([{ date: '2026-06-01', value: 1 }, { date: '2026-06-04', value: 2 }]).map((p) => p.value), [1, undefined, undefined, 2]);
  const far = C.fitAxis([180, 184], 150); assert.equal(far.beyond, 'below'); assert.ok(far.domain[0] >= 178);
  const near = C.fitAxis([180, 184], 179); assert.equal(near.beyond, undefined); assert.ok(near.domain[0] <= 179);
  assert.ok(C.fitAxis([90.8, 90.8]).ticks.every((tick) => Number.isInteger(tick * 10)));
});
test('this week is compared with the same point last week, from the day the week starts', () => {
  const entry = (date, minutes) => ({ startTime: `${date}T10:00:00`, durationMinutes: minutes });
  // Wednesday the 17th. Monday to Wednesday now, and the Thursday before is not part of either.
  const entries = [entry('2026-06-15', 60), entry('2026-06-08', 30), entry('2026-06-11', 500)];
  assert.deepEqual(A.weekMinutes(entries, 'monday', '2026-06-17'), { now: 60, before: 30 });
  assert.match(A.compareThisWeekLastWeek(entries, 'monday', '2026-06-17'), /100% more/);
});
test('numbers are read with a comma and money has the decimals of its currency', () => {
  assert.equal(F.readNumber('92,4'), 92.4); assert.equal(F.readNumber('1,250'), 1250); assert.equal(R.money(8.5, 'USD'), '$8.50'); assert.ok(!R.money(850, 'JPY').includes('.'));
  assert.equal(R.settingsFor('DE').weightUnit, 'kg'); assert.equal(R.settingsFor('US').weightUnit, 'lbs');
});
test('dates follow the settings, with English names', () => {
  D.applyTimeSettings({ dailyResetTime: '00:00', timeFormat: '24h', dateFormat: 'd MMM yyyy' }); assert.equal(D.dayMonth('2026-11-02'), '2 Nov');
  D.applyTimeSettings({ dailyResetTime: '00:00', timeFormat: '12h', dateFormat: 'MMM d, yyyy' }); assert.equal(D.dayMonth('2026-11-02'), 'Nov 2');
});
test('something missing from a short list of categories goes to the nearest', () => {
  const few = ['Health', 'Work', 'Learning', 'Home', 'Custom'].map((name) => ({ id: name, name }));
  assert.equal(A.categoryIn(few, 'Coding').id, 'Work'); assert.equal(A.categoryIn(few, 'Nothing like it').id, 'Custom'); assert.equal(A.guessCategory(few, 'Knee pain'), 'Health');
});
test('what was written stays in words, and "times" is not said', () => {
  assert.equal(I.showValue(log('Food', 0, 'Pasta with cream'), metric('Food', { type: 'text', unit: '' })), 'Pasta with cream');
  assert.equal(I.showValue(log('Poops', 0, 1), metric('Poops')), '1'); assert.equal(I.nameKey('Poop frequency'), I.nameKey('Poops'));
});
/* ---------- Links from one day to the next, tags and words ---------- */
const WORDS = ['pasta', 'rice', 'eggs', 'salad', 'bread', 'soup', 'curry', 'apple'];
const TAGS = ['dairy', 'coffee', 'work', 'travel', 'gluten', 'alone'];
/** A full log of made-up days: 5 scales, 3 counted things, sleep, 5 habits, 6 tags on two metrics and Food in words. Nothing in it depends on anything else unless `plant` says so. */
function life(seed, size, { sticky = 0, weekly = 0, plant } = {}) {
  const next = seeded(seed * 7919 + 17); for (let i = 0; i < 5; i += 1) next();
  const normal = () => Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next());
  const scales = ['Mood', 'Bloating', 'Stress', 'Energy', 'Focus'], counted = ['Coffees', 'Poops', 'Headaches'], habits = ['Exercise', 'Floss', 'Garden', 'Chess', 'Piano'];
  const metricLogs = [], habitCompletions = [], state = {};
  // Each thing wanders by itself, and may have its own rhythm through the week.
  const wander = (name) => { state[name] = sticky * (state[name] ?? normal()) + Math.sqrt(1 - sticky ** 2) * normal(); return state[name]; };
  const phase = Object.fromEntries([...scales, ...counted, ...habits, ...TAGS, ...WORDS, 'Sleep'].map((name) => [name, Math.floor(next() * 7)]));
  const level = (name, i) => (wander(name) + weekly * ((i + phase[name]) % 7 < 2 ? 1.2 : 0));
  // Its own luck, so that the rest of these logs stays as it was before shapes were added.
  const luck = seeded(seed * 6151 + 29), bell = () => Math.sqrt(-2 * Math.log(luck())) * Math.cos(2 * Math.PI * luck()); let held = bell();
  const ownShape = (i) => { held = sticky * held + Math.sqrt(1 - sticky ** 2) * bell(); return held + weekly * ((i + seed) % 7 < 2 ? 1.2 : 0); };
  let before = {};
  for (let i = size; i >= 1; i -= 1) {
    const day = { tags: TAGS.filter((name) => level(name, i) > 0.55), words: WORDS.filter((name) => level(name, i) > 0.6), habits: habits.filter((name) => level(name, i) > 0), sleep: Math.round((7 + level('Sleep', i)) * 2) / 2 };
    const push = plant ? plant(day, before) : {};
    habitCompletions.push(...day.habits.map((name) => done(name, i)));
    if (next() > 0.05) metricLogs.push(log('Sleep hours', i, Math.max(3, Math.min(11, day.sleep)), 8, ['daily-summary']));
    if (next() > 0.05) metricLogs.push(log('Food', i, day.words.join(', ') || 'something else', 13, ['event', ...day.tags.map((name) => `tag:${name}`)]));
    scales.forEach((name) => { const value = Math.round(5.5 + 1.8 * level(name, i) + (push[name] ?? 0)); if (next() > 0.1) metricLogs.push(log(name, i, Math.max(1, Math.min(10, value)), 20)); });
    const shape = Math.max(1, Math.min(7, Math.round(4 + ownShape(i) + (push.Shape ?? 0))));
    counted.forEach((name) => { const value = Math.round(1.2 + level(name, i) + (push[name] ?? 0)); if (value > 0) metricLogs.push(log(name, i, value, 10, name === 'Poops' ? ['event', `type:${shape}`] : [])); });
    before = day;
  }
  return make({ habits: habits.map((name) => habit(name, size)), habitCompletions, metricLogs, metricDefinitions: [...scales.map((name) => metric(name, scale)), ...counted.map((name) => metric(name)), metric('Sleep hours', { unit: 'hours', logMode: 'dailySummary' }), metric('Food', { type: 'text', unit: '' })] });
}
/** How many of `runs` logs show anything at all. */
const showing = (runs, options, sizes = [45, 90, 180, 365]) => { let any = 0, all = 0; for (let run = 1; run <= runs; run += 1) { const found = I.patterns(life(run, sizes[run % sizes.length], options), today, 50); any += found.length ? 1 : 0; all += found.length; } return { any, all, share: any / runs }; };
if (process.env.LONG) {
  for (const [name, options] of [['independent days', {}], ['slow moods (0.5)', { sticky: 0.5 }], ['slow moods (0.8)', { sticky: 0.8 }], ['weekly rhythm', { weekly: 1 }]]) console.log(name, showing(Number(process.env.LONG), options));
}
test('logs with no link in them almost never show one', () => {
  const plain = showing(200, {}), slow = showing(200, { sticky: 0.5 }), weekly = showing(200, { weekly: 1 });
  console.log(`   nothing linked: ${plain.any} of 200 showed something. With moods that last for days: ${slow.any} of 200. With everything on its own weekly rhythm: ${weekly.any} of 200.`);
  assert.ok([plain, slow, weekly].every((made) => made.share <= 0.05), JSON.stringify({ plain, slow, weekly }));
});
test('real links are found, on the right day', () => {
  const plants = {
    'a tag, the day after': [(day, before) => ({ Bloating: before.tags?.includes('dairy') ? 2.6 : 0 }), (p) => p.next && p.cause.how === 'tag' && p.cause.name === 'dairy' && p.effect === 'Bloating' && p.high > p.low],
    'a tag, the same day': [(day) => ({ Stress: day.tags.includes('work') ? 2.6 : 0 }), (p) => !p.next && p.cause.name === 'work' && p.effect === 'Stress' && p.high > p.low],
    'sleep, the day after': [(day, before) => ({ Mood: before.sleep >= 7.5 ? 2.4 : 0 }), (p) => p.next && p.cause.name === 'Sleep hours' && p.effect === 'Mood' && p.high > p.low],
    'a habit, the same day': [(day) => ({ Energy: day.habits.includes('Exercise') ? 2.2 : 0 }), (p) => !p.next && p.cause.name === 'Exercise' && p.effect === 'Energy' && p.high > p.low],
    'a tag, on what poops are like': [(day, before) => ({ Shape: before.tags?.includes('dairy') ? 1.8 : 0 }), (p) => p.next && p.cause.name === 'dairy' && p.effect === 'Poops type' && /looser: type/.test(p.text)],
    'a word, the day after': [(day, before) => ({ Headaches: before.words?.includes('bread') ? 1.6 : 0 }), (p) => p.next && p.cause.how === 'word' && p.cause.name === 'bread' && p.effect === 'Headaches' && p.high > p.low],
  };
  for (const [name, [plant, right]] of Object.entries(plants)) {
    let hits = 0, twice = 0, wrong = 0;
    for (let run = 1; run <= 40; run += 1) { const found = I.patterns(life(run, 120, { plant }), today, 50), own = found.filter(right); hits += own.length ? 1 : 0; twice += found.filter((p) => p.cause.name === own[0]?.cause.name && p.effect === own[0]?.effect).length > 1 ? 1 : 0; wrong += found.length - own.length; }
    console.log(`   ${name}: found in ${hits} of 40, ${wrong} others`);
    assert.ok(hits >= 34, `${name}: ${hits} of 40`); assert.equal(twice, 0, name); assert.ok(wrong <= 4, `${name}: ${wrong} others`);
  }
});
test('what is said about the day after reads right, and names both days', () => {
  const metricLogs = [], next = seeded(5);
  let dairy = false;
  for (let i = 60; i >= 1; i -= 1) { metricLogs.push(log('Bloating', i, (dairy ? 6 : 3) + Math.round(next()), 20)); dairy = next() > 0.6; metricLogs.push(log('Food', i, 'Lunch', 13, ['event', ...(dairy ? ['tag:Dairy'] : [])])); }
  const [p, ...rest] = I.patterns(make({ metricDefinitions: [metric('Bloating', scale), metric('Food', { type: 'text', unit: '' })], metricLogs }), today);
  assert.match(p.text, /^The day after “Dairy”, Bloating averages 6\.\d\/10\. After other days it is 3\.\d\/10\.$/); assert.match(p.note, /^\d+ days against \d+ without it$/); assert.equal(p.private, true); assert.deepEqual([...p.ids], ['Food', 'Bloating']); assert.equal(rest.length, 0);
});
test('a day without the entry is not a day without the tag', () => {
  // Food is only written down on days with dairy, so there is nothing to compare it with.
  const metricLogs = [];
  for (let i = 60; i >= 1; i -= 1) { metricLogs.push(log('Bloating', i, i % 2 ? 7 : 2, 20)); if (i % 2) metricLogs.push(log('Food', i, 'Milk', 13, ['event', 'tag:dairy'])); }
  assert.equal(I.patterns(make({ metricDefinitions: [metric('Bloating', scale), metric('Food', { type: 'text', unit: '' })], metricLogs }), today).filter((p) => p.cause.how !== 'above').length, 0);
});
test('two slow drifts are not a link', () => {
  let any = 0;
  for (let run = 1; run <= 100; run += 1) {
    const next = seeded(run * 37 + 5), metricLogs = []; let a = 5, b = 5;
    for (let i = 150; i >= 1; i -= 1) { a = Math.max(1, Math.min(10, a + (next() - 0.5))); b = Math.max(1, Math.min(10, b + (next() - 0.5))); metricLogs.push(log('Pain', i, Math.round(a * 10) / 10), log('Stress', i, Math.round(b * 10) / 10)); }
    any += I.patterns(make({ metricDefinitions: [metric('Pain', scale), metric('Stress', scale)], metricLogs }), today).length ? 1 : 0;
  }
  assert.ok(any <= 5, `${any} of 100`);
});
test('two tags that take turns are one finding', () => {
  const next = seeded(4711), turns = Array.from({ length: 130 }, next);
  const metricLogs = [];
  for (let i = 120; i >= 1; i -= 1) { const dairy = (n) => turns[n] < 0.4; metricLogs.push(log('Food', i, 'Lunch', 13, ['event', dairy(i) ? 'tag:dairy' : 'tag:rice']), log('Bloating', i, (dairy(i + 1) ? 7 : 3) + (i % 3) * 0.5, 20)); }
  const found = I.patterns(make({ metricDefinitions: [metric('Bloating', scale), metric('Food', { type: 'text', unit: '' })], metricLogs }), today, 9).filter((p) => p.effect === 'Bloating');
  assert.equal(found.length, 1); assert.match(found[0].text, /dairy|rice/);
});
test('a tag shows how its days compare, early on and without a claim', () => {
  const metricLogs = [];
  for (let i = 14; i >= 1; i -= 1) { const dairy = i % 4 === 0, after = i % 4 === 3; metricLogs.push(log('Food', i, 'Lunch', 13, ['event', ...(dairy ? ['tag:dairy'] : [])]), log('Bloating', i, after ? 7 : 3, 20), log('Poops', i, 1, 9, ['event', `type:${after ? 6 : 4}`])); }
  const { rows, days, others } = I.tagEffects(make({ metricDefinitions: [metric('Bloating', scale), metric('Food', { type: 'text', unit: '' }), metric('Poops')], metricLogs }), 'Dairy');
  assert.deepEqual([days, others], [3, 6]);
  assert.deepEqual(rows.map((row) => [row.name, row.same, row.next, row.other]), [['Bloating', 3, 7, 3], ['Poops, type 1 to 7', 4, 6, 4], ['Poops', 1, 1, 1]]);
});
test('three years of logs are looked through quickly', () => {
  const subjects = life(3, 1100, {}), start = performance.now(); I.patterns(subjects, today, 50); const took = performance.now() - start;
  console.log(`   ${Math.round(took)} ms`); assert.ok(took < 400, `${took} ms`);
});
test('tags: tidied, one for each word, beside what the app notes', () => {
  assert.equal(T.cleanTag('  #After   coffee, '), 'After coffee'); assert.deepEqual(T.withTags(['event', 'type:4', 'tag:old'], ['Dairy', 'dairy', '', 'at work']), ['event', 'type:4', 'tag:Dairy', 'tag:at work']);
  assert.deepEqual(T.tagsOf({ tags: ['event', 'type:4', 'tag:Dairy', 'tag:dairy'] }), ['Dairy']); assert.deepEqual(T.tagsOf({}), []); assert.equal(I.stoolType({ tags: ['tag:type:3', 'type:4'] }), 4);
  assert.deepEqual(T.tagsFor('b', [log('a', 1, 1, 8, ['tag:one']), log('a', 1, 1, 8, ['tag:one']), log('b', 1, 1, 8, ['tag:Two']), log('b', 1, 1, 8, ['tag:two']), log('b', 1, 1, 8, ['tag:two'])]), ['two', 'one']);
});
test('the hardest time counts only slips written down that day, and needs a few of them', () => {
  const slip = (back, hour, later) => { const date = plus(today, -back), at = new Date(`${date}T${hour}:00:00`).toISOString(), made = later ? new Date(`${plus(date, later)}T09:00:00`).toISOString() : at; return { id: `${back}`, habitId: 'Scrolling', date, count: 0, skipped: true, slip: true, xpEarned: 0, notes: '', completedAt: later === 0.5 ? undefined : made, createdAt: made }; };
  const quit = { ...habit('Scrolling', 60), kind: 'quit', quitFrom: plus(today, -60) }, hard = (rows) => stat(make({ habits: [quit], habitCompletions: rows })[0], 0, 'Hardest time');
  assert.equal(hard([30, 25, 20, 15, 10, 5].map((back) => slip(back, '21'))).value, 'Evening');
  assert.equal(hard([30, 25, 20, 15, 10, 5].map((back) => slip(back, '21', 1))), undefined);
  assert.equal(hard([30, 25, 20].map((back) => slip(back, '21'))), undefined);
});
test('blood pressure is two numbers, never a count', () => {
  const row = (value, back) => log('Blood pressure', back, value, 8), [bp] = make({ metricDefinitions: [metric('Blood pressure', { type: 'text', unit: '' })], metricLogs: [row('130/85', 3), row('120/80', 2), row('felt dizzy', 2), row('118/75', 0)] });
  assert.deepEqual(I.headline(bp), { value: '118/75', note: I.headline(bp).note }); assert.equal(stat([bp][0], 0, 'Average').value, '123/80'); assert.equal(stat(bp, 0, 'Lower number').value, '75 to 85'); assert.deepEqual(bp.days.map((day) => day.value), [130, 120, 118]);
  assert.deepEqual(['120/80', '120 80', '118 over 76', '80/120', '12', '999/80', 'high'].map(I.readPressure), [[120, 80], [120, 80], [118, 76], undefined, undefined, undefined, undefined]);
});
console.log(`\n${n} checks passed`);
await server.close();
