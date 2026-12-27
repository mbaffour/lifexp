import { useLayoutEffect, useRef } from 'react';
import { calm } from '../utils/motion';
import { num } from '../utils/format';

const words = (value: number) => num(value);

/** A number that runs to its new value in a quarter of a second. The first time it is simply there. */
export function Count({ value, say = words }: { value: number; say?: (value: number) => string }) {
  const ref = useRef<HTMLDataElement>(null), was = useRef(value);
  useLayoutEffect(() => {
    const text = ref.current?.firstChild, from = was.current;
    was.current = value;
    if (!text || from === value || calm() || document.hidden) return undefined;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const part = Math.min(1, Math.max(0, (now - start) / 260)), eased = 1 - (1 - part) ** 3;
      text.nodeValue = say(part === 1 ? value : Math.round(from + (value - from) * eased));
      if (part < 1) frame = requestAnimationFrame(step);
    };
    step(start);
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); text.nodeValue = say(value); };
  }, [value, say]);
  return <data ref={ref} value={value}>{say(value)}</data>;
}
