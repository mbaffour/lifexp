import { useMemo, useState, type CSSProperties } from 'react';
import { addDays, addMonths, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ListChecks, Palmtree, PenLine, Plus, Search } from 'lucide-react';
import { YearGrid } from '../components/YearGrid';
import { useLifeData } from '../hooks/useLifeData';
import { dateKey, longDay, shortDay, todayKey } from '../utils/dates';
import { challengeDays } from '../utils/challenges';
import { dayPlans } from '../utils/day';
import { num, plural, unitFor } from '../utils/format';
import { amount, subjectsOf, wayOf, type Subject } from '../utils/insights';
import { allMarks, contextOf, isDue, isQuit } from '../utils/habits';
import { dueOf } from '../utils/todos';
import { spell } from '../utils/timer';

type Look = { level: number; words: string; short?: string };

export function Calendar() {
  const data = useLifeData();
  const [cursor, setCursor] = useState(() => startOfMonth(new Date(`${todayKey()}T12:00:00`)));
  const [find, setFind] = useState('');
  const [selected, setSelected] = useState(todayKey());
  const [lens, setLens] = useState('all'), [view, setView] = useState<'month' | 'year'>('month');

  const today = todayKey();
  const subjects = useMemo(() => (data ? subjectsOf(data, today).filter((subject) => subject.days.length) : []), [data, today]);
  const marks = useMemo(() => (data ? allMarks(data.habits, data.habitCompletions) : new Map()), [data]) as ReturnType<typeof allMarks>;
  const { minutes, metrics, plans, ticks } = useMemo(() => {
    const minutes = new Map<string, number>(), metrics = new Map<string, number>(), plans = new Map<string, number>(), ticks = new Set(challengeDays(data?.quests));
    const add = (map: Map<string, number>, day: string, n: number) => map.set(day, (map.get(day) ?? 0) + n);
    data?.timeEntries.forEach((item) => add(minutes, dateKey(item.startTime), item.durationMinutes));
    data?.metricLogs.forEach((item) => add(metrics, item.date, 1));
    data?.timetableBlocks.forEach((item) => { if (item.status === 'planned') add(plans, item.date, 1); });
    data?.todoItems.forEach((item) => { if (item.status !== 'completed' && item.status !== 'archived' && dueOf(item)) add(plans, dueOf(item), 1); });
    return { minutes, metrics, plans, ticks };
  }, [data]);
  // Everything together, as one more thing to look at over a year.
  const whole = useMemo((): Subject | undefined => {
    if (!data) return undefined;
    const days = new Map<string, number>();
    marks.forEach((own, id) => { const habit = data.habits.find((item) => item.id === id); if (habit && !isQuit(habit)) own.forEach((mark, day) => { if (mark.done && day <= today) days.set(day, (days.get(day) ?? 0) + 1); }); });
    [...minutes.keys(), ...metrics.keys(), ...ticks].forEach((day) => { if (day <= today) days.set(day, days.get(day) ?? 0.5); });
    return { id: 'all', name: 'All habits', icon: 'Flame', color: 'var(--accent)', unit: 'habits done', way: 'daily', weight: false, stool: false, path: '', logs: [], days: [...days].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date)) };
  }, [data, marks, minutes, metrics, ticks, today]);

  if (!data || !whole) return null;

  const picked = subjects.find((subject) => subject.id === lens), ctx = contextOf(data, today);
  const known = picked ? new Map(picked.days.map((day) => [day.date, day.value])) : undefined;
  const numbers = picked ? picked.days.map((day) => day.value).filter((value) => value > 0) : [], low = picked?.way === 'measure' ? Math.min(...numbers) : 0, high = Math.max(...numbers);
  const own = data.habits.filter((habit) => !isQuit(habit));

  /** How dark a day is, and what it says. */
  const look = (day: string): Look => {
    if (picked && known) {
      const value = known.get(day);
      if (value === undefined) return { level: -1, words: 'nothing logged' };
      if (picked.way === 'done') return value ? { level: 4, words: 'done', short: 'Done' } : { level: 0, words: 'not done' };
      if (picked.quit) return value ? { level: 4, words: plural(value, 'slip'), short: plural(value, 'slip') } : { level: 0, words: 'no slips' };
      return { level: value <= 0 ? 0 : high === low ? 3 : 1 + Math.min(3, Math.floor(((value - low) / (high - low)) * 4)), words: value ? amount(value, picked.unit) : 'none', short: value ? num(value) : '' };
    }
    if (day > today) return { level: -1, words: '' };
    const asked = own.filter((habit) => { const mine = marks.get(habit.id); return mine?.get(day)?.done || (habit.status === 'active' && dateKey(habit.createdAt) <= day && isDue(habit, mine!, day, ctx)); });
    const done = asked.filter((habit) => marks.get(habit.id)?.get(day)?.done).length, other = Boolean(minutes.get(day) || metrics.get(day) || ticks.has(day));
    if (!done) return other ? { level: 1, words: 'something logged' } : { level: -1, words: 'nothing logged' };
    return { level: Math.max(1, Math.ceil((done / asked.length) * 4)), words: `${done} of ${plural(asked.length, 'habit')} done`, short: `${done}/${asked.length}` };
  };

  const weekStartsOn = data.settings?.weekStartsOn === 'monday' ? 1 : 0;
  const first = startOfWeek(cursor, { weekStartsOn }), last = endOfWeek(endOfMonth(cursor), { weekStartsOn });
  const days: Date[] = [];
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day);
  const goToday = () => { setCursor(startOfMonth(new Date(`${today}T12:00:00`))); setSelected(today); };

  const note = data.dayNotes.find((item) => item.date === selected), noted = new Map(data.dayNotes.map((item) => [item.date, item]));
  const written = data.dayNotes.filter((item) => item.text.toLowerCase().includes(find.trim().toLowerCase()) && item.text.trim()).sort((a, b) => b.date.localeCompare(a.date));
  const groups: { title: string; rows: { id: string; name: string; value: string }[] }[] = [
    {
      title: 'Habits',
      rows: [...marks].flatMap(([id, days]) => {
        const habit = data.habits.find((item) => item.id === id), mark = days.get(selected);
        if (!habit || !mark) return [];
        return [{ id, name: habit.name, value: isQuit(habit) ? (mark.slips ? plural(mark.slips, 'slip') : 'Going well') : mark.skipped ? 'Skipped' : `${mark.count}${mark.done ? '' : ` of ${habit.targetCount}`} ${unitFor(mark.count, habit.unit)}` }];
      }),
    },
    ...dayPlans(data, selected),
    {
      title: 'Metrics',
      rows: data.metricDefinitions.flatMap((metric) => {
        const own = data.metricLogs.filter((log) => log.date === selected && log.metricId === metric.id).sort((x, y) => x.timestamp.localeCompare(y.timestamp));
        if (!own.length) return [];
        const last = own[own.length - 1], count = own.length > 1 && wayOf(metric) === 'event' && metric.type === 'number';
        const value = count ? own.reduce((sum, log) => sum + (Number(log.value) || 0), 0) : last.value;
        return [{ id: metric.id, name: metric.name, value: typeof value === 'number' ? amount(value, metric.unit) : value === true ? 'Yes' : value === false ? 'No' : String(value) }];
      }),
    },
  ].filter((group) => group.rows.length);
  const tone = { '--tone': picked?.color ?? 'var(--accent)' } as CSSProperties;
  const habitLenses = subjects.filter((subject) => subject.habit), metricLenses = subjects.filter((subject) => !subject.habit);

  return (
    <main className="page">
      <section className="review-bar">
        <label className="lens"><span className="sr-only">Show</span>
          <select value={picked ? lens : 'all'} onChange={(e) => setLens(e.target.value)}>
            <option value="all">All habits</option>
            {habitLenses.length ? <optgroup label="One habit">{habitLenses.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</optgroup> : null}
            {metricLenses.length ? <optgroup label="One metric">{metricLenses.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</optgroup> : null}
          </select>
        </label>
        <div className="seg push" role="group" aria-label="Show a month or a year"><button aria-pressed={view === 'month'} className={view === 'month' ? 'on' : ''} onClick={() => setView('month')}>Month</button><button aria-pressed={view === 'year'} className={view === 'year' ? 'on' : ''} onClick={() => setView('year')}>Year</button></div>
      </section>

      {view === 'year' ? <YearGrid key={lens} subject={picked ?? whole} /> : (
        <div className="cal-cols">
          <section className="card">
            <div className="cal-head">
              <h2>{format(cursor, 'MMMM yyyy')}</h2>
              {isSameMonth(cursor, new Date(`${today}T12:00:00`)) && selected === today ? null : <button className="btn small" onClick={goToday}>Today</button>}
              <button className="icon-btn" aria-label="Previous month" onClick={() => setCursor(addMonths(cursor, -1))}><ChevronLeft size={18} /></button>
              <button className="icon-btn" aria-label="Next month" onClick={() => setCursor(addMonths(cursor, 1))}><ChevronRight size={18} /></button>
            </div>
            <div className="calendar-grid" style={tone}>
              {days.slice(0, 7).map((d) => <strong key={d.getDay()}>{format(d, 'EEE')}</strong>)}
              {days.map((d) => {
                const key = dateKey(d), { level, words, short } = look(key), waiting = key >= today ? plans.get(key) ?? 0 : 0, mark = noted.get(key);
                return (
                  <button
                    key={key}
                    className={`calendar-day ${level >= 0 ? `t${level}` : ''} ${selected === key ? 'selected' : ''} ${key === today ? 'today' : ''} ${isSameMonth(d, cursor) ? '' : 'outside'}`}
                    aria-pressed={selected === key}
                    aria-label={[longDay(d), words, mark?.off ? 'day off' : '', mark?.text ? 'has a note' : '', waiting ? plural(waiting, 'plan') : ''].filter(Boolean).join(', ')}
                    onClick={() => setSelected(key)}
                  >
                    <span>{format(d, 'd')}</span>
                    {short ? <small>{short}</small> : null}
                    <span className="day-marks">{mark?.off ? <Palmtree size={12} /> : null}{mark?.text ? <PenLine size={11} /> : null}{waiting ? <ListChecks size={12} /> : null}</span>
                  </button>
                );
              })}
            </div>
            <div className="cal-legend" aria-hidden="true" style={tone}>
              {picked?.way === 'done' ? <span><i className="t4" /> Done</span> : picked?.quit ? <span><i className="t4" /> Slipped</span> : <span>{picked?.way === 'measure' ? 'Lowest' : 'Less'} <i className="t1" /><i className="t2" /><i className="t3" /><i className="t4" /> {picked?.way === 'measure' ? 'Highest' : picked ? 'More' : 'All done'}</span>}
              <span><ListChecks size={13} /> Planned</span><span><PenLine size={12} /> Note</span><span><Palmtree size={13} /> Day off</span>
            </div>
          </section>

          <section className="card day-panel">
            <header className="card-head">
              <h2>{shortDay(selected)}</h2>
              {selected <= today ? <Link className="link" to={`/app/day/${selected}`}>Open day <ChevronRight size={15} /></Link> : null}
            </header>
            {note?.off ? <p className="note"><Palmtree size={14} /> Day off</p> : null}
            {note?.text ? <p className="day-note">{note.text}</p> : null}
            {groups.length ? groups.map((group) => (
              <div key={group.title} className="day-group">
                <h3>{group.title}{group.title === 'Time' && group.rows.length > 1 ? `, ${spell(minutes.get(selected) ?? 0)}` : ''}</h3>
                <ul>{group.rows.map((row) => <li key={row.id}><span>{row.name}</span><b>{row.value}</b></li>)}</ul>
              </div>
            )) : note ? null : <p className="note">{selected > today ? 'Nothing planned yet.' : 'Nothing logged or planned for this day.'}</p>}
            {selected >= today ? <Link className="btn small plan-link" to="/app/planner" state={{ day: selected }}><Plus size={15} /> Plan {selected === today ? 'today' : 'this day'}</Link> : null}
          </section>
        </div>
      )}

      {data.dayNotes.some((item) => item.text.trim()) ? (
        <section className="card">
          <header className="card-head"><h2>Notes</h2><span className="count">{written.length}</span></header>
          <label className="search"><Search size={16} /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search notes" aria-label="Search notes" /></label>
          <ul className="list">{written.slice(0, 30).map((item) => <li key={item.date} className="row"><Link className="row-hit" to={`/app/day/${item.date}`}><span className="row-main"><strong>{longDay(item.date)}, {item.date.slice(0, 4)}</strong><small className="wrap">{item.text}</small></span><ChevronRight size={16} className="faint" /></Link></li>)}</ul>
          {!written.length ? <p className="note">No notes match.</p> : null}
        </section>
      ) : null}
    </main>
  );
}
