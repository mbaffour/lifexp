// Checks sync with several devices against the real server code. Run: node tools/test-sync.mjs
import assert from 'node:assert/strict';
import { URL_, clean, contents, device, net } from './sync-kit.mjs';
const [A, B, C] = [await device('a'), await device('b'), await device('c')];
let n = 0;
let failed = 0;
const test = async (name, fn) => { try { await fn(); n += 1; console.log('ok', name); } catch (error) { failed += 1; net.fault = null; console.log('FAILED', name, '\n', String(error?.stack ?? error).slice(0, 900)); } };
const sync = async (...list) => { for (const dev of list) { await dev.eng.syncNow(); const { problem } = await dev.eng.stateNow(); assert.equal(problem, undefined, `${dev.name}: ${problem}`); } };
const agree = async (...list) => {
  const [first, ...rest] = await Promise.all(list.map(contents));
  for (const other of rest) assert.deepEqual(clean(other), clean(first));
  for (const dev of list) assert.equal(await dev.db.outbox.count(), 0, `${dev.name} still has something to send`);
  return first;
};
const fresh = async (dev, name = '') => { await dev.db.transaction('rw', dev.db.tables, () => Promise.all(dev.db.tables.map((table) => table.clear()))); localStorage.clear(); const { makeCategories } = await dev.server.ssrLoadModule('/src/data/seed.ts'), { makeHabit, HABIT_IDEAS } = await dev.server.ssrLoadModule('/src/data/ideas.ts'); const categories = makeCategories(); await dev.app.initializeLifeXP('fresh', categories, { habits: HABIT_IDEAS.slice(0, 3).map((idea) => makeHabit(idea, categories)), metrics: ['Weight', 'Mood', 'Water intake'] }, name); };
const habit = async (dev, i = 0) => (await dev.db.habits.orderBy('id').toArray()).sort((a, b) => a.name.localeCompare(b.name))[i];
const weight = (dev) => dev.db.metricDefinitions.filter((row) => row.name === 'Weight').first();
const logWeight = async (dev, value) => { const metric = await weight(dev), id = dev.app.uuid('ml_'), now = new Date().toISOString(); await dev.db.metricLogs.add({ id, metricId: metric.id, value, timestamp: now, notes: '', tags: [], createdAt: now, updatedAt: now }); return id; };
const todo = async (dev, more = {}) => { const id = dev.app.uuid('todo_'), now = new Date().toISOString(), [category] = await dev.db.categories.toArray(); await dev.db.todoItems.add({ id, title: 'Buy milk', description: '', categoryId: category.id, priority: 'normal', xpReward: 25, coinReward: 2, status: 'open', checklist: [], completedChecklist: [], tags: [], createdAt: now, updatedAt: now, ...more }); return id; };
const pair = async (...others) => { await fresh(A, 'Ama'); const code = await A.eng.turnOn(URL_); await sync(A); for (const dev of others) { await fresh(dev); await dev.eng.join(URL_, code); await sync(dev); } await sync(A, ...others); return code; };

await test('a code survives typing it badly, and a slip is caught', () => {
  const { newCode, readCode, showCode } = A.code;
  for (let i = 0; i < 200; i += 1) {
    const code = newCode();
    assert.equal(readCode(` ${showCode(code).toLowerCase().replace(/0/g, 'o').replace(/1/g, 'l')} `), code);
    const at = i % 26, other = code[at] === 'A' ? 'B' : 'A';
    assert.equal(readCode(code.slice(0, at) + other + code.slice(at + 1)), undefined, 'one wrong letter');
    if (at < 25 && code[at] !== code[at + 1] && ![code[at], code[at + 1]].every((letter) => '0Z'.includes(letter))) assert.equal(readCode(code.slice(0, at) + code[at + 1] + code[at] + code.slice(at + 2)), undefined, 'two letters swapped');
  }
});
await test('a second device gets everything', async () => {
  await fresh(A, 'Ama'); await A.act.logHabit(await habit(A)); await logWeight(A, 180); await todo(A);
  const code = await A.eng.turnOn(URL_); await sync(A);
  await fresh(B); await B.eng.join(URL_, code); await sync(B, A);
  const all = await agree(A, B);
  assert.equal(all.userProfile.local_profile.displayName, 'Ama');
  assert.ok(all.totals.totalXP > 0);
});
await test('nothing readable reaches the server', async () => {
  await pair(B); net.log.length = 0;
  await A.act.saveDayNote('2026-12-01', { text: 'A very private thought' }); await todo(A, { title: 'Call the clinic' }); await sync(A);
  const sent = net.log.join(''), kept = JSON.stringify(net.env.DB.sqlite.prepare('SELECT * FROM items').all()) + JSON.stringify(net.env.DB.sqlite.prepare('SELECT * FROM vaults').all());
  const code = (await A.eng.stateNow()).code;
  for (const word of ['private', 'clinic', 'todo_', 'dayNotes', '2026-12-01', code]) assert.ok(!sent.includes(word) && !kept.includes(word), word);
  assert.ok(sent.length > 100);
});
await test('changes made apart are all kept', async () => {
  await pair(B, C);
  await A.act.logHabit(await habit(A, 0)); await B.act.logHabit(await habit(B, 1)); await logWeight(C, 171);
  await sync(A, B, C, A, B, C);
  const all = await agree(A, B, C);
  assert.equal(Object.keys(all.habitCompletions).length, 2); assert.equal(Object.keys(all.metricLogs).length, 1);
});
await test('the same habit ticked on two devices counts and pays once', async () => {
  await pair(B);
  await A.act.logHabit(await habit(A)); await B.act.logHabit(await habit(B)); const xp = (await A.db.userStats.get('stats')).totalXP;
  await sync(A, B, A, B);
  const all = await agree(A, B), single = (await habit(A)).targetCount === 1;
  assert.equal(Object.keys(all.habitCompletions).length, single ? 1 : 1); assert.equal(all.totals.totalXP, xp);
});
await test('two edits of one record join field by field', async () => {
  await pair(B); const id = await todo(A, { tags: ['home'] }); await sync(A, B);
  await A.db.todoItems.update(id, { title: 'Buy oat milk', tags: ['home', 'shop'] }); await B.db.todoItems.update(id, { priority: 'high', tags: ['urgent'] });
  await sync(B, A, B);
  const row = (await agree(A, B)).todoItems[id];
  assert.equal(row.title, 'Buy oat milk'); assert.equal(row.priority, 'high'); assert.deepEqual([...row.tags].sort(), ['shop', 'urgent']);
});
await test('words written about the same day on two devices are both kept', async () => {
  await pair(B); await A.act.saveDayNote('2026-12-02', { text: 'Morning run.' }); await B.act.saveDayNote('2026-12-02', { text: 'Tea with Kofi.' });
  await sync(A, B, A);
  const { text } = (await agree(A, B)).dayNotes['2026-12-02'];
  assert.ok(text.includes('Morning run.') && text.includes('Tea with Kofi.'));
});
await test('deleting travels, and the later of delete and edit wins', async () => {
  await pair(B); const [one, two] = [await todo(A), await todo(A)]; await sync(A, B);
  await A.db.todoItems.delete(one); await sync(A, B); assert.equal(await B.db.todoItems.get(one), undefined);
  await A.db.todoItems.delete(two); await new Promise((wait) => setTimeout(wait, 5)); await B.db.todoItems.update(two, { title: 'Still wanted' });
  await sync(A, B, A);
  assert.equal((await agree(A, B)).todoItems[two].title, 'Still wanted');
});
await test('an entry deleted and taken back is the very same one, once, with its XP, on every device', async () => {
  await pair(B); await A.act.logMetric(await weight(A), { value: 180, own: ['at home'] }); await sync(A, B);
  const before = clean(await agree(A, B)), [log] = await A.db.metricLogs.toArray(); assert.deepEqual(log.tags.slice(1), ['tag:at home']);
  // Taken back before it was sent, and twice over.
  let back = await A.act.deleteMetricLog(log); await Promise.all([back(), back()]); await sync(A, B);
  let after = clean(await agree(A, B)); assert.deepEqual([after.metricLogs, after.xpTransactions, after.totals], [before.metricLogs, before.xpTransactions, before.totals]);
  // And after the other device has already heard of it.
  back = await A.act.deleteMetricLog(log); await A.act.deleteMetricLog(log); await sync(A, B); assert.equal(await B.db.metricLogs.count(), 0); assert.equal((await B.db.userStats.get('stats')).totalXP, before.totals.totalXP - 8);
  await back(); await back(); await sync(A, B);
  after = clean(await agree(A, B)); assert.deepEqual([after.metricLogs, after.xpTransactions, after.totals], [before.metricLogs, before.xpTransactions, before.totals]);
});
await test('a metric deleted with its entries goes everywhere, and can be taken back', async () => {
  await pair(B); const metric = await weight(A); for (const value of [180, 181, 182]) await A.act.logMetric(metric, { value }); await sync(A, B);
  const { count, undo } = await A.act.deleteMetric(metric); assert.equal(count, 3); await sync(A, B);
  let all = await agree(A, B); assert.equal(Object.keys(all.metricLogs).length, 0); assert.equal(all.metricDefinitions[metric.id], undefined); assert.equal(all.totals.totalXP, 24);
  await undo(); await undo(); await sync(A, B); all = await agree(A, B); assert.equal(Object.keys(all.metricLogs).length, 3); assert.ok(all.metricDefinitions[metric.id]);
});
await test('tags and the order of metrics travel, and tags added apart are both kept', async () => {
  await pair(B); await A.act.logMetric(await weight(A), { value: 180, own: ['dairy'] }); await sync(A, B);
  const [log] = await A.db.metricLogs.toArray(); await A.act.editMetricLog(log, { value: 180, own: ['dairy', 'at work'] }); await B.act.editMetricLog(log, { value: 180, own: ['dairy', 'late'] });
  const ids = (await A.db.metricDefinitions.toArray()).map((row) => row.id).reverse(); await A.act.orderMetrics(ids); await sync(A, B, A);
  const all = await agree(A, B); assert.deepEqual(all.metricLogs[log.id].tags.slice(1).sort(), ['tag:at work', 'tag:dairy', 'tag:late']); assert.deepEqual(ids.map((id) => all.metricDefinitions[id].order), ids.map((_, i) => i));
  const { count, undo } = await A.act.renameTag('LATE', 'Dairy'); assert.equal(count, 1); assert.deepEqual((await A.db.metricLogs.get(log.id)).tags.slice(1).sort(), ['tag:at work', 'tag:dairy']);
  await undo(); await sync(A, B); assert.deepEqual((await agree(A, B)).metricLogs[log.id].tags.slice(1).sort(), ['tag:at work', 'tag:dairy', 'tag:late']);
  // An edit that does not speak of tags, as an older version makes, leaves them.
  await B.act.editMetricLog(await B.db.metricLogs.get(log.id), { value: 179 }); assert.equal((await B.db.metricLogs.get(log.id)).tags.length, 4);
});
await test('changing pounds to kilos while the other device is away', async () => {
  await pair(B); const metric = await weight(A), start = metric.unit, other = start === 'kg' ? 'lbs' : 'kg', heavy = start === 'kg' ? 80 : 180, light = start === 'kg' ? 176.37 : 81.65;
  const old = await logWeight(A, heavy), edited = await logWeight(A, heavy); await sync(A, B);
  const away = await logWeight(B, heavy); await B.db.metricLogs.update(edited, { notes: 'after lunch' }); await A.act.changeWeightUnit(other);
  await sync(A, B, A);
  let all = await agree(A, B);
  for (const id of [old, away, edited]) assert.ok(Math.abs(all.metricLogs[id].value - light) < 0.05, `${all.metricLogs[id].value}`);
  assert.equal(all.metricLogs[edited].notes, 'after lunch');
  const third = await logWeight(B, light); await A.act.changeWeightUnit(start); await sync(B, A, B); all = await agree(A, B);
  for (const id of [old, away, edited, third]) assert.ok(Math.abs(all.metricLogs[id].value - heavy) < 0.05, `${all.metricLogs[id].value}`);
});
await test('a unit change that only got halfway does not spoil the weights', async () => {
  await pair(B); const start = (await weight(A)).unit, other = start === 'kg' ? 'lbs' : 'kg', heavy = start === 'kg' ? 80 : 180, light = start === 'kg' ? 176.37 : 81.65, ids = [];
  for (let i = 0; i < 230; i += 1) ids.push(await logWeight(A, heavy)); await sync(A, B);
  await A.act.changeWeightUnit(other); let posts = 0; net.fault = (url, options) => (options.method === 'POST' && (posts += 1) > 1 ? 'before' : null); await A.eng.syncNow(); net.fault = null; assert.equal((await A.eng.stateNow()).problem, 'offline');
  await sync(B); assert.equal((await weight(B)).unit, other); for (const id of ids) assert.equal((await B.db.metricLogs.get(id)).value, light);
  await fresh(C); await C.eng.join(URL_, (await A.eng.stateNow()).code); for (const id of ids) assert.equal((await C.db.metricLogs.get(id)).value, light);
  await sync(A, B, C, A, B); await agree(A, B, C);
});
await test('a reward taken on both devices is taken twice and paid twice', async () => {
  await fresh(A); await A.db.userStats.update('stats', { totalXP: 2000, coins: 200 }); await A.act.saveReward({ name: 'Cinema', cost: 50, icon: 'Gift' });
  const code = await A.eng.turnOn(URL_); await fresh(B); await B.eng.join(URL_, code); assert.equal((await B.db.userStats.get('stats')).coins, 200);
  for (const dev of [A, B]) { assert.ok(await dev.act.takeReward((await dev.db.rewards.toArray())[0])); await new Promise((wait) => setTimeout(wait, 3)); }
  await sync(A, B, A); const all = await agree(A, B);
  assert.equal(Object.values(all.rewards)[0].taken.length, 2); assert.equal(all.totals.coins, 100); assert.equal(all.totals.totalXP, 2000);
});
await test('Undo on one device takes it back on the other', async () => {
  await pair(B); await A.act.logHabit(await habit(A)); await sync(A, B);
  assert.equal((await B.app.undoLastAction()).undone, true); await sync(B, A);
  const all = await agree(A, B); assert.equal(Object.keys(all.habitCompletions).length, 0);
});
await test('a device with its own history joins without losing or doubling', async () => {
  await fresh(A, 'Ama'); await fresh(B, 'Other'); await A.act.logHabit(await habit(A)); await logWeight(A, 180);
  await B.act.logHabit(await habit(B, 1)); await logWeight(B, 170); await B.act.saveDayNote('2026-12-03', { text: 'From B' });
  const [a, b] = [(await A.db.userStats.get('stats')).totalXP, (await B.db.userStats.get('stats')).totalXP], habits = await A.db.habits.count();
  const code = await A.eng.turnOn(URL_); await sync(A); await B.eng.join(URL_, code); await sync(B, A);
  const all = await agree(A, B);
  assert.equal(Object.keys(all.habits).length, habits); assert.equal(Object.keys(all.metricLogs).length, 2); assert.equal(all.totals.totalXP, a + b); assert.ok(all.dayNotes['2026-12-03']);
  assert.equal(all.userProfile.local_profile.displayName, 'Ama');
  assert.equal(new Set(Object.values(all.metricLogs).map((row) => row.metricId)).size, 1, 'one Weight, not two');
});
await test('a device that got a backup of the other joins without doubling', async () => {
  await fresh(A); await A.db.userStats.update('stats', { totalXP: 500, coins: 50 }); await A.act.logHabit(await habit(A)); await logWeight(A, 180);
  await fresh(B); await B.app.importBackup(await A.app.exportAllData(), 'replace'); await logWeight(B, 181); const { totalXP, coins } = await A.db.userStats.get('stats');
  const code = await A.eng.turnOn(URL_); await sync(A); await B.eng.join(URL_, code); await sync(B, A);
  const all = await agree(A, B); assert.equal(all.totals.totalXP, totalXP); assert.equal(all.totals.coins, coins); assert.equal(Object.keys(all.metricLogs).length, 2);
});
await test('a device with the sample simply takes what is there', async () => {
  const code = await pair(); await fresh(B); await B.db.settings.clear(); await B.app.initializeLifeXP('demo'); await B.eng.join(URL_, code); await sync(B);
  await agree(A, B); assert.ok(!(await B.db.settings.get('settings')).demo);
});
await test('the look stays with each device, the week start does not', async () => {
  await pair(B); await A.db.settings.update('settings', { theme: 'dark', accentColor: '#16a34a', soundEnabled: false }); assert.equal(await A.db.outbox.count(), 0);
  await A.db.settings.update('settings', { weekStartsOn: 'sunday', timeFormat: '24h' }); await sync(A, B);
  const own = await B.db.settings.get('settings'); assert.notEqual(own.accentColor, '#16a34a'); assert.equal(own.timeFormat, '24h'); await agree(A, B);
});
await test('no connection, then a lost answer: nothing lost, nothing doubled', async () => {
  await pair(B); await A.act.logHabit(await habit(A)); net.fault = () => 'before'; await A.eng.syncNow(); assert.equal((await A.eng.stateNow()).problem, 'offline'); assert.ok(await A.db.outbox.count());
  net.fault = (url, options) => (options.method === 'POST' ? 'after' : null); await A.eng.syncNow(); assert.equal((await A.eng.stateNow()).problem, 'offline');
  net.fault = null; await logWeight(A, 170); await sync(A, B); const all = await agree(A, B); assert.equal(Object.keys(all.habitCompletions).length, 1);
});
await test('two devices sending at the same moment', async () => {
  await pair(B, C); const id = await todo(A); await sync(A, B, C);
  await A.db.todoItems.update(id, { title: 'New title' }); await B.db.todoItems.update(id, { priority: 'high' }); await C.db.todoItems.update(id, { description: 'Two litres' });
  await Promise.all([A, B, C].map((dev) => dev.eng.syncNow())); await sync(A, B, C, A, B);
  const row = (await agree(A, B, C)).todoItems[id]; assert.equal(row.title, 'New title'); assert.equal(row.priority, 'high'); assert.equal(row.description, 'Two litres');
});
await test('a clock that is a day behind does not lose what it changes', async () => {
  await pair(B); const id = await todo(A); await sync(A, B); const real = Date.now;
  Date.now = () => real() - 86400000; await B.db.todoItems.update(id, { title: 'From the slow clock' }); await sync(B); Date.now = real; await sync(A);
  assert.equal((await agree(A, B)).todoItems[id].title, 'From the slow clock');
});
await test('a changed code shuts out the old one, and other devices come back with what they had not sent', async () => {
  const old = await pair(B); const [gone, kept] = [await todo(A), await todo(A)]; await sync(A, B);
  const offline = await logWeight(B, 165); const code = await A.eng.changeCode(); await A.db.todoItems.delete(gone); await sync(A);
  assert.notEqual(code, old); await B.eng.syncNow(); assert.equal((await B.eng.stateNow()).problem, 'gone');
  await fresh(C); await assert.rejects(C.eng.join(URL_, old), (error) => error.problem === 'gone');
  await B.eng.join(URL_, code); await sync(B, A); const all = await agree(A, B);
  assert.ok(all.metricLogs[offline]); assert.ok(all.todoItems[kept]); assert.equal(all.todoItems[gone], undefined);
});
await test('what another device sent just before the code changed is not left behind', async () => {
  await pair(B); let sent = false;
  net.fault = (url, options) => { if (options.method === 'DELETE' && !sent) { sent = true; return 'hold'; } return null; };
  const real = globalThis.fetch; let id;
  globalThis.fetch = async (url, options) => { if (options.method === 'DELETE' && !id) { net.fault = null; id = await todo(B); await B.eng.syncNow(); } return real(url, options); };
  await A.eng.changeCode(); globalThis.fetch = real; net.fault = null; assert.ok(await A.db.todoItems.get(id));
});
await test('stopping leaves the records, erasing tells the others', async () => {
  await pair(B); await logWeight(B, 160); await sync(B, A); await B.eng.turnOff(); assert.equal(await B.db.outbox.count(), 0); assert.equal(await B.db.metricLogs.count(), 1);
  await logWeight(B, 161); assert.equal(await B.db.outbox.count(), 0, 'nothing is noted once it is off');
  await A.eng.turnOff(true); assert.equal(await A.db.metricLogs.count(), 1); assert.equal(await A.eng.stateNow(), undefined);
});
await test('restoring a backup reaches the other devices, totals too', async () => {
  await pair(B); await A.act.logHabit(await habit(A)); await sync(A, B); const backup = clean(await A.app.exportAllData()); backup.userStats[0].totalXP += 700; backup.userStats[0].coins += 70;
  await logWeight(A, 150); await sync(A, B); await A.app.importBackup(backup, 'replace'); await sync(A, B); const all = await agree(A, B);
  assert.equal(Object.keys(all.metricLogs).length, 0); assert.equal(all.totals.totalXP, backup.userStats[0].totalXP); assert.ok(all.settings.settings.syncBase.family);
});
await test('records from a newer app, and tampered ones', async () => {
  const code = await pair(B), keys = await A.code.keysOf(code), { sqlite } = net.env.DB, vault = keys.vault;
  const id = await todo(A); await sync(A); const row = sqlite.prepare('SELECT * FROM items WHERE vault = ? ORDER BY seq DESC').get(vault);
  sqlite.prepare('UPDATE items SET stamp = ? WHERE vault = ? AND id = ?').run(`9${row.stamp.slice(1)}`, vault, row.id); await sync(B); assert.equal(await B.db.todoItems.get(id), undefined, 'a changed time does not open');
  const name = await A.code.nameOf(keys, 'todoItems:x'), stamp = A.track.stampOf(Date.now(), 'zzzz'), data = await A.code.lock(keys, name, stamp, { v: 2, t: 'todoItems', k: 'x', r: { id: 'x' } });
  await A.eng.syncNow(); const after = Number((await A.eng.stateNow()).cursor.split(':')[0]);
  await fetch(`${URL_}/v1/vaults/${vault}/changes`, { method: 'POST', headers: { Authorization: `Bearer ${keys.token}` }, body: JSON.stringify({ after, items: [{ id: name, stamp, data }] }) });
  await B.eng.syncNow(); assert.equal((await B.eng.stateNow()).problem, 'update');
});
await test('a quiet check costs one small request', async () => { await pair(B); net.calls = 0; await sync(A); assert.equal(net.calls, 1); });
await test('one endless note does not hold up the rest', async () => {
  await pair(B); await A.act.saveDayNote('2026-12-04', { text: 'x'.repeat(400000) }); const id = await todo(A); await A.eng.syncNow(); assert.equal((await A.eng.stateNow()).problem, 'long'); await sync(B); assert.ok(await B.db.todoItems.get(id));
});
console.log(`${n} checks passed${failed ? `, ${failed} failed` : ''}`);
await Promise.all([A, B, C].map((dev) => dev.close()));
process.exit(failed ? 1 : 0);
