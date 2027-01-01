import { useMemo, type ReactNode } from 'react';
import { ShareButton } from '../components/Share';
import { canShare, isPrivate } from '../share/ask';
import { SubjectCard } from '../components/SubjectCard';
import { HeatCalendar, ShareRing, TimeChart } from '../components/Charts';
import { useLifeData } from '../hooks/useLifeData';
import { compareThisWeekLastWeek, dailySeries, firstRecord, sumTimeByCategory } from '../utils/analytics';
import { addDaysToKey, dateKey, todayKey } from '../utils/dates';
import { doneDays } from '../utils/habits';
import { headline, patterns, subjectsOf, type Subject } from '../utils/insights';
import { startOfWeekKey } from '../utils/progression';

const HEAT_WEEKS = 12;

export function Analytics() {
  const data = useLifeData();
  const subjects = useMemo(() => (data?.settings ? subjectsOf(data) : []), [data]);
  const links = useMemo(() => patterns(subjects), [subjects]);
  if (!data?.settings) return null;
  const share = (subject: Subject) => (canShare(subject) ? <ShareButton what={subject.name} ask={() => ({ kind: 'subject', subject, range: 30 })} /> : null);
  const xpOn = data.settings.xpEnabled !== false;
  const done = doneDays(data.habits, data.habitCompletions);
  const series = dailySeries(30, data.xpTransactions, done, data.timeEntries, data.metricLogs);
  const categories = sumTimeByCategory(data.timeEntries, data.categories);
  // The biggest five keep their own colours. The rest are one grey part.
  const others = categories.slice(5).reduce((acc, item) => acc + item.hours, 0);
  const timeParts = [
    ...categories.slice(0, 5).map((item) => ({ id: item.id, name: item.name, value: item.hours, color: item.color })),
    ...(others > 0 ? [{ id: 'others', name: 'Everything else', value: others, color: 'var(--text-3)' }] : []),
  ];
  const active = new Set(data.habits.filter((habit) => habit.status === 'active').map((habit) => habit.id));
  const metrics = subjects.filter((subject) => !subject.habit && subject.days.length).sort((a, b) => b.days.length - a.days.length || a.name.localeCompare(b.name));
  const habits = subjects.filter((subject) => subject.habit && active.has(subject.id)).sort((a, b) => Number(Boolean(a.quit)) - Number(Boolean(b.quit)) || (parseInt(headline(b).value) || 0) - (parseInt(headline(a).value) || 0));

  // Whole weeks, one column each, ending with the current one.
  const today = todayKey();
  const heatStart = addDaysToKey(startOfWeekKey(today, data.settings?.weekStartsOn), -7 * (HEAT_WEEKS - 1));
  const heat = dailySeries(7 * HEAT_WEEKS, data.xpTransactions, done, data.timeEntries, data.metricLogs).filter((day) => day.date >= heatStart);

  const week = compareThisWeekLastWeek(data.timeEntries);
  return (
    <main className="page analytics">
    <div className="page-grid">
      <section className="panel span-all">
        <div className="panel-title"><div><h2>What goes together</h2><p>Things that happened on the same day, or one day apart. That does not mean one causes the other.</p></div></div>
        <div className="insight-grid wide">
          {links.map((link) => <article key={link.text}><p>{link.text}</p><small>{link.note}</small><ShareButton what="this finding" ask={() => ({ kind: 'insight', pattern: { ...link, private: link.private || subjects.some((item) => link.ids.includes(item.id) && isPrivate(item)) }, tone: subjects.find((item) => item.id === link.ids[1])?.color ?? '#6d5dfc' })} /></article>)}
          {!links.length ? <article><p>Nothing stands out yet. Log a few things most days, with tags if you like, and links between them show here after about 3 weeks.</p></article> : null}
          {week ? <article><p>{week}</p></article> : null}
        </div>
      </section>

      <ChartPanel title={xpOn ? 'XP per day' : 'Habits per day'} subtitle="Last 30 days" wide>
        <TimeChart data={series.map((day) => ({ date: day.date, value: xpOn ? day.xp : day.habits }))} kind="bars" unit={xpOn ? 'XP' : 'done'} sum since={firstRecord(data.habitCompletions.map((row) => row.date), data.metricLogs.map((row) => row.date), data.timeEntries.map((row) => dateKey(row.startTime)))} />
      </ChartPanel>

      <ChartPanel title="Active days" subtitle="Stronger colour means more logged">
        {heat.some((day) => day.xp || day.habits || day.time || day.metrics) ? <HeatCalendar days={heat} /> : <div className="empty-state">Each day you log something gets a square here.</div>}
      </ChartPanel>

      <ChartPanel title="Time by category" subtitle="All tracked hours" all>
        {timeParts.length ? (
          <ShareRing parts={timeParts} unit="h" centre="tracked" />
        ) : <div className="empty-state">Track some time to see where it goes.</div>}
      </ChartPanel>

    </div>

      <h2 className="section-name">Your metrics</h2>
      {metrics.length ? <div className="subject-cards">{metrics.map((subject) => <SubjectCard key={subject.id} subject={subject} action={share(subject)} />)}</div> : <div className="empty"><p>Log your weight, sleep, mood or anything else and it shows up here.</p></div>}

      <h2 className="section-name">Your habits, last 30 days</h2>
      {habits.length ? <div className="subject-cards">{habits.map((subject) => <SubjectCard key={subject.id} subject={subject} action={share(subject)} />)}</div> : <div className="empty"><p>Add a habit to see how often you do it.</p></div>}
    </main>
  );
}

function ChartPanel({ title, subtitle, wide = false, all = false, children }: { title: string; subtitle: string; wide?: boolean; all?: boolean; children: ReactNode }) {
  return <section className={`panel ${all ? 'span-all' : wide ? 'span-2' : ''}`}><div className="panel-title"><div><h2>{title}</h2><p>{subtitle}</p></div></div>{children}</section>;
}
