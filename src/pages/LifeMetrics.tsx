import { useState, type FormEvent } from 'react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from 'recharts';
import { axisTick, tooltipStyle } from '../utils/chart';
import { Plus, Search, Trash2 } from 'lucide-react';
import { db, addXP, updateStats, uuid } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { Icon } from '../components/Icon';
import { useToast } from '../components/Toast';
import type { MetricLogMode, MetricType } from '../types';
import { metricTrend } from '../utils/analytics';
import { todayKey } from '../utils/dates';
import { unitFor } from '../utils/format';

export function LifeMetrics() {
  const data = useLifeData();
  const toast = useToast();
  const [selected, setSelected] = useState<string>('');
  const [query, setQuery] = useState('');
  const [logValue, setLogValue] = useState('1');
  const [note, setNote] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [definition, setDefinition] = useState({ name: '', type: 'number' as MetricType, unit: 'times', logMode: 'both' as MetricLogMode, categoryId: '', icon: 'Activity', color: '#14b8a6' });
  if (!data) return null;

  const metrics = data.metricDefinitions.filter((metric) => !metric.archived && metric.name.toLowerCase().includes(query.toLowerCase()));
  const activeMetric = metrics.find((metric) => metric.id === (selected || metrics[0]?.id));
  const todayLogs = data.metricLogs.filter((log) => log.date === todayKey());
  const trend = activeMetric ? metricTrend(activeMetric, data.metricLogs.slice().reverse()) : [];

  const quickLog = async (metricId: string, value: number | string = 1) => {
    const metric = data.metricDefinitions.find((item) => item.id === metricId);
    if (!metric) return;
    await db.metricLogs.add({
      id: uuid('ml_'),
      metricId,
      timestamp: new Date().toISOString(),
      date: todayKey(),
      value,
      note: '',
      tags: metric.logMode === 'event' || metric.logMode === 'both' ? ['event'] : ['daily-summary'],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await addXP(8, 'metric', metricId, `Logged ${metric.name}`);
    await updateStats({ metricsLogged: (data.stats?.metricsLogged ?? 0) + 1 });
    toast(`${metric.name} logged. +8 XP`);
  };

  const saveLog = async (event: FormEvent) => {
    event.preventDefault();
    if (!activeMetric) return;
    const value = activeMetric.type === 'boolean' ? logValue === 'true' : activeMetric.type === 'text' ? logValue : Number(logValue);
    await db.metricLogs.add({
      id: uuid('ml_'),
      metricId: activeMetric.id,
      timestamp: new Date().toISOString(),
      date: todayKey(),
      value,
      note,
      tags: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await addXP(10, 'metric', activeMetric.id, `Logged ${activeMetric.name}`);
    await updateStats({ metricsLogged: (data.stats?.metricsLogged ?? 0) + 1 });
    setNote('');
    toast(`${activeMetric.name} saved. +10 XP`);
  };

  const createMetric = async (event: FormEvent) => {
    event.preventDefault();
    if (!definition.name.trim()) return toast('Metric name is required.', 'warning');
    await db.metricDefinitions.add({
      id: uuid('metric_'),
      name: definition.name.trim(),
      description: '',
      categoryId: definition.categoryId || data.categories.find((category) => category.name === 'Body Metrics')?.id || data.categories[0]?.id,
      type: definition.type,
      unit: definition.unit,
      icon: definition.icon,
      color: definition.color,
      goalDirection: 'none',
      quickLogEnabled: true,
      logMode: definition.logMode,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      archived: false,
    });
    setDefinition((current) => ({ ...current, name: '' }));
    setShowNew(false);
    toast('Metric created.');
  };

  const metricCounts = metrics.map((metric) => ({
    ...metric,
    count: data.metricLogs.filter((log) => log.metricId === metric.id).length,
    today: todayLogs.filter((log) => log.metricId === metric.id).length,
  }));

  return (
    <main className="page">
      <section className="summary-strip">
        <div><span>Logged today</span><strong>{todayLogs.length}</strong></div>
        <div><span>Metrics</span><strong>{metrics.length}</strong></div>
        <div><span>All-time logs</span><strong>{data.metricLogs.length.toLocaleString()}</strong></div>
        <button className="btn primary" onClick={() => setShowNew((v) => !v)} aria-expanded={showNew}><Plus size={16} /> New metric</button>
      </section>

      {showNew ? (
        <section className="card">
          <header className="card-head"><h2>New metric</h2></header>
          <form className="form-grid" onSubmit={createMetric}>
            <label className="span-3">Name<input autoFocus value={definition.name} onChange={(e) => setDefinition({ ...definition, name: e.target.value })} placeholder="Headache" /></label>
            <label>Type<select value={definition.type} onChange={(e) => setDefinition({ ...definition, type: e.target.value as MetricType })}><option value="number">Number</option><option value="scale">Scale</option><option value="rating">Rating</option><option value="boolean">Yes or no</option><option value="text">Text</option><option value="duration">Duration</option><option value="time">Time</option></select></label>
            <label>Unit<input value={definition.unit} onChange={(e) => setDefinition({ ...definition, unit: e.target.value })} /></label>
            <label>How you log it<select value={definition.logMode} onChange={(e) => setDefinition({ ...definition, logMode: e.target.value as MetricLogMode })}><option value="event">Each time it happens</option><option value="dailySummary">Once a day</option><option value="both">Both</option></select></label>
            <label className="span-3">Category<select value={definition.categoryId} onChange={(e) => setDefinition({ ...definition, categoryId: e.target.value })}>{data.categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}</select></label>
            <div className="form-actions span-3">
              <button type="button" className="btn ghost" onClick={() => setShowNew(false)}>Cancel</button>
              <button className="btn primary"><Plus size={16} /> Add metric</button>
            </div>
          </form>
        </section>
      ) : null}

      <div className="two-col metrics-layout">
        <section className="card">
          <div className="toolbar"><label className="search"><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search metrics" aria-label="Search metrics" /></label></div>
          <ul className="list">
            {metricCounts.map((metric) => (
              <li key={metric.id} className={`row selectable ${activeMetric?.id === metric.id ? 'is-selected' : ''}`}>
                <button className="row-hit" onClick={() => setSelected(metric.id)} aria-pressed={activeMetric?.id === metric.id}>
                  <span className="row-icon" style={{ color: metric.color }}><Icon name={metric.icon} size={18} /></span>
                  <span className="row-main">
                    <strong>{metric.name}</strong>
                    <small>{metric.today} today · {metric.count} total</small>
                  </span>
                </button>
                <button className="icon-btn" title={`Log one ${unitFor(1, metric.unit)}`} aria-label={`Log one ${unitFor(1, metric.unit)} of ${metric.name}`} onClick={() => quickLog(metric.id, 1)}><Plus size={17} /></button>
              </li>
            ))}
          </ul>
          {!metricCounts.length ? <div className="empty"><p>No metrics match.</p></div> : null}
        </section>

        <section className="card">
          <header className="card-head"><h2>{activeMetric?.name ?? 'Choose a metric'}</h2>{activeMetric ? <span className="count">{activeMetric.unit}</span> : null}</header>
          {activeMetric ? (
            <>
              {activeMetric.description ? <p className="note">{activeMetric.description}</p> : null}
              <form className="log-form" onSubmit={saveLog}>
                <label>Value<input value={logValue} onChange={(e) => setLogValue(e.target.value)} inputMode={activeMetric.type === 'text' ? 'text' : 'decimal'} /></label>
                <label>Note<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></label>
                <button className="btn primary">Save · +10 XP</button>
              </form>
              {trend.length ? (
                <div className="chart">
                  <ResponsiveContainer width="100%" height={230}>
                    <LineChart data={trend} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="var(--border)" />
                      <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={false} minTickGap={24} />
                      <YAxis tick={axisTick} tickLine={false} axisLine={false} width={44} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Line type="monotone" dataKey="value" stroke={activeMetric.color} strokeWidth={2.5} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : <div className="empty"><p>Your trend line appears after the first log.</p></div>}
            </>
          ) : <div className="empty"><p>Choose or create a metric.</p></div>}
        </section>
      </div>

      <section className="card">
        <header className="card-head"><h2>Today's logs</h2><span className="count">{todayLogs.length}</span></header>
        <ul className="list">
          {todayLogs.map((log) => {
            const metric = data.metricDefinitions.find((item) => item.id === log.metricId);
            return (
              <li key={log.id} className="row">
                <span className="dot lg" style={{ background: metric?.color }} />
                <span className="row-main"><strong>{metric?.name}</strong><small>{log.note || new Date(log.timestamp).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</small></span>
                <span className="row-num">{String(log.value)}<small> {unitFor(Number(log.value), metric?.unit)}</small></span>
                <button className="icon-btn" aria-label={`Delete ${metric?.name} log`} title="Delete" onClick={() => db.metricLogs.delete(log.id).then(() => toast('Metric log deleted.'))}><Trash2 size={16} /></button>
              </li>
            );
          })}
        </ul>
        {!todayLogs.length ? <div className="empty"><p>Nothing logged today. Water, mood, sleep, it all counts.</p></div> : null}
      </section>
    </main>
  );
}
