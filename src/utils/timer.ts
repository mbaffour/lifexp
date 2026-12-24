import { useMemo, useSyncExternalStore } from 'react';
import type { TimerMode } from '../types';

/**
 * Running timers live in this browser's storage, not in a page, so they carry on when you go to
 * another page, reload, or close the app. Times are read from the clock, never counted.
 */
export type Stopwatch = { id: string; title: string; categoryId: string; start: string; elapsed: number; running: boolean; mode: TimerMode; pausedAt?: string };
export type Focus = { id: string; title: string; categoryId: string; minutes: number; breakMinutes: number; phase: 'focus' | 'paused' | 'break'; startedAt: string; endAt: number; left: number };

const KEYS = { stopwatch: 'lifexp.activeTimer.v1', focus: 'lifexp.focus.v1' } as const;
type Kind = keyof typeof KEYS;
const LOCAL = 'lifexp-local';
/** Used when storage is blocked: the timer then lasts as long as the tab. */
const spare = new Map<string, string>();

const read = (kind: Kind) => { try { return localStorage.getItem(KEYS[kind]) ?? spare.get(KEYS[kind]) ?? null; } catch { return spare.get(KEYS[kind]) ?? null; } };
const parse = <T,>(raw: string | null): T | null => { try { return raw ? (JSON.parse(raw) as T) : null; } catch { return null; } };
const subscribe = (tell: () => void) => {
  window.addEventListener('storage', tell); window.addEventListener(LOCAL, tell);
  return () => { window.removeEventListener('storage', tell); window.removeEventListener(LOCAL, tell); };
};
/** Say that something in local storage changed, for pages already open. */
export const tellLocal = () => window.dispatchEvent(new Event(LOCAL));

function write(kind: Kind, value: unknown) {
  const raw = value ? JSON.stringify(value) : null;
  spare.delete(KEYS[kind]);
  try { if (raw) localStorage.setItem(KEYS[kind], raw); else localStorage.removeItem(KEYS[kind]); } catch { if (raw) spare.set(KEYS[kind], raw); }
  tellLocal();
}
export const getFocus = () => parse<Focus>(read('focus'));
export const setFocus = (value: Focus | null) => write('focus', value);
export const getStopwatch = () => parse<Stopwatch>(read('stopwatch'));
export const setStopwatch = (value: Stopwatch | null) => write('stopwatch', value);

export function useFocus() { const raw = useSyncExternalStore(subscribe, () => read('focus')); return useMemo(() => parse<Focus>(raw), [raw]); }
export function useStopwatch() { const raw = useSyncExternalStore(subscribe, () => read('stopwatch')); return useMemo(() => parse<Stopwatch>(raw), [raw]); }

/** The time right now, for handlers. */
export const clockNow = () => Date.now();
export const focusLeft = (focus: Focus, now: number) => (focus.phase === 'paused' ? focus.left : Math.max(0, Math.ceil((focus.endAt - now) / 1000)));
export const stopwatchSeconds = (timer: Stopwatch, now: number) => timer.elapsed + (timer.running ? Math.max(0, Math.floor((now - Date.parse(timer.start)) / 1000)) : 0);
/** After this long, a running timer was more likely forgotten than used. */
export const LONG = 4 * 3600;

export const clock = (seconds: number) => {
  const two = (value: number) => String(Math.floor(value)).padStart(2, '0');
  return seconds >= 3600 ? `${Math.floor(seconds / 3600)}:${two((seconds % 3600) / 60)}:${two(seconds % 60)}` : `${two(seconds / 60)}:${two(seconds % 60)}`;
};
/** "45 min", "2 h", "1 h 45 min". */
export const spell = (minutes: number) => [minutes >= 60 ? `${Math.floor(minutes / 60)} h` : '', minutes % 60 || minutes < 60 ? `${Math.round(minutes % 60)} min` : ''].filter(Boolean).join(' ');
