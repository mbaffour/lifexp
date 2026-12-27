import { useCallback, useEffect, useRef, type PointerEvent, type SyntheticEvent } from 'react';
import { EASE, calm, leave, standsLow } from '../utils/motion';

/**
 * What every sheet does: opens, puts the cursor where it is wanted, slides away on Close, Escape or
 * a tap beside it, and can be pulled down by its top on a phone. Once something has been typed,
 * pulling only stretches it, so a slip of the thumb cannot throw words away.
 */
export function useSheet({ auto = true }: { auto?: boolean } = {}) {
  const ref = useRef<HTMLDialogElement>(null), typed = useRef(false);
  const pull = useRef<{ id: number; from: number; y: number; at: number; speed: number; on: boolean } | null>(null);
  const open = useCallback(() => { typed.current = false; ref.current?.showModal(); ref.current?.querySelector<HTMLElement>('[data-focus]')?.focus(); }, []);
  const close = useCallback(() => leave(ref.current), []);
  // The browser puts focus on the first button, Close, so the field to type in says it wants it.
  useEffect(() => { if (auto) open(); }, [auto, open]);

  const down = (event: PointerEvent<HTMLElement>) => {
    const sheet = ref.current;
    if (!sheet || event.button || event.pointerType === 'mouse' || !standsLow(sheet)) return;
    pull.current = { id: event.pointerId, from: event.clientY, y: 0, at: event.timeStamp, speed: 0, on: false };
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const now = pull.current, sheet = ref.current;
    if (!now || !sheet || event.pointerId !== now.id) return;
    const y = event.clientY - now.from;
    if (!now.on) {
      if (y < 6) return;
      now.on = true;
      // Taken hold of while it was still coming up: from here on it follows the thumb.
      sheet.getAnimations().forEach((moving) => moving.finish());
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    now.speed = (y - now.y) / Math.max(1, event.timeStamp - now.at);
    now.y = y;
    now.at = event.timeStamp;
    const shown = typed.current ? 48 * (1 - Math.exp(-Math.max(0, y) / 160)) : Math.max(0, y);
    sheet.style.transform = `translateY(${shown}px)`;
    sheet.style.setProperty('--shade', String(1 - Math.min(1, shown / sheet.offsetHeight)));
  };
  const up = (event: PointerEvent<HTMLElement>) => {
    const now = pull.current, sheet = ref.current;
    if (!now || event.pointerId !== now.id) return;
    pull.current = null;
    if (!now.on || !sheet) return;
    if (event.type !== 'pointercancel' && !typed.current && (now.y > sheet.offsetHeight * 0.3 || (now.speed > 0.5 && now.y > 24))) return leave(sheet, 160);
    const from = sheet.style.transform;
    sheet.style.transform = '';
    sheet.style.removeProperty('--shade');
    if (!calm()) sheet.animate([{ transform: from }, { transform: 'none' }], { duration: 200, easing: EASE });
  };

  return {
    ref, open, close,
    /** For the dialog itself. */
    sheet: {
      onCancel: (event: SyntheticEvent) => { if (event.target === ref.current) { event.preventDefault(); close(); } },
      onClick: (event: { target: EventTarget }) => {
        if (event.target === ref.current) return close();
        // A step up or a choice made is worth as much as a word typed.
        if ((event.target as Element).closest?.('button') && !(event.target as Element).closest('header')) typed.current = true;
      },
      onInput: () => { typed.current = true; },
    },
    /** For its header, which is what a thumb takes hold of. */
    grip: { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up },
  };
}
