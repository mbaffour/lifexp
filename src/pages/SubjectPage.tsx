import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Bell, Check, ChevronLeft, EyeOff, HeartPulse, Pencil, Plus, Trash2 } from 'lucide-react';
import { TimeChart } from '../components/Charts';
import { Icon } from '../components/Icon';
import { LogButton } from '../components/LogTile';
import { LogSheet } from '../components/LogSheet';
import { RowMenu } from '../components/RowMenu';
import { StoolShape } from '../components/StoolShape';
import { useToast } from '../components/Toast';
import { db } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { useOnce } from '../hooks/useOnce';
import { HabitForm } from '../components/HabitForm';
import { AmountSheet, HabitCheck, SlipSheet } from '../components/HabitCheck';
import { ReminderSheet } from '../components/ReminderSheet';
import { TagSheet } from '../components/TagPick';
import { ShareButton } from '../components/Share';
import { canShare, isPrivate } from '../share/ask';
import { LookPick } from '../components/LookPick';
import { TagEffects } from '../components/TagEffects';
import { METRIC_ICONS } from '../data/ideas';
import { YearGrid } from '../components/YearGrid';
import { changeWeightUnit, clearHabitDay, deleteMetric, hideMetric, logHabit, sureToDelete } from '../utils/actions';
import { addDaysToKey, lastNDays, longDay, prettyClock, prettyDate, prettyTime, shortDay, todayKey, weekdayName } from '../utils/dates';
import { num, plural, unitFor } from '../utils/format';
import { kindsIn } from '../utils/answers';
import { kindOf } from '../data/kinds';
import { hasTag, tagKey, tagUse, tagsOf } from '../utils/tags';
import { isTally, offDays, strengthOf, weekStartOf, type HabitDays } from '../utils/habits';
import { STOOL_TYPES, amount, beside, byHour, byWeekday, forChart, fullDays, lastDays, patterns, smoothed, showValue, pressures, statsFor, stoolCounts, stoolType, subjectsOf, type Subject } from '../utils/insights';
import type { Habit, MetricDefinition, MetricLog } from '../types';
import { UnitPick } from '../components/UnitPick';
import { readNumber } from '../utils/format';
import { convertWeight, isWeightUnit, weightUnitOf } from '../utils/units';

const RANGES = [{ days: 7, label: '7 days' }, { days: 30, label: '30 days' }, { days: 90, label: '90 days' }, { days: 365, label: 'Year' }, { days: 0, label: 'All' }];
/** "6 AM", or "06:00" on a 24-hour clock. */
const hourName = (hour: number) => prettyClock(`${hour}:00`).replace(':00 ', ' ');
const stamp = (log: MetricLog) => `${shortDay(log.date)}${log.tags.includes('daily-summary') ? '' : `, ${prettyTime(log.timestamp)}`}`;

/** Everything the logs say about one metric or habit, and every entry behind it. */
export function SubjectPage() {
  const { id } = useParams();
  const data = useLifeData();
  const [range, setRange] = useState(30);
  const [editing, setEditing] = useState<MetricLog | null>(null);
  const [settings, setSettings] = useState(false);
  const [shown, setShown] = useState(12);
  const [slip, setSlip] = useState(false);
  const [remind, setRemind] = useState(false);
  const [picked, setPicked] = useState(''), [renaming, setRenaming] = useState('');
  const [leaving, setLeaving] = useState(false);
  const toast = useToast(), navigate = useNavigate(), ofHabit = useLocation().pathname.startsWith('/app/habits');
  const subjects = useMemo(() => (data?.settings ? subjectsOf(data) : []), [data]);
  const links = useMemo(() => patterns(subjects, todayKey(), 50), [subjects]);
  if (!data?.settings) return null;

  const subject = subjects.find((item) => item.id === id);
  const metric = data.metricDefinitions.find((item) => item.id === id);
  const habit = data.habits.find((item) => item.id === id);
  // Hidden or deleted a moment ago, and the metrics page is on its way.
  if (!subject && leaving) return <main className="page" />;
  if (!subject) return (
    <main className="page"><section className="card"><div className="empty">
      <p>{metric ? `${metric.name} is hidden. Its entries are still there.` : habit ? `${habit.name} is archived.` : `This ${ofHabit ? 'habit' : 'metric'} is no longer here. It may have been deleted, here or on another device.`}</p>
      <div className="row-actions">{metric ? <button className="btn small" onClick={() => void hideMetric(metric, false)}>Show it again</button> : null}<Link className="btn small" to={ofHabit ? '/app/habits' : '/app/metrics'}>{ofHabit ? 'All habits' : 'All metrics'}</Link></div>
    </div></section></main>
  );

  const quit = subject.quit, marks: HabitDays = subject.habit?.marks ?? new Map();
  const back = habit ? '/app/habits' : '/app/metrics';
  const days = lastDays(subject.days, range), stats = statsFor(subject, range);
  const start = range ? addDaysToKey(todayKey(), 1 - range) : '';
  const logs = subject.logs.filter((log) => log.date >= start);
  const tags = metric ? tagUse(logs) : [], tag = picked && metric && subject.logs.some((log) => hasTag(log, picked)) ? picked : '';
  if (tag && !tags.some((item) => item.key === tagKey(tag))) tags.push({ key: tagKey(tag), name: tag, count: 0 });
  const listed = tag ? logs.filter((log) => hasTag(log, tag)) : logs;
  const hide = async (target: MetricDefinition) => {
    setLeaving(true);
    navigate('/app/metrics');
    await hideMetric(target);
    toast(`${target.name} hidden.`, 'success', () => hideMetric(target, false));
  };
  const remove = async (target: MetricDefinition) => {
    if (!window.confirm(sureToDelete(target.name, subject.logs.length))) return;
    setLeaving(true);
    navigate('/app/metrics');
    const { undo } = await deleteMetric(target);
    toast(`${target.name} deleted.`, 'success', undo);
  };
  const own = links.filter((link) => link.ids.includes(subject.id)).slice(0, 4);

  return (
    <main className="page subject-page">
      <header className="subject-head">
        <Link className="icon-btn" to={back} aria-label={habit ? 'All habits' : 'All metrics'}><ChevronLeft size={20} /></Link>
        <span className="row-icon lg" style={{ color: subject.color }}><Icon name={subject.icon} size={22} /></span>
        <h2>{subject.name}</h2>
        {canShare(subject) ? <ShareButton what={subject.name} ask={() => ({ kind: 'subject', subject, range })} /> : null}
        {metric ? <RowMenu items={[
          { label: 'Edit', icon: <Pencil size={16} />, onSelect: () => setSettings(true) },
          { label: 'Remind me', icon: <Bell size={16} />, onSelect: () => setRemind(true) },
          ...(isPrivate(subject) ? [{ label: 'Page for a doctor', icon: <HeartPulse size={16} />, onSelect: () => navigate('/app/reports?span=health') }] : []),
          { label: 'Hide', icon: <EyeOff size={16} />, onSelect: () => void hide(metric) },
          { label: 'Delete', icon: <Trash2 size={16} />, danger: true, onSelect: () => void remove(metric) },
        ]} /> : null}
        {habit ? <RowMenu items={[
          { label: 'Edit', icon: <Pencil size={16} />, onSelect: () => setSettings(true) },
          ...(quit ? [] : [{ label: 'Remind me', icon: <Bell size={16} />, onSelect: () => setRemind(true) }]),
        ]} /> : null}
        {quit ? <button className="btn" onClick={() => setSlip(true)}>I slipped</button> : null}
        {habit && !quit ? <HabitCheck habit={habit} mark={marks.get(todayKey())} disabled={habit.status !== 'active'} /> : null}
        {metric ? <LogButton metric={metric} subject={subject} className="btn primary"><Plus size={16} /> Log</LogButton> : null}
      </header>

      {settings && metric ? <MetricForm metric={metric} weight={subject.weight} measure={subject.way === 'measure'} onClose={() => setSettings(false)} /> : null}
      {settings && habit ? <HabitForm habit={habit} categories={data.categories} taken={new Set(data.habits.filter((item) => item.status !== 'archived').map((item) => item.name.toLowerCase()))} monday={data.settings.weekStartsOn === 'monday'} onClose={() => setSettings(false)} /> : null}

      <div className="seg range-seg" role="group" aria-label="Range">
        {RANGES.map((item) => <button key={item.days} className={range === item.days ? 'on' : ''} aria-pressed={range === item.days} onClick={() => setRange(item.days)}>{item.label}</button>)}
      </div>

      {stats.length ? (
        <dl className="subject-stats">
          {stats.map((stat) => <div key={stat.label}><dt>{stat.label}</dt><dd>{stat.value}</dd>{stat.note ? <dd className="stat-note">{stat.note}</dd> : null}</div>)}
        </dl>
      ) : (
        <section className="card"><div className="empty"><p>{subject.days.length ? 'Nothing logged in this range. Try a longer one.' : habit && !isTally(habit) ? 'Tick this habit off once to start its analytics.' : 'Log it once and the analytics start here.'}</p></div></section>
      )}

      {days.length ? <MainChart subject={subject} days={days} start={start} /> : null}
      <YearGrid key={subject.id} subject={subject} />

      <div className="subject-grid">
        <Weekdays subject={subject} days={days} monday={data.settings.weekStartsOn === 'monday'} />
        {subject.way === 'event' && (!quit || logs.length) ? <Hours logs={logs} color={subject.color} /> : null}
        {subject.stool ? <Stools logs={logs} /> : null}
        {metric && subject.way === 'event' && !subject.text && tags.length ? <Kinds logs={logs} color={subject.color} ask={kindOf(metric.name, true)!.ask} /> : null}
        {quit ? <Runs runs={quit.runs} color={subject.color} /> : null}
        <section className="card">
          <header className="card-head"><h2>What goes with it</h2></header>
          {own.length ? <ul className="patterns">{own.map((link) => <li key={link.text}><p>{link.text}</p><small>{link.note}</small><ShareButton what="this finding" ask={() => ({ kind: 'insight', pattern: { ...link, private: link.private || subjects.some((item) => link.ids.includes(item.id) && isPrivate(item)) }, tone: subjects.find((item) => item.id === link.ids[1])?.color ?? subject.color })} /></li>)}</ul>
            : <p className="note">{subject.weight ? 'Weight drifts slowly, so it would seem to go with almost anything. It is left out here.' : 'Nothing stands out yet. It takes about 3 weeks of logging this and something else, and tags count too.'}{!subject.weight && tags.length ? ' To see how things look so far, tap a tag under Entries.' : ''}</p>}
          {own.length ? <p className="note">These happened together or a day apart. That does not mean one causes the other.</p> : null}
        </section>
      </div>

      {habit && !quit ? <PastDays habit={habit} marks={marks} off={offDays(data.dayNotes)} /> : null}
      {habit && quit && logs.length ? (
        <section className="card">
          <header className="card-head"><h2>Slips</h2><span className="count">{logs.length}</span></header>
          <ul className="list">
            {[...logs].reverse().slice(0, shown).map((log) => (
              <li key={log.id} className="row">
                <span className="row-main"><strong>{stamp(log)}</strong>{log.note ? <small>{log.note}</small> : null}</span>
                <button className="icon-btn" aria-label={`Remove the slip from ${stamp(log)}`} onClick={async () => { const row = await db.habitCompletions.get(log.id); await db.habitCompletions.delete(log.id); if (row) toast('Slip removed.', 'info', () => db.habitCompletions.put(row)); }}><Trash2 size={16} /></button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {metric ? (
        <section className="card">
          <header className="card-head"><h2>Entries</h2><span className="count">{listed.length}</span>{tag ? <button className="btn small push" onClick={() => setRenaming(tag)}><Pencil size={14} /> Edit tag</button> : null}</header>
          {tags.length ? <div className="ideas tags" role="group" aria-label="Show only entries tagged">{tags.map((item) => <button type="button" key={item.key} aria-pressed={tagKey(tag) === item.key} onClick={() => { setPicked(tagKey(tag) === item.key ? '' : item.name); setShown(12); }}>{item.name} <small>{num(item.count)}</small></button>)}</div> : null}
          {tag ? <TagEffects subjects={subjects} tag={tag} /> : null}
          <ul className="list">
            {[...listed].reverse().slice(0, shown).map((log) => {
              const type = subject.stool ? stoolType(log) : undefined, what = subject.way === 'event' && !subject.text ? tagsOf(log).join(', ') : '', more = what ? [stamp(log), ...beside({ ...log, tags: log.tags.filter((tag) => !tag.startsWith('tag:')) }, subject.stool)] : beside(log, subject.stool);
              return (
                <li key={log.id} className="row">
                  <button className="row-hit" onClick={() => setEditing(log)} aria-label={`Edit ${metric.name} from ${stamp(log)}`}>
                    {type ? <StoolShape type={type} size={36} /> : null}
                    <span className="row-main"><strong>{what || stamp(log)}</strong>{more.length ? <small>{more.join(' · ')}</small> : null}</span>
                    <span className="row-num">{showValue(log, metric)}</span>
                    <Pencil size={15} className="faint" />
                  </button>
                </li>
              );
            })}
          </ul>
          {listed.length > shown ? <button className="btn small" onClick={() => setShown((n) => n + 30)}>Show more</button> : null}
          {!listed.length ? <div className="empty"><p>No entries in this range.</p></div> : null}
        </section>
      ) : null}
      {subject.stool ? <p className="note">Any steady pattern can be normal for you. If yours changes and stays changed, or you see blood, talk to a doctor.</p> : null}
      {editing && metric ? <LogSheet key={editing.id} metric={metric} log={editing} onClose={() => setEditing(null)} /> : null}
      {renaming ? <TagSheet key={renaming} name={renaming} onDone={setPicked} onClose={() => setRenaming('')} /> : null}
      {slip && habit && quit ? <SlipSheet habit={habit} best={quit.best} onClose={() => setSlip(false)} /> : null}
      {remind ? <ReminderSheet id={subject.id} name={subject.name} path={habit ? '/app/habits' : `/app/metrics?log=${subject.id}`} frequency={habit?.frequency ?? { type: 'daily' }} time={habit?.remindAt} onSave={habit ? (remindAt) => db.habits.update(habit.id, { remindAt }) : undefined} onClose={() => setRemind(false)} /> : null}
    </main>
  );
}

function MainChart({ subject, days, start }: { subject: Subject; days: Subject['days']; start: string }) {
  if (subject.quit && !days.some((day) => day.value)) return null;
  if (subject.way === 'done') {
    const strength = subject.habit ? strengthOf(subject.habit.habit, subject.habit.marks, subject.habit.ctx).series.filter((point) => point.date >= start) : [];
    const weeks = new Map<string, number>();
    days.forEach((day) => { const key = weekStartOf(day.date); weeks.set(key, (weeks.get(key) ?? 0) + day.value); });
    if (weeks.size < 2) return null;
    return <>{strength.length > 2 ? <section className="card"><header className="card-head"><h2>Strength</h2></header><TimeChart data={strength} unit="%" color={subject.color} average={false} /><p className="note">It climbs each time you do it and dips a little when you miss, so one bad day never sets you back to zero.</p></section> : null}<section className="card"><header className="card-head"><h2>Days done each week</h2></header><TimeChart data={[...weeks].map(([date, value]) => ({ date, value }))} unit="days" color={subject.color} kind="bars" average={false} /></section></>;
  }
  if (subject.pressure) {
    const rows = pressures(subject, 0).filter((row) => row.date >= start), dates = [...new Set(rows.map((row) => row.date))];
    if (dates.length < 2) return null;
    const daily = (part: 'upper' | 'lower') => dates.map((date) => { const own = rows.filter((row) => row.date === date); return { date, value: own.reduce((sum, row) => sum + row[part], 0) / own.length }; });
    return <>{(['upper', 'lower'] as const).map((part) => <section className="card" key={part}><header className="card-head"><h2>{part === 'upper' ? 'Upper number' : 'Lower number'}, by day</h2></header><TimeChart data={daily(part)} unit="mmHg" color={subject.color} height={180} fit /></section>)}</>;
  }
  const { points, weekly } = forChart(days);
  const smooth = subject.weight && days.length >= 7;
  const measure = subject.way === 'measure';
  return (
    <section className="card">
      <header className="card-head"><h2>{weekly ? 'Average a day, by week' : measure ? 'Over time' : 'Each day'}</h2></header>
      <TimeChart data={smooth && !weekly ? smoothed(days) : points} unit={subject.unit} color={subject.color} height={230} kind={measure ? 'line' : 'bars'} fit={measure} sum={!measure && !weekly && subject.way === 'event'} goal={subject.goalKind === 'weight' || !weekly ? subject.goal : undefined} goalName={subject.goalKind === 'limit' ? 'Limit' : 'Goal'} average={subject.goal === undefined} />
      {smooth && !weekly ? <p className="note">Dots are your weigh-ins. The line is the 7-day average, which hides the normal ups and downs.</p> : null}
    </section>
  );
}

/** Small columns with the name under each one. Point at or tap a column to read it. */
function Columns({ values, labels, names, color, say }: { values: (number | null)[]; labels: string[]; names: string[]; color: string; say: (value: number) => string }) {
  const [at, setAt] = useState<number | null>(null);
  const top = Math.max(...values.map((value) => value ?? 0)) || 1;
  const most = values.indexOf(Math.max(...values.map((value) => value ?? 0)));
  const read = at ?? most;
  return (
    <>
      <div className="readout"><span>{at === null ? `Highest: ${names[read]}` : names[read]}</span><p><b>{values[read] === null ? 'No data' : say(values[read] as number)}</b></p></div>
      <div className="columns" onPointerLeave={() => setAt(null)}>
        {values.map((value, i) => (
          <button type="button" key={i} className={i === read ? 'on' : ''} aria-label={`${names[i]}: ${value === null ? 'no data' : say(value)}`} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => setAt(i)}>
            <span><i style={{ height: `${((value ?? 0) / top) * 100}%`, background: color }} /></span><small>{labels[i]}</small>
          </button>
        ))}
      </div>
    </>
  );
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function Weekdays({ subject, days, monday }: { subject: Subject; days: Subject['days']; monday: boolean }) {
  const values = byWeekday(fullDays(subject, days));
  const order = monday ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
  if (subject.weight || subject.pressure) return null;
  const few = subject.quit && days.reduce((sum, day) => sum + day.value, 0) < 5;
  return (
    <Panel title="By day of the week">
      {values && !few ? <Columns values={order.map((day) => values[day])} labels={order.map((day) => DAY_NAMES[day][0])} names={order.map((day) => DAY_NAMES[day])} color={subject.color} say={(value) => (subject.way === 'done' ? `${Math.round(value * 100)}% done` : amount(value, subject.unit))} />
        : <p className="note">{few && values ? 'Too few slips to see a day in them.' : 'Shows up after 2 weeks of days in this range.'}</p>}
    </Panel>
  );
}

function Hours({ logs, color }: { logs: MetricLog[]; color: string }) {
  const hours = byHour(logs), total = hours.reduce((sum, n) => sum + n, 0);
  return (
    <Panel title="Time of day">
      {total >= 5 ? <Columns values={hours} labels={hours.map((_, hour) => (hour % 6 ? '' : hourName(hour).replace(/:00| /, '').replace(/([AP])M/, (_all, half: string) => half.toLowerCase())))} names={hours.map((_, hour) => `${hourName(hour)} to ${hourName((hour + 1) % 24)}`)} color={color} say={(value) => `${value} of ${total}`} />
        : <p className="note">Shows up after 5 entries with a time.</p>}
    </Panel>
  );
}

function Stools({ logs }: { logs: MetricLog[] }) {
  const counts = stoolCounts(logs), total = counts.reduce((sum, n) => sum + n, 0);
  return (
    <Panel title="What they are like">
      {total ? (
        <ul className="stool-list">
          {STOOL_TYPES.map((name, i) => <li key={name} className={counts[i] ? '' : 'none'}><StoolShape type={i + 1} size={36} /><span>{name}</span><span className="bar"><span style={{ width: `${(counts[i] / Math.max(...counts)) * 100}%`, background: '#a9713c' }} /></span><b>{counts[i]}</b></li>)}
        </ul>
      ) : <p className="note">Pick a shape when you log one and the mix shows here.</p>}
    </Panel>
  );
}

/** Chips 5, fruit 3: which ones they were, the most first. */
function Kinds({ logs, color, ask }: { logs: MetricLog[]; color: string; ask: string }) {
  const kinds = kindsIn(logs), bare = logs.filter((log) => !tagsOf(log).length).length;
  return (
    <Panel title={ask}>
      <ul className="kind-list">{kinds.slice(0, 8).map((kind) => <li key={kind.name}><span>{kind.name}</span><span className="bar"><span style={{ width: `${(kind.count / kinds[0].count) * 100}%`, background: color }} /></span><b>{num(kind.count)}</b></li>)}</ul>
      {kinds.length > 8 || bare ? <p className="note">{[kinds.length > 8 ? `${kinds.length - 8} more kinds` : '', bare ? `${`${num(bare)} ${bare === 1 ? 'entry' : 'entries'}`} not named. Tap one below to name it` : ''].filter(Boolean).join('. ')}.</p> : null}
    </Panel>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="card"><header className="card-head"><h2>{title}</h2></header>{children}</section>;
}

/** The last four weeks of a habit. Tap a past day to fix it. */
function PastDays({ habit, marks, off }: { habit: Habit; marks: HabitDays; off: Set<string> }) {
  const toast = useToast(), today = todayKey(), tally = isTally(habit), [amount, setAmount] = useState('');
  const flip = async (date: string) => {
    if (tally) return setAmount(date);
    if (marks.get(date)?.done || marks.get(date)?.skipped) {
      await clearHabitDay(habit, date);
      return toast(`${longDay(date)} cleared.`, 'info');
    }
    const { xp } = await logHabit(habit, { date });
    toast(xp ? `${habit.name} done. +${xp} XP` : `${longDay(date)} marked done.`);
  };
  return (
    <Panel title={tally ? 'Forgot to count some?' : 'Forgot to tick it off?'}>
      <p className="note">Tap a day to change it. Days before today do not earn XP.</p>
      <div className="past-days">
        {lastNDays(28).map((date) => {
          const mark = marks.get(date), rest = mark?.skipped || off.has(date), part = mark?.count && !mark.done;
          const say = tally ? `${num(mark?.count ?? 0)} ${unitFor(mark?.count ?? 0, habit.unit)}` : mark?.done ? 'done' : mark?.skipped ? 'skipped' : off.has(date) ? 'day off' : part ? `${mark.count} of ${habit.targetCount}` : 'not done';
          return (
            <button type="button" key={date} className={mark?.done ? 'on' : rest ? 'skip' : ''} aria-pressed={Boolean(mark?.done)} aria-label={`${longDay(date)}: ${say}`} onClick={() => flip(date)}>
              <small>{weekdayName(date, 'letter')}</small><b>{Number(date.slice(8))}</b>{tally && mark?.count ? <i>{num(mark.count)}</i> : mark?.done ? <Check size={13} strokeWidth={3} /> : <i>{part ? `${mark.count}/${habit.targetCount}` : mark?.skipped ? 'Skip' : off.has(date) ? 'Off' : date === today ? 'Today' : ''}</i>}
            </button>
          );
        })}
      </div>
      {amount ? <AmountSheet key={amount} habit={habit} count={marks.get(amount)?.count ?? 0} date={amount} onClose={() => setAmount('')} /> : null}
    </Panel>
  );
}

/** How long each stretch without it lasted, newest first. */
function Runs({ runs, color }: { runs: { from: string; days: number }[]; color: string }) {
  const most = Math.max(...runs.map((run) => run.days), 1);
  return (
    <Panel title="Every run">
      <ul className="runs">{[...runs].reverse().slice(0, 8).map((run, i) => <li key={`${run.from}-${i}`}><span>{i ? '' : 'Now, '}from {prettyDate(run.from)}</span><span className="bar"><span style={{ width: `${(run.days / most) * 100}%`, background: color }} /></span><b>{plural(run.days, 'day')}</b></li>)}</ul>
    </Panel>
  );
}

type GoalKind = 'none' | 'reach' | 'limit';
function MetricForm({ metric, weight, measure, onClose }: { metric: MetricDefinition; weight: boolean; measure: boolean; onClose: () => void }) {
  const toast = useToast(), once = useOnce();
  const limit = !weight && metric.targetMax !== undefined;
  const [form, setForm] = useState({ name: metric.name, unit: metric.unit, icon: metric.icon, color: metric.color, goal: String(metric.targetMax ?? metric.targetMin ?? ''), kind: (limit ? 'limit' : metric.targetMin ? 'reach' : 'none') as GoalKind, today: metric.quickLogEnabled });
  const [unit, setUnit] = useState(weightUnitOf(metric.unit)), scales = weight && isWeightUnit(metric.unit);
  const switchUnit = (to: typeof unit) => { const goal = readNumber(form.goal); if (goal) setForm({ ...form, goal: String(Math.round(convertWeight(goal, unit, to) * 10) / 10) }); setUnit(to); };
  const fixed = ['scale', 'rating', 'boolean', 'text', 'time'].includes(metric.type);
  const submit = (event: FormEvent) => { event.preventDefault(); void once(save); };
  const save = async () => {
    if (!form.name.trim()) return toast('Give it a name first.', 'warning');
    const typed = form.goal.trim() === '' ? undefined : readNumber(form.goal);
    if (typed !== undefined && !(typed >= 0)) return toast('The goal needs to be a number.', 'warning');
    if (!weight && form.kind !== 'none' && typed === undefined) return toast('Type the number for your goal.', 'warning');
    // Converts every weight and the goal, then the goal as typed here is saved over it.
    if (scales && unit !== weightUnitOf(metric.unit)) await changeWeightUnit(unit);
    await db.metricDefinitions.update(metric.id, {
      name: form.name.trim(), icon: form.icon, color: form.color, quickLogEnabled: form.today, updatedAt: new Date().toISOString(),
      ...(weight ? { targetMin: typed || undefined, targetMax: typed || undefined } : { ...(fixed ? {} : { unit: form.unit.trim() }), ...(measure ? {} : { targetMin: form.kind === 'reach' ? typed : undefined, targetMax: form.kind === 'limit' ? typed : undefined }) }),
    });
    toast('Saved.');
    onClose();
  };
  return (
    <section className="card">
      <form className="form-grid" onSubmit={submit}>
        <label className="span-2">Name<input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        {scales ? <div className="unit-field"><span>Unit</span><UnitPick value={unit} onPick={switchUnit} />{unit !== weightUnitOf(metric.unit) ? <small className="hint">Saving changes every weight to {unit}.</small> : null}</div> : null}
        {weight ? <label>Goal in {scales ? unit : metric.unit}<input inputMode="decimal" value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} placeholder="Optional" /></label>
          : <label>Unit<input value={form.unit} disabled={fixed} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></label>}
        {weight || measure ? null : (
          <>
            <label className="span-2">Daily goal<select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as GoalKind })}><option value="none">No goal</option><option value="reach">At least this much a day</option><option value="limit">No more than this a day</option></select></label>
            {form.kind === 'none' ? null : <label>{form.kind === 'limit' ? 'Limit' : 'Goal'}<input inputMode="decimal" value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} /></label>}
          </>
        )}
        <label className="toggle span-3"><span><b>Show on Today</b><small>In Quick log, when it is one of the first in your order, or one you log most.</small></span><input type="checkbox" role="switch" checked={form.today} onChange={(e) => setForm({ ...form, today: e.target.checked })} /></label>
        <details className="more-options span-3"><summary>Icon and colour</summary><div className="form-grid"><LookPick icons={METRIC_ICONS} icon={form.icon} color={form.color} onPick={(look) => setForm({ ...form, ...look })} /></div></details>
        <div className="form-actions span-3"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary">Save</button></div>
      </form>
    </section>
  );
}
