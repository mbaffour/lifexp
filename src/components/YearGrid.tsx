import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { longDay, todayKey } from '../utils/dates';
import { plural } from '../utils/format';
import { amount, type Subject } from '../utils/insights';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const key = (year: number, month: number, day: number) => `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

/** A whole year on one screen, a row for each month. The darker the square, the more there was. */
export function YearGrid({ subject }: { subject: Subject }) {
  const today = todayKey(), thisYear = Number(today.slice(0, 4)), first = Number((subject.days[0]?.date ?? today).slice(0, 4));
  const [year, setYear] = useState(thisYear), [at, setAt] = useState<string | null>(null);
  const { values, level } = useMemo(() => {
    const own = subject.days.filter((day) => day.date.startsWith(String(year)));
    const all = own.map((day) => day.value).filter((value) => value > 0), low = subject.way === 'measure' ? Math.min(...all) : 0, high = Math.max(...all);
    return {
      values: new Map(own.map((day) => [day.date, day.value])),
      level: (value?: number) => (value === undefined ? '' : value <= 0 ? 'l0' : subject.way === 'done' ? 'l4' : high === low ? 'l3' : `l${1 + Math.min(3, Math.floor(((value - low) / (high - low)) * 4))}`),
    };
  }, [subject, year]);
  if (!subject.days.length) return null;
  const value = at ? values.get(at) : undefined;
  const say = (day: string) => { const known = values.get(day); return known === undefined ? 'nothing logged' : subject.way === 'done' ? (known ? 'done' : 'not done') : known === 0 ? 'none' : amount(known, subject.unit); };
  return (
    <section className="card">
      <header className="card-head"><h2>{year}</h2>
        <span className="push year-nav">
          <button className="icon-btn" aria-label="Year before" disabled={year <= first} onClick={() => { setYear(year - 1); setAt(null); }}><ChevronLeft size={18} /></button>
          <button className="icon-btn" aria-label="Year after" disabled={year >= thisYear} onClick={() => { setYear(year + 1); setAt(null); }}><ChevronRight size={18} /></button>
        </span>
      </header>
      <div className="year-read" aria-live="polite">{at ? <><span>{longDay(at)}: <b>{say(at)}</b></span><Link to={`/app/day/${at}`}>Open day</Link></> : <span>{subject.way === 'done' ? `${[...values.values()].filter(Boolean).length} days done`  : subject.quit ? plural([...values.values()].reduce((sum, n) => sum + n, 0), 'slip') : `${plural(values.size, 'day')} logged`}. Tap a day to read it.</span>}</div>
      <div className="year-grid" style={{ '--tone': subject.color } as React.CSSProperties} data-picked={value}>
        {MONTHS.map((name, month) => (
          <div key={name} role="group" aria-label={name}>
            <small>{name}</small>
            {Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => key(year, month, i + 1)).map((day) => (
              day > today ? <i key={day} /> : <button type="button" key={day} tabIndex={values.has(day) ? 0 : -1} className={`${level(values.get(day))} ${at === day ? 'on' : ''}`} aria-label={`${longDay(day)}: ${say(day)}`} onClick={() => setAt(day)} />
            ))}
          </div>
        ))}
      </div>
      {subject.way === 'done' ? null : <p className="year-key" aria-hidden="true" style={{ '--tone': subject.color } as React.CSSProperties}>{subject.way === 'measure' ? 'Lowest' : 'Less'} <i className="l1" /><i className="l2" /><i className="l3" /><i className="l4" /> {subject.way === 'measure' ? 'Highest' : 'More'}</p>}
    </section>
  );
}
