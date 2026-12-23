import type { ReactNode } from 'react';
import { HeatCalendar, ShareRing, TimeChart } from '../components/Charts';
import { useLifeData } from '../hooks/useLifeData';
import { averageMetric, compareThisWeekLastWeek, dailySeries, habitCompletionRate, metricTrend, sumTimeByCategory } from '../utils/analytics';
import { addDaysToKey, lastNDays, todayKey } from '../utils/dates';
import { startOfWeekKey } from '../utils/progression';

const HEAT_WEEKS = 12;

export function Analytics() {
  const data = useLifeData();
  if (!data) return null;
  const recent = new Set(lastNDays(30));
  const series = dailySeries(30, data.xpTransactions, data.habitCompletions, data.timeEntries, data.metricLogs);
  const categories = sumTimeByCategory(data.timeEntries, data.categories);
  // The biggest five keep their own colours. The rest are one grey part.
  const others = categories.slice(5).reduce((acc, item) => acc + item.hours, 0);
  const timeParts = [
    ...categories.slice(0, 5).map((item) => ({ id: item.id, name: item.name, value: item.hours, color: item.color })),
    ...(others > 0 ? [{ id: 'others', name: 'Everything else', value: others, color: 'var(--text-3)' }] : []),
  ];
  const habitRates = data.habits
    .filter((habit) => habit.status === 'active')
    .map((habit) => ({ id: habit.id, name: habit.name, rate: habitCompletionRate(habit, data.habitCompletions.filter((item) => recent.has(item.date))) }))
    .sort((a, b) => b.rate - a.rate)
    .slice(0, 12);
  const metric = (name: string) => data.metricDefinitions.find((item) => item.name === name);
  const average = (name: string) => averageMetric(metric(name), data.metricLogs);
  const logs = data.metricLogs.slice().reverse();
  const trends = [
    { name: 'Weight', title: 'Weight', color: 'var(--xp)' },
    { name: 'Sleep hours', title: 'Sleep', color: 'var(--steel)' },
    { name: 'Poop frequency', title: 'Poop frequency', color: 'var(--text-2)' },
  ].flatMap((trend) => {
    const definition = metric(trend.name);
    const points = definition ? metricTrend(definition, logs) : [];
    return definition && points.length > 1 ? [{ ...trend, unit: definition.unit, points }] : [];
  });

  const sleep = average('Sleep hours');
  const energy = average('Energy');
  const poop = average('Poop frequency');
  const insights = [
    { title: 'This week', text: compareThisWeekLastWeek(data.timeEntries) },
    habitRates[0]?.rate ? { title: 'Steadiest habit', text: `${habitRates[0].name}, done on ${habitRates[0].rate}% of the last 30 days.` } : null,
    categories[0] ? { title: 'Most time', text: `${categories[0].name}, with ${categories[0].hours} hours tracked.` } : null,
    sleep && energy ? { title: 'Sleep and energy', text: `You average ${sleep.toFixed(1)} hours of sleep and ${energy.toFixed(1)}/10 energy.` } : null,
    poop ? { title: 'Poop frequency', text: `${poop.toFixed(1)} on average each time you log it.` } : null,
  ].filter((item) => item !== null);

  const averages = ['Mood', 'Energy', 'Water intake', 'Caffeine'].flatMap((name) => {
    const definition = metric(name);
    const value = average(name);
    return definition && value !== undefined ? [{ name, value, unit: definition.unit }] : [];
  });

  // Whole weeks, one column each, ending with the current one.
  const today = todayKey();
  const heatStart = addDaysToKey(startOfWeekKey(today, data.settings?.weekStartsOn), -7 * (HEAT_WEEKS - 1));
  const heat = dailySeries(7 * HEAT_WEEKS, data.xpTransactions, data.habitCompletions, data.timeEntries, data.metricLogs).filter((day) => day.date >= heatStart);

  return (
    <main className="page-grid analytics">
      <section className="panel span-all">
        <div className="panel-title"><div><h2>What your logs show</h2><p>Patterns, not causes.</p></div></div>
        <div className="insight-grid">
          {insights.map((insight) => <article key={insight.title}><h3>{insight.title}</h3><p>{insight.text}</p></article>)}
        </div>
      </section>

      <ChartPanel title="XP per day" subtitle="Last 30 days" wide>
        <TimeChart data={series.map((day) => ({ date: day.date, value: day.xp }))} kind="bars" unit="XP" sum />
      </ChartPanel>

      <ChartPanel title="Active days" subtitle="Darker means more logged">
        <HeatCalendar days={heat} />
      </ChartPanel>

      <ChartPanel title="Habit completion" subtitle="Share of the last 30 days">
        {habitRates.length ? (
          <ul className="bar-list">
            {habitRates.map((habit) => <BarRow key={habit.id} name={habit.name} value={`${habit.rate}%`} pct={habit.rate} color="var(--accent)" />)}
          </ul>
        ) : <div className="empty-state">Add a habit to see how often you do it.</div>}
      </ChartPanel>

      <ChartPanel title="Time by category" subtitle="All tracked hours">
        {timeParts.length ? (
          <ShareRing parts={timeParts} unit="h" centre="tracked" />
        ) : <div className="empty-state">Track some time to see where it goes.</div>}
      </ChartPanel>

      {averages.length ? (
        <ChartPanel title="Averages" subtitle="Across everything you logged">
          <dl className="avg-list">
            {averages.map((item) => <div key={item.name}><dt>{item.name}</dt><dd>{item.value.toFixed(1)}<small>{item.unit.startsWith('/') ? '' : ' '}{item.unit}</small></dd></div>)}
          </dl>
        </ChartPanel>
      ) : null}

      {trends.map((trend) => (
        <ChartPanel key={trend.name} title={trend.title} subtitle={`Last ${trend.points.length} logs, ${trend.unit}`}>
          <TimeChart data={trend.points} color={trend.color} unit={trend.unit} fit />
        </ChartPanel>
      ))}
    </main>
  );
}

function ChartPanel({ title, subtitle, wide = false, children }: { title: string; subtitle: string; wide?: boolean; children: ReactNode }) {
  return <section className={`panel ${wide ? 'span-2' : ''}`}><div className="panel-title"><div><h2>{title}</h2><p>{subtitle}</p></div></div>{children}</section>;
}

function BarRow({ name, value, pct, color }: { name: string; value: string; pct: number; color: string }) {
  return (
    <li>
      <span>{name}</span><b>{value}</b>
      <span className="bar"><span style={{ width: `${pct}%`, background: color }} /></span>
    </li>
  );
}
