import { useState, type KeyboardEvent } from 'react';
import { Plus } from 'lucide-react';
import { useLifeData } from '../hooks/useLifeData';
import type { useTags } from '../hooks/useTags';
import { renameTag } from '../utils/actions';
import { num } from '../utils/format';
import { cleanTag, oneEach, tagKey, tagUse } from '../utils/tags';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

const FEW = 6;
const entries = (count: number) => (count === 1 ? '1 entry' : `${num(count)} entries`);

/** The optional tags of an entry: the ones used before are one tap away, and a new one is typed. */
export function TagPick({ known, chosen, setChosen, typed, setTyped, add, ask }: ReturnType<typeof useTags> & { ask?: string }) {
  const [more, setMore] = useState(false), [start] = useState(chosen);
  // Chosen ones never hide, and nothing changes place under the finger.
  const list = oneEach([...start, ...known]), few = more ? list : list.slice(0, Math.max(FEW, start.length)), shown = oneEach([...few, ...chosen]);
  const on = (name: string) => chosen.some((other) => tagKey(other) === tagKey(name));
  const key = (event: KeyboardEvent) => { if (event.key === 'Enter' && typed?.trim()) { event.preventDefault(); add(); } };
  return (
    <div className="ideas tags" role="group" aria-label={ask ?? 'Tags'}>
      {ask ? <p className="tags-ask">{ask} <small>Optional</small></p> : null}
      {shown.map((name) => <button type="button" key={tagKey(name)} aria-pressed={on(name)} onClick={() => setChosen(on(name) ? chosen.filter((other) => tagKey(other) !== tagKey(name)) : [...chosen, name])}>{name}</button>)}
      {list.length > few.length ? <button type="button" className="quiet" onClick={() => setMore(true)}>{list.length - few.length} more</button> : null}
      {typed === null ? <button type="button" className="quiet" onClick={() => setTyped('')}><Plus size={15} /> {ask ? 'Something else' : 'Tag'}</button>
        : <input autoFocus aria-label={ask ?? 'New tag'} value={typed} maxLength={60} placeholder={ask ? 'Type it here' : 'Such as at work'} enterKeyHint="done" autoCapitalize="none" onKeyDown={key} onBlur={add} onChange={(event) => setTyped(event.target.value)} />}
    </div>
  );
}

/** Give a tag another name, join it with one there already is, or take it off everywhere. */
export function TagSheet({ name, onDone, onClose }: { name: string; onDone: (now: string) => void; onClose: () => void }) {
  const data = useLifeData(), toast = useToast(), [text, setText] = useState(name);
  const uses = tagUse(data?.metricLogs ?? []), own = uses.find((tag) => tag.key === tagKey(name)), count = own?.count ?? 0;
  const next = cleanTag(text), other = tagKey(next) === tagKey(name) ? undefined : uses.find((tag) => tag.key === tagKey(next));
  const save = async () => {
    const to = other?.name ?? next;
    if (!to) return false;
    if (to === name) return;
    const { undo } = await renameTag(name, to);
    onDone(to);
    toast(other ? `“${name}” is now part of “${to}”.` : `Renamed to “${to}”.`, 'success', undo);
  };
  const remove = async () => { const { undo } = await renameTag(name, ''); onDone(''); toast(`Tag “${name}” removed. The entries are still there.`, 'success', undo); onClose(); };
  return (
    <Sheet title={`Tag “${name}”`} onSubmit={save} onClose={onClose}>
      <label>Name<input data-focus onFocus={(event) => event.target.select()} value={text} maxLength={60} autoCapitalize="none" onChange={(event) => setText(event.target.value)} /></label>
      <p className="note">{other ? `You already have “${other.name}” on ${entries(other.count)}. Saving joins the two.` : `On ${entries(count)}. A new name shows on all of them.`}</p>
      <div className="sheet-actions">
        <button type="button" className="btn danger lg" onClick={remove}>Remove tag</button>
        <button className="btn primary lg" disabled={!next}>{other ? 'Join' : 'Save'}</button>
      </div>
    </Sheet>
  );
}
