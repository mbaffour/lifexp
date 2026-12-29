import { useState } from 'react';
import { DatabaseBackup, NotebookText, Sparkles, Undo2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { db } from '../db/lifexpDb';
import type { useLifeData } from '../hooks/useLifeData';
import { setDaysOff } from '../utils/actions';
import { backUpNow } from '../utils/backup';
import { addDaysToKey, dateKey, todayKey } from '../utils/dates';
import { lastDayBefore } from '../utils/day';
import { plural } from '../utils/format';
import { isQuit, weekStartOf } from '../utils/habits';
import { SPAN_NAMES, periodOf } from '../utils/review';
import { useSyncState } from '../sync/run';
import { useToast } from './Toast';

const SEEN = 'lifexp.backSeen.v1', REVIEWED = 'lifexp.reviewSeen.v1';
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/** At most one message at the top of Today: welcome back after a gap, a review that is ready, or time for a backup, in that order. */
export function TodayNudge({ data, activeDays }: { data: NonNullable<ReturnType<typeof useLifeData>>; activeDays: number }) {
  const toast = useToast(), today = todayKey(), synced = Boolean(useSyncState());
  const [seen, setSeen] = useState(() => localStorage.getItem(SEEN)), [reviewed, setReviewed] = useState(() => localStorage.getItem(REVIEWED) ?? '');
  const last = lastDayBefore(today, data), settings = data.settings;
  if (!settings) return null;

  if (settings.demo) {
    return (
      <section className="card nudge">
        <span className="row-icon"><Sparkles size={18} /></span>
        <div><h2>This is sample data</h2><p>Look around and try anything. When you are ready, start your own.</p></div>
        <div className="nudge-actions"><button className="btn small" onClick={async () => { if (!window.confirm('Clear the sample data and set up your own?')) return; await db.settings.update('settings', { setupComplete: false, demo: false }); window.scrollTo(0, 0); }}>Start my own</button></div>
      </section>
    );
  }

  const first = last ? addDaysToKey(last, 1) : '', yesterday = addDaysToKey(today, -1), missed = last ? daysBetween(last, today) - 1 : 0;
  // Somebody who only quits something has nothing to log, so days without a log mean nothing.
  const logs = data.metricLogs.length > 0 || data.habits.some((habit) => habit.status === 'active' && !isQuit(habit));
  if (missed >= 3 && logs && seen !== last) {
    const done = () => { localStorage.setItem(SEEN, last ?? ''); setSeen(last ?? ''); };
    return (
      <section className="card nudge">
        <span className="row-icon"><Undo2 size={18} /></span>
        <div><h2>Good to see you</h2><p>{plural(missed, 'day')} went by without a log. Nothing is lost: your records are all here. Were you away?</p></div>
        <div className="nudge-actions">
          <button className="btn small" onClick={async () => { await setDaysOff(first, yesterday); done(); toast(`${plural(missed, 'day')} marked as time off. Your streaks pick up where they were.`); }}>Count it as time off</button>
          <Link className="btn small" to={`/app/day/${yesterday}`} onClick={done}>Fill in days</Link>
          <button className="btn small ghost" onClick={done}>Just carry on</button>
        </div>
      </section>
    );
  }

  // The year from December 28 to January 14, then the longest stretch that has just ended, then the last week in the first three days of a new one.
  const monthDay = today.slice(5), year = monthDay >= '12-28' ? today.slice(0, 4) : monthDay <= '01-14' ? String(Number(today.slice(0, 4)) - 1) : '';
  const week = weekStartOf(today, settings.weekStartsOn), before = addDaysToKey(week, -7);
  const logged = new Set([...data.habitCompletions.map((row) => row.date), ...data.metricLogs.map((row) => row.date), ...data.timeEntries.map((row) => dateKey(row.startTime))]);
  const count = (from: string, to: string) => [...logged].filter((day) => day >= from && day <= to).length;
  const ended = addDaysToKey(`${today.slice(0, 7)}-01`, -1), old = Number(today.slice(8));
  // The first week for a quarter or a half year, the first three days for a month. One of them, the longest.
  const long = year ? undefined : (['half', 'quarter', 'month'] as const).filter((span) => old <= (span === 'month' ? 3 : 7)).map((span) => periodOf(span, ended, settings.weekStartsOn, today)).filter((period) => period.end === ended && count(period.start, period.end) >= (period.span === 'month' ? 5 : 14)).slice(0, 1).find((period) => !reviewed.includes(`${period.span}${period.start}`));
  const ready = year && !reviewed.includes(`y${year}`) && count(`${year}-01-01`, `${year}-12-31`) >= 14
    ? { id: `y${year}`, title: `Your ${year} is ready`, words: `${plural(count(`${year}-01-01`, `${year}-12-31`), 'day')} of your year, on one page.`, to: `/app/reports?span=year&at=${year}-12-31` }
    : long ? { id: `${long.span}${long.start}`, title: `${long.label} is ready to look at`, words: `Your ${SPAN_NAMES[long.span]} on one page: what you did and what changed.`, to: `/app/reports?span=${long.span}&at=${long.start}` }
    : daysBetween(week, today) < 3 && !reviewed.includes(`w${before}`) && count(before, addDaysToKey(week, -1)) >= 3
      ? { id: `w${before}`, title: 'Last week is ready to look at', words: 'What you did, what changed, and a place for a few words.', to: `/app/reports?span=week&at=${before}` } : undefined;
  if (ready) {
    const done = () => { const next = [reviewed, ready.id].filter(Boolean).slice(-12).join(' '); localStorage.setItem(REVIEWED, next); setReviewed(next); };
    return (
      <section className="card nudge">
        <span className="row-icon"><NotebookText size={18} /></span>
        <div><h2>{ready.title}</h2><p>{ready.words}</p></div>
        <div className="nudge-actions"><Link className="btn small" to={ready.to} onClick={done}>Look back</Link><button className="btn small ghost" onClick={done}>Not now</button></div>
      </section>
    );
  }
  // Kept for after the reviews: they pass within days, and this asks until it is answered.
  const since = settings.lastBackupAt ? daysBetween(dateKey(settings.lastBackupAt), today) : undefined;
  if (settings.backupReminderEnabled && activeDays >= 7 && (since === undefined || since > 14) && (settings.backupSnoozedUntil ?? '') <= today) {
    return (
      <section className="card nudge">
        <span className="row-icon"><DatabaseBackup size={18} /></span>
        <div><h2>Keep a copy</h2><p>{since === undefined ? `You have ${plural(activeDays, 'day')} of records and no backup yet.` : `Your last backup was ${since} days ago.`}{synced ? ' Sync keeps your devices the same, but only a backup lets you go back.' : ' They live only in this browser, so a copy keeps them safe.'}</p></div>
        <div className="nudge-actions">
          <button className="btn small" onClick={async () => { await backUpNow(); toast('Backup downloaded.'); }}>Download a backup</button>
          <button className="btn small ghost" onClick={() => db.settings.update('settings', { backupSnoozedUntil: addDaysToKey(today, 7) })}>Later</button>
        </div>
      </section>
    );
  }
  return null;
}
