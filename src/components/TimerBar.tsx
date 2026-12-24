import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Brain, ChevronRight, Coffee, Timer } from 'lucide-react';
import type { Settings } from '../types';
import { saveFocus } from '../utils/actions';
import { prettyTime } from '../utils/dates';
import { buzz, playChime } from '../utils/sound';
import { clock, focusLeft, getFocus, setFocus, spell, stopwatchSeconds, useFocus, useStopwatch, type Focus } from '../utils/timer';
import { useToast } from './Toast';

function notify(title: string, body: string) {
  if (!('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) return;
  try {
    const note = new Notification(title, { body, tag: 'lifexp-focus' });
    note.onclick = () => { window.focus(); note.close(); };
  } catch {
    // Android only allows them through the service worker.
    void navigator.serviceWorker?.ready.then((worker) => worker.showNotification(title, { body, tag: 'lifexp-focus' }));
  }
}

/**
 * Keeps timers going on every page: it shows what is running, and ends a focus session or a break
 * when its time is up, even if that happened while the app was closed.
 */
export function TimerBar({ settings, title }: { settings?: Settings | null; title: string }) {
  const focus = useFocus(), timer = useStopwatch(), toast = useToast(), { pathname } = useLocation();
  const [now, setNow] = useState(() => Date.now());
  const busy = useRef('');
  const ticking = Boolean((focus && focus.phase !== 'paused') || timer?.running), sound = settings?.soundEnabled;

  useEffect(() => {
    if (!ticking) return undefined;
    const tick = () => setNow(Date.now());
    tick();
    const interval = window.setInterval(tick, 500);
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearInterval(interval); document.removeEventListener('visibilitychange', tick); };
  }, [ticking]);

  useEffect(() => {
    if (!focus || focus.phase === 'paused' || now < focus.endAt) return;
    const step = `${focus.id}:${focus.phase}:${focus.endAt}`;
    if (busy.current === step) return;
    busy.current = step;
    const same = (other: Focus | null) => other?.id === focus.id && other.phase === focus.phase;
    const late = Date.now() - focus.endAt > 60000;
    if (focus.phase === 'break') {
      if (same(getFocus())) setFocus(null);
      if (!late) { if (sound) playChime('award'); toast('Break over. Ready for another round?', 'info'); notify('Break over', 'Ready for another round?'); }
      return;
    }
    void saveFocus(focus).then((saved) => {
      const breakEnd = focus.endAt + focus.breakMinutes * 60000;
      if (same(getFocus())) setFocus(breakEnd > Date.now() ? { ...focus, phase: 'break', endAt: breakEnd } : null);
      if (!saved) return;
      if (sound) playChime('quest');
      buzz([20, 80, 20]);
      toast(`${late ? `${focus.title} ended at ${prettyTime(new Date(saved.end))}. ` : ''}${spell(saved.minutes)} of focus saved. +${saved.xp} XP`);
      notify('Time is up', `${spell(saved.minutes)} of ${focus.title} saved.`);
    }).catch(() => { busy.current = ''; });
  }, [now, focus, sound, toast]);

  const left = focus ? clock(focusLeft(focus, now)) : '';
  useEffect(() => { document.title = focus && focus.phase !== 'paused' ? `${left} · ${focus.phase === 'break' ? 'Break' : focus.title}` : title; }, [focus, left, title]);

  const showFocus = focus && pathname !== '/app/focus', showTimer = timer && pathname !== '/app/time';
  if (!showFocus && !showTimer) return null;
  return (
    <div className="timer-bar">
      {showFocus ? <Link to="/app/focus">{focus.phase === 'break' ? <Coffee size={16} /> : <Brain size={16} />}<span>{focus.phase === 'break' ? 'Break' : focus.title}</span><b>{left}</b>{focus.phase === 'paused' ? <small>Paused</small> : <small>left</small>}<ChevronRight size={16} /></Link> : null}
      {showTimer ? <Link to="/app/time"><Timer size={16} /><span>{timer.title}</span><b>{clock(stopwatchSeconds(timer, now))}</b>{timer.running ? null : <small>Paused</small>}<ChevronRight size={16} /></Link> : null}
    </div>
  );
}
