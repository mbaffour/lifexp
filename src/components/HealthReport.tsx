import { useState } from 'react';
import { ChevronLeft, Printer } from 'lucide-react';
import type { useLifeData } from '../hooks/useLifeData';
import { addDaysToKey, longDay, prettyDate, prettyTime, todayKey } from '../utils/dates';
import { STOOL_TYPES, amount, averageOf, fullDays, lastDays, statsFor, stoolCounts, stoolType, subjectsOf, valueOf } from '../utils/insights';
import { plural } from '../utils/format';

/** A page to print or show at an appointment: only the metrics you tick, with the numbers and every entry. */
export function HealthReport({ data, onBack }: { data: NonNullable<ReturnType<typeof useLifeData>>; onBack: (range: string) => void }) {
  const [range, setRange] = useState(30), [entries, setEntries] = useState(true), [name, setName] = useState('');
  const subjects = subjectsOf({ ...data, habits: [] }).filter((subject) => lastDays(subject.days, range).some((day) => day.value) || lastDays(subject.days, range).length > 1);
  const [left, setLeft] = useState(new Set<string>());
  const chosen = subjects.filter((subject) => !left.has(subject.id));
  const from = addDaysToKey(todayKey(), 1 - range);
  const flip = (id: string) => setLeft((now) => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; });

  return (
    <main className="page-stack reports-page">
      <section className="panel">
        <div className="panel-title"><div><h2>For a doctor</h2><p>Pick what to include, then print it or save it as a PDF. It stays on this device unless you share it.</p></div></div>
        <div className="form-grid report-range">
          <label>Period<select value={range} onChange={(e) => setRange(Number(e.target.value))}><option value="14">Last 2 weeks</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last year</option></select></label>
          <label>Name on the page<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" /></label>
        </div>
        <div className="ideas" role="group" aria-label="What to include">{subjects.map((subject) => <button type="button" key={subject.id} aria-pressed={!left.has(subject.id)} onClick={() => flip(subject.id)}>{subject.name}</button>)}</div>
        <label className="toggle"><span><b>List every entry</b><small>With times and notes.</small></span><input type="checkbox" role="switch" checked={entries} onChange={(e) => setEntries(e.target.checked)} /></label>
        <div className="row-actions">
          <button className="btn primary" disabled={!chosen.length} onClick={() => window.print()}><Printer size={16} /> Print or save as PDF</button>
          <button className="btn ghost" onClick={() => onBack('weekly')}><ChevronLeft size={16} /> Back to review</button>
        </div>
      </section>

      <section className="report-sheet health-sheet">
        <h1>Health log{name.trim() ? `: ${name.trim()}` : ''}</h1>
        <p>{prettyDate(from)} to {prettyDate(todayKey())}. Self-reported.</p>
        {!chosen.length ? <p>{subjects.length ? 'Pick at least one thing to include.' : 'Nothing was logged in this period.'}</p> : null}
        {chosen.map((subject) => {
          const metric = data.metricDefinitions.find((item) => item.id === subject.id), logs = subject.logs.filter((log) => log.date >= from), stats = statsFor(subject, range);
          const days = fullDays(subject, lastDays(subject.days, range)), average = averageOf(days), counts = subject.stool ? stoolCounts(logs) : [], typed = counts.reduce((sum, n) => sum + n, 0);
          const none = subject.stool ? days.filter((day) => day.value === 0).length : 0;
          return (
            <article key={subject.id}>
              <h2>{subject.name}</h2>
              <table className="health-stats"><tbody>
                {stats.map((stat) => <tr key={stat.label}><th scope="row">{stat.label}</th><td>{stat.value}</td><td>{stat.note}</td></tr>)}
                {!stats.length && average !== undefined ? <tr><th scope="row">Average</th><td>{amount(average, subject.unit)}</td><td /></tr> : null}
                {subject.stool ? <tr><th scope="row">Days with none</th><td>{none}</td><td>of {plural(days.length, 'day')}</td></tr> : null}
              </tbody></table>
              {typed ? <><h3>Bristol type</h3><table className="health-stats"><tbody>{STOOL_TYPES.map((label, i) => counts[i] ? <tr key={label}><th scope="row">Type {i + 1}</th><td>{counts[i]}</td><td>{label}</td></tr> : null)}</tbody></table></> : null}
              {entries && logs.length ? (
                <><h3>Entries</h3><table className="health-entries"><thead><tr><th>Day</th><th>Time</th><th>Value</th><th>Note</th></tr></thead><tbody>
                  {logs.map((log) => { const value = valueOf(log, metric), type = subject.stool ? stoolType(log) : undefined; return <tr key={log.id}><td>{longDay(log.date)}</td><td>{log.tags.includes('daily-summary') ? '' : prettyTime(log.timestamp)}</td><td>{typeof log.value === 'boolean' ? (log.value ? 'Yes' : 'No') : value === null ? String(log.value) : amount(value, subject.unit)}{type ? `, type ${type}` : ''}</td><td>{log.note}</td></tr>; })}
                </tbody></table></>
              ) : null}
            </article>
          );
        })}
      </section>
    </main>
  );
}
