/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Info, TriangleAlert } from 'lucide-react';

type ToastType = 'success' | 'info' | 'warning';
type Toast = { id: string; message: string; type: ToastType; xp?: number };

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
    const { message, xp } = splitXP(raw);
    setToasts((current) => [...current.slice(-2), { id, message, type, xp }]);
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 3200);
  }, []);
  const value = useMemo(() => push, [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
        <AnimatePresence>
          {toasts.map((toast) => {
            const Icon = toast.type === 'warning' ? TriangleAlert : toast.type === 'info' ? Info : CheckCircle2;
            return (
              <motion.div
                className={`toast toast-${toast.type}`}
                key={toast.id}
                layout
                initial={{ opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.98 }}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              >
                <Icon size={18} />
                <span>{toast.message}</span>
                {toast.xp ? <b className="xp-chip">+{toast.xp} XP</b> : null}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
