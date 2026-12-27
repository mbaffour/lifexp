import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { format, parseISO } from 'date-fns';
import { Area, Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts';
import { axisTick } from '../utils/chart';
import type { DailySeriesPoint } from '../utils/analytics';
import { plural, unitFor } from '../utils/format';
import { calm } from '../utils/motion';

export type Point = { date: string; value: number; smooth?: number };
const shortDate = (key: string) => format(parseISO(key), 'MMM d');
const longDate = (key: string) => format(parseISO(key), 'EEE, MMM d');
const monthName = (key: string) => format(parseISO(key), 'MMMM yyyy');
const number = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 1 });
// "8 h" and "120 XP", but "7/10".
const withUnit = (value: number, unit: string) => `${number(value)}${unit && !/^[/%]/.test(unit) ? ' ' : ''}${unitFor(value, unit)}`;

/** Charts that have been drawn since the app was opened, by page. */
const drawn = new Set<string>();
/** A chart draws itself the first time it is seen. After that, and when its numbers change, it is simply there. */
function useDrawing(name: string) {
  const key = `${window.location.hash.split('?')[0]} ${name}`, [on, setOn] = useState(() => !drawn.has(key) && !calm());
  useEffect(() => {
    const timer = window.setTimeout(() => { drawn.add(key); setOn(false); }, 500);
    return () => window.clearTimeout(timer);
  }, [key]);
  return on;
}

/** The figure above a chart. Pointing at the chart changes it, so a value is always read in the same place. */
function Readout({ label, value, note, dashed }: { label: string; value: string; note?: string; dashed?: boolean }) {
  return <div className="readout"><span>{label}</span><p><b>{value}</b>{note ? <small>{dashed ? <i /> : null}{note}</small> : null}</p></div>;
}

function Tip({ active, payload, unit, name }: Partial<TooltipContentProps> & { unit: string; name: (key: string) => string }) {
  const point = payload?.[0]?.payload as Point | undefined;
  if (!active || !point) return null;
  return <div className="chart-tip"><span>{name(point.date)}</span><b>{withUnit(point.value, unit)}</b></div>;
}

/**
 * Values over time, as an area or as columns, with the average as a dashed line.
 * `fit` zooms the axis to the data, for measures like weight that never get near zero.
 * Points with a `smooth` value get a bold line through it, and the readings become dots.
 */
export function TimeChart({ data, unit, color = 'var(--accent)', kind = 'line', fit = false, height = 200, sum = false, goal, goalName = 'Goal', average = true, monthly = false }: {
  data: Point[]; unit: string; color?: string; kind?: 'line' | 'bars'; fit?: boolean; height?: number; sum?: boolean; goal?: number; goalName?: string; average?: boolean; monthly?: boolean;
}) {
  const long = monthly ? monthName : longDate;
  const [at, setAt] = useState<number | null>(null), drawing = useDrawing(`${kind} ${unit} ${color}`);
  if (!data.length) return null;
  const total = data.reduce((acc, point) => acc + point.value, 0);
  const mean = total / data.length;
  const line = average && data.length > 2 && mean >= 0.05;
  const dots = data.some((point) => point.smooth !== undefined);
  const picked = at === null ? undefined : data[at];
  const latest = data[data.length - 1];
  const change = fit && data.length > 1 ? latest.value - data[0].value : 0;
  const resting = sum
    ? { label: 'Total', value: withUnit(total, unit), note: mean && mean < 0.1 ? `Over ${data.length} days` : `${number(mean)} a ${monthly ? 'month' : 'day'}`, dashed: line && mean >= 0.1 }
    : { label: `Latest, ${shortDate(latest.date)}`, value: withUnit(latest.value, unit), note: change ? `${change > 0 ? 'up' : 'down'} ${number(Math.abs(change))} since ${shortDate(data[0].date)}` : undefined };
  const pick = (state: { activeTooltipIndex?: number | string | null }) => {
    const index = Number(state.activeTooltipIndex ?? NaN);
    setAt(Number.isInteger(index) && data[index] ? index : null);
  };
  if (sum && !total) return <div className="empty-state">Nothing to draw yet. It fills in as you log.</div>;
  return (
    <div className="time-chart">
      <Readout {...(picked ? { label: long(picked.date), value: withUnit(picked.value, unit) } : resting)} />
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} onMouseMove={pick} onMouseLeave={() => setAt(null)} onTouchMove={pick} onTouchStart={pick}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={monthly ? (key: string) => format(parseISO(key), 'MMM') : shortDate} minTickGap={36} />
          <YAxis tick={axisTick} tickLine={false} axisLine={false} width={50} domain={fit ? [(low: number) => Math.floor(Math.min(low, goal ?? low)), (high: number) => Math.ceil(Math.max(high, goal ?? high))] : [0, 'auto']} allowDecimals={fit} tickCount={4} />
          <Tooltip content={<Tip unit={unit} name={long} />} cursor={kind === 'bars' ? { fill: 'var(--surface-3)', opacity: 0.6 } : { stroke: 'var(--text-3)', strokeWidth: 1 }} isAnimationActive={false} />
          {goal !== undefined ? <ReferenceLine y={goal} ifOverflow="extendDomain" stroke="var(--success)" strokeWidth={1.5} strokeDasharray="2 4" label={{ value: `${goalName} ${number(goal)}`, position: 'insideBottomLeft', fontSize: 12, fill: 'var(--text-2)', stroke: 'var(--surface)', strokeWidth: 4, paintOrder: 'stroke' }} /> : null}
          {line && !dots ? <ReferenceLine y={mean} stroke="var(--text-3)" strokeWidth={1.5} strokeDasharray="6 4" label={sum ? undefined : { value: `Average ${number(mean)}`, position: 'insideBottomLeft', fontSize: 12, fill: 'var(--text-2)', stroke: 'var(--surface)', strokeWidth: 4, paintOrder: 'stroke' }} /> : null}
          {kind === 'bars'
            ? <Bar dataKey="value" fill={color} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={drawing} animationDuration={280} animationEasing="ease-out" />
            : dots
              ? <Line dataKey="value" stroke="none" dot={{ r: 2.5, fill: color, fillOpacity: 0.45, stroke: 'none' }} activeDot={{ r: 5, fill: color, stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
              : <Area dataKey="value" type="linear" stroke={color} strokeWidth={2} fill={color} fillOpacity={0.1} dot={data.length < 12 ? { r: 3, fill: color, stroke: 'var(--surface)', strokeWidth: 2, fillOpacity: 1 } : false} activeDot={{ r: 5, fill: color, stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={drawing} animationDuration={280} animationEasing="ease-out" />}
          {dots ? <Line dataKey="smooth" type="monotone" stroke={color} strokeWidth={2.5} dot={false} activeDot={false} isAnimationActive={drawing} animationDuration={280} /> : null}
        </ComposedChart>
      </ResponsiveContainer>
      <table className="sr-only"><tbody>{data.map((point, index) => <tr key={`${point.date}-${index}`}><td>{long(point.date)}</td><td>{withUnit(point.value, unit)}</td></tr>)}</tbody></table>
    </div>
  );
}

const levelOf = (day: DailySeriesPoint) => {
  const score = day.habits + day.time + day.metrics;
  return score === 0 ? 0 : score < 3 ? 1 : score < 7 ? 2 : score < 12 ? 3 : 4;
};

/** One square a day, a column a week. Point, tap or use the arrow keys to read a day. */
export function HeatCalendar({ days }: { days: DailySeriesPoint[] }) {
  const [at, setAt] = useState<number | null>(null);
  const [focused, setFocused] = useState(days.length - 1);
  const active = days.filter((day) => levelOf(day) > 0).length;
  const picked = at === null ? undefined : days[at];
  const weeks = Math.ceil(days.length / 7);
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(days.length - 1, focused + step));
    setFocused(next);
    (event.currentTarget.children[next] as HTMLElement).focus();
  };
  // A month's name goes above the first week that starts in it.
  const months = Array.from({ length: weeks }, (_, week) => {
    const month = format(parseISO(days[week * 7].date), 'MMM');
    return week === 0 || month !== format(parseISO(days[(week - 1) * 7].date), 'MMM') ? month : '';
  }).map((month, week, all) => (week === 0 && all.slice(1, 3).some(Boolean) ? '' : month));
  return (
    <div onPointerLeave={() => setAt(null)}>
      <Readout
        label={picked ? longDate(picked.date) : `Last ${weeks} weeks`}
        value={picked ? (levelOf(picked) ? `${number(picked.xp)} XP` : 'Nothing logged') : plural(active, 'active day')}
        note={picked && levelOf(picked) ? `${plural(picked.habits, 'habit')}, ${number(picked.time)} h, ${plural(picked.metrics, 'metric')}` : picked ? undefined : `of ${days.length}`}
      />
      <div className="heat-months" aria-hidden="true">{months.map((month, week) => <span key={week}>{month}</span>)}</div>
      <div className="heatmap" role="group" aria-label={`Activity by day over ${weeks} weeks. Use the arrow keys to move between days.`} onKeyDown={move}>
        {days.map((day, index) => (
          <button
            key={day.date} type="button" className={`h${levelOf(day)}`} tabIndex={index === focused ? 0 : -1}
            aria-label={`${longDate(day.date)}: ${levelOf(day) ? `${number(day.xp)} XP, ${plural(day.habits, 'habit')}, ${number(day.time)} hours, ${plural(day.metrics, 'metric')}` : 'nothing logged'}`}
            onPointerEnter={() => setAt(index)} onFocus={() => { setAt(index); setFocused(index); }} onBlur={() => setAt(null)} onClick={() => setAt(index)}
          />
        ))}
      </div>
      <div className="heat-key" aria-hidden="true">Less {[0, 1, 2, 3, 4].map((n) => <span key={n} className={`h${n}`} />)} More</div>
    </div>
  );
}

/** Parts of one whole: a ring with its list. Pointing at either one names the part in the middle. */
export function ShareRing({ parts, unit, centre }: { parts: { id: number | string; name: string; value: number; color: string }[]; unit: string; centre: string }): ReactNode {
  const [at, setAt] = useState<number | null>(null);
  const total = parts.reduce((acc, part) => acc + part.value, 0);
  if (!total) return null;
  const circle = 2 * Math.PI * 42;
  const gap = parts.length > 1 ? 1.6 : 0;
  const starts = parts.map((_, index) => (parts.slice(0, index).reduce((acc, part) => acc + part.value, 0) / total) * circle);
  const share = (value: number) => `${Math.round((value / total) * 100)}%`;
  const picked = at === null ? undefined : parts[at];
  return (
    <div className="share-box"><div className={`share ${picked ? 'picking' : ''}`}>
      <div className="share-ring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          {parts.map((part, index) => (
            <circle
              key={part.id} cx="50" cy="50" r="42" transform="rotate(-90 50 50)" className={at === index ? 'on' : ''} style={{ stroke: part.color }}
              strokeDasharray={`${Math.max(0.4, (part.value / total) * circle - gap)} ${circle}`} strokeDashoffset={-starts[index]}
              onPointerEnter={() => setAt(index)} onPointerLeave={() => setAt(null)}
            />
          ))}
        </svg>
        <div><b>{withUnit(picked?.value ?? total, unit)}</b><span>{picked ? `${picked.name}, ${share(picked.value)}` : centre}</span></div>
      </div>
      <ul>
        {parts.map((part, index) => (
          <li key={part.id} tabIndex={0} className={at === index ? 'on' : ''} onPointerEnter={() => setAt(index)} onPointerLeave={() => setAt(null)} onFocus={() => setAt(index)} onBlur={() => setAt(null)}>
            <i style={{ background: part.color }} /><span>{part.name}</span><b>{withUnit(part.value, unit)}</b><small>{share(part.value)}</small>
          </li>
        ))}
      </ul>
    </div></div>
  );
}
