import { useState } from 'react';
import { FileUp } from 'lucide-react';
import { prettyDate } from '../utils/dates';
import { plural } from '../utils/format';
import { capital, readExport, type Parsed } from '../utils/importer';
import { saveImport, suggest, undoImport, type Target } from '../utils/importRows';
import { useToast } from './Toast';

/** Bring history over from another app: pick the file, choose what each thing becomes, done. */
export function ImportCard() {
  const toast = useToast();
  const [text, setText] = useState(''), [parsed, setParsed] = useState<Parsed | null>(null), [error, setError] = useState('');
  const [targets, setTargets] = useState<Target[]>([]), [notes, setNotes] = useState(true), [dayFirst, setDayFirst] = useState(false), [busy, setBusy] = useState(false);
  const [alike, setAlike] = useState<Awaited<ReturnType<typeof suggest>>['alike']>([]);
  const [made, setMade] = useState<Awaited<ReturnType<typeof saveImport>> | null>(null);

  const read = async (contents: string, order: boolean, keep = false) => {
    try {
      const next = readExport(contents, order);
      if (!next.series.length && !next.notes.length) throw new Error('No entries were found in that file.');
      const offer = await suggest(next);
      setAlike(offer.alike);
      if (!keep) setTargets(offer.targets);
      setParsed(next); setError('');
    } catch (problem) { setParsed(null); setError(problem instanceof Error ? problem.message : 'That file could not be read.'); }
  };
  const open = async (file?: File) => {
    if (!file) return;
    const contents = await file.text();
    setText(contents); setMade(null);
    await read(contents, dayFirst);
  };
  const save = async () => {
    if (!parsed) return;
    setBusy(true);
    try {
      const result = await saveImport(parsed, targets, notes);
      const total = result.completions.length + result.logs.length + result.notes.length;
      setMade(total ? result : null); setParsed(null);
      toast(total ? `${plural(total, 'record')} brought in.` : 'Everything in that file is already here.', total ? 'success' : 'info');
    } catch { toast('That did not work, so nothing was changed.', 'warning'); }
    setBusy(false);
  };
  const become = (at: number, next: Target) => setTargets(targets.map((target, i) => (i === at ? next : target)));
  const days = parsed ? [...parsed.series.flatMap((series) => series.days.map((day) => day.date)), ...parsed.notes.map((note) => note.date)].sort() : [];
  const kept = targets.filter((target) => target !== 'skip').length + (notes && parsed?.notes.length ? 1 : 0);

  return (
    <section className="panel span-all">
      <div className="panel-title"><div><h3>Coming from another app?</h3><p>Open its CSV export here. Works with the layouts of Daylio and Loop Habit Tracker, or any sheet with a date column.</p></div></div>
      <label className="file-drop"><FileUp size={24} /><span>Choose a CSV file</span><input type="file" accept=".csv,text/csv,text/plain" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} /></label>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {made ? <div className="import-done"><p>Brought in. Have a look, and take it back if it is not right.</p><button className="btn small" onClick={async () => { await undoImport(made); setMade(null); toast('Import taken back.', 'info'); }}>Undo import</button></div> : null}
      {parsed ? (
        <div className="import-preview">
          <p><b>{parsed.from === 'Daylio' || parsed.from === 'Loop Habit Tracker' ? `Looks like ${parsed.from}` : parsed.from}</b>, {prettyDate(days[0])} to {prettyDate(days[days.length - 1])}. Choose what each one becomes.</p>
          {parsed.series.some((series) => series.happens) ? <p className="note">Activities become metrics that count how often they happen, so a day without one is never a miss. Pick Habit for the ones you want to be asked about.</p> : null}
          {parsed.unclearDates ? <label>Dates like 3/4/2024 mean<select value={dayFirst ? 'day' : 'month'} onChange={(e) => { const first = e.target.value === 'day'; setDayFirst(first); void read(text, first, true); }}><option value="month">March 4</option><option value="day">3 April</option></select></label> : null}
          <ul className="list import-list">
            {parsed.series.map((series, i) => (
              <li key={series.name} className="row">
                <span className="row-main"><strong>{capital(series.name)}</strong><small>{plural(series.days.length, 'entry').replace('entrys', 'entries')}{series.skips.length ? `, ${plural(series.skips.length, 'skip')}` : ''}</small>{alike[i] && !targets[i].startsWith('into:') ? <button type="button" className="link-btn" onClick={() => become(i, `into:${alike[i]!.id}`)}>Same as {alike[i]!.name}? Add it there</button> : null}</span>
                <select aria-label={`What ${series.name} becomes`} value={targets[i]} onChange={(e) => become(i, e.target.value as Target)}>{alike[i] ? <option value={`into:${alike[i]!.id}`}>Add to {alike[i]!.name}</option> : null}<option value="habit">Habit</option><option value="metric">Metric</option><option value="skip">Leave out</option></select>
              </li>
            ))}
            {parsed.notes.length ? <li className="row"><span className="row-main"><strong>Notes</strong><small>{plural(parsed.notes.length, 'note')}</small></span><select aria-label="What notes become" value={notes ? 'keep' : 'skip'} onChange={(e) => setNotes(e.target.value === 'keep')}><option value="keep">Day notes</option><option value="skip">Leave out</option></select></li> : null}
          </ul>
          {parsed.unread ? <p className="note">{plural(parsed.unread, 'line')} could not be read and will be left out.</p> : null}
          <button className="btn primary" disabled={busy || !kept} onClick={save}>Bring in {kept}</button>
        </div>
      ) : null}
    </section>
  );
}
