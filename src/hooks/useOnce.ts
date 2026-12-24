import { useRef } from 'react';

/** Run a save once, however fast it is tapped. A second tap while it runs, or just after, does nothing. */
export function useOnce() {
  const busy = useRef(false);
  return async <T,>(job: () => T | Promise<T>): Promise<T | undefined> => {
    if (busy.current) return undefined;
    busy.current = true;
    try { return await job(); } finally { window.setTimeout(() => { busy.current = false; }, 300); }
  };
}
