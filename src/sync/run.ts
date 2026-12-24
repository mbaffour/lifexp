/** Keeps this device up to date while the app is open. The heavy part loads only when sync is on. */
import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/lifexpDb';
import { onChange, type SyncDevice, type SyncState } from './track';

const EVERY = 30_000, SOON = 1500;

export const useSyncState = () => useLiveQuery(() => db.syncState.get('sync') as Promise<SyncState | undefined>, []);
export const useSyncDevices = () => useLiveQuery(async () => (await db.syncState.toArray()).filter((row): row is SyncDevice => row.id !== 'sync'), [], [] as SyncDevice[]);

export const syncNow = async () => (await import('./engine')).syncNow();

export function useSync() {
  const state = useSyncState(), on = Boolean(state), stuck = state?.problem === 'gone' || state?.problem === 'update' || state?.problem === 'full';
  useEffect(() => {
    if (!on) return;
    let soon = 0, last = 0;
    const go = () => { window.clearTimeout(soon); soon = 0; last = Date.now(); void syncNow().catch(() => undefined); };
    const later = () => { if (!soon) soon = window.setTimeout(go, SOON); };
    // Leaving with something just logged: send it now, there may be no later.
    const seen = () => { if (document.visibilityState === 'visible' ? Date.now() - last > 5000 : soon) go(); };
    if (!stuck) go();
    const stop = stuck ? undefined : onChange(later);
    const timer = stuck ? 0 : window.setInterval(() => { if (document.visibilityState === 'visible') go(); }, EVERY);
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('online', go);
    return () => { window.clearTimeout(soon); window.clearInterval(timer); stop?.(); document.removeEventListener('visibilitychange', seen); window.removeEventListener('online', go); };
  }, [on, stuck]);
  return state;
}
