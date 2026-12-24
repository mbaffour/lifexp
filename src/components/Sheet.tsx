import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useOnce } from '../hooks/useOnce';

/** The dialog every small form opens in: from the bottom on a phone, centred on a desktop. */
export function Sheet({ title, icon, onClose, onSubmit, children }: { title: string; icon?: ReactNode; onClose: () => void; onSubmit?: () => unknown; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(), once = useOnce();
  // The browser puts focus on the first button, Close, so the field to type in says it wants it.
  useEffect(() => { ref.current?.showModal(); ref.current?.querySelector<HTMLElement>('[data-focus]')?.focus(); }, []);
  const close = () => ref.current?.close();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void once(async () => { if ((await onSubmit?.()) !== false) close(); });
  };
  return (
    <dialog ref={ref} className="tools-sheet log-sheet" aria-labelledby={id} onClose={onClose} onClick={(event) => event.target === ref.current && close()}>
      <form className="sheet-content" onSubmit={submit} noValidate>
        <header>
          <h2 id={id}>{icon} {title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}><X size={18} /></button>
        </header>
        {children}
      </form>
    </dialog>
  );
}
