import { useCallback, useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { dayWords, prettyTime, todayKey } from '../utils/dates';
import { flip, listSteps } from '../utils/undo';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

/** The latest changes, newest first, each with a way back. */
export function UndoSheet({ onClose }: { onClose: () => void }) {
  const toast = useToast(), today = todayKey();
  const [steps, setSteps] = useState<Awaited<ReturnType<typeof listSteps>>>(), [busy, setBusy] = useState(false);
  const read = useCallback(() => listSteps().then(setSteps), []);
  useEffect(() => { void read(); }, [read]);
  const turn = async (step: NonNullable<typeof steps>[number]['step']) => {
    setBusy(true);
    const why = await flip(step);
    if (why) toast(`${why}.`, 'warning');
    await read();
    setBusy(false);
  };
  const time = (at: number, day: string) => { const words = dayWords(day, today); return `${words.charAt(0).toUpperCase()}${words.slice(1)}, ${prettyTime(new Date(at))}`; };
  return (
    <Sheet title="Undo a mistake" icon={<RotateCcw size={18} />} onClose={onClose}>
      {steps && !steps.length ? <p className="note">Nothing to undo yet. Whatever you log, change or delete from now on is listed here.</p> : null}
      <ul className="list undo-list">{steps?.map(({ step, day, why }) => (
        <li key={step.id} className={`row ${step.off ? 'off' : ''}`}>
          <span className="row-main"><strong>{step.say}</strong><small>{step.off ? 'Undone' : time(step.at, day)}{why ? `. ${why}` : ''}</small></span>
          {why ? null : <button type="button" className="btn small" disabled={busy} aria-label={`${step.off ? 'Put back' : 'Undo'}: ${step.say}`} onClick={() => void turn(step)}>{step.off ? 'Put back' : 'Undo'}</button>}
        </li>
      ))}</ul>
    </Sheet>
  );
}
