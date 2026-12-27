import { useRef, useState } from 'react';
import { Check } from 'lucide-react';

/**
 * The round check of a to-do or a block. It shows the tick at once and saves behind it. `of` is the
 * record it stands for: once that has changed, the record speaks for itself again.
 */
export function DoneCheck({ of, done, name, small = false, disabled = false, onTick }: { of: object; done: boolean; name: string; small?: boolean; disabled?: boolean; onTick: () => Promise<unknown> }) {
  const [mine, setMine] = useState<{ of: object; done: boolean } | null>(null), busy = useRef(false);
  const on = mine && mine.of === of ? mine.done : done;
  const tap = async () => {
    // A double tap is one tick, not a tick and an untick.
    if (busy.current) return;
    busy.current = true;
    setMine({ of, done: !done });
    try { await onTick(); } finally { window.setTimeout(() => { busy.current = false; setMine(null); }, 300); }
  };
  return (
    <button type="button" className={`check ${small ? 'round' : ''} ${on ? 'on' : ''}`} disabled={disabled} aria-pressed={on} aria-label={on ? `${name} done. Undo` : `Complete ${name}`} onClick={() => void tap()}>
      <Check size={small ? 16 : 18} strokeWidth={3} />
    </button>
  );
}
