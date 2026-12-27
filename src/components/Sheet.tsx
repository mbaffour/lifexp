import { useId, type FormEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useOnce } from '../hooks/useOnce';
import { useSheet } from '../hooks/useSheet';

/** The dialog every small form opens in: from the bottom on a phone, centred on a desktop. */
export function Sheet({ title, icon, onClose, onSubmit, children }: { title: string; icon?: ReactNode; onClose: () => void; onSubmit?: () => unknown; children: ReactNode }) {
  const { ref, close, sheet, grip } = useSheet(), id = useId(), once = useOnce();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void once(async () => { if ((await onSubmit?.()) !== false) close(); });
  };
  return (
    <dialog ref={ref} className="tools-sheet log-sheet" aria-labelledby={id} onClose={onClose} {...sheet}>
      <form className="sheet-content" onSubmit={submit} noValidate>
        <header {...grip}>
          <h2 id={id}>{icon} {title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}><X size={18} /></button>
        </header>
        {children}
      </form>
    </dialog>
  );
}
