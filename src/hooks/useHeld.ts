import { useEffect, useState } from 'react';

/**
 * The order of a list, a moment late. What was just ticked stays under the thumb long enough to see
 * it done, and the list only moves once the ticking stops, so the next tap never lands on another row.
 * Something new shows at once, and so does another list (`still` says which list this is).
 */
export function useHeld(ids: string[], still = '', wait = 650) {
  const key = ids.join(' '), [held, setHeld] = useState({ ids, key, still });
  if (held.still !== still) setHeld({ ids, key, still });
  useEffect(() => {
    if (held.key === key) return undefined;
    const timer = window.setTimeout(() => setHeld({ ids: key ? key.split(' ') : [], key, still }), wait);
    return () => window.clearTimeout(timer);
  }, [held, key, still, wait]);
  if (held.still !== still || held.key === key || !ids.every((id) => held.ids.includes(id))) return ids;
  const now = new Set(ids);
  return held.ids.filter((id) => now.has(id));
}
