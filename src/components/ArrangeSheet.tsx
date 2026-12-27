import { useState } from 'react';
import { ArrowUpDown, GripVertical } from 'lucide-react';
import { useArrange } from '../hooks/useArrange';
import type { Habit } from '../types';
import { arrangeHabits } from '../utils/actions';
import { groupNames } from '../utils/habits';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

type Item = Pick<Habit, 'id' | 'name' | 'icon' | 'color'> & { group: string };

/** Put the habits in your own order, and in groups such as Morning. Drag a row by its handle, or use the arrow keys on it. */
export function ArrangeSheet({ habits, onClose }: { habits: Habit[]; onClose: () => void }) {
  const toast = useToast(), [naming, setNaming] = useState('');
  const { items, setItems, list, said, row, grip } = useArrange<Item>(() => habits.map(({ id, name, icon, color, group = '' }) => ({ id, name, icon, color, group })));
  const names = groupNames(items);

  const setGroup = (id: string, group: string) => setItems((now) => now.map((item) => (item.id === id ? { ...item, group } : item)));

  return (
    <Sheet title="Order and groups" icon={<ArrowUpDown size={20} />} onClose={onClose} onSubmit={async () => { await arrangeHabits(items); toast('Saved.'); }}>
      <p className="note">Drag to put them in your order. A group, such as Morning, gets its own heading on Today.</p>
      <ol className="arrange" ref={list}>
        {items.map((item, index) => (
          <li key={item.id} {...row(item)}>
            <button {...grip(item, index)}><GripVertical size={18} /></button>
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
