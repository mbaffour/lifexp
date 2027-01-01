import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, PencilLine, Plus } from 'lucide-react';
import { db, uuid } from '../db/lifexpDb';
import { METRIC_IDEAS, isCountIdea } from '../data/ideas';
import type { useLifeData } from '../hooks/useLifeData';
import type { MetricDefinition, MetricLog } from '../types';
import { deleteMetricLog, hideMetric, logMetric, startCounting } from '../utils/actions';
import { addDaysToKey, prettyTime, todayKey } from '../utils/dates';
import { isCounter, nameKey, valueOf, type Subject } from '../utils/insights';
import { num } from '../utils/format';
import { buzz } from '../utils/sound';
import { Icon } from './Icon';
import { LogSheet } from './LogSheet';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

/** Things that happen and are worth a tally. The whole top of a button adds one, and its foot opens the history. */
export function TallyCard({ data, counters, subjects }: { data: NonNullable<ReturnType<typeof useLifeData>>; counters: MetricDefinition[]; subjects: Map<string, Subject> }) {
  const toast = useToast(), today = todayKey(), week = addDaysToKey(today, -6);
  const [choosing, setChoosing] = useState(false), [lastId, setLastId] = useState(''), [editing, setEditing] = useState<MetricLog | null>(null);
  const sum = (metric: MetricDefinition, from: string) => data.metricLogs.reduce((total, log) => (log.metricId === metric.id && log.date >= from && log.date <= today ? total + (valueOf(log, metric) ?? 0) : total), 0);
  const last = data.metricLogs.find((log) => log.id === lastId), lastMetric = last && counters.find((metric) => metric.id === last.metricId);

  const tap = async (metric: MetricDefinition) => {
    const id = uuid('ml_');
    buzz(10);
    const xp = await logMetric(metric, { id, value: metric.type === 'boolean' ? true : 1 });
    setLastId(id);
    // Counted from the records, so quick taps in a row each say the right number.
    const now = (await db.metricLogs.where('metricId').equals(metric.id).toArray()).reduce((total, log) => (log.date === today ? total + (valueOf(log, metric) ?? 0) : total), 0);
    toast(`${metric.name}: ${num(now)} today.${xp ? ` +${xp} XP` : ''}`, 'logged', () => deleteMetricLog({ id }));
  };

  return (
    <section className="card tally-card">
      <header className="card-head">
        <h2>Tap to count</h2>
        {counters.length ? <button className="link link-btn" onClick={() => setChoosing(true)}><Plus size={15} /> Add or remove</button> : null}
      </header>
      {counters.length ? (
        <div className="tally">
          {counters.map((metric) => {
            const count = sum(metric, today), goal = subjects.get(metric.id)?.goal;
            return (
              <div key={metric.id} className={`tally-one ${count ? 'is-on' : ''}`}>
                <button className="tally-tap" aria-label={`Log ${metric.name}`} onClick={() => void tap(metric)}>
                  <span className="tap-icon" style={{ color: metric.color }}><Icon name={metric.icon} size={18} /></span>
                  <b>{num(count)}{goal ? <small> of {num(goal)}</small> : null}</b>
                  <strong>{metric.name}</strong>
                </button>
                <Link className="tally-week" to={`/app/metrics/${metric.id}`} aria-label={`${metric.name}, ${num(sum(metric, week))} in 7 days. Open history`}>{num(sum(metric, week))} in 7 days <ChevronRight size={14} /></Link>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="empty"><p>Bathroom trips, coffees, headaches, sex: pick what you want a tally of, then one tap adds one.</p><button className="btn small" onClick={() => setChoosing(true)}><Plus size={15} /> Choose what to count</button></div>
      )}
      {last && lastMetric ? <p className="tally-last"><span>{lastMetric.name}, {prettyTime(last.timestamp)}</span><button className="btn small" onClick={() => setEditing(last)}><PencilLine size={14} /> Add details</button></p> : null}
      {choosing ? <CountSheet metrics={data.metricDefinitions} onClose={() => setChoosing(false)} /> : null}
      {editing && lastMetric ? <LogSheet metric={lastMetric} log={editing} onClose={() => setEditing(null)} /> : null}
    </section>
  );
}

/** Choose what has a button: everyday ideas that switch on and off, and anything else by name. */
function CountSheet({ metrics, onClose }: { metrics: MetricDefinition[]; onClose: () => void }) {
  const toast = useToast(), [name, setName] = useState(''), [error, setError] = useState('');
  const known = new Map(metrics.map((metric) => [nameKey(metric.name), metric]));
  const own = metrics.filter((metric) => isCounter({ ...metric, archived: false, quickLogEnabled: true }) && !METRIC_IDEAS.some(([idea]) => nameKey(idea) === nameKey(metric.name)));
  const rows = [
    ...METRIC_IDEAS.filter(isCountIdea).map(([idea, , icon, color]) => { const metric = known.get(nameKey(idea)); return { name: metric?.name ?? idea, icon: metric?.icon ?? icon, color: metric?.color ?? color, metric }; }),
    ...own.map((metric) => ({ name: metric.name, icon: metric.icon, color: metric.color, metric })),
  ];
  const start = async (what: string) => {
    if (await startCounting(what)) return true;
    setError(`You already keep ${what} in another way, so it has no tally.`);
    return false;
  };
  const flip = async (row: (typeof rows)[number]) => {
    if (!row.metric || !isCounter(row.metric)) return void start(row.name);
    await hideMetric(row.metric);
    toast(`${row.name} taken off. What you logged is kept.`, 'info');
  };
  const submit = async () => {
    if (!name.trim()) return true;
    if (!await start(name.trim())) return false;
    toast(`${name.trim()} added. Tap it each time it happens.`);
  };
  return (
    <Sheet title="What do you want to count?" onClose={onClose} onSubmit={submit}>
      <p className="note">Everything you pick gets a button on Today. One tap adds one. Only you see it.</p>
      <div className="ideas" role="group" aria-label="Things to count">
        {rows.map((row) => { const on = Boolean(row.metric && isCounter(row.metric)); return <button type="button" key={row.metric?.id ?? row.name} aria-pressed={on} onClick={() => void flip(row)}>{on ? <Check size={16} strokeWidth={3} /> : <Icon name={row.icon} size={16} style={{ color: row.color }} />}{row.name}</button>; })}
      </div>
      <label>Something else<input value={name} maxLength={40} onChange={(event) => { setName(event.target.value); setError(''); }} placeholder="Sneezes" /></label>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="sheet-actions"><button className="btn primary lg">{name.trim() ? `Add ${name.trim()}` : 'Done'}</button></div>
    </Sheet>
  );
}
