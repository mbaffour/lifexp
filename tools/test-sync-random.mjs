// Three devices doing random things with a bad connection, then checked for agreement.
// Run: node tools/test-sync-random.mjs [seconds] [seed]
import assert from 'node:assert/strict';
import { URL_, clean, contents, device, net } from './sync-kit.mjs';
const [seconds, first] = [Number(process.argv[2] ?? 40), Number(process.argv[3] ?? 1)];
const devices = [await device('a'), await device('b'), await device('c')], [A] = devices;
let state = 1;
const random = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32; };
const pick = (list) => list[Math.floor(random() * list.length)], day = (dev, back) => { const date = new Date(Date.now() - back * 86400000); return date.toISOString().slice(0, 10); };
const { makeCategories } = await A.server.ssrLoadModule('/src/data/seed.ts'), { makeHabit, HABIT_IDEAS } = await A.server.ssrLoadModule('/src/data/ideas.ts');
// Clocks are never the same on two devices.
const realNow = Date.now, AHEAD = { a: 0, b: 90_000, c: -45_000 };
let ahead = 0;
Date.now = () => realNow() + ahead;
const written = new Set(), log = [];
const some = async (dev, table) => pick(await dev.db.table(table).toArray());
const iso = () => new Date().toISOString();
const ACTS = {
  habit: async (dev) => { const row = await some(dev, 'habits'); if (row) await dev.act.logHabit(row, { count: random() < .4 ? 1 : undefined, skipped: random() < .1, date: random() < .3 ? day(dev, 1) : undefined }); },
  clear: async (dev) => { const row = await some(dev, 'habits'); if (row) await dev.act.clearHabitDay(row); },
  undo: (dev) => dev.app.undoLastAction(),
  weight: (dev) => dev.db.transaction('rw', dev.db.metricDefinitions, dev.db.metricLogs, async () => { const metric = await dev.db.metricDefinitions.filter((row) => row.name === 'Weight').first(); if (metric) await dev.db.metricLogs.add({ id: dev.app.uuid('ml_'), metricId: metric.id, value: metric.unit === 'kg' ? 80 : 176.37, timestamp: iso(), notes: '', tags: [], createdAt: iso(), updatedAt: iso() }); }),
  unit: async (dev) => { const settings = await dev.db.settings.get('settings'); await dev.act.changeWeightUnit(settings.weightUnit === 'kg' ? 'lbs' : 'kg'); },
  note: async (dev) => { const date = day(dev, Math.floor(random() * 3)), word = `w${Math.floor(random() * 1e9)}`, own = await dev.db.dayNotes.get(date); written.add(word); await dev.act.saveDayNote(date, { text: `${own?.text ?? ''} ${word}`.trim() }); },
  todo: async (dev) => dev.db.todoItems.add({ id: dev.app.uuid('todo_'), title: 'x', description: '', categoryId: (await some(dev, 'categories')).id, priority: 'normal', xpReward: 25, coinReward: 2, status: 'open', checklist: [], completedChecklist: [], tags: [], createdAt: iso(), updatedAt: iso(), dueDate: day(dev, 0), repeat: random() < .5 ? { every: 1, unit: 'day' } : undefined }),
  done: async (dev) => { const row = (await dev.db.todoItems.toArray()).filter((item) => item.status === 'open')[0]; if (row && dev.act.completeTodo) await dev.act.completeTodo(row); },
  edit: async (dev) => { const row = await some(dev, 'todoItems'); if (row) await dev.db.todoItems.update(row.id, pick([{ title: `t${state}` }, { tags: [...row.tags, `g${state % 9}`] }, { priority: pick(['low', 'high']) }])); },
  drop: async (dev) => { const row = await some(dev, 'todoItems'); if (row) await dev.db.todoItems.delete(row.id); },
  category: async (dev) => { const rows = await dev.db.categories.toArray(); if (random() < .5 && rows.length > 4) { const [one, two] = [pick(rows), pick(rows)]; if (one.id !== two.id) await dev.act.removeCategory(one, two.id); } else await dev.act.saveCategory({ name: `C${state % 50}`, color: '#123456' }); },
  time: async (dev) => { const row = await some(dev, 'timeEntries'); if (row && random() < .6) await dev.act.editTime(row, { title: `e${state}`, durationMinutes: 5 + (state % 50) }); else await dev.act.saveTime({ title: 'Focus', categoryId: (await some(dev, 'categories')).id, startTime: iso(), endTime: iso(), durationMinutes: 25, mode: 'focus', tags: [], notes: '' }); },
  quest: (dev) => dev.app.claimQuest(`${day(dev, 0)}:habits3`, 40, 'Three habits'),
  award: async (dev) => { const row = await some(dev, 'achievements'); await dev.app.unlockAchievements([row.id]); },
  reward: async (dev) => { const row = await some(dev, 'rewards'); if (row && random() < .8) await dev.act.takeReward(row); else await dev.act.saveReward({ name: `R${state % 9}`, cost: 3, icon: 'Gift' }); },
  setting: (dev) => dev.db.settings.update('settings', { weekStartsOn: pick(['sunday', 'monday']), theme: pick(['dark', 'light']) }),
  sync: (dev) => dev.eng.syncNow(), sync2: (dev) => dev.eng.syncNow(),
};
const until = realNow() + seconds * 1000;
let runs = 0, acts = 0, seed = first;
for (; realNow() < until; seed += 1) {
  state = seed * 7919; log.length = 0; written.clear(); net.fault = null; net.during = null; ahead = 0;
  // Sync goes off first, or wiping the records would be noted and switch it on again.
  for (const dev of devices) { await dev.eng.syncNow(); await dev.db.syncState.clear(); await dev.db.transaction('rw', dev.db.tables, () => Promise.all(dev.db.tables.map((table) => table.clear()))); const categories = makeCategories(); await dev.app.initializeLifeXP('fresh', categories, { habits: HABIT_IDEAS.slice(0, 4).map((idea) => makeHabit(idea, categories)), metrics: ['Weight'] }); }
  const steps = 25 + Math.floor(random() * 50), late = random() < .5;
  const code = await A.eng.turnOn(URL_);
  const join = async (dev) => { await A.eng.syncNow(); await dev.eng.join(URL_, code); };
  if (!late) for (const dev of devices.slice(1)) await join(dev);
  try {
    for (let i = 0; i < steps; i += 1) {
      const bad = random() < .25; net.fault = bad ? () => { const x = random(); return x < .3 ? 'before' : x < .5 ? 'after' : null; } : null;
      const dev = pick(devices), name = pick(Object.keys(ACTS)); log.push(`${dev.name}.${name}`); acts += 1; ahead = AHEAD[dev.name] ?? 0;
      // Sometimes the person goes on while the records are being sent.
      let busy = false;
      net.during = random() < .4 ? async (options) => { if (options.method !== 'POST' || busy) return; busy = true; const next = pick(['edit', 'time', 'note', 'todo']); log.push(`(${dev.name}.${next})`); await ACTS[next](dev); } : null;
      if (random() < .2) await Promise.all([ACTS[name](dev), pick(devices).eng.syncNow()]); else await ACTS[name](dev);
    }
    net.fault = null; net.during = null;
    if (late) for (const dev of devices.slice(1)) await join(dev);
    for (let i = 0; i < 3; i += 1) for (const dev of devices) await dev.eng.syncNow();
    const all = await Promise.all(devices.map(contents));
    for (const other of all.slice(1)) assert.deepEqual(clean(other), clean(all[0]));
    for (const dev of devices) { const now = await dev.eng.stateNow(); assert.equal(now.problem, undefined); assert.equal(await dev.db.outbox.count(), 0); }
    const [end] = all, words = Object.values(end.dayNotes).map((row) => row.text).join(' ');
    for (const word of written) assert.ok(words.includes(word), `lost a note: ${word}`);
    for (const row of Object.values(end.metricLogs)) { const unit = end.metricDefinitions[row.metricId]?.unit; assert.ok(Math.abs(Number(row.value) - (unit === 'kg' ? 80 : 176.37)) < .1, `${row.value} ${unit}`); }
    const paid = Object.values(end.xpTransactions).filter((row) => ['quest', 'achievement', 'todo'].includes(row.sourceType)).map((row) => row.sourceType + row.sourceId); assert.equal(new Set(paid).size, paid.length, 'paid twice');
    for (const table of ['habits', 'metricDefinitions', 'todoItems']) for (const row of Object.values(end[table])) assert.ok(end.categories[row.categoryId], `${table} without a category`);
  } catch (error) { console.log(`FAILED with seed ${seed} (${late ? 'late' : 'early'} join)\n${log.join(' ')}\n${String(error.stack).slice(0, 2500)}`); process.exit(1); }
  runs += 1;
}
console.log(`ok, ${runs} runs and ${acts} actions, seeds ${first} to ${seed - 1}`);
process.exit(0);
