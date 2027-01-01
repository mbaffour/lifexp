// Checks schedules, streaks, strength, habits to break and the day start. Run: node tools/test-habits.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
const H = await server.ssrLoadModule('/src/utils/habits.ts');
const D = await server.ssrLoadModule('/src/utils/dates.ts');
const plus = D.addDaysToKey, today = '2026-06-17'; // a Wednesday
let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('ok', name); };
const habit = (frequency, back = 30, more = {}) => ({ id: 'h', name: 'H', unit: 'times', targetCount: 1, frequency, status: 'active', createdAt: `${plus(today, -back)}T12:00:00.000`, ...more });
const row = (back, more = {}) => ({ habitId: 'h', date: plus(today, -back), count: 1, ...more });
const ctx = (off = [], weekStartsOn = 'monday') => ({ off: new Set(off.map((b) => plus(today, -b))), weekStartsOn, today });
const daily = { type: 'daily' }, mwf = { type: 'specificDays', days: [1, 3, 5] }, three = { type: 'timesPerWeek', timesPerWeek: 3 };
const run = (h, rows, c = ctx()) => { const m = H.marksOf(h, rows); return { m, s: H.streakOf(h, m, c), r: H.rateOf(h, m, c), g: H.strengthOf(h, m, c).score, due: H.isDue(h, m, today, c) }; };
const span = (from, to, step = 1) => { const out = []; for (let i = from; i >= to; i -= step) out.push(row(i)); return out; };

const tally = habit(daily, 10, { tally: true, unit: 'cups' });
test('a tally is never due or missed, and keeps every one', () => {
  const marks = H.marksOf(tally, [row(3, { count: 1, target: 1 }), row(3, { count: 1, target: 1 }), row(3, { count: 9, target: 1 })]), ctx = H.contextOf({}, today);
  assert.equal(marks.get(plus(today, -3)).count, 11); assert.equal(H.isDue(tally, marks, today, ctx), false); assert.equal(H.isDue(tally, marks, plus(today, -3), ctx), false);
  assert.deepEqual(H.asked(tally, marks, ctx), []); assert.equal(H.rateOf(tally, marks, ctx), undefined); assert.equal(H.streakOf(tally, marks, ctx).best, 0);
});
test('a tap on minutes asks how many, a tap on cups adds one', () => { assert.equal(H.asksAmount({ ...tally, unit: 'minutes' }), true); assert.equal(H.asksAmount(tally), false); });
test('records from before targets were kept still count as done', () => assert.equal(H.marksOf(habit(daily, 5, { targetCount: 8 }), [row(1)]).get(plus(today, -1)).done, true));
test('part of a target is not done, and reaching it in steps is', () => {
  const h = habit(daily, 5, { targetCount: 8, unit: 'cups' });
  assert.equal(H.marksOf(h, [row(0, { target: 8 })]).get(today).done, false);
  assert.equal(H.marksOf(h, Array.from({ length: 8 }, () => row(0, { target: 8 }))).get(today).done, true);
});
test('raising a target later leaves past days done', () => {
  const m = H.marksOf(habit(daily, 5, { targetCount: 10 }), [row(1, { count: 8, target: 8 })]);
  assert.equal(m.get(plus(today, -1)).done, true);
});
test('chosen days: days in between neither break the streak nor count against it', () => {
  // Wed 10, Fri 12, Mon 15 and not yet today
  const x = run(habit(mwf, 7), [row(7), row(5), row(2)]);
  assert.deepEqual(x.s, { current: 3, best: 3, unit: 'times' }); assert.equal(x.r.pct, 100); assert.equal(x.due, true);
  assert.equal(H.isDue(habit(mwf), new Map(), plus(today, -1), ctx()), false);
});
test('chosen days: missing one breaks it', () => assert.equal(run(habit(mwf, 7), [row(7), row(2)]).s.current, 1));
test('3 times a week: any 3 days will do, and the streak is in weeks', () => {
  // Two full weeks (Mon 1 to Sun 14 June) met on different days, this week one so far.
  const x = run(habit(three, 16), [row(16), row(15), row(11), row(9), row(5), row(3), row(2)]);
  assert.deepEqual(x.s, { current: 2, best: 2, unit: 'weeks' }); assert.equal(x.r.pct, 100); assert.equal(x.due, true);
});
test('3 times a week: met means nothing more is due', () => assert.equal(run(habit(three, 2), [row(2), row(1), row(0)]).due, true));
test('3 times a week: met before today asks for nothing today', () => {
  const thu = '2026-06-18', m = H.marksOf(habit(three, 2), [row(2), row(1), row(0)]);
  assert.equal(H.isDue(habit(three, 2), m, thu, { ...ctx(), today: thu }), false);
});
test('a week that fell short breaks the week streak but only dents the rate', () => {
  const x = run(habit(three, 16), [row(16), row(15), row(11), row(9), row(8)]);
  assert.equal(x.s.current, 0); assert.equal(x.r.done, 5); assert.equal(x.r.asked, 6);
});
test('every 3 days: due again 3 days after the last one', () => {
  const h = habit({ type: 'customInterval', intervalDays: 3 }, 10);
  assert.equal(run(h, [row(2)]).due, false); assert.equal(run(h, [row(3)]).due, true);
  assert.equal(run(h, [row(9), row(6), row(3)]).s.current, 3);
  assert.equal(run(h, [row(9), row(3)]).s.current, 1);
});
test('a skip and a day off both leave the streak alone', () => {
  const rows = [row(4), row(3, { skipped: true, count: 0 }), row(1)];
  assert.equal(run(habit(daily, 4), rows, ctx([2])).s.current, 2);
  assert.equal(run(habit(daily, 4), rows).s.current, 1);
  assert.equal(run(habit(daily, 4), rows, ctx([2, 0])).due, false);
});
test('a whole week off keeps a weekly streak', () => {
  const x = run(habit(three, 23), [row(22), row(20), row(18), row(8), row(5), row(4)], ctx([16, 15, 14, 13, 12, 11, 10]));
  assert.equal(x.s.current, 2);
});
test('one missed day dips the strength, it does not reset it', () => {
  const full = run(habit(daily, 60), span(60, 1)).g, dip = run(habit(daily, 60), span(60, 2)).g;
  assert.ok(full >= 94, String(full)); assert.ok(full - dip >= 3 && full - dip <= 7, `${full} ${dip}`);
});
test('a new habit starts at 0 and does not show 100 after one day', () => { const g = run(habit(daily, 0), [row(0)]).g; assert.ok(g > 0 && g < 10); assert.equal(run(habit(daily, 0), []).g, 0); });
test('today does not count against anything until it is over', () => assert.equal(run(habit(daily, 2), [row(2), row(1)]).r.pct, 100));
test('breaking a habit: days since, best run, slips and money', () => {
  const h = habit(daily, 20, { kind: 'quit', costPerDay: 10 }), slip = (b) => row(b, { slip: true, skipped: true, count: 0 });
  const none = H.quitInfo(h, H.marksOf(h, []), today); assert.equal(none.days, 20); assert.equal(none.saved, 200); assert.equal(none.next, 30);
  const q = H.quitInfo(h, H.marksOf(h, [slip(5), slip(5)]), today);
  assert.equal(q.days, 5); assert.equal(q.best, 15); assert.equal(q.slips, 2); assert.equal(q.clean, 19);
  assert.equal(H.quitInfo(h, H.marksOf(h, [slip(0)]), today).days, 0);
  assert.equal(H.marksOf(h, [slip(5)]).get(plus(today, -5)).done, false);
});
test('a start date before the app was used shows the days but pays only for days since', () => {
  const h = habit(daily, 0, { kind: 'quit', quitFrom: plus(today, -400) }), q = H.quitInfo(h, H.marksOf(h, []), today);
  assert.equal(q.days, 400); assert.equal(H.openMilestone(h, q, () => false), undefined);
  const lived = habit(daily, 7, { kind: 'quit' }); assert.equal(H.openMilestone(lived, H.quitInfo(lived, new Map(), today), () => false), 7);
});
test('with a 4 AM start, 1 AM belongs to the evening before', () => {
  D.applyTimeSettings({ dailyResetTime: '04:00', timeFormat: '24h' });
  assert.equal(D.dayOf(new Date(2026, 5, 17, 1, 0)), '2026-06-16'); assert.equal(D.dayOf(new Date(2026, 5, 17, 4, 0)), '2026-06-17');
  assert.equal(D.dateKey(new Date(2026, 5, 17)), '2026-06-17'); assert.equal(D.dateKey('2026-06-17'), '2026-06-17'); assert.equal(D.prettyClock('14:05'), '14:05');
  D.applyTimeSettings({ dailyResetTime: '00:00', timeFormat: '12h' }); assert.equal(D.prettyClock('14:05'), '2:05 PM');
});
test('labels', () => {
  assert.equal(H.scheduleLabel(habit(mwf)), 'Mon, Wed, Fri'); assert.equal(H.scheduleLabel(habit({ type: 'specificDays', days: [0, 6] })), 'Weekends');
  assert.equal(H.scheduleLabel(habit(three)), '3 times a week'); assert.equal(H.scheduleLabel(habit({ type: 'customInterval', intervalDays: 2 })), 'Every other day');
});
test('a slip does not take back milestones that were reached, and none is paid twice', () => {
  const h = habit(daily, 40, { kind: 'quit' });
  const slipped = [row(5, { slip: true, skipped: true, count: 0 })], info = H.quitInfo(h, H.marksOf(h, slipped), today), open = H.openMilestones(h, info, []);
  assert.equal(info.runs.length, 2);
  assert.deepEqual(open.filter((o) => !o.current).map((o) => o.days), H.openMilestones(h, H.quitInfo(h, new Map(), today), []).map((o) => o.days).filter((days) => days <= 35));
  assert.ok(open.some((o) => !o.current && o.days === 30));
  const paid = open.map((o) => ({ sourceType: 'quest', sourceId: o.id })); assert.equal(new Set(open.map((o) => o.id)).size, open.length);
  assert.deepEqual(H.openMilestones(h, info, paid), []);
  // Claimed before the slip: still claimed after it.
  const early = H.openMilestones(h, H.quitInfo(h, new Map(), today), []).map((o) => ({ sourceType: 'quest', sourceId: o.id }));
  assert.ok(H.openMilestones(h, info, early).every((o) => o.current));
});
console.log(`\n${n} checks passed`);
await server.close();
