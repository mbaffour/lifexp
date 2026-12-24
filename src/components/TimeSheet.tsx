import { useState } from 'react';
import { format } from 'date-fns';
import { Trash2 } from 'lucide-react';
import type { Category, TimeEntry } from '../types';
import { deleteTime, editTime, saveTime, type TimeDraft } from '../utils/actions';
import { isRealDay, prettyTime, todayKey } from '../utils/dates';
import { spell } from '../utils/timer';
import { closeSheet } from '../utils/dom';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

/** Add or fix tracked time. `draft` starts it from a timer that ran too long. */
export function TimeSheet({ entry, draft, entries, categories, hint, onSaved, onClose }: { entry?: TimeEntry; draft: TimeDraft; entries: TimeEntry[]; categories: Category[]; hint?: string; onSaved?: () => void; onClose: () => void }) {
  const toast = useToast();
  const begin = new Date(draft.startTime), finish = new Date(draft.endTime);
  const [first] = useState({ date: format(begin, 'yyyy-MM-dd'), from: format(begin, 'HH:mm'), to: format(finish, 'HH:mm') });
  const [form, setForm] = useState({ ...first, title: draft.title, categoryId: draft.categoryId, tags: draft.tags.join(', '), notes: draft.notes });
  const [error, setError] = useState('');
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change });
  const moved = form.date !== first.date || form.from !== first.from || form.to !== first.to;
  const start = moved ? new Date(`${form.date}T${form.from}`) : begin, end = moved ? new Date(`${form.date}T${form.to}`) : finish;
  // Past midnight: 23:30 to 00:15 ends the next day.
  if (moved && end < start) end.setDate(end.getDate() + 1);
  const valid = Number.isFinite(start.getTime()) && Number.isFinite(end.getTime());
  const minutes = !valid ? 0 : moved ? Math.round((end.getTime() - start.getTime()) / 60000) : draft.durationMinutes;
  const clash = valid ? entries.find((item) => item.id !== entry?.id && start < new Date(item.endTime) && end > new Date(item.startTime)) : undefined;
  const used = new Map(entries.map((item) => [item.title, item.categoryId]));

  const save = async () => {
    if (!isRealDay(form.date)) { setError('Check the date.'); return false; }
    if (!valid || minutes < 1) { setError('Pick a start and an end that are at least a minute apart.'); return false; }
    if (end.getTime() > Date.now() + 60000) { setError('That ends in the future. Pick now or earlier.'); return false; }
    const next: TimeDraft = { title: form.title.trim() || 'Tracked time', categoryId: form.categoryId, startTime: start.toISOString(), endTime: end.toISOString(), durationMinutes: minutes, mode: draft.mode, tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean), notes: form.notes.trim() };
    if (entry) { await editTime(entry, next); toast('Time updated.'); }
    else { const xp = await saveTime(next); toast(`${spell(minutes)} saved.${xp ? ` +${xp} XP` : ''}`); }
    onSaved?.();
    return true;
  };
  return (
    <Sheet title={entry ? 'Edit time' : 'Add time'} onClose={onClose} onSubmit={save}>
      {hint ? <p className="note">{hint}</p> : null}
      <label>What did you do?<input data-focus={hint ? undefined : ''} list="time-titles" value={form.title} placeholder="Research block" onChange={(e) => set({ title: e.target.value, ...(used.has(e.target.value) ? { categoryId: used.get(e.target.value) } : {}) })} /></label>
      <datalist id="time-titles">{[...used.keys()].slice(0, 30).map((title) => <option key={title} value={title} />)}</datalist>
      <div className="pair">
        <label>From<input type="time" value={form.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label>To<input data-focus={hint ? '' : undefined} type="time" value={form.to} onChange={(e) => set({ to: e.target.value })} /></label>
        <label>Day<input type="date" max={todayKey()} value={form.date} onChange={(e) => set({ date: e.target.value })} /></label>
        <label>Category<select value={form.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      </div>
      <p className="note" aria-live="polite">{minutes > 0 ? `${spell(minutes)} in all.` : ''}{clash ? ` Overlaps ${clash.title}, ${prettyTime(clash.startTime)} to ${prettyTime(clash.endTime)}. You can still save it.` : ''}</p>
      <label>Tags<input value={form.tags} onChange={(e) => set({ tags: e.target.value })} placeholder="Optional, with commas between" /></label>
      <label>Note<input value={form.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Optional" /></label>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="sheet-actions">
        {entry ? <button type="button" className="btn danger" onClick={async (e) => { const button = e.currentTarget; await deleteTime(entry); toast('Time deleted.', 'info'); closeSheet(button); }}><Trash2 size={16} /> Delete</button> : null}
        <button className="btn primary">Save</button>
      </div>
    </Sheet>
  );
}
