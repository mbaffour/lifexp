import { ranks } from './gamification';

/** Rendered in Blender by tools/art/render.py. Vite gives each file a hashed name, and the service worker stores them. */
const files = import.meta.glob<string>('../assets/art/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
const art = (name: string) => files[`../assets/art/${name}.webp`];
const slug = (index: number) => ranks[index].toLowerCase().replace(/\s+/g, '-');

export const crestArt = (index: number) => art(`crest-${slug(index)}`);
export const crestSpin = (index: number) => art(`spin-${slug(index)}`);
export const medalArt = (tier: number) => art(`medal-${['bronze', 'silver', 'gold', 'platinum'][tier]}`);
