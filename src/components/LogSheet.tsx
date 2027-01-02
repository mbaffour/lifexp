import { useState, type FormEvent } from 'react';
import { format } from 'date-fns';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import { changeWeightUnit, deleteMetricLog, editMetricLog, logMetric, oddReading } from '../utils/actions';
import { useOnce } from '../hooks/useOnce';
import { useSheet } from '../hooks/useSheet';
import { useTags } from '../hooks/useTags';
import { dayMonth, dayOf, isRealDay, momentOn, todayKey } from '../utils/dates';
import { STOOL_TYPES, amount, isFood, isPressure, isStool, readPressure, stoolType, valueOf, wayOf } from '../utils/insights';
import { num, readNumber, unitFor } from '../utils/format';
import { tagsOf } from '../utils/tags';
import { convertWeight, isWeightUnit, weightUnitOf } from '../utils/units';
import type { MetricDefinition, MetricLog } from '../types';
import { kindOf } from '../data/kinds';
import { Icon } from './Icon';
import { ScalePick } from './ScalePick';
import { StoolShape } from './StoolShape';
import { TagPick } from './TagPick';
import { useToast } from './Toast';
import { UnitPick } from './UnitPick';

const local = (date: Date) => format(date, "yyyy-MM-dd'T'HH:mm");

export interface Doubt { text: string; meant?: number; value: string }
/**
 * The one place to log or fix a metric. The input fits the metric: words and 1 to 10 for a scale,
 * yes or no, a shape for poops, and otherwise a number that starts at the last one.
 * `doubt` is a number typed elsewhere that looks like a slip of the finger, asked about here.
 */
export function LogSheet({ metric, last, log, date, moment, doubt, onClose }: { metric: MetricDefinition; last?: MetricLog; log?: MetricLog; date?: string; moment?: Date; doubt?: Doubt; onClose: () => void }) {
  const toast = useToast();
  const { ref, close, sheet, grip } = useSheet(), once = useOnce();
  const way = wayOf(metric), stool = isStool(metric.name);
  const scale = metric.type === 'scale' || metric.type === 'rating';
  const top = Number(metric.unit.match(/^\/(\d+)$/)?.[1] ?? (metric.type === 'rating' ? 5 : 10));
  const picks = scale && top <= 10;
  const weight = way === 'measure' && !scale;
  const pressure = isPressure(metric), start = log ?? (weight && !pressure ? last : undefined);
  const first = start ? (typeof start.value === 'boolean' ? (start.value ? 'yes' : 'no') : String(start.value)) : way === 'event' && metric.type === 'number' ? '1' : metric.type === 'boolean' ? 'yes' : '';
  const [value, setValue] = useState(doubt?.value ?? first);
  const [note, setNote] = useState(log?.note ?? '');
  const [type, setType] = useState(log ? stoolType(log) : undefined);
  const kind = way === 'event' && metric.type !== 'text' ? kindOf(metric.name) : undefined, tags = useTags(metric.id, log ? tagsOf(log) : [], kind?.ideas);
  const [at, setAt] = useState(local(log ? new Date(log.timestamp) : moment ?? (date ? momentOn(date) : new Date())));
  const [opened] = useState(at);
  const [error, setError] = useState('');
  // Picking the other unit changes nothing until it is saved. Then every past weight is converted too.
  const pounds = isWeightUnit(metric.unit), [unit, setUnit] = useState(pounds ? weightUnitOf(metric.unit) : 'kg'), shownUnit = pounds ? unit : metric.unit;
  const [odd, setOdd] = useState<Doubt | null>(doubt ?? null);
  const enter = (next: string) => { setValue(next); setError(''); setOdd(null); };
  const switchUnit = (to: typeof unit) => {
    // A number still as it was offered is converted. One the person typed is what their scale said.
    if (to !== unit && start && value === first) setValue(to === weightUnitOf(metric.unit) ? first : String(Math.round(convertWeight(Number(first), metric.unit, to) * 10) / 10));
    else if (to !== unit && start && to === weightUnitOf(metric.unit) && value === String(Math.round(convertWeight(Number(first), metric.unit, unit) * 10) / 10)) setValue(first);
    setUnit(to); setOdd(null);
  };

  const step = weight ? 0.2 : metric.unit === 'hours' ? 0.5 : 1;
  const nudge = (by: number) => enter(String(Math.max(0, Math.round(((readNumber(value) || 0) + by * step) * 100) / 100)));

  const submit = (event: FormEvent) => { event.preventDefault(); void once(save); };
  const save = async () => {
    const text = metric.type === 'text' || metric.type === 'time';
    const typed = metric.type === 'boolean' ? value === 'yes' : text ? value.trim() : readNumber(value);
    const own = tags.all();
    // Tags alone say what it was, such as only “dairy” for a meal.
    const pair = pressure ? readPressure(value) : undefined;
    if (pressure && !pair) return setError('Write both numbers, such as 120/80.');
    const parsed = pair ? pair.join('/') : typed === '' && metric.type === 'text' ? own.join(', ') : typed;
    if ((value.trim() === '' && !parsed) || (typeof parsed === 'number' && !Number.isFinite(parsed))) return setError(picks ? 'Pick one first.' : text ? 'Write something first.' : 'Enter a number first.');
    const when = at === opened && !log && !date && !moment ? new Date() : new Date(at || opened);
    if (!isRealDay(dayOf(when))) return setError('Check the date.');
    if (when.getTime() > Date.now() + 60000) return setError('That is in the future. Pick now or earlier.');
    // Asked once for each number, and never refused: people do lose weight, and scales differ.
    if (odd?.value !== value) {
      const strange = await oddReading(metric, parsed, { at: when, except: log?.id, unit: shownUnit });
      if (strange) return setOdd({ ...strange, value });
    }
    const converted = pounds && unit !== weightUnitOf(metric.unit);
    if (converted) await changeWeightUnit(unit);
    const draft = { value: parsed, note: note.trim(), at: at === opened && log ? new Date(log.timestamp) : when, tags: type ? [`type:${type}`] : [], own };
    if (log) {
      await editMetricLog(log, draft);
      toast(converted ? `${metric.name} updated. Everything is in ${unit} now.` : `${metric.name} updated.`);
    } else {
      const xp = await logMetric(metric, draft);
      toast(`${metric.name} logged${dayOf(when) === todayKey() ? '' : ` for ${dayMonth(dayOf(when))}`}.${converted ? ` Everything is in ${unit} now.` : ''}${xp ? ` +${xp} XP` : ''}`, 'logged');
    }
    close();
  };
  const remove = async () => {
    if (!log) return;
    toast('Entry deleted.', 'success', await deleteMetricLog(log));
    close();
  };
  const was = weight && !pressure && last && !log ? valueOf(last, metric) : null;

  return (
    <dialog ref={ref} className="tools-sheet log-sheet" aria-labelledby="log-title" onClose={onClose} {...sheet}>
      <form className="sheet-content" onSubmit={submit} noValidate>
        <header {...grip}>
          <h2 id="log-title"><Icon name={metric.icon} size={20} style={{ color: metric.color }} /> {log ? 'Edit ' : ''}{metric.name}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}><X size={18} /></button>
        </header>

        {picks ? (
          <ScalePick name={metric.name} top={top} color={metric.color} value={value} onPick={enter} />
        ) : metric.type === 'boolean' ? (
          <div className="pick-row two" role="group" aria-label={metric.name}>
            {['yes', 'no'].map((option) => <button type="button" key={option} aria-pressed={value === option} onClick={() => setValue(option)}>{option === 'yes' ? 'Yes' : 'No'}</button>)}
          </div>
        ) : metric.type === 'text' || metric.type === 'time' ? (
          <label>{metric.type === 'time' ? 'Time' : pressure ? 'Both numbers' : isFood(metric.name) ? 'What did you have?' : 'What happened?'}<input data-focus type={metric.type === 'time' ? 'time' : 'text'} placeholder={pressure ? String(last?.value ?? '120/80') : undefined} value={value} onChange={(e) => enter(e.target.value)} /></label>
        ) : (
          <div className="stepper">
            <button type="button" aria-label="Less" onClick={() => nudge(-1)}><Minus size={20} /></button>
            <label><span className="sr-only">{metric.name} in {shownUnit}</span><input data-focus={stool ? undefined : ''} inputMode="decimal" value={value} placeholder="0" onFocus={(e) => e.target.select()} onChange={(e) => enter(e.target.value)} />{pounds ? null : <span aria-hidden="true">{unitFor(readNumber(value), metric.unit)}</span>}</label>
            <button type="button" aria-label="More" onClick={() => nudge(1)}><Plus size={20} /></button>
          </div>
        )}
        {pounds ? <UnitPick value={unit} onPick={switchUnit} /> : null}
        {odd ? (
          <p className="ask" role="alert">{odd.text}{odd.meant !== undefined ? <button type="button" className="btn small" onClick={() => enter(String(odd.meant))}>I meant {num(odd.meant, 2)}</button> : null}</p>
        ) : pounds && unit !== weightUnitOf(metric.unit) ? <p className="note centre">Saving also changes your earlier weights to {unit}.</p>
          : was !== null ? <p className="note centre">Last time: {amount(was, metric.unit, 2)}</p> : null}

        {stool ? (
          <fieldset className="stool-picks">
            <legend>What was it like? <small>Optional</small></legend>
            {STOOL_TYPES.map((name, i) => (
              <button type="button" key={name} aria-pressed={type === i + 1} onClick={() => setType(type === i + 1 ? undefined : i + 1)}><StoolShape type={i + 1} /><span>{name}</span></button>
            ))}
          </fieldset>
        ) : null}

        <TagPick {...tags} ask={kind?.ask} />

        <div className="log-extra">
          <label>When<input type="datetime-local" value={at} max={local(new Date())} onChange={(e) => { setAt(e.target.value); setError(''); }} /></label>
          <label>Note<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></label>
        </div>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className="sheet-actions">
          {log ? <button type="button" className="btn danger lg" onClick={() => void once(remove)}><Trash2 size={16} /> Delete</button> : null}
          <button className="btn primary lg">{odd ? `Save ${num(readNumber(value), 2)}` : log ? 'Save changes' : 'Save'}</button>
        </div>
      </form>
    </dialog>
  );
}
