import { useState } from 'react';
import { Palmtree } from 'lucide-react';
import { setDaysOff } from '../utils/actions';
import { addDaysToKey, isRealDay, todayKey } from '../utils/dates';
import { closeSheet } from '../utils/dom';
import { plural } from '../utils/format';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

/** Holidays, sick days, anything planned or not. */
export function TimeOff({ from = todayKey(), to = addDaysToKey(todayKey(), 6), onClose }: { from?: string; to?: string; onClose: () => void }) {
  const toast = useToast();
  const [range, setRange] = useState({ from, to });
  const apply = async (off: boolean) => {
    if (!isRealDay(range.from) || !isRealDay(range.to)) { toast('Check both dates.', 'warning'); return false; }
    const [start, end] = [range.from, range.to].sort();
    const days = await setDaysOff(start, end, off);
    toast(off ? `${plural(days, 'day')} off. Your streaks will wait for you.` : `${plural(days, 'day')} back on.`);
    return true;
  };
  return (
    <Sheet title="Time off" icon={<Palmtree size={20} />} onClose={onClose} onSubmit={() => apply(true)}>
          <p className="note">For holidays, illness or a rest. Days off do not break a streak or count as missed, and anything you do still log counts. Past days work too.</p>
          <div className="log-extra">
            <label>First day<input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
            <label>Last day<input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
          </div>
          <div className="sheet-actions">
            <button type="button" className="btn lg" onClick={async (e) => { const button = e.currentTarget; if (await apply(false)) closeSheet(button); }}>Turn back on</button>
            <button className="btn primary lg">Take time off</button>
          </div>
    </Sheet>
  );
}
