import { useEffect, useRef, useState } from 'react';

/** A note that saves itself a moment after you stop typing, and when you leave. */
export function NoteBox({ text, label, rows = 3, onSave }: { text: string; label: string; rows?: number; onSave: (text: string) => Promise<void> }) {
  const [value, setValue] = useState(text), [state, setState] = useState<'' | 'saving' | 'saved'>('');
  const waiting = useRef<string | null>(null), save = useRef(onSave);
  // Until something is typed here, words that arrive from elsewhere are shown. After that, never.
  const [seen, setSeen] = useState(text), [touched, setTouched] = useState(false);
  if (text !== seen) { setSeen(text); if (!touched) setValue(text); }
  useEffect(() => { save.current = onSave; });
  const flush = async () => {
    if (waiting.current === null) return;
    const next = waiting.current;
    waiting.current = null;
    await save.current(next);
    setState('saved');
  };
  useEffect(() => {
    if (waiting.current === null) return;
    const timer = window.setTimeout(() => void flush(), 500);
    return () => window.clearTimeout(timer);
  });
  // Leaving the page, or closing it, must not lose the last words.
  useEffect(() => {
    const leave = () => { const next = waiting.current; waiting.current = null; if (next !== null) void save.current(next); };
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); };
  }, []);
  return (
    <div className="note-box">
      <textarea rows={rows} value={value} aria-label={label} placeholder={label} onBlur={() => void flush()} onChange={(event) => { setValue(event.target.value); setTouched(true); waiting.current = event.target.value; setState('saving'); }} />
      <small role="status">{state === 'saved' ? 'Saved' : state === 'saving' ? 'Saving' : ''}</small>
    </div>
  );
}
