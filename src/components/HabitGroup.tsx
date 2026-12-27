import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

const KEY = 'lifexp.folded.v1';
const folded = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]; } catch { return []; } };

/** A heading for a group of habits on Today. It folds, and stays folded on this device. */
export function HabitGroup({ name, done, of, children }: { name: string; done: number; of: number; children: ReactNode }) {
  const [open, setOpen] = useState(() => !folded().includes(name));
  const flip = () => { setOpen(!open); localStorage.setItem(KEY, JSON.stringify(open ? [...folded(), name] : folded().filter((item) => item !== name))); };
  return (
    <div className={`habit-group ${open ? 'open' : ''}`}>
      <h3><button type="button" aria-expanded={open} onClick={flip}><ChevronDown size={16} /><span>{name}</span><small>{done === of ? 'All done' : `${done} of ${of}`}</small></button></h3>
      {open ? children : null}
    </div>
  );
}
