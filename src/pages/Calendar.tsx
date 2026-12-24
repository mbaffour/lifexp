import { useMemo, useState } from 'react';
import { addDays, addMonths, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Palmtree, Search } from 'lucide-react';
import { useLifeData } from '../hooks/useLifeData';
import { dateKey, longDay, todayKey } from '../utils/dates';
import { dayPlans } from '../utils/day';
import { plural, unitFor } from '../utils/format';
import { amount, wayOf } from '../utils/insights';
import { allMarks, doneDays, isQuit } from '../utils/habits';

type DayTotals = { habits: number; metrics: number; minutes: number; plans: number; xp: number };
const emptyDay = (): DayTotals => ({ habits: 0, metrics: 0, minutes: 0, plans: 0, xp: 0 });

const KINDS = [
  { key: 'habits', label: 'Habits', dot: 'hot' },
  { key: 'minutes', label: 'Time', dot: 'cool' },
  { key: 'metrics', label: 'Metrics', dot: 'green' },
  { key: 'plans', label: 'Plans', dot: 'purple' },
] as const;

export function Calendar() {
  const data = useLifeData();
  const [cursor, setCursor] = useState(() => startOfMonth(new Date(`${todayKey()}T12:00:00`)));
  const [find, setFind] = useState('');
  const [selected, setSelected] = useState(todayKey());

  const totals = useMemo(() => {
    const map = new Map<string, DayTotals>();
    const at = (key: string) => {
      let row = map.get(key);
      if (!row) map.set(key, (row = emptyDay()));
      return row;
    };
    if (data) doneDays(data.habits, data.habitCompletions).forEach((item) => { at(item.date).habits += 1; });
    data?.metricLogs.forEach((item) => { at(item.date).metrics += 1; });
    data?.timeEntries.forEach((item) => { at(dateKey(item.startTime)).minutes += item.durationMinutes; });
    data?.timetableBlocks.forEach((item) => { at(item.date).plans += 1; });
    data?.todoItems.forEach((item) => { new Set([item.dueDate, item.scheduledDate]).forEach((day) => { if (day) at(day).plans += 1; }); });
    data?.xpTransactions.forEach((item) => { at(dateKey(item.createdAt)).xp += item.amount; });
    return map;
  }, [data]);

  if (!data) return null;

  const weekStartsOn = data.settings?.weekStartsOn === 'monday' ? 1 : 0;
  const first = startOfWeek(cursor, { weekStartsOn });
  const last = endOfWeek(endOfMonth(cursor), { weekStartsOn });
  const days: Date[] = [];
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day);

  const goToday = () => {
    setCursor(startOfMonth(new Date(`${todayKey()}T12:00:00`)));
    setSelected(todayKey());
  };

  const day = totals.get(selected) ?? emptyDay(), note = data.dayNotes.find((item) => item.date === selected), noted = new Map(data.dayNotes.map((item) => [item.date, item]));
  const written = data.dayNotes.filter((item) => item.text.toLowerCase().includes(find.trim().toLowerCase()) && item.text.trim()).sort((a, b) => b.date.localeCompare(a.date));
  const groups: { title: string; rows: { id: string; name: string; value: string }[] }[] = [
    {
      title: 'Habits',
      rows: [...allMarks(data.habits, data.habitCompletions)].flatMap(([id, marks]) => {
        const habit = data.habits.find((item) => item.id === id), mark = marks.get(selected);
        if (!habit || !mark) return [];
        return [{ id, name: habit.name, value: isQuit(habit) ? plural(mark.slips, 'slip') : mark.skipped ? 'Skipped' : `${mark.count}${mark.done ? '' : ` of ${habit.targetCount}`} ${unitFor(mark.count, habit.unit)}` }];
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

  return (
    <main className="page-grid">
      <section className="panel span-2">
        <div className="cal-head">
          <h2>{format(cursor, 'MMMM yyyy')}</h2>
          <button className="btn small" onClick={goToday}>Today</button>
          <button className="icon-btn" aria-label="Previous month" onClick={() => setCursor(addMonths(cursor, -1))}><ChevronLeft size={18} /></button>
          <button className="icon-btn" aria-label="Next month" onClick={() => setCursor(addMonths(cursor, 1))}><ChevronRight size={18} /></button>
        </div>
        <div className="calendar-grid">
          {days.slice(0, 7).map((d) => <strong key={d.getDay()}>{format(d, 'EEE')}</strong>)}
          {days.map((d) => {
            const key = dateKey(d);
            const t = totals.get(key) ?? emptyDay();
            const active = KINDS.filter((kind) => t[kind.key] > 0);
            return (
              <button
                key={key}
                className={`calendar-day ${selected === key ? 'selected' : ''} ${key === todayKey() ? 'today' : ''} ${isSameMonth(d, cursor) ? '' : 'outside'}`}
                aria-pressed={selected === key}
                aria-label={`${format(d, 'EEEE, MMMM d')}${active.length ? `: ${active.map((k) => k.label.toLowerCase()).join(', ')}` : ''}${t.xp ? `, ${t.xp} XP` : ''}`}
                onClick={() => setSelected(key)}
              >
                <span>{format(d, 'd')}</span>
                {t.xp ? <small>{t.xp.toLocaleString()} XP</small> : null}
                <span className="day-dots">{active.map((kind) => <i key={kind.key} className={kind.dot} />)}{noted.get(key)?.off ? <Palmtree size={12} /> : null}</span>
              </button>
            );
          })}
        </div>
        <div className="cal-legend" aria-hidden="true">{KINDS.map((kind) => <span key={kind.key}><i className={kind.dot} />{kind.label}</span>)}</div>
      </section>

      <section className="panel day-panel">
        <header className="card-head">
          <h2>{format(new Date(`${selected}T12:00:00`), 'EEEE, MMM d')}</h2>
          {day.xp ? <span className="count">{day.xp.toLocaleString()} XP</span> : null}
          {selected <= todayKey() ? <Link className="link" to={`/app/day/${selected}`}>Open day <ChevronRight size={15} /></Link> : null}
        </header>
        {note?.off ? <p className="note"><Palmtree size={14} /> Day off</p> : null}
        {note?.text ? <p className="day-note">{note.text}</p> : null}
        {groups.length ? groups.map((group) => (
          <div key={group.title} className="day-group">
            <h3>{group.title}</h3>
            <ul>{group.rows.map((row) => <li key={row.id}><span>{row.name}</span><b>{row.value}</b></li>)}</ul>
          </div>
        )) : note ? null : <p className="note">Nothing logged or planned for this day.</p>}
        {day.minutes >= 60 ? <p className="note">{(day.minutes / 60).toFixed(1)} hours tracked across {plural(data.timeEntries.filter((item) => dateKey(item.startTime) === selected).length, 'session')}.</p> : null}
      </section>

      {data.dayNotes.some((item) => item.text.trim()) ? (
        <section className="panel span-all">
          <header className="card-head"><h2>Notes</h2><span className="count">{written.length}</span></header>
          <label className="search"><Search size={16} /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search notes" aria-label="Search notes" /></label>
          <ul className="list">{written.slice(0, 30).map((item) => <li key={item.date} className="row"><Link className="row-hit" to={`/app/day/${item.date}`}><span className="row-main"><strong>{longDay(item.date)}, {item.date.slice(0, 4)}</strong><small className="wrap">{item.text}</small></span><ChevronRight size={16} className="faint" /></Link></li>)}</ul>
          {!written.length ? <p className="note">No notes match.</p> : null}
        </section>
      ) : null}
    </main>
  );
}
