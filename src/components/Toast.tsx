/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { undoLastAction } from '../db/lifexpDb';
import { CheckCircle2, Info, TriangleAlert } from 'lucide-react';

/** `logged` is a success that can be taken back from the message itself. */
type ToastType = 'success' | 'logged' | 'info' | 'warning';
type Toast = { id: string; message: string; type: ToastType; at: number; xp?: number; leaving?: boolean };

const ToastContext = createContext<(message: string, type?: ToastType) => void>(() => undefined);

/** Messages that end in "+40 XP" show the reward as its own chip. */
function splitXP(message: string) {
  const match = message.match(/\s*\.?\s*\+(\d+)\s*XP\.?\s*$/);
  if (!match) return { message, xp: undefined };
  return { message: message.slice(0, match.index).replace(/[.\s]+$/, '') || 'Nice work', xp: Number(match[1]) };
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((raw: string, type: ToastType = 'success') => {
    const id = crypto.randomUUID();
    const { message, xp } = splitXP(raw), stay = type === 'logged' ? 5000 : 3200;
    setToasts((current) => [...current.slice(-2), { id, message, type, xp, at: Date.now() }]);
    window.setTimeout(() => setToasts((current) => current.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast))), stay);
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), stay + 180);
  }, []);
  const value = useMemo(() => push, [push]);
  const undo = async ({ id, at }: Toast) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const result = await undoLastAction(at);
    push(result.message, result.undone ? 'info' : 'warning');
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
          {toasts.map((toast, index) => {
            const Icon = toast.type === 'warning' ? TriangleAlert : toast.type === 'info' ? Info : CheckCircle2;
            return (
              <div className={`toast toast-${toast.type === 'logged' ? 'success' : toast.type} ${toast.leaving ? 'leaving' : ''}`} key={toast.id}>
                <Icon size={18} />
                <span>{toast.message}</span>
                {toast.xp ? <b className="xp-chip">+{toast.xp} XP</b> : null}
                {toast.type === 'logged' && index === toasts.length - 1 && !toast.leaving ? <button className="toast-undo" onClick={() => void undo(toast)}>Undo</button> : null}
              </div>
            );
          })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
