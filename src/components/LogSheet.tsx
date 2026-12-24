import { useEffect, useRef, useState, type FormEvent } from 'react';
import { format } from 'date-fns';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import { deleteMetricLog, editMetricLog, logMetric } from '../utils/actions';
import { useOnce } from '../hooks/useOnce';
import { dayOf, isRealDay, momentOn, todayKey } from '../utils/dates';
import { STOOL_TYPES, isStool, stoolType, valueOf, wayOf } from '../utils/insights';
import { unitFor } from '../utils/format';
import type { MetricDefinition, MetricLog } from '../types';
import { Icon } from './Icon';
import { StoolShape } from './StoolShape';
import { useToast } from './Toast';

const local = (date: Date) => format(date, "yyyy-MM-dd'T'HH:mm");

/**
 * The one place to log or fix a metric. The input fits the metric: 1 to 10 for a scale,
 * yes or no, a shape for poops, and otherwise a number that starts at the last one.
 */
export function LogSheet({ metric, last, log, date, onClose }: { metric: MetricDefinition; last?: MetricLog; log?: MetricLog; date?: string; onClose: () => void }) {
  const toast = useToast();
  const ref = useRef<HTMLDialogElement>(null), once = useOnce();
  const way = wayOf(metric), stool = isStool(metric.name);
  const scale = metric.type === 'scale' || metric.type === 'rating';
  const top = Number(metric.unit.match(/^\/(\d+)$/)?.[1] ?? (metric.type === 'rating' ? 5 : 10));
  const picks = scale && top <= 10;
  const weight = way === 'measure' && !scale;
  const start = log ?? (weight ? last : undefined);
  const first = start ? (typeof start.value === 'boolean' ? (start.value ? 'yes' : 'no') : String(start.value)) : way === 'event' && metric.type === 'number' ? '1' : metric.type === 'boolean' ? 'yes' : '';
  const [value, setValue] = useState(first);
  const [note, setNote] = useState(log?.note ?? '');
  const [type, setType] = useState(log ? stoolType(log) : undefined);
  const [at, setAt] = useState(local(log ? new Date(log.timestamp) : date ? momentOn(date) : new Date()));
  const [opened] = useState(at);
  const [error, setError] = useState('');

  useEffect(() => { ref.current?.showModal(); ref.current?.querySelector<HTMLElement>('[data-focus]')?.focus(); }, []);

  const step = weight ? 0.2 : metric.unit === 'hours' ? 0.5 : 1;
  const nudge = (by: number) => setValue((now) => String(Math.max(0, Math.round(((Number(now) || 0) + by * step) * 100) / 100)));

  const submit = (event: FormEvent) => { event.preventDefault(); void once(save); };
  const save = async () => {
    const text = metric.type === 'text' || metric.type === 'time';
    const parsed = metric.type === 'boolean' ? value === 'yes' : text ? value.trim() : Number(value.replace(',', '.'));
    if (value.trim() === '' || (typeof parsed === 'number' && !Number.isFinite(parsed))) return setError(picks ? 'Pick a number first.' : 'Enter a number first.');
    const when = at === opened && !log && !date ? new Date() : new Date(at || opened);
    if (!isRealDay(dayOf(when))) return setError('Check the date.');
    if (when.getTime() > Date.now() + 60000) return setError('That is in the future. Pick now or earlier.');
    const draft = { value: parsed, note: note.trim(), at: at === opened && log ? new Date(log.timestamp) : when, tags: type ? [`type:${type}`] : [] };
    if (log) {
      await editMetricLog(log, draft);
      toast(`${metric.name} updated.`);
    } else {
      const xp = await logMetric(metric, draft);
      toast(xp ? `${metric.name} logged. +${xp} XP` : dayOf(when) === todayKey() ? `${metric.name} logged.` : `${metric.name} logged for ${format(new Date(`${dayOf(when)}T12:00:00`), 'MMM d')}.`, 'logged');
    }
    ref.current?.close();
  };
  const remove = async () => {
    if (!log) return;
    await deleteMetricLog(log);
    toast('Entry deleted.');
    ref.current?.close();
  };
  const was = weight && last && !log ? valueOf(last, metric) : null;

  return (
    <dialog ref={ref} className="tools-sheet log-sheet" aria-labelledby="log-title" onClose={onClose} onClick={(event) => event.target === ref.current && ref.current?.close()}>
      <form className="sheet-content" onSubmit={submit} noValidate>
        <header>
          <h2 id="log-title"><Icon name={metric.icon} size={20} style={{ color: metric.color }} /> {log ? 'Edit ' : ''}{metric.name}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={() => ref.current?.close()}><X size={18} /></button>
        </header>

        {picks ? (
          <div className="pick-row" role="group" aria-label={`${metric.name}, 1 to ${top}`}>
            {Array.from({ length: top }, (_, i) => String(i + 1)).map((n) => <button type="button" key={n} aria-pressed={value === n} onClick={() => { setValue(n); setError(''); }}>{n}</button>)}
          </div>
        ) : metric.type === 'boolean' ? (
          <div className="pick-row two" role="group" aria-label={metric.name}>
            {['yes', 'no'].map((option) => <button type="button" key={option} aria-pressed={value === option} onClick={() => setValue(option)}>{option === 'yes' ? 'Yes' : 'No'}</button>)}
          </div>
        ) : metric.type === 'text' || metric.type === 'time' ? (
          <label>{metric.type === 'time' ? 'Time' : 'What happened'}<input data-focus type={metric.type === 'time' ? 'time' : 'text'} value={value} onChange={(e) => setValue(e.target.value)} /></label>
        ) : (
          <div className="stepper">
            <button type="button" aria-label="Less" onClick={() => nudge(-1)}><Minus size={20} /></button>
            <label><span className="sr-only">{metric.name} in {metric.unit}</span><input data-focus={stool ? undefined : ''} inputMode="decimal" value={value} placeholder="0" onFocus={(e) => e.target.select()} onChange={(e) => { setValue(e.target.value); setError(''); }} /><span aria-hidden="true">{unitFor(Number(value), metric.unit)}</span></label>
            <button type="button" aria-label="More" onClick={() => nudge(1)}><Plus size={20} /></button>
          </div>
        )}
        {was !== null ? <p className="note centre">Last time: {was} {metric.unit}</p> : null}

        {stool ? (
          <fieldset className="stool-picks">
            <legend>What was it like? <small>Optional</small></legend>
            {STOOL_TYPES.map((name, i) => (
              <button type="button" key={name} aria-pressed={type === i + 1} onClick={() => setType(type === i + 1 ? undefined : i + 1)}><StoolShape type={i + 1} /><span>{name}</span></button>
            ))}
          </fieldset>
        ) : null}

        <div className="log-extra">
          <label>When<input type="datetime-local" value={at} max={local(new Date())} onChange={(e) => { setAt(e.target.value); setError(''); }} /></label>
          <label>Note<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></label>
        </div>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className="sheet-actions">
          {log ? <button type="button" className="btn danger lg" onClick={remove}><Trash2 size={16} /> Delete</button> : null}
          <button className="btn primary lg">{log ? 'Save changes' : 'Save'}</button>
        </div>
      </form>
    </dialog>
  );
}
