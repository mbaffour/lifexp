import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowUpDown, Check, ChevronDown, ChevronUp, EyeOff, Plus, Search, Trash2 } from 'lucide-react';
import { db, uuid } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { useOnce } from '../hooks/useOnce';
import { Icon } from '../components/Icon';
import { LogButton } from '../components/LogTile';
import { LogSheet } from '../components/LogSheet';
import { Glide } from '../components/Glide';
import { RowMenu } from '../components/RowMenu';
import { SubjectCard } from '../components/SubjectCard';
import { useToast } from '../components/Toast';
import type { MetricDefinition, MetricLog, MetricLogMode, MetricType } from '../types';
import { guessCategory } from '../utils/analytics';
import { byPlace, deleteMetric, hideMetric, orderMetrics, sureToDelete } from '../utils/actions';
import { beside, isStool, nameKey, showValue, subjectsOf } from '../utils/insights';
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
  const [arranging, setArranging] = useState(false), moved = useRef('');
  const [definition, setDefinition] = useState({ name: '', type: 'number' as MetricType, unit: 'times', logMode: 'both' as MetricLogMode, categoryId: '', icon: 'Activity', color: '#14b8a6' });
  const subjects = useMemo(() => (data?.settings ? subjectsOf({ ...data, habits: [] }) : []), [data]);
  // A row that moved keeps the focus, so it can be moved on with the same key.
  useEffect(() => { if (moved.current) document.querySelector<HTMLElement>(`[data-move="${moved.current}"]:not(:disabled)`)?.focus(); moved.current = ''; }, [data]);
  if (!data?.settings) return null;

  const byId = new Map(data.metricDefinitions.map((metric) => [metric.id, metric]));
  const hidden = data.metricDefinitions.filter((metric) => metric.archived);
  const todayLogs = data.metricLogs.filter((log) => log.date === todayKey() && byId.has(log.metricId));
  // The person's own order, and until they make one what is logged most comes first.
  const recent = new Map<string, number>();
  data.metricLogs.slice(0, 400).forEach((log) => recent.set(log.metricId, (recent.get(log.metricId) ?? 0) + 1));
  const cards = subjects.filter((subject) => subject.name.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => byPlace(byId.get(a.id)!, byId.get(b.id)!) || (recent.get(b.id) ?? 0) - (recent.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  const used = cards.filter((subject) => subject.days.length), unused = cards.filter((subject) => !subject.days.length);
  const names = new Set(data.metricDefinitions.map((metric) => nameKey(metric.name)));
  const ideas = IDEAS.filter(([name]) => !names.has(nameKey(name)));
  const show = async (metric: MetricDefinition) => { await hideMetric(metric, false); setShowNew(false); toast(`${metric.name} added. Tap its plus to log it.`); };
  // Links from the home screen icon and from calendar reminders open straight on a log sheet.
  const wanted = params.get('log')?.toLowerCase(), asked = wanted ? data.metricDefinitions.find((metric) => metric.id === wanted || nameKey(metric.name).startsWith(nameKey(wanted))) : undefined;

  const add = async (metric: Partial<MetricDefinition> & Pick<MetricDefinition, 'name'>) => {
    if (names.has(nameKey(metric.name))) return toast('You already have a metric with that name.', 'warning');
    const now = new Date().toISOString();
    await db.metricDefinitions.add({
      id: uuid('metric_'), description: '', type: 'number', unit: 'times', icon: 'Activity', color: '#14b8a6', goalDirection: 'none', quickLogEnabled: true, logMode: 'both',
      categoryId: guessCategory(data.categories, metric.name), createdAt: now, updatedAt: now, archived: false, ...metric,
    });
    setShowNew(false);
    toast(`${metric.name} added. Tap its plus to log it.`);
  };

  const move = async (at: number, by: 1 | -1) => {
    const ids = cards.map((subject) => subject.id), [id] = ids.splice(at, 1);
    ids.splice(at + by, 0, id);
    // At the end of the list the other arrow is the one left to press.
    moved.current = `${id}${(at + by === 0 ? 1 : at + by === ids.length - 1 ? -1 : by) < 0 ? '-up' : '-down'}`;
    await orderMetrics(ids);
  };
  const hide = async (metric: MetricDefinition) => { await hideMetric(metric); toast(`${metric.name} hidden.`, 'success', () => hideMetric(metric, false)); };
  const remove = async (metric: MetricDefinition, entries: number) => {
    if (!window.confirm(sureToDelete(metric.name, entries))) return;
    const { undo } = await deleteMetric(metric);
    toast(`${metric.name} deleted.`, 'success', undo);
  };

  // What the list shows is what is saved: the person's pick, or the category that fits the name so far.
  const categoryId = definition.categoryId || guessCategory(data.categories, definition.name);
  const submit = (event: FormEvent) => { event.preventDefault(); void once(createMetric); };
  const createMetric = async () => {
    if (!definition.name.trim()) return toast('Give it a name first.', 'warning');
    await add({ ...definition, name: definition.name.trim(), unit: definition.type === 'scale' ? '/10' : definition.type === 'rating' ? '/5' : definition.unit, categoryId });
    setDefinition((current) => ({ ...current, name: '', categoryId: '' }));
  };
  const card = (subject: (typeof cards)[number]) => {
    const metric = byId.get(subject.id);
    return metric ? <SubjectCard key={subject.id} subject={subject} action={<LogButton metric={metric} subject={subject} className="tap-add"><Plus size={20} /></LogButton>} /> : null;
  };

  return (
    <main className="page">
      <div className="toolbar metrics-bar">
        {arranging ? <p className="note">Quick log on Today follows this order too.</p>
          : subjects.length ? <label className="search"><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search metrics" /></label> : null}
        {arranging ? <button className="btn primary push" onClick={() => setArranging(false)}><Check size={16} /> Done</button> : (
          <>
            {subjects.length > 1 ? <button className="btn" aria-label="Arrange metrics" title="Arrange metrics" onClick={() => { setQuery(''); setShowNew(false); setArranging(true); }}><ArrowUpDown size={16} /> <span>Arrange</span></button> : null}
            <button className="btn primary" onClick={() => setShowNew((v) => !v)} aria-expanded={showNew}><Plus size={16} /> New metric</button>
          </>
        )}
      </div>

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
            <label className="span-3">Category<select value={categoryId} onChange={(e) => setDefinition({ ...definition, categoryId: e.target.value })}>{data.categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}</select></label>
            <div className="form-actions span-3">
              <button type="button" className="btn ghost" onClick={() => setShowNew(false)}>Cancel</button>
              <button className="btn primary"><Plus size={16} /> Add metric</button>
            </div>
          </form>
        </section>
      ) : null}

      <h2 className="sr-only">Your metrics</h2>
      {arranging ? (
        <section className="card"><Glide className="list metric-order">
          {cards.map((subject, i) => { const metric = byId.get(subject.id)!; return (
            <li key={subject.id} className="row">
              <span className="row-icon" style={{ color: subject.color }}><Icon name={subject.icon} size={18} /></span>
              <span className="row-main"><strong>{subject.name}</strong></span>
              <button className="icon-btn" data-move={`${subject.id}-up`} aria-label={`Move ${subject.name} up`} disabled={!i} onClick={() => void move(i, -1)}><ChevronUp size={20} /></button>
              <button className="icon-btn" data-move={`${subject.id}-down`} aria-label={`Move ${subject.name} down`} disabled={i === cards.length - 1} onClick={() => void move(i, 1)}><ChevronDown size={20} /></button>
              <RowMenu label={`More for ${subject.name}`} items={[
                { label: 'Hide', icon: <EyeOff size={16} />, onSelect: () => void hide(metric) },
                { label: 'Delete', icon: <Trash2 size={16} />, danger: true, onSelect: () => void remove(metric, subject.logs.length) },
              ]} />
            </li>
          ); })}
        </Glide></section>
      ) : (
        <>
          {used.length ? <div className="subject-cards">{used.map(card)}</div> : null}
          {unused.length ? <><h2 className="section-name">{used.length ? 'Not logged yet' : 'Pick one to start'}</h2><div className="subject-cards small">{unused.map(card)}</div></> : null}
        </>
      )}
      {!cards.length ? <div className="empty"><p>{subjects.length ? 'No metrics match.' : 'Nothing here yet. Add the first thing you want to keep an eye on.'}</p></div> : null}

      <section className="card">
        <header className="card-head"><h2>Today's logs</h2><span className="count">{todayLogs.length}</span></header>
        <ul className="list">
          {todayLogs.map((log) => {
            const metric = byId.get(log.metricId);
            const time = prettyTime(log.timestamp);
            return metric ? (
              <li key={log.id} className="row">
                <button className="row-hit" onClick={() => setEditing(log)} aria-label={`Edit ${metric.name} from ${time}`}>
                  <span className="dot lg" style={{ background: metric.color }} />
                  <span className="row-main"><strong>{metric.name}</strong><small>{[time, ...beside(log, isStool(metric.name))].join(' · ')}</small></span>
                  <span className="row-num">{showValue(log, metric)}</span>
                </button>
              </li>
            ) : null;
          })}
        </ul>
        {!todayLogs.length ? <div className="empty"><p>Nothing logged today. Water, mood, sleep, it all counts.</p></div> : null}
      </section>

      {hidden.length ? (
        <details className="card hidden-metrics"><summary>Hidden metrics ({hidden.length})</summary>
          <ul className="list">{hidden.map((metric) => <li key={metric.id} className="row"><span className="row-main"><strong>{metric.name}</strong></span><button className="btn small" onClick={() => hideMetric(metric, false)}>Show</button></li>)}</ul>
        </details>
      ) : null}
      {asked ? <LogSheet key={asked.id} metric={asked} last={subjects.find((subject) => subject.id === asked.id)?.logs.at(-1)} onClose={() => setParams({}, { replace: true })} /> : null}
      {editing && byId.get(editing.metricId) ? <LogSheet key={editing.id} metric={byId.get(editing.metricId) as MetricDefinition} log={editing} onClose={() => setEditing(null)} /> : null}
    </main>
  );
}
