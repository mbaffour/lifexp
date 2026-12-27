import { useState } from 'react';
import { ChevronLeft, Printer } from 'lucide-react';
import type { useLifeData } from '../hooks/useLifeData';
import type { MetricDefinition } from '../types';
import { addDaysToKey, dayMonth, daySpan, lastNDays, longDay, prettyTime, shortDay, todayKey } from '../utils/dates';
import { STOOL_TYPES, amount, averageOf, fullDays, lastDays, shownName, showValue, statsFor, stoolCounts, stoolType, subjectsOf, type Subject } from '../utils/insights';
import { num, plural } from '../utils/format';
import { hasTag, tagUse, tagsOf } from '../utils/tags';
import { weekStartOf } from '../utils/habits';

const isWords = (metric?: MetricDefinition) => ['text', 'select', 'multi-select'].includes(metric?.type ?? '');
/** Up to this many days get a row each. A longer stretch gets a row for each week, so it stays a summary. */
const DAY_ROWS = 31, WIDTH = 7;

interface Column { subject: Subject; metric?: MetricDefinition; words: boolean; tags?: boolean }

/** What one day or week says about one thing. Empty when nobody wrote anything down, which is not the same as none. */
function cell({ subject, metric, words, tags }: Column, dates: string[]) {
  const inside = new Set(dates), logs = subject.logs.filter((log) => inside.has(log.date)), weekly = dates.length > 1;
  if (tags) return tagUse(logs).map((tag) => (weekly && tag.count > 1 ? `${tag.name} (${tag.count})` : tag.name)).join(', ');
  if (words) return weekly && logs.length > 2 ? `${logs.length} entries, listed below` : logs.map((log) => showValue(log, metric)).join('; ');
  const days = subject.days.filter((day) => inside.has(day.date));
  if (!days.length) return '';
  const total = days.reduce((sum, day) => sum + day.value, 0);
  if (metric?.type === 'boolean') return weekly ? num(total) : total ? 'Yes' : logs.length ? 'No' : '';
  if (metric?.type === 'time') return weekly || !logs.length ? '' : logs.map((log) => showValue(log, metric)).join('; ');
  const types = subject.stool ? [...new Set(logs.flatMap((log) => stoolType(log) ?? []))].sort() : [];
  return `${num(subject.way === 'event' ? total : total / days.length)}${types.length ? ` (type ${types.join(', ')})` : ''}`;
}
/** "Mood, of 10", "Water intake, cups". */
const heading = ({ subject, words }: Column) => {
  const unit = words || /^times?$/i.test(subject.unit) ? '' : subject.unit.startsWith('/') ? `of ${subject.unit.slice(1)}` : subject.unit;
  return <>{subject.name}{unit ? <small>{unit}</small> : null}</>;
};

/** A row for each day, or each week, with the things picked side by side. */
function Overview({ columns, dates }: { columns: Column[]; dates: string[] }) {
  const weekly = dates.length > DAY_ROWS;
  const spans = weekly ? [...dates.reduce((weeks, day) => weeks.set(weekStartOf(day), [...(weeks.get(weekStartOf(day)) ?? []), day]), new Map<string, string[]>()).values()] : dates.map((day) => [day]);
  const parts: Column[][] = [];
  // Words need the room of two numbers.
  columns.forEach((column) => { const last = parts[parts.length - 1], size = (list: Column[]) => list.reduce((sum, item) => sum + (item.words ? 2 : 1), 0); if (last && size([...last, column]) <= WIDTH) last.push(column); else parts.push([column]); });
  return parts.map((part, at) => {
    const rows: { from: string; to: string; cells?: string[] }[] = [];
    spans.forEach((span) => {
      const cells = part.map((column) => cell(column, span)), empty = !cells.some(Boolean), last = rows[rows.length - 1];
      if (empty && last && !last.cells) last.to = span[span.length - 1];
      else rows.push({ from: span[0], to: span[span.length - 1], cells: empty ? undefined : cells });
    });
    return (
      <div className="table-scroll" key={part[0].subject.id}>
        <table className={`health-days ${part.some((column) => column.words) ? 'wordy' : ''}`}>
          {at ? <caption>Also each {weekly ? 'week' : 'day'}</caption> : null}
          <thead><tr><th scope="col">{weekly ? 'Week' : 'Day'}</th>{part.map((column) => <th scope="col" key={column.subject.id} className={column.words ? 'words' : ''}>{heading(column)}</th>)}</tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.from} className={row.cells ? '' : 'none'}>
                <th scope="row">{row.from === row.to ? shortDay(row.from) : daySpan(row.from, row.to)}</th>
                {row.cells ? row.cells.map((text, i) => <td key={part[i].subject.id} data-name={shownName(part[i].subject.name)} className={part[i].words ? 'words' : ''}>{text}</td>) : <td colSpan={part.length}>Nothing logged</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  });
}

/** One thing over the period, drawn plainly so that it prints: columns for what is counted, a line for what is measured. */
function Strip({ subject, dates }: { subject: Subject; dates: string[] }) {
  const place = new Map(dates.map((day, i) => [day, i])), types = subject.stool ? subject.logs.filter((log) => place.has(log.date) && stoolType(log)) : [];
  const days = subject.days.filter((day) => place.has(day.date)), average = averageOf(fullDays(subject, days));
  if (average === undefined || days.length < 2) return null;
  const width = 300, height = 54, step = width / dates.length, x = (day: string) => (place.get(day)! + 0.5) * step, values = days.map((day) => day.value);
  const line = subject.way === 'measure', typed = types.length > 0, low = typed ? 1 : line ? Math.min(...values) : 0, high = typed ? 7 : Math.max(...values), y = (value: number) => 4 + (1 - (value - low) / (high - low || 1)) * (height - 8);
  return (
    <figure className="health-strip">
      <figcaption><b>{subject.name}</b><span>{typed ? 'type of each, 1 hard to 7 liquid' : `${amount(average, subject.unit)} ${line ? 'on average' : 'a day'}`}</span></figcaption>
      <div>
        <span className="scale" aria-hidden="true"><i>{num(high)}</i><i>{num(low)}</i></span>
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${subject.name} by day`}>
          <line x1="0" x2={width} y1={height - 1} y2={height - 1} stroke="#d6d6de" />
          {typed ? types.map((log) => <circle key={log.id} cx={x(log.date)} cy={y(stoolType(log)!)} r="2.6" fill={subject.color} fillOpacity="0.75" />)
            : line ? <>{days.length < 60 ? days.map((day) => <circle key={day.date} cx={x(day.date)} cy={y(day.value)} r="2" fill={subject.color} />) : null}
              {days.slice(1).map((day, i) => (place.get(day.date)! - place.get(days[i].date)! <= 8 ? <line key={day.date} x1={x(days[i].date)} y1={y(days[i].value)} x2={x(day.date)} y2={y(day.value)} stroke={subject.color} strokeWidth="1.6" /> : null))}</>
              : days.map((day) => (day.value ? <rect key={day.date} x={x(day.date) - Math.min(step * 0.35, 6)} width={Math.min(step * 0.7, 12)} y={y(day.value)} height={height - 1 - y(day.value)} fill={subject.color} /> : null))}
        </svg>
      </div>
      <p aria-hidden="true"><span>{dayMonth(dates[0])}</span><span>{dayMonth(dates[dates.length - 1])}</span></p>
    </figure>
  );
}

/** A page to print or show at an appointment: only the metrics you tick, a summary first, then the numbers and every entry. */
export function HealthReport({ data, onBack }: { data: NonNullable<ReturnType<typeof useLifeData>>; onBack: (range: string) => void }) {
  const [range, setRange] = useState(30), [entries, setEntries] = useState(true), [name, setName] = useState('');
  const start = addDaysToKey(todayKey(), 1 - range);
  const subjects = subjectsOf({ ...data, habits: [] }).filter((subject) => subject.logs.some((log) => log.date >= start));
  const [left, setLeft] = useState(new Set<string>());
  const flip = (id: string) => setLeft((now) => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; });
  const columns = subjects.filter((subject) => !left.has(subject.id)).map((subject): Column => { const metric = data.metricDefinitions.find((item) => item.id === subject.id); return { subject, metric, words: isWords(metric) }; }).sort((a, b) => Number(a.words) - Number(b.words));
  // Days before the first log say nothing, so the page does not begin with them.
  const began = columns.reduce((first, { subject }) => (subject.logs[0]?.date < first ? subject.logs[0].date : first), todayKey());
  const from = began > start ? began : start, dates = lastNDays(range).filter((day) => day >= from);
  const logged = new Set(columns.flatMap(({ subject }) => subject.logs.filter((log) => log.date >= from).map((log) => log.date))).size;
  const tagged = columns.flatMap(({ subject }) => subject.logs).filter((log) => log.date >= from && tagsOf(log).length);
  // Tags are often the point, such as what was eaten, so they stand beside the numbers.
  const table: Column[] = tagged.length ? [...columns, { subject: { id: 'tags', name: 'Tags', unit: '', logs: tagged, days: [] } as unknown as Subject, words: true, tags: true }] : columns;
  const strips = columns.filter((column) => !column.words && !['boolean', 'time'].includes(column.metric?.type ?? ''));

  return (
    <main className="page-stack reports-page">
      <section className="panel">
        <div className="panel-title"><div><h2>For a doctor</h2><p>Pick what to include, then print it or save it as a PDF. It stays on this device unless you share it.</p></div></div>
        <div className="form-grid report-range">
          <label>Period<select value={range} onChange={(e) => setRange(Number(e.target.value))}><option value="14">Last 2 weeks</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last year</option></select></label>
          <label>Name on the page<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" /></label>
        </div>
        <div className="ideas" role="group" aria-label="What to include">{subjects.map((subject) => <button type="button" key={subject.id} aria-pressed={!left.has(subject.id)} onClick={() => flip(subject.id)}>{subject.name}</button>)}</div>
        <label className="toggle"><span><b>List every entry</b><small>With times, tags and notes.</small></span><input type="checkbox" role="switch" checked={entries} onChange={(e) => setEntries(e.target.checked)} /></label>
        <div className="row-actions">
          <button className="btn primary" disabled={!columns.length} onClick={() => window.print()}><Printer size={16} /> Print or save as PDF</button>
          <button className="btn ghost" onClick={() => onBack('weekly')}><ChevronLeft size={16} /> Back to review</button>
        </div>
      </section>

      <section className="report-sheet health-sheet">
        <h1>Health log{name.trim() ? `: ${name.trim()}` : ''}</h1>
        {!columns.length ? <p>{subjects.length ? 'Pick at least one thing to include.' : 'Nothing was logged in this period.'}</p> : (
          <>
            <p>{daySpan(from, todayKey(), true)}. {began > start ? `Logging began ${dayMonth(began)}. ` : ''}Something was logged on {num(logged)} of {plural(dates.length, 'day')}. Self-reported.</p>
            {strips.length ? <div className="health-strips">{strips.slice(0, 6).map(({ subject }) => <Strip key={subject.id} subject={subject} dates={dates} />)}</div> : null}
            <h2>{dates.length > DAY_ROWS ? 'Week by week' : 'Day by day'}</h2>
            <p className="health-key">{dates.length > DAY_ROWS ? 'What was counted is a total for the week. What was measured is an average.' : 'An empty box means nothing was written down, not that there was none.'}</p>
            <Overview columns={table} dates={dates} />
          </>
        )}
        {columns.length ? <div className="health-details">
        {columns.map(({ subject, metric, words }) => {
          const logs = subject.logs.filter((log) => log.date >= from), stats = words ? [] : statsFor(subject, range);
          const days = fullDays(subject, lastDays(subject.days, range)), counts = subject.stool ? stoolCounts(logs) : [], typed = counts.reduce((sum, n) => sum + n, 0);
          const tags = tagUse(logs), none = subject.stool ? days.filter((day) => day.value === 0).length : 0;
          return (
            <article key={subject.id}>
              <h2>{subject.name}</h2>
              <table className="health-stats"><tbody>
                {words ? <tr><th scope="row">Entries</th><td>{logs.length}</td><td>on {plural(new Set(logs.map((log) => log.date)).size, 'day')}</td></tr> : null}
                {stats.map((stat) => <tr key={stat.label}><th scope="row">{stat.label}</th><td>{stat.value}</td><td>{stat.note}</td></tr>)}
                {subject.stool ? <tr><th scope="row">Days with none</th><td>{none}</td><td>of {plural(days.length, 'day')}</td></tr> : null}
              </tbody></table>
              {typed ? <><h3>Bristol type</h3><table className="health-stats"><tbody>{STOOL_TYPES.map((label, i) => counts[i] ? <tr key={label}><th scope="row">Type {i + 1}</th><td>{counts[i]}</td><td>{label}</td></tr> : null)}</tbody></table></> : null}
              {tags.length ? <><h3>Tags</h3><table className="health-stats"><tbody>{tags.map((tag) => <tr key={tag.key}><th scope="row">{tag.name}</th><td>{tag.count}</td><td>on {plural(new Set(logs.filter((log) => hasTag(log, tag.name)).map((log) => log.date)).size, 'day')}</td></tr>)}</tbody></table></> : null}
              {entries && logs.length ? (
                <><h3>Entries</h3><table className="health-entries"><thead><tr><th>Day</th><th>Time</th><th>{words ? 'What was written' : 'Value'}</th>{tags.length ? <th>Tags</th> : null}<th>Note</th></tr></thead><tbody>
                  {logs.map((log) => { const type = subject.stool ? stoolType(log) : undefined; return <tr key={log.id}><td className="when">{longDay(log.date)}</td><td className="when">{log.tags.includes('daily-summary') ? '' : prettyTime(log.timestamp)}</td><td>{showValue(log, metric)}{type ? `, type ${type}` : ''}</td>{tags.length ? <td data-name="Tags">{tagsOf(log).join(', ')}</td> : null}<td data-name="Note">{log.note}</td></tr>; })}
                </tbody></table></>
              ) : null}
            </article>
          );
        })}
        </div> : null}
      </section>
    </main>
  );
}
