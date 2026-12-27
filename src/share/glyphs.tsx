import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { ReactElement } from 'react';
import { FlameMark } from '../components/FlameMark';
import { Icon } from '../components/Icon';

interface Part { path: Path2D; fill: string | null; stroke: string | null; width: number; alpha: number }
/** An icon as shapes a canvas can draw, in a 24 by 24 box. */
export type Glyph = Part[];

const num = (el: Element, name: string) => Number(el.getAttribute(name) ?? 0);
function shape(el: Element) {
  const path = new Path2D();
  if (el.tagName === 'path') return new Path2D(el.getAttribute('d') ?? '');
  if (el.tagName === 'circle') path.arc(num(el, 'cx'), num(el, 'cy'), num(el, 'r'), 0, Math.PI * 2);
  else if (el.tagName === 'ellipse') path.ellipse(num(el, 'cx'), num(el, 'cy'), num(el, 'rx'), num(el, 'ry'), 0, 0, Math.PI * 2);
  else if (el.tagName === 'rect') path.roundRect(num(el, 'x'), num(el, 'y'), num(el, 'width'), num(el, 'height'), num(el, 'rx') || num(el, 'ry'));
  else if (el.tagName === 'line') { path.moveTo(num(el, 'x1'), num(el, 'y1')); path.lineTo(num(el, 'x2'), num(el, 'y2')); }
  else {
    const at = (el.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(Number);
    for (let i = 0; i + 1 < at.length; i += 2) if (i) path.lineTo(at[i], at[i + 1]); else path.moveTo(at[i], at[i + 1]);
    if (el.tagName === 'polygon') path.closePath();
  }
  return path;
}

/** Icons are React components, so one is rendered out of sight and its shapes are read off. That way the app keeps one set of icons. */
function read(icon: ReactElement): Glyph {
  const box = document.createElement('div'), root = createRoot(box);
  flushSync(() => root.render(icon));
  const svg = box.querySelector('svg'), on = (el: Element, name: string) => el.getAttribute(name) ?? svg?.getAttribute(name) ?? null;
  const parts = [...(svg?.querySelectorAll('path, circle, ellipse, rect, line, polyline, polygon') ?? [])].map((el): Part => {
    const fill = on(el, 'fill'), stroke = on(el, 'stroke');
    return { path: shape(el), fill: fill === 'none' ? null : fill ?? 'currentColor', stroke: stroke === 'none' ? null : stroke, width: Number(on(el, 'stroke-width') ?? 2), alpha: Number(el.getAttribute('opacity') ?? 1) };
  });
  root.unmount();
  return parts;
}

const kept = new Map<string, Glyph>();
const once = (key: string, icon: ReactElement) => { let own = kept.get(key); if (!own) kept.set(key, (own = read(icon))); return own; };
export const iconGlyph = (name = '') => once(`icon ${name}`, <Icon name={name} />);
export const flameGlyph = (stage: number) => once(`flame ${stage}`, <FlameMark stage={stage} />);
