import { useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { db, uuid } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { useOnce } from '../hooks/useOnce';
import { Icon } from '../components/Icon';
import { LogButton } from '../components/LogTile';
import { LogSheet } from '../components/LogSheet';
import { SubjectCard } from '../components/SubjectCard';
import { useToast } from '../components/Toast';
import type { MetricDefinition, MetricLog, MetricLogMode, MetricType } from '../types';
import { STOOL_TYPES, amount, stoolType, subjectsOf, valueOf } from '../utils/insights';
import { prettyTime, todayKey } from '../utils/dates';

/** Everyday things people like to count, ready to add in one tap. */
const IDEAS: [name: string, unit: string, icon: string, color: string, more?: Partial<MetricDefinition>][] = [
  ['Coffees', 'cups', 'Coffee', '#92400e'],
  ['Pees', 'times', 'Toilet', '#ca8a04'],
  ['Showers', 'showers', 'ShowerHead', '#0ea5e9'],
  ['Teeth brushed', 'times', 'Sparkles', '#14b8a6'],
  ['Headaches', 'times', 'Brain', '#e11d48'],
  ['Naps', 'naps', 'BedDouble', '#6366f1'],
  ['Alcohol', 'drinks', 'Wine', '#9f1239'],
  ['Laundry', 'loads', 'WashingMachine', '#2563eb'],
  ['Steps', 'steps', 'Footprints', '#16a34a', { logMode: 'dailySummary' }],
  ['Bloating', '/10', 'CircleDot', '#c2410c', { type: 'scale' }],
];

export function LifeMetrics() {
  const data = useLifeData();
  const toast = useToast(), once = useOnce();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<MetricLog | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [definition, setDefinition] = useState({ name: '', type: 'number' as MetricType, unit: 'times', logMode: 'both' as MetricLogMode, categoryId: '', icon: 'Activity', color: '#14b8a6' });
  const subjects = useMemo(() => (data?.settings ? subjectsOf({ ...data, habits: [] }) : []), [data]);
  if (!data?.settings) return null;

  const byId = new Map(data.metricDefinitions.map((metric) => [metric.id, metric]));
  const hidden = data.metricDefinitions.filter((metric) => metric.archived);
  const todayLogs = data.metricLogs.filter((log) => log.date === todayKey());
  // What is in use comes first, by how much it was logged lately.
  const recent = new Map<string, number>();
  data.metricLogs.slice(0, 400).forEach((log) => recent.set(log.metricId, (recent.get(log.metricId) ?? 0) + 1));
  const cards = subjects.filter((subject) => subject.name.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (recent.get(b.id) ?? 0) - (recent.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  const used = cards.filter((subject) => subject.days.length), unused = cards.filter((subject) => !subject.days.length);
  const names = new Set(data.metricDefinitions.map((metric) => metric.name.toLowerCase()));
  const ideas = IDEAS.filter(([name]) => !names.has(name.toLowerCase()));
  const show = async (metric: MetricDefinition) => { await db.metricDefinitions.update(metric.id, { archived: false }); setShowNew(false); toast(`${metric.name} added. Tap its plus to log it.`); };
  // Links from the home screen icon and from calendar reminders open straight on a log sheet.
  const wanted = params.get('log')?.toLowerCase(), asked = wanted ? data.metricDefinitions.find((metric) => metric.id === wanted || metric.name.toLowerCase().startsWith(wanted)) : undefined;

  const add = async (metric: Partial<MetricDefinition> & Pick<MetricDefinition, 'name'>) => {
    if (names.has(metric.name.toLowerCase())) return toast('You already have a metric with that name.', 'warning');
    const now = new Date().toISOString();
    await db.metricDefinitions.add({
      id: uuid('metric_'), description: '', type: 'number', unit: 'times', icon: 'Activity', color: '#14b8a6', goalDirection: 'none', quickLogEnabled: true, logMode: 'both',
      categoryId: data.categories.find((category) => category.name === 'Body Metrics')?.id ?? data.categories[0]?.id, createdAt: now, updatedAt: now, archived: false, ...metric,
    });
    setShowNew(false);
    toast(`${metric.name} added. Tap its plus to log it.`);
  };

  const submit = (event: FormEvent) => { event.preventDefault(); void once(createMetric); };
  const createMetric = async () => {
    if (!definition.name.trim()) return toast('Give it a name first.', 'warning');
    await add({ ...definition, name: definition.name.trim(), unit: definition.type === 'scale' ? '/10' : definition.type === 'rating' ? '/5' : definition.unit, categoryId: definition.categoryId || (data.categories.find((category) => category.name === 'Body Metrics')?.id ?? data.categories[0]?.id) });
    setDefinition((current) => ({ ...current, name: '' }));
  };
  const card = (subject: (typeof cards)[number]) => {
    const metric = byId.get(subject.id);
    return metric ? <SubjectCard key={subject.id} subject={subject} action={<LogButton metric={metric} subject={subject} className="tap-add"><Plus size={20} /></LogButton>} /> : null;
  };

  return (
    <main className="page">
      <section className="summary-strip">
        <div><span>Logged today</span><strong>{todayLogs.length}</strong></div>
        <div><span>Metrics</span><strong>{subjects.length}</strong></div>
        <div><span>All-time logs</span><strong>{data.metricLogs.length.toLocaleString()}</strong></div>
        <button className="btn primary" onClick={() => setShowNew((v) => !v)} aria-expanded={showNew}><Plus size={16} /> New metric</button>
      </section>

      {showNew ? (
        <section className="card">
          <header className="card-head"><h2>New metric</h2></header>
          {ideas.length || hidden.length ? (
            <div className="ideas" role="group" aria-label="Ideas">
              {hidden.map((metric) => <button type="button" key={metric.id} onClick={() => show(metric)}><Icon name={metric.icon} size={16} style={{ color: metric.color }} />{metric.name}</button>)}
              {ideas.map(([name, unit, icon, color, more]) => <button type="button" key={name} onClick={() => add({ name, unit, icon, color, ...more })}><Icon name={icon} size={16} style={{ color }} />{name}</button>)}
            </div>
          ) : null}
          <form className="form-grid" onSubmit={submit}>
            <label className="span-3">Name<input autoFocus value={definition.name} onChange={(e) => setDefinition({ ...definition, name: e.target.value })} placeholder="Headache" /></label>
            <label>Type<select value={definition.type} onChange={(e) => setDefinition({ ...definition, type: e.target.value as MetricType })}><option value="number">Number</option><option value="scale">Scale, 1 to 10</option><option value="rating">Rating, 1 to 5</option><option value="boolean">Yes or no</option><option value="text">Text</option><option value="duration">Duration</option><option value="time">Time</option></select></label>
            <label>Unit<input value={['scale', 'rating', 'boolean', 'text', 'time'].includes(definition.type) ? '' : definition.unit} disabled={['scale', 'rating', 'boolean', 'text', 'time'].includes(definition.type)} onChange={(e) => setDefinition({ ...definition, unit: e.target.value })} /></label>
            <label>How you log it<select value={definition.logMode} onChange={(e) => setDefinition({ ...definition, logMode: e.target.value as MetricLogMode })}><option value="event">Each time it happens</option><option value="dailySummary">Once a day</option><option value="both">Both</option></select></label>
            <label className="span-3">Category<select value={definition.categoryId} onChange={(e) => setDefinition({ ...definition, categoryId: e.target.value })}>{data.categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}</select></label>
            <div className="form-actions span-3">
              <button type="button" className="btn ghost" onClick={() => setShowNew(false)}>Cancel</button>
              <button className="btn primary"><Plus size={16} /> Add metric</button>
            </div>
          </form>
        </section>
      ) : null}

      <label className="search"><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search metrics" aria-label="Search metrics" /></label>
      <h2 className="sr-only">Your metrics</h2>
      {used.length ? <div className="subject-cards">{used.map(card)}</div> : null}
      {unused.length ? <><h2 className="section-name">{used.length ? 'Not logged yet' : 'Pick one to start'}</h2><div className="subject-cards small">{unused.map(card)}</div></> : null}
      {!cards.length ? <div className="empty"><p>{subjects.length ? 'No metrics match.' : 'Nothing here yet. Add the first thing you want to keep an eye on.'}</p></div> : null}

      <section className="card">
        <header className="card-head"><h2>Today's logs</h2><span className="count">{todayLogs.length}</span></header>
        <ul className="list">
          {todayLogs.map((log) => {
            const metric = byId.get(log.metricId), value = valueOf(log, metric), type = metric && stoolType(log);
            const time = prettyTime(log.timestamp);
            return metric ? (
              <li key={log.id} className="row">
                <button className="row-hit" onClick={() => setEditing(log)} aria-label={`Edit ${metric.name} from ${time}`}>
                  <span className="dot lg" style={{ background: metric.color }} />
                  <span className="row-main"><strong>{metric.name}</strong><small>{[time, type ? STOOL_TYPES[type - 1] : '', log.note].filter(Boolean).join(' · ')}</small></span>
                  <span className="row-num">{typeof log.value === 'boolean' ? (log.value ? 'Yes' : 'No') : metric.type === 'text' || value === null ? String(log.value) : amount(value, metric.unit)}</span>
                </button>
              </li>
            ) : null;
          })}
        </ul>
        {!todayLogs.length ? <div className="empty"><p>Nothing logged today. Water, mood, sleep, it all counts.</p></div> : null}
      </section>

      {hidden.length ? (
        <details className="card hidden-metrics"><summary>Hidden metrics ({hidden.length})</summary>
          <ul className="list">{hidden.map((metric) => <li key={metric.id} className="row"><span className="row-main"><strong>{metric.name}</strong></span><button className="btn small" onClick={() => db.metricDefinitions.update(metric.id, { archived: false })}>Show</button></li>)}</ul>
        </details>
      ) : null}
      {asked ? <LogSheet key={asked.id} metric={asked} last={subjects.find((subject) => subject.id === asked.id)?.logs.at(-1)} onClose={() => setParams({}, { replace: true })} /> : null}
      {editing && byId.get(editing.metricId) ? <LogSheet key={editing.id} metric={byId.get(editing.metricId) as MetricDefinition} log={editing} onClose={() => setEditing(null)} /> : null}
    </main>
  );
}
