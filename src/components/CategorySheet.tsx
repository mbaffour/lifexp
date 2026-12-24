import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Category } from '../types';
import { removeCategory, saveCategory } from '../utils/actions';
import { plural } from '../utils/format';
import { closeSheet } from '../utils/dom';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

const COLORS = ['#6d5dfc', '#2563eb', '#0ea5e9', '#0d9488', '#16a34a', '#84cc16', '#f59e0b', '#ea580c', '#e11d48', '#ec4899', '#a16207', '#64748b'];

export function CategorySheet({ category, all, uses, onClose }: { category?: Category; all: Category[]; uses: number; onClose: () => void }) {
  const toast = useToast(), others = all.filter((row) => row.id !== category?.id);
  const [name, setName] = useState(category?.name ?? ''), [color, setColor] = useState(category?.color ?? COLORS[0]), [to, setTo] = useState(others[0]?.id ?? ''), [removing, setRemoving] = useState(false), [error, setError] = useState('');
  const save = async () => {
    const clean = name.trim();
    if (!clean) { setError('Give it a name.'); return false; }
    if (others.some((row) => row.name.toLowerCase() === clean.toLowerCase())) { setError(`You already have ${clean}.`); return false; }
    await saveCategory({ name: clean, color }, category);
    toast(category ? 'Category updated.' : `${clean} added.`);
    return true;
  };
  return (
    <Sheet title={category ? 'Edit category' : 'New category'} onClose={onClose} onSubmit={save}>
      <label>Name<input data-focus="" value={name} maxLength={40} onChange={(e) => { setName(e.target.value); setError(''); }} /></label>
      <fieldset className="picker swatches"><legend>Colour</legend>
        {[...new Set([...COLORS, ...(category ? [category.color] : [])])].map((value) => <button type="button" key={value} aria-pressed={color === value} aria-label={`Colour ${value}`} className={color === value ? 'on' : ''} style={{ background: value }} onClick={() => setColor(value)} />)}
      </fieldset>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {removing && category ? (
        <div className="hint-box">
          {uses ? <label>Move {plural(uses, 'item')} to<select value={to} onChange={(e) => setTo(e.target.value)}>{others.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label> : <p>Nothing uses it.</p>}
          <button type="button" className="btn danger" onClick={async (e) => { const button = e.currentTarget; await removeCategory(category, to); toast(`${category.name} removed.`, 'info'); closeSheet(button); }}><Trash2 size={16} /> Remove {category.name}</button>
        </div>
      ) : null}
      <div className="sheet-actions">
        {category && others.length && !removing ? <button type="button" className="btn danger" onClick={() => setRemoving(true)}><Trash2 size={16} /> Remove</button> : null}
        <button className="btn primary">Save</button>
      </div>
    </Sheet>
  );
}
