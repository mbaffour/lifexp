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
  check('time that was spent, habits begun or broken, and taking back', () => {
    const said = (text) => { const q = first(text); return [q.kind, q.name ?? q.title, q.minutes ?? q.days?.join('') ?? (q.quit ? 'quit' : q.value ?? ''), q.when?.date ?? ''].filter((x) => x !== '').join(' '); };
    const cases = { 'worked on my thesis for 2 hours': 'spent Thesis 120', 'spent 30 min on instagram': 'spent Instagram 30', 'I spent an hour and 15 min with mom': '', 'spent 1 hour 15 min with mom': 'spent Mom 75', 'studied organic chemistry 90 minutes': 'spent Organic chemistry 90', 'played guitar for an hour': 'spent Guitar 60', 'worked on my grant yesterday for half an hour': 'spent Grant 30 2026-06-16',
      'worked out 45 min': '', 'slept for 7 hours': 'log Sleep hours 7', 'play guitar for an hour': '', 'call mom for 20 min': '', 'stop smoking': 'begin Smoking quit', 'quit sugar': 'begin Sugar quit', 'stop biting my nails': 'begin Biting my nails quit', 'stop late-night scrolling': 'go Late-night scrolling', 'stop by the bank': 'todo stop by the bank', 'no more milk': 'todo no more milk', 'stop the newspaper': 'todo stop the newspaper',
      'gym every monday and thursday': 'begin Gym 14', 'yoga on tue, thu and sat': 'begin Yoga 246', 'undo': 'undo Undo the last change', 'grateful for my friends': 'note grateful for my friends', 'breakfast': 'new Meals 1', 'experiment failed': 'new Experiments 1', 'gave lab meeting talk': 'new Presentations 1' };
    const not = { 'worked out 45 min': 'spent', 'play guitar for an hour': 'spent', 'call mom for 20 min': 'spent', 'I spent an hour and 15 min with mom': 'log' };
    const wrong = Object.entries(cases).filter(([text, want]) => (want ? said(text) !== want : said(text).startsWith(not[text]))).map(([text, want]) => `${text}: got "${said(text)}", want "${want || `not ${not[text]}`}"`);
    assert.deepEqual(wrong, []);
  });
  check('the night, several at once, and things to count from now on', () => {
    const now = new Date(2026, 5, 17, 9, 0), own = { ...data, at: now, metrics: data.metrics }, row = (text, more = {}) => quickList(text, { ...own, ...more })[0];
    const bed = row('went to bed at 11'); assert.equal(bed.kind, 'night'); assert.equal(new Date(bed.night.bed).getTime(), new Date(2026, 5, 16, 23, 0).getTime());
    const up = row('woke up at 6:30', { night: bed.night }); assert.deepEqual([up.kind, up.metric.id, up.value, up.note, up.night], ['log', 'sl', 7.5, '11:00 PM to 6:30 AM', {}]);
    const late = row('fell asleep at 1:15 am', { night: { woke: new Date(2026, 5, 17, 8, 0).toISOString() } }); assert.equal(late.value, 6.75);
    assert.equal(row('went to bed at 12 and woke up at 7').value, 7); assert.equal(row('woke up at 6:30').kind, 'night'); assert.equal(row('woke up at 6:30', { night: { bed: new Date(2026, 5, 13, 23).toISOString() } }).kind, 'night', 'an old bedtime is not last night');
    assert.equal(row('good night', { at: new Date(2026, 5, 17, 22, 40) }).title, 'To bed at 10:40 PM'); assert.notEqual(row('woke up late').kind, 'night'); assert.equal(row('wake up at 6 tomorrow').kind, 'todo');
    const meals = row('ate lunch and dinner'); assert.deepEqual([meals.kind, meals.parts.length, meals.parts[0].value], ['many', 1, 2]);
    const both = row('had 3 coffees and a beer'); assert.deepEqual(both.parts.map((part) => [part.title, part.value]), [['Coffees', 3], ['Alcohol', 1]]);
    assert.equal(row('ate pasta and salad').kind, 'new'); assert.deepEqual([row('did laundry and buy milk').title, row('did laundry and buy milk').left], ['Laundry 1 load', 'buy milk']);
    assert.deepEqual(['count push-ups', 'new habit: floss', 'track coffee'].map((text) => [row(text).kind, row(text).count]), [['begin', true], ['begin', true], ['begin', true]]); assert.equal(row('track thesis').kind, 'timer');
    const cells = quickList('passaged cells', own); assert.deepEqual(cells.map((one) => one.kind), ['note', 'new', 'todo']); assert.equal(cells[1].draft.name, 'Passaged cells');
    assert.equal(row('paper accepted').kind, 'note'); assert.equal(row('bench 135 x 5').kind, 'note'); assert.equal(row('every day read bible').todo.repeat, 'daily'); assert.equal(row('video call with mom 40 min').title, 'Calls'); assert.equal(row('call with mom').kind, 'todo');
    const entry = (title, day, durationMinutes) => ({ title, startTime: new Date(`${day}T10:00`).toISOString(), endTime: new Date(`${day}T11:00`).toISOString(), durationMinutes }), library = () => ({ subjects: [], notes: [], todos: [], time: [entry('Thesis', '2026-06-16', 90), entry('Thesis', '2026-06-01', 60), entry('Instagram', '2026-06-17', 30)] });
    const ask = (text) => row(text, { library }).title; assert.equal(ask('how long did i work on my thesis this week?'), 'Thesis: 1 h 30 min this week'); assert.equal(ask('time on thesis'), 'Thesis: 2 h 30 min'); assert.equal(ask('how much time did i spend on instagram today'), 'Instagram: 30 min today'); assert.equal(ask('how much time did i track this week'), 'Your time: 2 h this week');
  });
  check('time without "for", work days, and days without', () => {
    const say = (text) => { const one = quickList(text, data)[0]; return [one.kind, one.title].join(' '); }, time = (text) => { const one = quickList(text, data)[0]; return one.kind === 'spent' ? `${one.name ?? one.title} ${one.minutes}` : one.kind; };
    assert.deepEqual(['worked 8 hours', 'studied 2 hours', 'read for 30 min', 'watched netflix 2 hours', 'edited my thesis 1 hour', 'cleaned my room 30 min', 'played games 1 hour'].map(time), ['Work 480', 'Studying 120', 'Reading 30', 'Netflix 120', 'Thesis 60', 'Cleaning 30', 'Games 60']);
    assert.notEqual(time('worked out 45 min'), 'Out 45'); assert.notEqual(time('watch netflix 2 hours').slice(0, 7), 'Netflix');
    assert.deepEqual(['went to work', 'went to the lab', 'failed experiment', 'took melatonin', 'journaled'].map((text) => quickList(text, data)[0].title), ['Work days', 'Work days', 'Experiments', 'Pills', 'Journaling']);
    assert.deepEqual(['no coffee today', 'saved 100', 'period day 2', 'diarrhea'].map((text) => quickList(text, data)[0].kind), ['note', 'note', 'note', 'note']);
    assert.equal(quickList('minipreps 4', data)[0].value, 4); assert.equal(say('room 4').split(' ')[0], 'todo');
  });
  check('days gone by, questions about a day, and fixing the last entry', () => {
    // 2026-06-17 is a Wednesday.
    const when = (text) => quickList(text, data)[0].when?.date; assert.deepEqual(['had coffee on sunday', 'pooped 3 days ago', 'did laundry last wednesday', 'read 2 papers last tuesday', 'pooped the day before yesterday'].map(when), ['2026-06-14', '2026-06-14', '2026-06-10', '2026-06-16', '2026-06-15']);
    assert.deepEqual(['coffee on friday', 'gym friday', 'dinner with sam on friday'].map((text) => quickList(text, data)[0].kind), ['todo', 'todo', 'todo']); assert.equal(quickList('forgot my keys on monday', data)[0].when.date, '2026-06-15');
    const metric = { id: 'cf', name: 'Coffees', type: 'number', unit: 'cups', logMode: 'both', quickLogEnabled: true, icon: 'Coffee', color: '#000', archived: false }, log = (id, date, value, note = '') => ({ id, metricId: 'cf', date, timestamp: `${date}T12:00:00.000Z`, createdAt: `${date}T12:00:00.000Z`, value, note, tags: ['event'] });
    const logs = [log('a', '2026-06-12', 3), log('b', '2026-06-16', 1, 'burnt')], subject = { id: 'cf', name: 'Coffees', icon: 'Coffee', color: '#000', unit: 'cups', way: 'event', logs, path: '/app/metrics/cf', days: [{ date: '2026-06-12', value: 3 }, { date: '2026-06-16', value: 1 }] };
    const library = () => ({ subjects: [subject], notes: [], time: [], todos: [{ id: 't', title: 'Pay rent', dueDate: '2026-06-18' }] }), one = (text) => quickList(text, { ...data, metrics: [metric], library })[0], title = (text) => one(text).title;
    assert.deepEqual(['what did i do yesterday', 'did i have coffee today?', 'did i have coffee yesterday', 'what do i have tomorrow', 'whats due today', 'my week', 'best coffee', 'how many coffees burnt'].map(title), ['Yesterday: 1 thing', 'Coffees: not today', 'Coffees: yes, 1 cup yesterday', '1 to do tomorrow', 'Nothing to do today', 'Your week', 'Coffees: highest 3 cups in a day', 'Coffees: 1 with “burnt”']);
    assert.equal(one('what did i do on friday').to, '/app/day/2026-06-12'); assert.equal(one('show coffee').to, '/app/metrics/cf'); assert.equal(one('may summary').to, '/app/reports?span=month&at=2026-05-01'); assert.equal(one('last month').to, '/app/reports?span=month&at=2026-05-31');
    const fix = one('change coffee to 4'); assert.deepEqual([fix.kind, fix.fix.log.id, fix.fix.value, fix.hint], ['mend', 'b', 4, 'Instead of 1 cup, yesterday']); assert.equal(one('no that was 2').fix.value, 2); assert.deepEqual([one('delete coffee').fix.log.id, one('delete coffee').fix.value], ['b', undefined]);
    for (const text of ['delete my instagram', 'remove coffee stain', 'do more laundry', 'change sheets', 'compare phone plans', 'show sam the lab']) assert.equal(one(text).kind, 'todo', text);
  });
  check('which one it was: snacks, movies and coffees by name', () => {
    const counter = (id, name, unit = 'times') => ({ id, name, type: 'number', unit, logMode: 'both', quickLogEnabled: true, icon: 'Cookie', color: '#000', archived: false }), log = (id, metricId, date, ...own) => ({ id, metricId, date, timestamp: `${date}T12:00:00.000Z`, createdAt: `${date}T12:00:00.000Z`, value: 1, note: '', tags: ['event', ...own.map((tag) => `tag:${tag}`)] });
    const logs = [log('a', 'sn', '2026-06-10', 'chips'), log('b', 'sn', '2026-06-15', 'fruit'), log('c', 'sn', '2026-06-16', 'chips'), log('d', 'sn', '2026-06-16')], subject = { id: 'sn', name: 'Snacks', icon: 'Cookie', color: '#000', unit: 'times', way: 'event', logs, path: '/app/metrics/sn', days: [{ date: '2026-06-10', value: 1 }, { date: '2026-06-15', value: 1 }, { date: '2026-06-16', value: 2 }] };
    const kept = { ...data, metrics: [counter('sn', 'Snacks')], library: () => ({ subjects: [subject], notes: [], time: [], todos: [] }) }, one = (text) => quickList(text, kept)[0], got = (text) => { const item = one(text); return `${item.metric?.name ?? item.draft?.name ?? item.kind} ${item.value ?? ''} ${(item.own ?? []).join('+')}`.trim(); };
    for (const [text, want] of Object.entries({ 'snack: chips': 'Snacks 1 chips', 'had chips as a snack': 'Snacks 1 chips', 'snacked on almonds': 'Snacks 1 almonds', 'snack: chips and salsa, apple': 'Snacks 1 chips and salsa+apple', 'had chips': 'Snacks 1 chips', 'had 2 snacks': 'Snacks 2', 'movie: dune': 'Movies 1 dune', 'had a latte': 'Coffees 1 latte', 'called mom about rent': 'Calls 1 mom' })) assert.equal(got(text), want, text);
    assert.equal(one('called mom about rent').note, 'about rent');
    for (const text of ['buy chips for a snack', 'make a snack', 'snacks for the party', 'meet sam: cafe', 'snack time with kids']) assert.equal(one(text).kind, 'todo', text);
    assert.equal(one('had a blackout').kind, 'note'); assert.equal(one('had pizza').draft?.name, 'Food');
    assert.deepEqual(['what snacks did i have', 'what snacks did i have yesterday', 'how many chips', 'did i have chips yesterday', 'when did i last have fruit'].map((text) => one(text).title.replace(/, \d.*/, '')), ['Snacks: chips 2, fruit', 'Snacks yesterday: chips', 'Chips: 2', 'Chips: yes', 'Fruit: 2 days ago']);
  });
  check('units are read, changed where they can be, and never guessed', () => {
    assert.equal(first('2 cups of water').kind, 'log'); assert.equal(first('2 cups of water').value, 2); assert.equal(first('2 glasses of water').value, 2);
    assert.equal(first('weight 82 kg').value, 180.78); assert.equal(first('82kg weight').value, 180.78); assert.equal(first('slept 450 min').value, 7.5); assert.equal(first('8h sleep').value, 8);
    assert.equal(first('water 500 ml').kind, 'open'); assert.equal(first('read 20 min').kind, 'spent'); assert.equal(first('30 pages read').count, 30);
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
  check('the row says what will be saved, and what was not understood', () => {
    const hint = (text) => quickList(text, data).find((row) => row.kind === 'todo').hint;
    assert.equal(hint('meeting tuesday 3pm'), 'Add a to-do. Tuesday, 3:00 PM'); assert.equal(hint('laundry every 2 weeks'), 'Add a to-do. Today, Every 2 weeks'); assert.equal(hint('buy milk'), 'Add a to-do. Today');
    assert.equal(hint('finish it before friday'), 'Add a to-do. Today. “before friday” was not read as a day, so it stays in the name');
  });
  check('what is hidden or new can be started here', () => {
    const more = { ...data, metrics: [...data.metrics, metric('ca', 'Caffeine', 'mg', { archived: true }), metric('f', 'Food', '', { type: 'text' })] }, rows = (text) => quickList(text, more);
    assert.deepEqual(rows('coffee').map((row) => row.kind), ['track', 'todo']); assert.equal(rows('coffee')[0].hint, 'Start tracking it'); assert.equal(rows('coffee 80')[0].value, 80); assert.ok(!rows('weight').some((row) => row.kind === 'track'));
    const [fresh, todo] = rows('bloating 6'); assert.deepEqual([fresh.title, fresh.hint, fresh.draft], ['Track Bloating, 6', 'New metric, from 1 to 10', { name: 'Bloating', type: 'scale', unit: '/10' }]); assert.equal(todo.kind, 'todo');
    assert.deepEqual(rows('eggs 3').map((row) => row.kind), ['todo', 'new']); assert.equal(rows('3 cups of smoothie')[0].draft.unit, 'cups');
    for (const text of ['call mum at 5', 'buy milk 2', 'book 1984', 'Apollo 1969', 'dentist sep 3', 'read chapter 9', 'weight 81']) assert.ok(!rows(text).some((row) => row.kind === 'new'), text);
    assert.deepEqual([rows('food pasta with cream')[0].metric.id, rows('food pasta with cream')[0].value], ['f', 'pasta with cream']); assert.equal(rows('Food: two eggs')[0].value, 'two eggs'); assert.equal(rows('food')[0].kind, 'open'); assert.equal(rows('foodie fair')[0].kind, 'todo');
    assert.equal(rows('food shopping tomorrow')[0].kind, 'todo'); assert.equal(rows('food pasta').at(-1).kind, 'todo');
  });
  check('said the way people say it', () => {
    const own = { ...data, read: { now: '14:00' }, habits: [habit('w', 'Drink water', { targetCount: 8, unit: 'cups' }), habit('e', 'Exercise')], metrics: [metric('kg', 'Weight', 'lbs', { logMode: 'dailySummary' }), metric('m', 'Mood', '/10', { type: 'scale' }), metric('p', 'Poop frequency', 'times'), metric('b', 'Bloating', '/10', { type: 'scale' }), metric('f', 'Food', '', { type: 'text' }), metric('sl', 'Sleep hours', 'hours', { logMode: 'dailySummary', archived: true }), metric('ca', 'Caffeine', 'mg', { archived: true })], marks: new Map() };
    const bad = [], says = (text) => { const [row] = quickList(text, own); return [row.kind, row.metric?.id ?? row.habit?.id ?? row.draft?.name ?? row.todo?.title, row.value ?? row.count, row.when && `${row.when.date}${row.when.time ? ` ${row.when.time}` : ''}`, row.tags?.[0]].filter((part) => part !== undefined).join(' '); };
    for (const [text, want] of Object.entries({
      'i weigh 181 lbs': 'log kg 181', '181 lbs': 'log kg 181', 'weight yesterday 180': 'log kg 180 2026-06-16', 'weight 180 yesterday': 'log kg 180 2026-06-16', 'weight 181 today': 'log kg 181', 'weight 181 this morning': 'log kg 181',
      'slept 7h30': 'track sl 7.5', 'slept 7 hours 30 minutes': 'track sl 7.5', 'slept 7 and a half hours': 'track sl 7.5', 'slept 7 hours last night': 'track sl 7', 'i slept 6 hours': 'track sl 6',
      'poop type 4': 'log p 1 type:4', 'type 4 poop': 'log p 1 type:4', 'pooped type 6 yesterday at 9pm': 'log p 1 2026-06-16 21:00 type:6', 'took a poop': 'log p 1', 'took a poop at 8am': 'log p 1 2026-06-17 08:00', 'took a poop at 8pm': 'note',
      'drank 3 cups of water': 'habit w 3', 'i had 2 cups of water': 'habit w 2', 'drank 3 cups of water yesterday': 'habit w 3 2026-06-16', '2 coffees': 'new Coffees 2', 'had 2 coffees': 'new Coffees 2', 'coffee 80': 'track ca 80',
      'ate pizza': 'log f pizza', 'had pizza for lunch': 'log f pizza for lunch', 'I had a burger for dinner yesterday': 'log f burger for dinner 2026-06-16', 'eggs for breakfast yesterday': 'log f eggs for breakfast 2026-06-16', 'eggs for breakfast': 'log f eggs for breakfast', 'lunch: pizza': 'log f lunch: pizza', 'ate pizza today': 'log f pizza',
      'bloated 6': 'log b 6', 'feeling bloated': 'open b', 'feeling good': 'open m', 'felt 7': 'log m 7',
      'worked out': 'habit e', 'worked out yesterday': 'habit e 2026-06-16', 'did exercise yesterday': 'habit e 2026-06-16', 'went to the gym': 'habit e',
      'ran 3 miles': 'new Running 3', 'walked 30 minutes yesterday': 'new Walking 30 2026-06-16', '5000 steps': 'new Steps 5000', 'i meditated 10 min': 'new Meditation 10', 'headache 5': 'new Headache 5',
      'exercise tomorrow': 'todo exercise', 'exercise today': 'todo exercise', 'call mum tomorrow at 5': 'todo call mum', 'remind me to buy milk': 'todo buy milk', 'buy eggs for breakfast': 'todo buy eggs for breakfast', 'chicken for dinner tomorrow': 'todo chicken for dinner', 'lunch with Sam friday': 'todo lunch with Sam', 'lunch with Sam': 'todo lunch with Sam', 'had a meeting': 'new Meetings 1', 'call the clinic about yesterday': 'todo call the clinic about yesterday', 'food shopping today': 'todo food shopping', 'took the bins out': 'new Trash out 1',
      'pooped twice': 'log p 2', 'poop x2': 'log p 2', 'another glass of water': 'habit w 1', 'drank two cups of water': 'habit w 2', 'weighed myself 179': 'log kg 179', 'weight down to 179': 'log kg 179', 'mood good': 'open m', 'had a bad day': 'open m', 'slept badly': 'track sl', 'i slept really well last night': 'track sl',
      'slept from 11 to 7': 'track sl 8', 'slept 10:30pm - 6am': 'track sl 7.5', 'i slept from 23:00 to 6:30 last night': 'track sl 7.5', 'napped 2 to 3': 'new Nap 1', 'walked 8000 steps': 'new Steps 8000', 'temp 99.1': 'new Temperature 99.1', 'bp 120/80': 'new Blood pressure 120/80', 'blood pressure was 118 over 76': 'new Blood pressure 118/76',
      'walked the dog': 'new Dog walks 1', 'skipped breakfast': 'note', 'need bread': 'todo need bread', 'feed the cat': 'todo feed the cat', 'call mum twice': 'todo call mum twice', 'water plants twice': 'todo water plants twice', 'spent 2 hours on report': 'spent', 'cook well': 'todo cook well', 'lost 2 pounds': 'note',
    })) if (says(text) !== want) bad.push(`${text}: got ${says(text)}, want ${want}`);
    assert.deepEqual(bad, []);
    assert.equal(quickList('worked out yesterday', own)[0].hint, 'Tick for yesterday'); assert.equal(quickList('weight 180 yesterday', own)[0].hint, 'Log 180 lbs, yesterday'); assert.equal(quickList('took a poop at 8am', own)[0].hint, 'Log 1 time, 8:00 AM'); assert.equal(quickList('had pizza', own)[0].hint, 'Log “pizza”');
    assert.equal(quickList('water', { ...own, marks: new Map([['w', new Map([['2026-06-16', { count: 8, done: true, skipped: false, slips: 0 }]])]]) })[0].kind, 'habit');
  });
  check('several things in one line', () => {
    const own = { ...data, habits: [habit('w', 'Drink water', { targetCount: 8, unit: 'cups' }), habit('e', 'Exercise'), habit('rw', 'Read and write')], metrics: [metric('kg', 'Weight', 'lbs', { logMode: 'dailySummary' }), metric('m', 'Mood', '/10', { type: 'scale' }), metric('sl', 'Sleep hours', 'hours'), metric('f', 'Food', '', { type: 'text' })], marks: new Map() };
    const says = (text) => { const [row] = quickList(text, own); return row.kind === 'many' ? row.parts.map((part) => `${part.metric?.id ?? part.habit.id} ${part.value ?? part.count ?? part.kind}${part.when ? ` ${part.when.date}` : ''}`).join(', ') + (row.left ? ` | ${row.left}` : '') : row.kind; }, bad = [];
    for (const [text, want] of Object.entries({
      'weight 181, slept 7.5 and mood 6': 'kg 181, sl 7.5, m 6', 'weight 181 slept 7 mood 6': 'kg 181, sl 7, m 6', 'slept 7h30, weight 181 lbs': 'sl 7.5, kg 181', 'weight 181,5, mood 7': 'kg 181.5, m 7', 'mood 7 & 2 cups of water': 'm 7, w 2', 'weight 181; exercise; mood 8': 'kg 181, e habit, m 8',
      'weight 180 and slept 7 yesterday': 'kg 180 2026-06-16, sl 7 2026-06-16', 'yesterday: weight 180, slept 7': 'kg 180 2026-06-16, sl 7 2026-06-16', 'weight 181 and mood 6 yesterday at 9pm': 'kg 181, m 6 2026-06-16',
      'weight 181, mood good': 'kg 181, m open', 'weight 181, slept 7, buy milk': 'kg 181, sl 7 | buy milk', 'ate eggs and toast': 'log', 'read and write': 'habit', 'buy milk and eggs': 'todo', 'call mum, dad': 'todo', 'weight 181 and buy milk': 'kg 181 | buy milk', 'note weight 181, slept 7': 'note', 'weight 181': 'log', 'weight 181.5': 'log',
    })) if (says(text) !== want) bad.push(`${text}: got ${says(text)}, want ${want}`);
    assert.deepEqual(bad, []);
    const [row] = quickList('weight 181, slept 7, buy milk', own); assert.deepEqual([row.title, row.hint], ['Weight 181 lbs and Sleep 7 hours', 'Log both. “buy milk” stays in the box']);
  });
  const { subjectsOf } = await server.ssrLoadModule('/src/utils/insights.ts');
  check('questions are answered from what is kept', () => {
    const made = { createdAt: '2026-05-01T12:00:00Z' }, log = (metricId, date, value, more = {}) => ({ id: metricId + date + value + (more.time ?? ''), metricId, date, timestamp: `${date}T${more.time ?? '12:00'}:00`, value, note: more.note ?? '', tags: more.tags ?? ['event'], createdAt: `${date}T12:00:00`, updatedAt: `${date}T12:00:00` }), daily = { tags: ['daily-summary'] };
    const metrics = [metric('kg', 'Weight', 'lbs', { logMode: 'dailySummary' }), metric('sl', 'Sleep hours', 'hours', { logMode: 'dailySummary' }), metric('p', 'Poop frequency', 'times', { logMode: 'event' }), metric('f', 'Food', '', { type: 'text' }), metric('bp', 'Blood pressure', '', { type: 'text' }), metric('w', 'Water', 'cups', { logMode: 'event' })], habits = [habit('e', 'Exercise', made)];
    const metricLogs = [log('kg', '2026-06-01', 184, daily), log('kg', '2026-06-16', 181.2, daily), log('kg', '2026-05-10', 190, daily), log('sl', '2026-06-15', 8, daily), log('sl', '2026-06-16', 7, daily), log('sl', '2026-06-17', 6, daily), log('sl', '2026-05-20', 5, daily), log('p', '2026-06-15', 1, { time: '08:00' }), log('p', '2026-06-16', 1, { time: '09:30' }), log('p', '2026-06-16', 1, { time: '21:00' }), log('f', '2026-06-10', 'pizza with Sam'), log('f', '2026-06-16', 'pasta'), log('bp', '2026-06-14', '120/80'), log('bp', '2026-06-16', '130/84'), log('w', '2026-06-16', 5), log('w', '2026-06-17', 2)];
    const notes = [{ date: '2026-06-03', text: 'Saw the dentist. Long day.', updatedAt: '' }], todos = [{ id: 't', title: 'Get a haircut', completedAt: '2026-06-05T10:00:00', dueDate: '2026-06-05' }, { id: 'u', title: 'Passport renewal', dueDate: '2026-07-01' }], completions = [{ id: 'c', habitId: 'e', date: '2026-06-15', count: 1, target: 1, notes: '', skipped: false, xpEarned: 0, createdAt: '2026-06-15T12:00:00' }];
    const own = { ...data, habits, metrics, marks: new Map(), library: () => ({ subjects: subjectsOf({ habits, habitCompletions: completions, metricDefinitions: metrics, metricLogs, dayNotes: notes, settings: {} }, today), notes, todos }) }, bad = [];
    const says = (text) => { const [row] = quickList(text, own); return row.kind === 'answer' ? row.title : row.kind; };
    for (const [text, want] of Object.entries({
      'when did i last poop?': 'Poop frequency: Yesterday, 9:00 PM', 'last poop': 'Poop frequency: Yesterday, 9:00 PM', 'how many times did i poop this week': 'Poop frequency: 3 this week', 'how often do i poop': 'Poop frequency: 3', 'how long since i pooped': 'Poop frequency: Yesterday, 9:00 PM',
      "what's my weight": 'Weight: 181.2 lbs, yesterday', 'how much do i weigh': 'Weight: 181.2 lbs, yesterday', 'lowest weight': 'Weight: lowest 181.2 lbs', 'highest weight this month': 'Weight: highest 184 lbs this month', 'average weight in may': 'Weight: 190 lbs on average in May',
      'average sleep this month': 'Sleep hours: 7 hours a day on average this month', 'how many hours did i sleep last night': 'Sleep hours: 6 hours last night', 'average sleep last month': 'Sleep hours: 5 hours a day on average last month', 'most sleep': 'Sleep hours: highest 8 hours in a day',
      'how much water did i drink yesterday': 'Water: 5 cups yesterday', 'how much water today': 'Water: 2 cups today', 'how many cups of water in the last 7 days': 'Water: 7 cups in the last 7 days', 'how much water last month': 'Water: nothing logged last month',
      'when did i last exercise': 'Exercise: done 2 days ago', 'when did I last have pizza': '7 days ago: pizza with Sam', 'when did i last eat pasta': 'Yesterday: pasta', 'when did i last see the dentist': '14 days ago: Saw the dentist.', 'last haircut': '12 days ago: Get a haircut', 'when is my passport renewal': 'Passport renewal: Jul 1, 2026',
      'last blood pressure': 'Blood pressure: 130/84', 'average blood pressure': 'Blood pressure: 125/82 on average', 'exercise streak': 'Exercise: 0 days in a row', 'when did i last see grandma': 'Nothing here about “grandma”',
      'last chance to buy tickets': 'todo', 'call mum about last week': 'todo', 'weight 181': 'log', 'when can I rest': 'todo', 'average': 'todo', 'most important thing': 'todo', 'poop': 'open', 'streak': 'todo', 'what to buy': 'todo', 'how to fix the sink': 'todo', 'total mess in garage': 'todo',
    })) if (says(text) !== want) bad.push(`${text}: got ${says(text)}, want ${want}`);
    assert.deepEqual(bad, []);
  });
  check('timer, focus, note and pages', () => {
    assert.deepEqual([first('start reading').kind, first('start reading').name], ['timer', 'reading']);
    assert.equal(first('focus 50').minutes, 50); assert.equal(first('focus').minutes, 25); assert.equal(first('focus on thesis').name, 'thesis'); assert.deepEqual([first('focus thesis 45').name, first('focus thesis 45').minutes], ['thesis', 45]);
    assert.equal(first('note slept badly').text, 'slept badly'); assert.equal(first('reports').to, '/app/reports'); assert.equal(first('dark').to, '/app/settings');
  });
  check('nothing typed shows what is open today', () => assert.deepEqual(quickList('', data).map((row) => row.id), ['h-w', 'h-r']));
  console.log(`\n${passed} checks passed`);
} finally { await server.close(); }
