// Checks keeping devices the same with a file, and no server at all. Run: node tools/test-carry.mjs
import assert from 'node:assert/strict';
import { clean, contents, device, net } from './device-kit.mjs';
const [A, B, C] = [await device('ca'), await device('cb'), await device('cc')];
let n = 0, failed = 0;
const test = async (name, fn) => { try { await fn(); n += 1; console.log('ok', name); } catch (error) { failed += 1; console.log('FAILED', name, '\n', String(error?.stack ?? error).slice(0, 1100)); } };
const empty = async (dev) => { await dev.db.transaction('rw', dev.db.tables, () => Promise.all(dev.db.tables.map((table) => table.clear()))); localStorage.clear(); };
const fresh = async (dev, name = '') => { await empty(dev); const { makeCategories } = await dev.server.ssrLoadModule('/src/data/seed.ts'); await dev.app.initializeLifeXP('fresh', makeCategories(), undefined, name); const { HABIT_IDEAS, makeHabit } = await dev.server.ssrLoadModule('/src/data/ideas.ts'), categories = await dev.db.categories.toArray(); await dev.db.habits.bulkPut(HABIT_IDEAS.slice(0, 5).map((idea) => makeHabit(idea, categories))); };
const make = async (dev) => { const { file, sent } = await dev.carry.pack(); await sent(); return file.text(); };
const pass = async (from, to) => to.carry.takeIn(await make(from));
const both = async () => { await pass(A, B); await pass(B, A); };
const agree = async (...list) => { const [first, ...rest] = await Promise.all(list.map(contents)); for (const other of rest) assert.deepEqual(clean(other), clean(first)); return first; };
const habits = async (dev) => (await dev.db.habits.toArray()).sort((a, b) => a.name.localeCompare(b.name));
const weight = (dev) => dev.db.metricDefinitions.filter((row) => row.name === 'Weight').first();
const log = async (dev, value) => { const metric = await weight(dev), now = new Date().toISOString(), id = dev.app.uuid('ml_'); await dev.db.metricLogs.add({ id, metricId: metric.id, value, timestamp: now, date: now.slice(0, 10), notes: '', tags: [], createdAt: now, updatedAt: now }); return id; };
const todo = async (dev, title = 'Buy milk') => { const id = dev.app.uuid('todo_'), now = new Date().toISOString(), [category] = await dev.db.categories.toArray(); await dev.db.todoItems.add({ id, title, description: '', categoryId: category.id, priority: 'medium', status: 'open', xpReward: 10, coinReward: 1, tags: [], createdAt: now, updatedAt: now }); return id; };
const wait = () => new Promise((go) => setTimeout(go, 5));

await test('an empty phone becomes like the computer', async () => {
  await fresh(A, 'Ama'); await A.act.logHabit((await habits(A))[0]); await log(A, 180); await todo(A); await empty(B);
  await pass(A, B); const all = await agree(A, B);
  assert.equal(all.userProfile.local_profile.displayName, 'Ama'); assert.ok(all.totals.totalXP > 0);
});
await test('what each adds reaches the other, and a second trip adds nothing', async () => {
  await log(A, 181); await todo(B, 'From the phone'); await both(); const one = await agree(A, B);
  assert.equal(Object.keys(one.todoItems).length, 2); assert.equal(Object.keys(one.metricLogs).length, 2);
  await both(); await both(); assert.deepEqual(clean(await agree(A, B)), clean(one));
});
await test('what is deleted on one is deleted on the other, both ways', async () => {
  const [log1] = await A.db.metricLogs.toArray(); await A.db.metricLogs.delete(log1.id); await pass(A, B); assert.equal(await B.db.metricLogs.get(log1.id), undefined);
  const id = (await B.db.todoItems.toArray())[0].id; await B.db.todoItems.delete(id); await pass(B, A); assert.equal(await A.db.todoItems.get(id), undefined); await agree(A, B);
});
await test('several files in a row from one side', async () => {
  const id = await todo(A, 'Soon gone'); await pass(A, B); await A.db.todoItems.delete(id); await pass(A, B); assert.equal(await B.db.todoItems.get(id), undefined);
  await pass(A, B); await pass(B, A); await agree(A, B);
});
await test('a file that never arrived does no harm', async () => {
  const id = await todo(A, 'Lost'); await make(A); await A.db.todoItems.update(id, { title: 'Found', updatedAt: new Date().toISOString() }); const other = await todo(B, 'Here');
  await pass(B, A); await pass(A, B); const all = await agree(A, B); assert.equal(all.todoItems[id].title, 'Found'); assert.ok(all.todoItems[other]);
});
await test('an old file taken in late brings nothing back', async () => {
  const id = await todo(A, 'Old'), old = await make(A); await B.carry.takeIn(old); await A.db.todoItems.delete(id); await pass(A, B); const now = await contents(B);
  await B.carry.takeIn(old); await pass(A, B); assert.equal(await B.db.todoItems.get(id), undefined); await pass(B, A); assert.equal(await A.db.todoItems.get(id), undefined); assert.ok(now);
});
await test('both change the same things', async () => {
  const id = await todo(A, 'Shared'); await both();
  await A.db.todoItems.update(id, { title: 'New title', updatedAt: new Date().toISOString() }); await wait();
  await B.db.todoItems.update(id, { status: 'completed', completedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  await A.act.saveDayNote('2026-12-01', { text: 'Morning on the computer' }); await B.act.saveDayNote('2026-12-01', { text: 'Evening on the phone' });
  const [habit] = (await habits(A)).slice(-1); await A.act.logHabit(habit); await B.act.logHabit(await B.db.habits.get(habit.id));
  await both(); const all = await agree(A, B);
  assert.equal(all.todoItems[id].title, 'New title'); assert.equal(all.todoItems[id].status, 'completed');
  assert.match(all.dayNotes['2026-12-01'].text, /Morning[^]*Evening|Evening[^]*Morning/);
  assert.equal(Object.values(all.habitCompletions).filter((row) => row.habitId === habit.id).length, habit.targetCount > 1 ? 2 : 1);
});
await test('bingo squares ticked on both are all kept', async () => {
  const now = new Date().toISOString(), row = { id: 'ch_x_2026-12-01', type: 'challenge', key: 'x', title: 'x', description: '', xpReward: 1, coinReward: 0, status: 'open', date: '2026-12-01', marks: ['1@2026-12-01'], createdAt: now, updatedAt: now };
  await A.db.quests.put(row); await both();
  await A.db.quests.update(row.id, { marks: ['2@2026-12-02'], updatedAt: new Date().toISOString() }); await B.db.quests.update(row.id, { marks: ['1@2026-12-01', '3@2026-12-02'], updatedAt: new Date().toISOString() });
  await both(); assert.deepEqual([...(await agree(A, B)).quests[row.id].marks].sort(), ['2@2026-12-02', '3@2026-12-02']);
});
await test('changed here and deleted there is kept', async () => {
  const id = await todo(A, 'Keep me'); await both(); await A.db.todoItems.delete(id); await B.db.todoItems.update(id, { title: 'Still wanted', updatedAt: new Date().toISOString() });
  await wait(); await both(); await both(); assert.equal((await agree(A, B)).todoItems[id].title, 'Still wanted');
});
await test('two devices used apart first have one of each habit, and every entry', async () => {
  await fresh(A, 'Ama'); await fresh(B, 'Ama'); await log(A, 180); await log(B, 181); await A.act.logHabit((await habits(A))[0]); await B.act.logHabit((await habits(B))[1]);
  const names = (await habits(A)).length; await both(); const all = await agree(A, B);
  assert.equal(Object.keys(all.habits).length, names); assert.equal(Object.keys(all.metricLogs).length, 2); assert.equal(new Set(Object.values(all.metricLogs).map((row) => row.metricId)).size, 1);
  assert.equal(Object.keys(all.habitCompletions).length, 2); await both(); assert.deepEqual(clean(await agree(A, B)), clean(all));
});
await test('both send first', async () => {
  for (const order of [0, 1]) {
    await fresh(A, 'Ama'); await fresh(B, 'Ama'); await log(A, 180); await log(B, 181); const fa = await make(A), fb = await make(B);
    if (order) { await A.carry.takeIn(fb); await B.carry.takeIn(fa); } else { await B.carry.takeIn(fa); await A.carry.takeIn(fb); }
    await both(); await both(); const all = await agree(A, B); assert.equal(Object.keys(all.metricLogs).length, 2); assert.equal(Object.values(all.metricDefinitions).filter((row) => row.name === 'Weight').length, 1);
  }
});
await test('pounds there, kilos here', async () => {
  await fresh(A, 'Ama'); const id = await log(A, 200); await empty(B); await pass(A, B); assert.ok(await B.act.changeWeightUnit('kg')); const mine = await log(A, 210);
  await pass(A, B); assert.ok(Math.abs((await B.db.metricLogs.get(mine)).value - 95.25) < 0.1); await pass(B, A); const all = await agree(A, B); assert.ok(Math.abs(all.metricLogs[id].value - 90.72) < 0.1); assert.match((await weight(A)).unit, /^k/);
});
await test('a third device', async () => {
  await fresh(A, 'Ama'); const id = await todo(A, 'Three'); await empty(B); await empty(C); await pass(A, B); await pass(A, C); await B.db.todoItems.delete(id); await log(C, 150);
  await pass(B, C); assert.equal(await C.db.todoItems.get(id), undefined); await pass(C, A); await pass(A, B); await agree(A, B, C); assert.equal(await A.db.todoItems.count(), 0);
});
await test('going back to an old backup does not delete newer things elsewhere', async () => {
  const old = await A.app.exportAllData(); const id = await todo(A, 'After the backup'); await both(); await A.app.importBackup(old, 'replace'); await pass(A, B); assert.ok(await B.db.todoItems.get(id)); await pass(B, A); await agree(A, B); assert.ok(await A.db.todoItems.get(id));
});
await test('undo puts everything back', async () => {
  const before = clean(await contents(B)), about = clean((await B.db.carried.toArray()).map((row) => row.id).sort()); await todo(A, 'Oops'); const taken = await pass(A, B); assert.equal(taken.added, 1); await taken.undo();
  assert.deepEqual(clean(await contents(B)), before); assert.deepEqual(clean((await B.db.carried.toArray()).map((row) => row.id).sort()), about); await both(); await agree(A, B);
});
await test('undo never eats what was written since', async () => {
  await todo(A, 'Came'); const taken = await pass(A, B), mine = await todo(B, 'Just now'); assert.equal(await taken.undo(), false); assert.ok(await B.db.todoItems.get(mine)); await both(); await agree(A, B);
});
await test('the look and the backup date stay with the device', async () => {
  await B.db.settings.update('settings', { theme: 'dark', lastBackupAt: 'x' }); await A.db.settings.update('settings', { theme: 'light' }); await pass(A, B); const own = await B.db.settings.get('settings'); assert.equal(own.theme, 'dark'); assert.equal(own.lastBackupAt, 'x');
});
await test('XP adds up, and coins spent stay spent', async () => {
  await fresh(A, 'Ama'); await empty(B); for (const habit of (await habits(A)).slice(0, 3)) await A.act.logHabit(habit); const xp = (await A.db.userStats.get('stats')).totalXP; await pass(A, B);
  assert.equal((await B.db.userStats.get('stats')).totalXP, xp); await A.db.rewards.put({ id: 'r1', name: 'Film', cost: 1, icon: 'Gift', taken: [{ at: '2026-12-01T10:00:00.000Z', cost: 1 }], createdAt: '2026-12-01' }); await both(); const all = await agree(A, B); assert.equal(all.totals.totalXP, xp);
});
await test('files that should not be taken are refused, and change nothing', async () => {
  const before = clean(await contents(A)), own = await make(A), kind = (text) => A.carry.takeIn(text).then(() => 'taken', (error) => error.problem);
  const newer = JSON.parse(own); newer.carry.v = 9; newer.carry.device = 'z'; const odd = JSON.parse(own); odd.carry.device = 'z'; odd.carry.knows = 5;
  assert.deepEqual([await kind(own), await kind('hello'), await kind('{}'), await kind(JSON.stringify(newer)), await kind(JSON.stringify({ ...newer, schemaVersion: 99 })), await kind(JSON.stringify(odd))], ['own', 'broken', 'broken', 'newer', 'newer', 'broken']);
  assert.deepEqual(clean(await contents(A)), before);
});
await test('an ordinary backup works too', async () => {
  await fresh(A, 'Ama'); await log(A, 170); const plain = JSON.stringify(await A.app.exportAllData()); await empty(B); await B.carry.takeIn(plain); assert.equal(await B.db.metricLogs.count(), 1);
  await log(B, 171); await B.carry.takeIn(plain); assert.equal(await B.db.metricLogs.count(), 2); await both(); await agree(A, B);
});
await test('tags and the order of metrics travel, and tags added apart are both kept', async () => {
  await fresh(A, 'Ama'); await empty(B); await A.act.logMetric(await weight(A), { value: 180, own: ['dairy'] }); await pass(A, B);
  const [row] = await A.db.metricLogs.toArray(); await A.act.editMetricLog(row, { value: 180, own: ['dairy', 'at work'] }); await B.act.editMetricLog(row, { value: 180, own: ['dairy', 'late'] });
  const ids = (await A.db.metricDefinitions.toArray()).map((item) => item.id).reverse(); await A.act.orderMetrics(ids); await both();
  const all = await agree(A, B); assert.deepEqual(all.metricLogs[row.id].tags.slice(1).sort(), ['tag:at work', 'tag:dairy', 'tag:late']); assert.deepEqual(ids.map((id) => all.metricDefinitions[id].order), ids.map((_, i) => i));
});
await test('a metric deleted with its entries goes everywhere, and can be taken back', async () => {
  const metric = await weight(A), count = await A.db.metricLogs.count(), { undo } = await A.act.deleteMetric(metric); await pass(A, B); assert.equal(await B.db.metricLogs.count(), 0); assert.equal(await B.db.metricDefinitions.get(metric.id), undefined);
  await wait(); await undo(); await both(); const all = await agree(A, B); assert.equal(Object.keys(all.metricLogs).length, count); assert.ok(all.metricDefinitions[metric.id]);
});
await test('an entry deleted and taken back is the very same one, once, with its XP', async () => {
  const before = clean(await agree(A, B)), [row] = await A.db.metricLogs.toArray(), back = await A.act.deleteMetricLog(row); await pass(A, B); assert.equal(await B.db.metricLogs.get(row.id), undefined);
  await wait(); await back(); await both(); const after = clean(await agree(A, B)); assert.deepEqual([after.metricLogs, after.xpTransactions, after.totals], [before.metricLogs, before.xpTransactions, before.totals]);
});
await test('Undo on one device takes it back on the other', async () => {
  await A.act.logHabit((await habits(A))[0]); await both(); assert.equal((await B.app.undoLastAction()).undone, true); await both(); assert.equal(Object.keys((await agree(A, B)).habitCompletions).length, 0);
});
await test('a reward taken on both devices is taken twice and paid twice', async () => {
  await fresh(A); await empty(B); await A.db.userStats.update('stats', { totalXP: 2000, coins: 200 }); await A.act.saveReward({ name: 'Cinema', cost: 50, icon: 'Gift' }); await pass(A, B);
  for (const dev of [A, B]) { assert.ok(await dev.act.takeReward((await dev.db.rewards.toArray())[0])); await wait(); }
  await both(); const all = await agree(A, B); assert.equal(Object.values(all.rewards)[0].taken.length, 2); assert.equal(all.totals.coins, 100); assert.equal(all.totals.totalXP, 2000);
});
await test('a device that got a backup of the other joins without doubling', async () => {
  await fresh(A); await A.db.userStats.update('stats', { totalXP: 500, coins: 50 }); await A.act.logHabit((await habits(A))[0]); await log(A, 180); const { totalXP, coins } = await A.db.userStats.get('stats');
  await empty(B); await B.app.importBackup(await A.app.exportAllData(), 'replace'); await log(B, 181); await both(); const all = await agree(A, B); assert.equal(all.totals.totalXP, totalXP); assert.equal(all.totals.coins, coins); assert.equal(Object.keys(all.metricLogs).length, 2);
});
await test('the sample is not sent', async () => { await A.db.settings.update('settings', { demo: true }); await assert.rejects(A.carry.pack(), { problem: 'sample' }); });
await test('no server was called', () => assert.equal(net.calls, 0));
await test('whatever happens in whatever order, they end the same', async () => {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, devs = [A, B, C];
  for (let round = 0; round < 8; round += 1) {
    await fresh(A, 'Ama'); await empty(B); await empty(C); await pass(A, B); await pass(A, C); const live = new Set();
    for (let step = 0; step < 22; step += 1) {
      const dev = devs[Math.floor(rnd() * 3)], what = rnd();
      if (what < 0.3) live.add(await todo(dev, `t${step}`));
      else if (what < 0.45) { const all = await dev.db.todoItems.toArray(); if (all.length) await dev.db.todoItems.delete(all[Math.floor(rnd() * all.length)].id); }
      else if (what < 0.6) { const all = await dev.db.todoItems.toArray(); if (all.length) await dev.db.todoItems.update(all[Math.floor(rnd() * all.length)].id, { title: `e${step}`, updatedAt: new Date().toISOString() }); }
      else if (what < 0.7) await dev.act.logHabit((await habits(dev))[Math.floor(rnd() * 3)]);
      else { const to = devs[(devs.indexOf(dev) + 1 + Math.floor(rnd() * 2)) % 3]; await pass(dev, to); }
      await wait();
    }
    for (let i = 0; i < 2; i += 1) { await pass(A, B); await pass(B, C); await pass(C, A); }
    await pass(A, B); await pass(B, C); await agree(A, B, C);
  }
});
console.log(`\n${n} checks passed${failed ? `, ${failed} FAILED` : ''}`);
await Promise.all([A, B, C].map((dev) => dev.close()));
process.exit(failed ? 1 : 0);
