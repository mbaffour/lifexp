import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, FileSpreadsheet, Flag, HeartPulse, Images, Printer, Share2, Trophy } from 'lucide-react';
import { ShareRing, TimeChart } from '../components/Charts';
import { DayInput } from '../components/DayInput';
import { HealthReport } from '../components/HealthReport';
import { Icon } from '../components/Icon';
import { NoteBox } from '../components/NoteBox';
import { RowMenu } from '../components/RowMenu';
import { Share } from '../components/Share';
import { useLifeData } from '../hooks/useLifeData';
import { saveReflection } from '../utils/actions';
import { challengeDays } from '../utils/challenges';
import { addDaysToKey, dateKey, daySpan, isRealDay, longDay, todayKey } from '../utils/dates';
import { downloadBlob, entriesCsv } from '../utils/export';
import { num, plural } from '../utils/format';
import { amount, isMoney } from '../utils/insights';
import { SPAN_NAMES, datesPeriod, periodOf, reflectionId, reviewOf, stepPeriod, type HabitLine, type MetricLine, type Span } from '../utils/review';
import { spell } from '../utils/timer';
import { ENOUGH, type ShareAsk } from '../share/ask';

const SPANS: [Span, string][] = [['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['half', 'Half year'], ['year', 'Year'], ['dates', 'Dates']];
const EARLIEST = '2000-01-01';
const isDay = (value: string | null) => isRealDay(value, EARLIEST);

/** A small arrow and what it was before. Neutral on purpose: more is not always better. */
function Change({ now, before, words }: { now: number; before?: number; words: (value: number) => string }) {
  if (before === undefined) return null;
  const same = Math.abs(now - before) < 0.05;
  return <small className="change">{same ? 'No change' : <>{now > before ? <ArrowUp size={13} /> : <ArrowDown size={13} />} {words(Math.abs(now - before))}</>}</small>;
}

function Tile({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return <div className="tile"><span>{label}</span><strong>{value}</strong>{children}</div>;
}

function HabitRow({ line, monthly, few }: { line: HabitLine; monthly: boolean; few: boolean }) {
  const { habit, done, met, asked, pct, before } = line;
  return (
    <li className="review-habit" style={{ '--tone': habit.color } as CSSProperties}>
      <Link to={`/app/habits/${habit.id}`}><span className="tone-icon"><Icon name={habit.icon} size={16} /></span><strong>{habit.name}</strong></Link>
      <span className={`cells ${monthly ? 'bars' : few ? 'few' : ''}`} aria-hidden="true">
        {line.cells.map((cell) => monthly
          ? <i key={cell.date} title={format(parseISO(cell.date), 'MMMM')} className={cell.share === null ? 'none' : ''}><b style={{ height: `${Math.max(cell.share ? 12 : 0, (cell.share ?? 0) * 100)}%` }} /></i>
          : <i key={cell.date} title={longDay(cell.date)} className={cell.share === null ? 'none' : cell.share ? 'on' : ''} />)}
      </span>
      <span className="review-rate"><b>{pct === undefined ? plural(done, 'time') : `${pct}%`}</b><small>{asked === undefined ? (habit.status === 'active' ? 'Not due' : 'Paused') : `${met} of ${asked}`}{before !== undefined && before !== pct ? `, was ${before}%` : ''}</small></span>
    </li>
  );
}

function MetricRow({ line }: { line: MetricLine }) {
  const { subject, average, total = 0, before, values } = line, money = isMoney(subject.unit) && total > 0, line_ = subject.way === 'measure';
  const all = values.map((day) => day.value), high = Math.max(...all), low = line_ ? Math.min(...all) : 0, span = high - low || 1, wide = 100 / Math.max(1, values.length);
  return (
    <li className="review-metric" style={{ '--tone': subject.color } as CSSProperties}>
      <Link to={subject.path}><span className="tone-icon"><Icon name={subject.icon} size={16} /></span><strong>{subject.name}</strong></Link>
      <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
        {line_ && values.length > 1
          ? <polyline points={values.map((day, i) => `${i * wide + wide / 2},${27 - ((day.value - low) / span) * 24}`).join(' ')} fill="none" stroke="var(--tone)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
          : values.map((day, i) => <rect key={day.date} x={i * wide + wide * 0.15} width={Math.min(8, wide * 0.7)} y={29 - Math.max(1, (line_ ? 0.6 : day.value / span) * 27)} height={Math.max(1, (line_ ? 0.6 : day.value / span) * 27)} rx="1" fill="var(--tone)" />)}
      </svg>
      <span className="review-rate"><b>{amount(money ? total : average, subject.unit)}</b><small>{money ? `${amount(average, subject.unit)} a day` : subject.way === 'measure' ? 'on average' : 'a day'}{before !== undefined && Math.abs(before - average) >= 0.05 ? `, was ${amount(before, money ? subject.unit : '')}` : ''}</small>{total && !money && values.length > 1 ? <small>{amount(total, subject.unit)} in all</small> : null}</span>
    </li>
  );
}

export function Reports() {
  const data = useLifeData();
  const navigate = useNavigate(), [params, setParams] = useSearchParams(), [sharing, setSharing] = useState(false);
  const today = todayKey(), starts = data?.settings?.weekStartsOn ?? 'sunday';
  const asked = params.get('span'), span: Span = SPANS.some(([value]) => value === asked) ? asked as Span : 'week';
  const at = isDay(params.get('at')) && params.get('at')! <= today ? params.get('at')! : today, to = isDay(params.get('to')) ? params.get('to')! : today;
  const period = useMemo(() => (span === 'dates' ? datesPeriod(at, to, today) : periodOf(span, at, starts, today)), [span, at, to, starts, today]);
  const review = useMemo(() => (data?.stats ? reviewOf(data, period, today) : undefined), [data, period, today]);
  const picture = useMemo((): ShareAsk | undefined => (review ? { kind: 'review', review, xp: data?.settings?.xpEnabled !== false } : undefined), [review, data?.settings?.xpEnabled]);
  if (!data?.stats || !review) return null;
  if (asked === 'health') return <HealthReport data={data} onBack={() => setParams({ span: 'week' })} />;

  const xpOn = data.settings?.xpEnabled !== false, { now, before, beforeName, habits, metrics } = review;
  const go = (step: 1 | -1) => { const next = stepPeriod(period, step, starts, today); if (next) setParams({ span, at: next.start }); };
  const change = (next: Span) => setParams(next === 'dates' ? { span: next, at: addDaysToKey(today, -29), to: today } : { span: next, at: period.through });
  // Nothing before the first record is worth paging to.
  const first = [...data.habitCompletions.map((row) => row.date), ...data.metricLogs.map((row) => row.date), ...data.timeEntries.map((row) => dateKey(row.startTime)), ...data.dayNotes.map((row) => row.date), ...challengeDays(data.quests)].reduce((least, day) => (day < least ? day : least), today);
  const rate = habits.reduce((sum, line) => ({ done: sum.done + (line.met ?? 0), asked: sum.asked + (line.asked ?? 0) }), { done: 0, asked: 0 });
  const written = data.reports.find((row) => row.id === reflectionId(period))?.payload.text;
  const parts = [...review.time.slice(0, 5).map((row) => ({ id: row.id, name: row.name, value: row.hours, color: row.color })), ...(review.time.length > 5 ? [{ id: 'others', name: 'Everything else', value: Math.round(review.time.slice(5).reduce((sum, row) => sum + row.hours, 0) * 10) / 10, color: 'var(--text-3)' }] : [])];
  const inside = (day: string) => day >= period.start && day <= period.through;
  const csv = () => downloadBlob(`lifexp-${period.start}-to-${period.through}.csv`, entriesCsv({
    habits: data.habits, metricDefinitions: data.metricDefinitions, habitCompletions: data.habitCompletions.filter((row) => inside(row.date)), metricLogs: data.metricLogs.filter((row) => inside(row.date)),
    timeEntries: data.timeEntries.filter((row) => inside(dateKey(row.startTime))), dayNotes: data.dayNotes.filter((row) => inside(row.date)),
  }), 'text/csv');

  return (
    <main className="page review">
      <section className="review-bar no-print">
        <div className="seg spans" role="group" aria-label="Look back on">{SPANS.map(([value, label]) => <button key={value} aria-pressed={span === value} className={span === value ? 'on' : ''} onClick={() => change(value)}>{label}</button>)}</div>
        {span === 'dates' ? (
          <div className="pair">
            <label>From<DayInput value={at} min={EARLIEST} max={today} onPick={(day) => setParams({ span, at: day, to })} /></label>
            <label>To<DayInput value={to} min={EARLIEST} max={today} onPick={(day) => setParams({ span, at, to: day })} /></label>
          </div>
        ) : null}
        <span className="push review-tools">
          {now.active >= ENOUGH ? <button className="btn share-btn" aria-label="Share" onClick={() => setSharing(true)}><Share2 size={16} /> <span>Share</span></button> : null}
          <RowMenu label="More for this review" items={[
            { label: 'More pictures to share', icon: <Images size={16} />, onSelect: () => navigate('/app/achievements/share') },
            { label: 'Print or save as PDF', icon: <Printer size={16} />, onSelect: () => window.print() },
            { label: 'Spreadsheet of entries', icon: <FileSpreadsheet size={16} />, onSelect: csv },
            { label: 'Health log for a doctor', icon: <HeartPulse size={16} />, onSelect: () => setParams({ span: 'health' }) },
          ]} />
        </span>
      </section>

      <section className="card review-hero">
        <div className="review-when">
          {span === 'dates' ? null : <button className="icon-btn no-print" aria-label={`The ${SPAN_NAMES[span]} before`} disabled={period.start <= first} onClick={() => go(-1)}><ChevronLeft size={20} /></button>}
          <p>{period.label}{period.label === 'This week' || period.label === 'Last week' ? <small> {daySpan(period.start, period.end)}</small> : null}</p>
          {span === 'dates' ? null : <button className="icon-btn no-print" aria-label={`The ${SPAN_NAMES[span]} after`} disabled={!stepPeriod(period, 1, starts, today)} onClick={() => go(1)}><ChevronRight size={20} /></button>}
        </div>
        <h2>{review.title}</h2>
        <p className="review-words">{review.words}</p>
        {now.active ? (
          <div className="tiles">
            <Tile label="Habits done" value={num(now.habits)}><Change now={now.habits} before={before?.habits} words={(value) => num(value)} /></Tile>
            <Tile label="Active days" value={`${now.active} of ${review.days}`}><Change now={now.active} before={before?.active} words={(value) => plural(value, 'day')} /></Tile>
            {now.minutes || before?.minutes ? <Tile label="Time tracked" value={spell(now.minutes)}><Change now={now.minutes} before={before?.minutes} words={spell} /></Tile> : null}
            {now.todos || before?.todos ? <Tile label="To-dos done" value={num(now.todos)}><Change now={now.todos} before={before?.todos} words={(value) => num(value)} /></Tile> : null}
            {xpOn ? <Tile label="XP earned" value={num(now.xp)}><Change now={now.xp} before={before?.xp} words={(value) => num(value)} /></Tile> : null}
          </div>
        ) : null}
        {now.active && before ? <p className="note">Arrows compare with {beforeName}.</p> : null}
        {!now.active && period.open ? <Link className="btn no-print" to="/app">Open Today</Link> : null}
      </section>

      {now.active ? (
        <div className="review-grid">
          {habits.length ? (
            <section className="card wide">
              <header className="card-head"><h2>Habits</h2>{rate.asked ? <span className="count">{rate.done} of {rate.asked}, {Math.round((rate.done / rate.asked) * 100)}%</span> : null}</header>
              {period.days > 7 && now.habits ? <TimeChart data={review.monthly && review.since ? review.series.filter((row) => row.date.slice(0, 7) >= review.since!.slice(0, 7)) : review.series} kind="bars" unit="done" monthly={review.monthly} height={150} sum average={false} since={review.since} /> : null}
              <ul className="review-list">{habits.map((line) => <HabitRow key={line.habit.id} line={line} monthly={review.cellMonths} few={period.days <= 14} />)}</ul>
              {review.quits.length ? <p className="note">{review.quits.map(({ habit, slips }) => `${habit.name}: ${slips ? plural(slips, 'slip') : 'no slips'}`).join('. ')}.</p> : null}
              {review.tight ? (
                <p className="hint-box"><b>{review.tight.habit.name}</b> happened {review.tight.met} of {review.tight.asked} times. Fewer days or a smaller target might fit it better. <Link to={`/app/habits/${review.tight.habit.id}`}>Change it</Link></p>
              ) : null}
            </section>
          ) : null}

          {metrics.length ? <section className="card"><header className="card-head"><h2>Your numbers</h2></header><ul className="review-list">{metrics.map((line) => <MetricRow key={line.subject.id} line={line} />)}</ul></section> : null}

          {parts.length ? (
            <section className="card">
              <header className="card-head"><h2>Where time went</h2></header>
              <ShareRing parts={parts} unit="h" centre="tracked" />
              <ul className="review-top">{review.activities.map((row) => <li key={row.title}><span>{row.title}</span><small>{plural(row.times, 'session')}</small><b>{spell(row.minutes)}</b></li>)}</ul>
            </section>
          ) : null}

          {review.best || review.challenges.length || review.dares || (xpOn && review.awards.length) ? (
            <section className="card">
              <header className="card-head"><h2>Worth remembering</h2></header>
              <ul className="review-moments">
                {review.best ? <li><Link to={`/app/day/${review.best.date}`}><strong>{longDay(review.best.date)}</strong><small>Your fullest day: {review.best.words}</small></Link></li> : null}
                {review.challenges.slice(0, 6).map((row) => <li key={row.id}><Link to={`/app/day/${row.day}`}><strong><Flag size={14} /> {row.title}</strong><small>Challenge finished {longDay(row.day)}</small></Link></li>)}
                {review.dares ? <li><Link to="/app/challenges"><strong><Flag size={14} /> {plural(review.dares, 'dare')}</strong><small>Done on the day</small></Link></li> : null}
                {xpOn ? review.awards.slice(0, 6).map((award) => <li key={award.id}><span><strong><Trophy size={14} /> {award.name}</strong><small>{award.description}</small></span></li>) : null}
              </ul>
              {review.challenges.length > 6 ? <p className="note"><Link to="/app/challenges">{plural(review.challenges.length - 6, 'more challenge')}</Link></p> : null}
              {xpOn && review.awards.length > 6 ? <p className="note"><Link to="/app/achievements">{plural(review.awards.length - 6, 'more award')}</Link></p> : null}
            </section>
          ) : null}

          {review.notes.length ? (
            <section className="card">
              <header className="card-head"><h2>What you wrote</h2></header>
              <ul className="review-moments">{review.notes.slice(-8).map((note) => <li key={note.date}><Link to={`/app/day/${note.date}`}><strong>{longDay(note.date)}</strong><small>{note.text}</small></Link></li>)}</ul>
              {review.notes.length > 8 ? <p className="note">And {review.notes.length - 8} earlier. <Link to="/app/calendar">Find them in the calendar</Link></p> : null}
            </section>
          ) : null}
        </div>
      ) : null}

      {span !== 'dates' && (now.active || written) ? (
        <section className="card">
          <header className="card-head"><h2>Your words on this {SPAN_NAMES[span]}</h2></header>
          <NoteBox key={reflectionId(period)} label="What went well? What would you change?" text={typeof written === 'string' ? written : ''} onSave={(text) => saveReflection(period, text)} />
        </section>
      ) : null}

      {sharing && picture ? <Share ask={picture} onClose={() => setSharing(false)} /> : null}
    </main>
  );
}
