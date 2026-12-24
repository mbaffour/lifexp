import { useEffect, useRef, useState } from 'react';
import { saveDayNote } from '../utils/actions';

/** A note for a day that saves itself a moment after you stop typing, and when you leave. */
export function NoteBox({ date, text, label, rows = 3 }: { date: string; text: string; label: string; rows?: number }) {
  const [value, setValue] = useState(text), [state, setState] = useState<'' | 'saving' | 'saved'>('');
  const waiting = useRef<string | null>(null);
  const flush = async () => {
    if (waiting.current === null) return;
    const next = waiting.current;
    waiting.current = null;
    await saveDayNote(date, { text: next });
    setState('saved');
  };
  useEffect(() => {
    if (waiting.current === null) return;
    const timer = window.setTimeout(() => void flush(), 500);
    return () => window.clearTimeout(timer);
  });
  // Leaving the page, or closing it, must not lose the last words.
  useEffect(() => {
    const leave = () => { const next = waiting.current; waiting.current = null; if (next !== null) void saveDayNote(date, { text: next }); };
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); };
  }, [date]);
  return (
    <div className="note-box">
      <textarea rows={rows} value={value} aria-label={label} placeholder={label} onBlur={() => void flush()} onChange={(event) => { setValue(event.target.value); waiting.current = event.target.value; setState('saving'); }} />
      <small role="status">{state === 'saved' ? 'Saved' : state === 'saving' ? 'Saving' : ''}</small>
    </div>
  );
}
