import { useMemo, useState } from 'react';
import { addDays, addMonths, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLifeData } from '../hooks/useLifeData';
import { dateKey, todayKey } from '../utils/dates';
import { plural, unitFor } from '../utils/format';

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
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [selected, setSelected] = useState(todayKey());

  const totals = useMemo(() => {
    const map = new Map<string, DayTotals>();
    const at = (key: string) => {
      let row = map.get(key);
      if (!row) map.set(key, (row = emptyDay()));
      return row;
    };
    data?.habitCompletions.forEach((item) => { if (!item.skipped) at(item.date).habits += 1; });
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
    setCursor(startOfMonth(new Date()));
    setSelected(todayKey());
  };

  const day = totals.get(selected) ?? emptyDay();
  const groups: { title: string; rows: { id: string; name: string; value: string }[] }[] = [
    {
      title: 'Habits',
      rows: data.habitCompletions.filter((item) => item.date === selected).map((item) => {
        const habit = data.habits.find((h) => h.id === item.habitId);
        return { id: item.id, name: habit?.name ?? 'Deleted habit', value: item.skipped ? 'Skipped' : `${item.count} ${unitFor(item.count, habit?.unit ?? 'times')}` };
      }),
    },
    {
      title: 'Time',
      rows: data.timeEntries.filter((item) => dateKey(item.startTime) === selected).map((item) => ({ id: item.id, name: item.title, value: `${item.durationMinutes} min` })),
    },
    {
      title: 'To-dos',
      rows: data.todoItems
        .filter((item) => item.dueDate === selected || item.scheduledDate === selected || (item.completedAt && dateKey(item.completedAt) === selected))
        .map((item) => ({ id: item.id, name: item.title, value: item.status === 'completed' ? 'Done' : 'Open' })),
    },
    {
      title: 'Timetable',
      rows: data.timetableBlocks
        .filter((item) => item.date === selected)
        .sort((a, b) => a.startTime.localeCompare(b.startTime))
        .map((item) => ({ id: item.id, name: item.title, value: `${item.startTime} to ${item.endTime}` })),
    },
    {
      title: 'Metrics',
      rows: data.metricLogs.filter((item) => item.date === selected).map((item) => {
        const metric = data.metricDefinitions.find((m) => m.id === item.metricId);
        return { id: item.id, name: metric?.name ?? 'Deleted metric', value: `${String(item.value)}${metric?.unit.startsWith('/') ? '' : ' '}${unitFor(Number(item.value), metric?.unit)}` };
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
                <span className="day-dots">{active.map((kind) => <i key={kind.key} className={kind.dot} />)}</span>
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
        </header>
        {groups.length ? groups.map((group) => (
          <div key={group.title} className="day-group">
            <h3>{group.title}</h3>
            <ul>{group.rows.map((row) => <li key={row.id}><span>{row.name}</span><b>{row.value}</b></li>)}</ul>
          </div>
        )) : <p className="note">Nothing logged or planned for this day.</p>}
        {day.minutes >= 60 ? <p className="note">{(day.minutes / 60).toFixed(1)} hours tracked across {plural(data.timeEntries.filter((item) => dateKey(item.startTime) === selected).length, 'session')}.</p> : null}
      </section>
    </main>
  );
}
