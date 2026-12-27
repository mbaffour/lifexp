import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ArrowUpDown, GripVertical } from 'lucide-react';
import type { Habit } from '../types';
import { arrangeHabits } from '../utils/actions';
import { groupNames } from '../utils/habits';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

type Item = Pick<Habit, 'id' | 'name' | 'icon' | 'color'> & { group: string };

/** Put the habits in your own order, and in groups such as Morning. Drag a row by its handle, or use the arrow keys on it. */
export function ArrangeSheet({ habits, onClose }: { habits: Habit[]; onClose: () => void }) {
  const toast = useToast(), list = useRef<HTMLOListElement>(null);
  const [items, setItems] = useState<Item[]>(() => habits.map(({ id, name, icon, color, group = '' }) => ({ id, name, icon, color, group })));
  const [naming, setNaming] = useState(''), [said, setSaid] = useState('');
  const [held, setHeld] = useState<{ id: string; by: number } | null>(null), grip = useRef<{ id: string; pointer: number; y: number; scroll: number } | null>(null);
  const names = groupNames(items);

  const move = (id: string, to: number) => setItems((now) => {
    const from = now.findIndex((item) => item.id === id), next = [...now], end = Math.max(0, Math.min(now.length - 1, to));
    if (from < 0 || from === end) return now;
    next.splice(end, 0, ...next.splice(from, 1));
    setSaid(`${next[end].name}, place ${end + 1} of ${next.length}`);
    return next;
  });
  const scroller = () => list.current?.closest<HTMLElement>('.sheet-content');
  const down = (event: PointerEvent<HTMLButtonElement>, id: string) => {
    if (event.button) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    grip.current = { id, pointer: event.pointerId, y: event.clientY, scroll: scroller()?.scrollTop ?? 0 };
    setHeld({ id, by: 0 });
  };
  const drag = (event: PointerEvent<HTMLButtonElement>) => {
    const now = grip.current, box = scroller();
    if (!now || event.pointerId !== now.pointer || !list.current) return;
    if (box) {
      const edge = box.getBoundingClientRect();
      if (event.clientY > edge.bottom - 60) box.scrollBy(0, 8);
      else if (event.clientY < edge.top + 60) box.scrollBy(0, -8);
    }
    const height = (list.current.firstElementChild as HTMLElement).offsetHeight, by = event.clientY - now.y + (box?.scrollTop ?? 0) - now.scroll, steps = Math.round(by / height), at = items.findIndex((item) => item.id === now.id);
    const to = Math.max(0, Math.min(items.length - 1, at + steps));
    if (to !== at) { move(now.id, to); now.y += (to - at) * height; }
    setHeld({ id: now.id, by: by - (to - at) * height });
  };
  const drop = () => { grip.current = null; setHeld(null); };
  const keys = (event: KeyboardEvent, index: number, id: string) => {
    const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!by) return;
    event.preventDefault();
    move(id, index + by);
  };
  const setGroup = (id: string, group: string) => setItems((now) => now.map((item) => (item.id === id ? { ...item, group } : item)));

  return (
    <Sheet title="Order and groups" icon={<ArrowUpDown size={20} />} onClose={onClose} onSubmit={async () => { await arrangeHabits(items); toast('Saved.'); }}>
      <p className="note">Drag to put them in your order. A group, such as Morning, gets its own heading on Today.</p>
      <ol className="arrange" ref={list}>
        {items.map((item, index) => (
          <li key={item.id} className={held?.id === item.id ? 'held' : ''} style={held?.id === item.id ? { transform: `translateY(${held.by}px)` } : undefined}>
            <button type="button" className="grip" aria-label={`Move ${item.name}. Place ${index + 1} of ${items.length}`} onPointerDown={(event) => down(event, item.id)} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop} onKeyDown={(event) => keys(event, index, item.id)}><GripVertical size={18} /></button>
            <span className="row-icon" style={{ color: item.color }}><Icon name={item.icon} size={18} /></span>
            <strong>{item.name}</strong>
            {naming === item.id
              ? <input autoFocus aria-label={`New group for ${item.name}`} placeholder="Group name" maxLength={30} onBlur={(event) => { setGroup(item.id, event.target.value.trim()); setNaming(''); }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }} />
              : <select aria-label={`Group of ${item.name}`} value={item.group} onChange={(event) => (event.target.value === '+' ? setNaming(item.id) : setGroup(item.id, event.target.value))}><option value="">No group</option>{names.map((name) => <option key={name}>{name}</option>)}<option value="+">New group…</option></select>}
          </li>
        ))}
      </ol>
      <p className="sr-only" role="status">{said}</p>
      <div className="sheet-actions"><button className="btn primary lg">Save</button></div>
    </Sheet>
  );
}
