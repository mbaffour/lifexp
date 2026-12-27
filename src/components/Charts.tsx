import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Area, Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts';
import { axisTick, dayFrom, dayNumber, dayTicks, fitAxis, longGap, withBlanks } from '../utils/chart';
import type { DailySeriesPoint } from '../utils/analytics';
import { calm } from '../utils/motion';
import { dayMonth, monthShort, monthYear, shortDay, todayKey } from '../utils/dates';
import { num, plural } from '../utils/format';
import { amount as withUnit } from '../utils/insights';

export type Point = { date: string; value: number; smooth?: number };
/** A point as it is drawn: `t` is its place in time, and it is on one of two lines, so a long gap can part them. */
type Drawn = { date: string; value?: number; smooth?: number; t: number; a?: number; b?: number };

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
  const point = payload?.[0]?.payload as Drawn | undefined;
  if (!active || !point) return null;
  return <div className="chart-tip"><span>{name(point.date)}</span><b>{point.value === undefined ? 'Not logged' : withUnit(point.value, unit)}</b></div>;
}

/**
 * Values over time, as an area or as columns, with the average as a dashed line.
 * Everything stands where its date is, so two weeks without a reading look like two weeks. A line
 * is only a thin dashed one across a long gap, because nobody knows what happened in it.
 * `fit` zooms the axis to the data, for measures like weight that never get near zero.
 * Points with a `smooth` value get a bold line through it, and the readings become dots.
 * `since` is the first day that counts for the average. Today is left out of it while it is going on.
 */
export function TimeChart({ data, unit, color = 'var(--accent)', kind = 'line', fit = false, height = 200, sum = false, goal, goalName = 'Goal', average = true, monthly = false, since = '' }: {
  data: Point[]; unit: string; color?: string; kind?: 'line' | 'bars'; fit?: boolean; height?: number; sum?: boolean; goal?: number; goalName?: string; average?: boolean; monthly?: boolean; since?: string;
}) {
  const long = monthly ? monthYear : shortDay;
  const [at, setAt] = useState<number | null>(null), drawing = useDrawing(`${kind} ${unit} ${color}`);
  if (!data.length) return null;
  const total = data.reduce((acc, point) => acc + point.value, 0);
  const began = data.filter((point) => point.date >= since), over = sum && !monthly ? began.filter((point) => point.date !== todayKey()) : began, counted = over.length ? over : data;
  const mean = counted.reduce((acc, point) => acc + point.value, 0) / counted.length;
  // A first day that is still going on has no average yet.
  const young = sum && !monthly && !over.length, line = average && !young && data.length > 2 && mean >= 0.05;
  const smooth = data.some((point) => point.smooth !== undefined), bars = kind === 'bars';

  // Lines part at a long gap: the stretches take turns on `a` and `b`, and a thin line joins them.
  const wide = bars ? Infinity : longGap(data.map((point) => point.date)), gaps: [Drawn, Drawn][] = [];
  let odd = false;
  const placed: Drawn[] = bars && !monthly ? withBlanks(data).map((point) => ({ ...point, t: 0 })) : data.map((point) => ({ ...point, t: dayNumber(point.date) }));
  if (!bars) placed.forEach((point, i) => {
    const before = placed[i - 1];
    if (before && point.t - before.t >= wide) { odd = !odd; gaps.push([before, point]); }
    point[odd ? 'b' : 'a'] = smooth ? point.smooth : point.value;
  });
  const first = placed[0].t, last = placed[placed.length - 1].t, years = last - first > 330;
  const axis = fit ? fitAxis(data.map((point) => point.value), goal) : undefined, beyond = axis?.beyond;

  const picked = at === null ? undefined : placed[at];
  const latest = data[data.length - 1];
  const change = fit && data.length > 1 ? latest.value - data[0].value : 0;
  const resting = sum
    ? { label: 'Total', value: withUnit(total, unit), note: young ? undefined : mean && mean < 0.1 ? `Over ${plural(counted.length, 'day')}` : `${num(mean)} a ${monthly ? 'month' : 'day'}`, dashed: line && mean >= 0.1 }
    : { label: `Latest, ${dayMonth(latest.date)}`, value: withUnit(latest.value, unit), note: Math.abs(change) >= 0.05 ? `${change > 0 ? 'up' : 'down'} ${num(Math.abs(change))} since ${dayMonth(data[0].date)}` : undefined };
  const pick = (state: { activeTooltipIndex?: number | string | null }) => {
    const index = Number(state.activeTooltipIndex ?? NaN);
    setAt(Number.isInteger(index) && placed[index] ? index : null);
  };
  if (sum && !total) return <div className="empty-state">Nothing to draw yet. It fills in as you log.</div>;
  const away = beyond && goal !== undefined ? <p className="chart-goal">{beyond === 'below' ? <ArrowDown size={13} /> : <ArrowUp size={13} />} {goalName} {num(goal)}, {num(Math.abs(latest.value - goal))} away</p> : null;
  const mark = { fontSize: 12, fill: 'var(--text-2)', stroke: 'var(--surface)', strokeWidth: 4, paintOrder: 'stroke' } as const;
  const active = { r: 5, fill: color, stroke: 'var(--surface)', strokeWidth: 2 };
  // A stretch of one reading has no line, so it always gets a dot.
  const alone = (point: Drawn) => { const i = placed.indexOf(point), near = (other?: Drawn) => other !== undefined && Math.abs(other.t - point.t) < wide; return !near(placed[i - 1]) && !near(placed[i + 1]); };
  const dot = (props: { cx?: number; cy?: number; index?: number; payload?: Drawn }) => {
    const { cx, cy, index, payload } = props;
    const own = payload && cx !== undefined && cy !== undefined && (payload.a !== undefined || payload.b !== undefined) && Number.isFinite(cy);
    return own && (data.length < 12 || alone(payload)) ? <circle key={index} cx={cx} cy={cy} r={3} fill={color} stroke="var(--surface)" strokeWidth={2} /> : <g key={index} />;
  };
  return (
    <div className="time-chart">
      <Readout {...(picked ? { label: long(picked.date), value: picked.value === undefined ? 'Not logged' : withUnit(picked.value, unit) } : resting)} />
      {beyond === 'above' ? away : null}
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={placed} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} onMouseMove={pick} onMouseLeave={() => setAt(null)} onTouchMove={pick} onTouchStart={pick}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          {bars
            ? <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={monthly ? monthShort : dayMonth} minTickGap={36} />
            : <XAxis dataKey="t" type="number" domain={first === last ? [first - 1, last + 1] : [first, last]} ticks={dayTicks(first, last)} tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(value: number) => (years ? `${monthShort(dayFrom(value))} ${dayFrom(value).slice(0, 4)}` : dayMonth(dayFrom(value)))} minTickGap={16} />}
          <YAxis tick={axisTick} tickLine={false} axisLine={false} width={50} domain={axis?.domain ?? [0, 'auto']} ticks={axis?.ticks} allowDecimals={fit} tickCount={4} tickFormatter={(value: number) => num(value)} />
          <Tooltip content={<Tip unit={unit} name={long} />} cursor={bars ? { fill: 'var(--surface-3)', opacity: 0.6 } : { stroke: 'var(--text-3)', strokeWidth: 1 }} isAnimationActive={false} />
          {goal !== undefined && !beyond ? <ReferenceLine y={goal} ifOverflow="extendDomain" stroke="var(--success)" strokeWidth={1.5} strokeDasharray="2 4" label={{ value: `${goalName} ${num(goal)}`, position: 'insideBottomLeft', ...mark }} /> : null}
          {line && !smooth ? <ReferenceLine y={mean} stroke="var(--text-3)" strokeWidth={1.5} strokeDasharray="6 4" label={sum ? undefined : { value: `Average ${num(mean)}`, position: 'insideBottomLeft', ...mark }} /> : null}
          {bars ? <Bar dataKey="value" fill={color} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={drawing} animationDuration={280} animationEasing="ease-out" /> : null}
          {gaps.map(([from, to]) => <ReferenceLine key={from.date} segment={[{ x: from.t, y: from.a ?? from.b ?? 0 }, { x: to.t, y: to.a ?? to.b ?? 0 }]} stroke={color} strokeOpacity={0.45} strokeWidth={1.25} strokeDasharray="3 5" />)}
          {!bars && smooth ? <Line dataKey="value" stroke="none" dot={{ r: 2.5, fill: color, fillOpacity: 0.45, stroke: 'none' }} activeDot={active} isAnimationActive={false} /> : null}
          {bars ? null : (gaps.length ? (['a', 'b'] as const) : (['a'] as const)).map((key) => (smooth
            ? <Line key={key} dataKey={key} type="monotone" stroke={color} strokeWidth={2.5} dot={false} activeDot={false} isAnimationActive={drawing} animationDuration={280} />
            : <Area key={key} dataKey={key} type="linear" stroke={color} strokeWidth={2} fill={color} fillOpacity={0.1} dot={dot} activeDot={active} isAnimationActive={drawing} animationDuration={280} animationEasing="ease-out" />))}
        </ComposedChart>
      </ResponsiveContainer>
      {beyond === 'below' ? away : null}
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
    const month = monthShort(days[week * 7].date);
    return week === 0 || month !== monthShort(days[(week - 1) * 7].date) ? month : '';
  }).map((month, week, all) => (week === 0 && all.slice(1, 3).some(Boolean) ? '' : month));
  return (
    <div onPointerLeave={() => setAt(null)}>
      <Readout
        label={picked ? shortDay(picked.date) : `Last ${weeks} weeks`}
        value={picked ? (levelOf(picked) ? `${num(picked.xp)} XP` : 'Nothing logged') : plural(active, 'active day')}
        note={picked && levelOf(picked) ? `${plural(picked.habits, 'habit')}, ${num(picked.time)} h, ${plural(picked.metrics, 'metric')}` : picked ? undefined : `of ${days.length}`}
      />
      <div className="heat-months" aria-hidden="true">{months.map((month, week) => <span key={week}>{month}</span>)}</div>
      <div className="heatmap" role="group" aria-label={`Activity by day over ${weeks} weeks. Use the arrow keys to move between days.`} onKeyDown={move}>
        {days.map((day, index) => (
          <button
            key={day.date} type="button" className={`h${levelOf(day)}`} tabIndex={index === focused ? 0 : -1}
            aria-label={`${shortDay(day.date)}: ${levelOf(day) ? `${num(day.xp)} XP, ${plural(day.habits, 'habit')}, ${num(day.time)} hours, ${plural(day.metrics, 'metric')}` : 'nothing logged'}`}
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
