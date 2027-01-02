/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { undoLastAction } from '../db/lifexpDb';
import { Award, CheckCircle2, Info, TriangleAlert } from 'lucide-react';
import { EASE, calm } from '../utils/motion';
import { Glide } from './Glide';

/** `logged` is a success that can be taken back from the message itself. Anything else can too, by saying how with `undo`. */
type ToastType = 'success' | 'logged' | 'award' | 'info' | 'warning';
type Toast = { id: string; message: string; type: ToastType; at: number; xp?: number; leaving?: boolean; undo?: () => Promise<unknown>; label?: string };

const ToastContext = createContext<(message: string, type?: ToastType, undo?: () => Promise<unknown>, label?: string) => void>(() => undefined);

/** Messages that end in "+40 XP" show the reward as its own chip. */
function splitXP(message: string) {
  const match = message.match(/\s*\.?\s*\+(\d+)\s*XP\.?\s*$/);
  if (!match) return { message, xp: undefined };
  return { message: message.slice(0, match.index).replace(/[.\s]+$/, '') || 'Nice work', xp: Number(match[1]) };
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((raw: string, type: ToastType = 'success', undo?: () => Promise<unknown>, label?: string) => {
    const id = crypto.randomUUID();
    const { message, xp } = splitXP(raw), stay = type === 'logged' || undo ? 5000 : 3200;
    // Cup after cup is one message that counts up, not a pile.
    const plain = (words: string) => words.replace(/\d+/g, '#').replace(/\.?( Hold to fill it)?\.?$/, ''), same = (words: string) => plain(words) === plain(message);
    setToasts((current) => [...current.filter((toast) => type !== 'logged' || toast.type !== 'logged' || !same(toast.message)).slice(-2), { id, message, type, xp, undo, label, at: Date.now() }]);
    window.setTimeout(() => setToasts((current) => current.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast))), stay);
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), stay + 180);
  }, []);
  const value = useMemo(() => push, [push]);
  const drop = useCallback((id: string) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);
  useEffect(() => {
    const clear = () => setToasts((current) => current.filter((toast) => !toast.undo && toast.type !== 'logged'));
    window.addEventListener('lifexp-undone', clear);
    return () => window.removeEventListener('lifexp-undone', clear);
  }, []);
  const undo = async ({ id, at, undo: back, label }: Toast) => {
    drop(id);
    // One with its own word for it says for itself how it went.
    if (back && label) return void await back();
    if (back) return (await back()) === false ? push('You have changed something since, so it was not taken back.', 'warning') : push('Taken back.', 'info');
    const result = await undoLastAction(at);
    push(result.message, result.undone ? 'info' : 'warning');
  };

  // An award that comes with a log stands after it, and must not take its Undo away.
  const top = toasts.findLastIndex((toast) => toast.type !== 'award'), back = toasts[top]?.undo || toasts[top]?.type === 'logged' ? top : -1;

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div role="status" aria-live="polite"><Glide as="div" className="toast-stack" pinned>
          {toasts.map((toast, index) => {
            const Icon = toast.type === 'warning' ? TriangleAlert : toast.type === 'info' ? Info : toast.type === 'award' ? Award : CheckCircle2;
            return (
              <Swipe onGone={() => drop(toast.id)} className={`toast toast-${toast.type === 'logged' || toast.type === 'award' ? 'success' : toast.type} ${toast.leaving ? 'leaving' : ''}`} key={toast.id}>
                <Icon size={18} />
                <span>{toast.message}</span>
                {toast.xp ? <b className="xp-chip">+{toast.xp} XP</b> : null}
                {index === back && !toast.leaving ? <button className="toast-undo" onClick={() => void undo(toast)}>{toast.label ?? 'Undo'}</button> : null}
              </Swipe>
            );
          })}
      </Glide></div>
    </ToastContext.Provider>
  );
}

/** Push a message to either side to be rid of it. It follows the finger, and comes back if let go early. */
function Swipe({ className, onGone, children }: { className: string; onGone: () => void; children: ReactNode }) {
  const from = useRef<{ x: number; at: number } | null>(null);
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!from.current) return;
    const by = event.clientX - from.current.x, el = event.currentTarget;
    if (!el.hasPointerCapture(event.pointerId)) { if (Math.abs(by) < 8) return; el.setPointerCapture(event.pointerId); }
    el.style.transform = `translateX(${by}px)`;
    el.style.opacity = String(1 - Math.min(0.8, Math.abs(by) / el.offsetWidth));
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    const start = from.current, el = event.currentTarget;
    from.current = null;
    if (!start || !el.style.transform) return;
    const by = event.clientX - start.x, fast = Math.abs(by) / Math.max(1, event.timeStamp - start.at) > 0.4, now = { transform: el.style.transform, opacity: el.style.opacity };
    const go = event.type !== 'pointercancel' && (Math.abs(by) > el.offsetWidth * 0.35 || (fast && Math.abs(by) > 24));
    if (!go) { el.style.transform = el.style.opacity = ''; if (!calm()) el.animate([now, { transform: 'none', opacity: 1 }], { duration: 180, easing: EASE }); return; }
    if (calm()) return onGone();
    el.animate([now, { transform: `translateX(${Math.sign(by) * el.offsetWidth * 1.1}px)`, opacity: 0 }], { duration: 140, easing: 'ease-out', fill: 'forwards' }).onfinish = onGone;
  };
  return <div className={className} onPointerDown={(event) => { if (!event.button) from.current = { x: event.clientX, at: event.timeStamp }; }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>{children}</div>;
}

export function useToast() {
  return useContext(ToastContext);
}
