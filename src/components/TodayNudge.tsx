import { useState } from 'react';
import { DatabaseBackup, Sparkles, Undo2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { db } from '../db/lifexpDb';
import type { useLifeData } from '../hooks/useLifeData';
import { setDaysOff } from '../utils/actions';
import { backUpNow } from '../utils/backup';
import { addDaysToKey, dateKey, todayKey } from '../utils/dates';
import { lastDayBefore } from '../utils/day';
import { plural } from '../utils/format';
import { useToast } from './Toast';

const SEEN = 'lifexp.backSeen.v1';
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/** At most one message at the top of Today: welcome back after a gap, or time for a backup. */
export function TodayNudge({ data, activeDays }: { data: NonNullable<ReturnType<typeof useLifeData>>; activeDays: number }) {
  const toast = useToast(), today = todayKey();
  const [seen, setSeen] = useState(() => localStorage.getItem(SEEN));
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
  if (missed >= 3 && seen !== last) {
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

  const since = settings.lastBackupAt ? daysBetween(dateKey(settings.lastBackupAt), today) : undefined;
  if (settings.backupReminderEnabled && activeDays >= 7 && (since === undefined || since > 14) && (settings.backupSnoozedUntil ?? '') <= today) {
    return (
      <section className="card nudge">
        <span className="row-icon"><DatabaseBackup size={18} /></span>
        <div><h2>Keep a copy</h2><p>{since === undefined ? `You have ${plural(activeDays, 'day')} of records and no backup yet.` : `Your last backup was ${since} days ago.`} They live only in this browser, so a copy keeps them safe.</p></div>
        <div className="nudge-actions">
          <button className="btn small" onClick={async () => { await backUpNow(); toast('Backup downloaded.'); }}>Download a backup</button>
          <button className="btn small ghost" onClick={() => db.settings.update('settings', { backupSnoozedUntil: addDaysToKey(today, 7) })}>Later</button>
        </div>
      </section>
    );
  }
  return null;
}
