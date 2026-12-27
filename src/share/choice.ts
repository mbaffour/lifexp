import { LOOKS, type Look } from './ink';
import { SHAPES, type Shape } from './draw';

const KEY = 'lifexp.share.v1';
/** The shape and look picked last time, on this device. */
export function lastChoice(): { shape: Shape; look: Look } {
  let saved: { shape?: string; look?: string } = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* storage is blocked or damaged: start fresh */ }
  return { shape: SHAPES.find(([id]) => id === saved.shape)?.[0] ?? 'story', look: LOOKS.find(([id]) => id === saved.look)?.[0] ?? 'colour' };
}
export function keepChoice(shape: Shape, look: Look) { try { localStorage.setItem(KEY, JSON.stringify({ shape, look })); } catch { /* it is only remembered until the page closes */ } }
