import { amount, averageOf, fullDays, subjectsOf } from '../utils/insights';
import { useState } from 'react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { Download, FileJson, Printer } from 'lucide-react';
import { db, uuid } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { downloadBlob, toCsv } from '../utils/export';
import { HealthReport } from '../components/HealthReport';
import { sumTimeByCategory } from '../utils/analytics';
import { allMarks, contextOf, isQuit, rateOf } from '../utils/habits';
import { addDaysToKey, dateKey, prettyDate, todayKey } from '../utils/dates';
import { useToast } from '../components/Toast';

export function Reports() {
  const data = useLifeData();
  const toast = useToast();
  const [range, setRange] = useState('weekly');
  const [custom, setCustom] = useState(() => ({ start: addDaysToKey(todayKey(), -29), end: todayKey() }));
  if (!data?.stats) return null;

  const report = (() => {
    const preset = range === 'daily' ? 1 : range === 'monthly' ? 30 : 7;
    const isCustom = range === 'custom' && custom.start && custom.end;
    // Accept the two dates in either order.
    const [start, end] = isCustom ? [custom.start, custom.end].sort() : [addDaysToKey(todayKey(), 1 - preset), todayKey()];
    const days = isCustom ? differenceInCalendarDays(parseISO(end), parseISO(start)) + 1 : preset;
    const ctx = contextOf(data), marks = allMarks(data.habits, data.habitCompletions);
    const own = data.habits.filter((habit) => habit.status === 'active' && !isQuit(habit)).flatMap((habit) => { const rate = rateOf(habit, marks.get(habit.id)!, ctx, days, end); return rate ? [{ habit, rate }] : []; });
    const asked = own.reduce((sum, item) => sum + item.rate.asked, 0), done = own.reduce((sum, item) => sum + item.rate.done, 0);
    const time = data.timeEntries.filter((item) => dateKey(item.startTime) >= start && dateKey(item.startTime) <= end);
    const metrics = data.metricLogs.filter((item) => item.date >= start && item.date <= end);
    const todos = data.todoItems.filter((item) => dateKey(item.createdAt) <= end && (item.dueDate ?? item.scheduledDate ?? dateKey(item.createdAt)) >= start);
    const completedTodos = data.todoItems.filter((item) => item.completedAt && dateKey(item.completedAt) >= start && dateKey(item.completedAt) <= end);
    const timetableBlocks = data.timetableBlocks.filter((item) => item.date >= start && item.date <= end);
    const completedBlocks = timetableBlocks.filter((item) => item.status === 'completed');
    const xp = data.xpTransactions.filter((item) => dateKey(item.createdAt) >= start && dateKey(item.createdAt) <= end);
    const categories = sumTimeByCategory(time, data.categories);
    return {
      title: `${range[0].toUpperCase()}${range.slice(1)} LifeXP report`,
      start,
      end,
      totalXP: xp.reduce((sum, item) => sum + item.amount, 0),
      habitCompletionRate: asked ? Math.round((done / asked) * 100) : 0,
      habitSummary: own.map(({ habit, rate }) => `${habit.name}: ${rate.done} of ${rate.asked} (${rate.pct}%)`),
      timeMinutes: time.reduce((sum, item) => sum + item.durationMinutes, 0),
      todoCompletionRate: todos.length ? Math.round((completedTodos.length / todos.length) * 100) : 0,
      timetableCompletionRate: timetableBlocks.length ? Math.round((completedBlocks.length / timetableBlocks.length) * 100) : 0,
      completedTodos: completedTodos.length,
      completedBlocks: completedBlocks.length,
      categories,
      topActivities: time.slice(0, 5).map((item) => `${item.title} (${item.durationMinutes} min)`),
      metrics,
      metricSummary: subjectsOf({ ...data, habits: [] }).flatMap((subject) => {
        const own = fullDays(subject, subject.days.filter((day) => day.date >= start && day.date <= end)), average = averageOf(own);
        if (average === undefined) return [];
        const total = own.reduce((sum, day) => sum + day.value, 0);
        return [`${subject.name}: ${amount(average, subject.unit)}${subject.way === 'measure' ? ' on average' : ` a day on average, ${amount(total, subject.unit)} in all`}`];
      }),
      achievements: data.achievements.filter((item) => item.unlockedAt && dateKey(item.unlockedAt) >= start && dateKey(item.unlockedAt) <= end),
      weakSpots: own.filter(({ rate }) => rate.pct < 50).sort((x, y) => x.rate.pct - y.rate.pct).slice(0, 5).map(({ habit }) => habit.name),
      focus: categories[0]?.name ? `Most of your time went to ${categories[0].name}. Pick one habit to give a little more room next.` : 'Log one thing tomorrow. That is enough to start a picture.',
    };
  })();

  if (range === 'health') return <HealthReport data={data} onBack={setRange} />;

  const saveReport = async () => {
    await db.reports.add({ id: uuid('report_'), title: report.title, rangeStart: report.start, rangeEnd: report.end, payload: report, createdAt: new Date().toISOString() });
    toast('Report saved locally.');
  };

  return (
    <main className="page-stack reports-page">
      <section className="panel">
        <div className="panel-title">
          <div><h2>Build a report</h2><p>Daily, weekly, monthly or custom summaries to print or export.</p></div>
          <select value={range} onChange={(e) => setRange(e.target.value)}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="custom">Custom date range</option><option value="health">For a doctor</option></select>
        </div>
        {range === 'custom' ? (
          <div className="form-grid report-range">
            <label>From<input type="date" value={custom.start} max={todayKey()} onChange={(e) => setCustom({ ...custom, start: e.target.value })} /></label>
            <label>To<input type="date" value={custom.end} max={todayKey()} onChange={(e) => setCustom({ ...custom, end: e.target.value })} /></label>
          </div>
        ) : null}
        <div className="row-actions">
          <button className="btn primary" onClick={saveReport}><FileJson size={16} /> Save report</button>
          <button className="btn ghost" onClick={() => window.print()}><Printer size={16} /> Print / Save PDF</button>
          <button className="btn ghost" onClick={() => downloadBlob(`lifexp-${range}-report.json`, JSON.stringify(report, null, 2))}><Download size={16} /> Export JSON</button>
          <button className="btn ghost" onClick={() => downloadBlob(`lifexp-${range}-summary.csv`, toCsv([report as unknown as Record<string, unknown>]), 'text/csv')}><Download size={16} /> Export CSV</button>
        </div>
      </section>

      <section className="report-sheet">
        <h1>{report.title}</h1>
        <p>{prettyDate(report.start)} to {prettyDate(report.end)}</p>
        <div className="stat-grid">
          <div><span>Total XP</span><strong>{report.totalXP.toLocaleString()}</strong></div>
          <div><span>Level</span><strong>{data.stats.currentLevel}</strong></div>
          <div><span>Habit rate</span><strong>{report.habitCompletionRate}%</strong></div>
          <div><span>Time tracked</span><strong>{(report.timeMinutes / 60).toFixed(1)}h</strong></div>
          <div><span>To-do rate</span><strong>{report.todoCompletionRate}%</strong></div>
          <div><span>Timetable rate</span><strong>{report.timetableCompletionRate}%</strong></div>
        </div>
        <h2>Habits</h2>
        {report.habitSummary.length ? <ul>{report.habitSummary.map((line) => <li key={line}>{line}</li>)}</ul> : <p>No habits were due in this range.</p>}
        <h2>Time by category</h2>
        <ul>{report.categories.map((item) => <li key={item.id}>{item.name}: {item.hours}h</li>)}</ul>
        <h2>Top activities</h2>
        <ul>{report.topActivities.map((item, index) => <li key={index}>{item}</li>)}</ul>
        <h2>Life metrics summary</h2>
        {report.metricSummary.length ? <ul>{report.metricSummary.map((line) => <li key={line}>{line}</li>)}</ul> : <p>Nothing logged in this range.</p>}
        <h2>Planner summary</h2>
        <p>{report.completedTodos} to-dos completed and {report.completedBlocks} timetable blocks checked off in this range.</p>
        <h2>Could use more room</h2>
        <p>{report.weakSpots.length ? report.weakSpots.join(', ') : 'Nothing stands out. Every habit was done at least half the time.'}</p>
        <h2>Suggested focus</h2>
        <p>{report.focus}</p>
      </section>
    </main>
  );
}
