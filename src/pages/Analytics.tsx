import type { ReactNode } from 'react';
import { format, parseISO } from 'date-fns';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useLifeData } from '../hooks/useLifeData';
import { axisTick, tooltipStyle } from '../utils/chart';
import { averageMetric, compareThisWeekLastWeek, dailySeries, habitCompletionRate, metricTrend, sumTimeByCategory } from '../utils/analytics';
import { addDaysToKey, lastNDays, todayKey } from '../utils/dates';
import { plural } from '../utils/format';
import { startOfWeekKey } from '../utils/progression';

const HEAT_WEEKS = 12;
const shortDate = (key: string) => format(parseISO(key), 'MMM d');

export function Analytics() {
  const data = useLifeData();
  if (!data) return null;
  const recent = new Set(lastNDays(30));
  const series = dailySeries(30, data.xpTransactions, data.habitCompletions, data.timeEntries, data.metricLogs);
  const categories = sumTimeByCategory(data.timeEntries, data.categories);
  const maxMinutes = categories[0]?.minutes ?? 0;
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
        <Trend data={series.map((day) => ({ date: day.date, value: day.xp }))} color="var(--accent)" unit="XP" />
      </ChartPanel>

      <ChartPanel title="Active days" subtitle={`Last ${HEAT_WEEKS} weeks`}>
        <div className="heatmap" role="img" aria-label={`Activity by day over ${HEAT_WEEKS} weeks`}>
          {heat.map((day) => {
            const score = day.habits + day.time + day.metrics;
            const level = score === 0 ? 0 : score < 3 ? 1 : score < 7 ? 2 : score < 12 ? 3 : 4;
            return <span key={day.date} className={`h${level}`} title={`${shortDate(day.date)}: ${plural(day.habits, 'habit')}, ${day.time} h, ${plural(day.metrics, 'metric')}`} />;
          })}
        </div>
        <div className="heat-key" aria-hidden="true">Less {[0, 1, 2, 3, 4].map((n) => <span key={n} className={`h${n}`} />)} More</div>
      </ChartPanel>

      <ChartPanel title="Habit completion" subtitle="Share of the last 30 days">
        {habitRates.length ? (
          <ul className="bar-list">
            {habitRates.map((habit) => <BarRow key={habit.id} name={habit.name} value={`${habit.rate}%`} pct={habit.rate} color="var(--accent)" />)}
          </ul>
        ) : <div className="empty-state">Add a habit to see how often you do it.</div>}
      </ChartPanel>

      <ChartPanel title="Time by category" subtitle="All tracked hours">
        {categories.length ? (
          <ul className="bar-list">
            {categories.slice(0, 10).map((item) => <BarRow key={item.id} name={item.name} value={`${item.hours} h`} pct={(item.minutes / maxMinutes) * 100} color={item.color} />)}
          </ul>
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
          <Trend data={trend.points} color={trend.color} unit={trend.unit} fit />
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

/** One line over time. `fit` zooms the axis to the data, for measures like weight that never get near zero. */
function Trend({ data, color, unit, fit = false }: { data: { date: string; value: number }[]; color: string; unit: string; fit?: boolean }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={shortDate} minTickGap={40} />
        <YAxis tick={axisTick} tickLine={false} axisLine={false} width={44} domain={fit ? ['auto', 'auto'] : [0, 'auto']} allowDecimals={fit} />
        <Tooltip contentStyle={tooltipStyle} labelFormatter={(label) => shortDate(String(label))} formatter={(value) => [`${Number(value).toLocaleString()} ${unit}`, '']} separator="" />
        <Line dataKey="value" stroke={color} strokeWidth={2.5} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
