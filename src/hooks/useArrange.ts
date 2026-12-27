import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';

interface Named { id: string; name: string }

/**
 * A list to put in your own order: drag a row by its grip, or press the arrow keys on it.
 * `onOrder` hears the new order once a row is let go, not at every step on the way.
 */
export function useArrange<T extends Named>(start: T[] | (() => T[]), onOrder?: (items: T[]) => void) {
  const [items, setItems] = useState<T[]>(start), [said, setSaid] = useState(''), [held, setHeld] = useState<{ id: string; by: number } | null>(null);
  const list = useRef<HTMLOListElement>(null), now = useRef(items), told = useRef(onOrder), focus = useRef(''), stop = useRef<() => void>(undefined);
  useEffect(() => { now.current = items; told.current = onOrder; });
  useEffect(() => () => stop.current?.(), []);
  // A row that moved in the page loses the focus, so it is given back and the next press works too.
  useEffect(() => { if (focus.current) list.current?.querySelector<HTMLElement>(`[data-grip="${focus.current}"]`)?.focus(); focus.current = ''; }, [items]);

  const move = (id: string, to: number) => {
    const from = now.current.findIndex((item) => item.id === id), next = [...now.current], end = Math.max(0, Math.min(next.length - 1, to));
    if (from < 0 || from === end) return false;
    next.splice(end, 0, ...next.splice(from, 1));
    now.current = next;
    setItems(next);
    setSaid(`${next[end].name}, place ${end + 1} of ${next.length}`);
    return true;
  };
  const down = (event: PointerEvent<HTMLButtonElement>, id: string) => {
    if (event.button || stop.current) return;
    const box = list.current?.closest<HTMLElement>('.sheet-content') ?? document.scrollingElement as HTMLElement, page = box === document.scrollingElement;
    const pointer = event.pointerId, before = now.current.map((item) => item.id).join(), from = box.scrollTop;
    const edge = page ? { top: 0, bottom: innerHeight - (document.querySelector<HTMLElement>('.mobile-nav')?.offsetHeight ?? 0) } : box.getBoundingClientRect();
    let y = event.clientY, at = y, frame = 0;
    const place = () => {
      const row = list.current?.firstElementChild as HTMLElement | null;
      if (!row) return;
      const height = row.offsetHeight, by = at - y + box.scrollTop - from, index = now.current.findIndex((item) => item.id === id);
      const to = Math.max(0, Math.min(now.current.length - 1, index + Math.round(by / height)));
      if (to !== index) { move(id, to); y += (to - index) * height; }
      setHeld({ id, by: by - (to - index) * height });
    };
    // Near an edge the list goes on moving, also under a finger that keeps still.
    const roll = () => {
      const pace = (into: number) => 4 + Math.min(1, into / 60) * 14, speed = at > edge.bottom - 60 ? pace(at - edge.bottom + 60) : at < edge.top + 60 ? -pace(edge.top + 60 - at) : 0, was = box.scrollTop;
      if (speed) { box.scrollTop += speed; if (box.scrollTop !== was) place(); }
      frame = requestAnimationFrame(roll);
    };
    // On the window, not on the grip: the row is moved in the page while it is held, and would let go.
    const drag = (next: globalThis.PointerEvent) => { if (next.pointerId === pointer) { at = next.clientY; place(); } };
    const drop = (next: globalThis.PointerEvent) => {
      if (next.pointerId !== pointer) return;
      stop.current?.();
      setHeld(null);
      if (now.current.map((item) => item.id).join() !== before) told.current?.(now.current);
    };
    stop.current = () => { cancelAnimationFrame(frame); removeEventListener('pointermove', drag); removeEventListener('pointerup', drop); removeEventListener('pointercancel', drop); stop.current = undefined; };
    addEventListener('pointermove', drag); addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
    frame = requestAnimationFrame(roll);
    setHeld({ id, by: 0 });
  };
  const key = (event: KeyboardEvent, index: number, id: string) => {
    const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!by) return;
    event.preventDefault();
    if (move(id, index + by)) { focus.current = id; told.current?.(now.current); }
  };
  const row = (item: T): { className: string; style?: CSSProperties } => (held?.id === item.id ? { className: 'held', style: { transform: `translateY(${held.by}px)` } } : { className: '' });
  const grip = (item: T, index: number) => ({
    type: 'button' as const, className: 'grip', 'data-grip': item.id, 'aria-label': `Move ${item.name}. Place ${index + 1} of ${items.length}`,
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => down(event, item.id), onKeyDown: (event: KeyboardEvent) => key(event, index, item.id),
  });
  return { items, setItems, list, said, row, grip };
}
