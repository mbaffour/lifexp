/** Colours for a picture, worked out from the one colour the thing itself has. */
export type Look = 'light' | 'dark' | 'colour' | 'soft' | 'sticker';
export const LOOKS: [Look, string][] = [['light', 'Light'], ['dark', 'Dark'], ['colour', 'Colour'], ['soft', 'Soft'], ['sticker', 'Sticker']];

type RGB = [number, number, number];
const read = (hex: string): RGB => {
  const full = /^#[\da-f]{3}$/i.test(hex) ? hex.replace(/[\da-f]/gi, '$&$&') : /^#[\da-f]{6}/i.test(hex) ? hex : '#6d5dfc';
  return [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16)) as RGB;
};
const write = (rgb: number[]) => `#${rgb.map((value) => Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, '0')).join('')}`;
/** `share` of `b` mixed into `a`. */
export const mix = (a: string, b: string, share: number) => { const from = read(a), to = read(b); return write(from.map((value, i) => value + (to[i] - value) * share)); };
const light = (hex: string) => { const [r, g, b] = read(hex).map((value) => { const part = value / 255; return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string) => { const [high, low] = [light(a), light(b)].sort((x, y) => y - x); return (high + 0.05) / (low + 0.05); };
/** The colour, moved towards black or white only as far as it takes to stand out from `on`. */
function clear(color: string, on: string, ratio: number, towards: string) {
  for (let step = 0; step <= 20; step += 1) { const next = mix(color, towards, step / 20); if (contrast(next, on) >= ratio) return next; }
  return towards;
}

export interface Ink { bg: string; text: string; soft: string; /** The thing's own colour, for marks. */ tone: string; /** The same, readable as words. */ toneText: string; /** Empty squares and tracks. */ faint: string; /** Days nobody can say anything about. */ none: string; line: string; /** What sits on top of a mark. */ onTone: string; clear: boolean; dark: boolean }
export function inkFor(look: Look, color: string): Ink {
  const own = write(read(color));
  if (look === 'sticker') return { bg: '#26262c', text: '#ffffff', soft: '#ffffff', tone: '#ffffff', toneText: '#ffffff', faint: 'rgba(255,255,255,0.34)', none: 'rgba(255,255,255,0.16)', line: 'rgba(255,255,255,0.5)', onTone: '#26262c', clear: true, dark: true };
  if (look === 'dark') {
    const bg = mix('#0c0c0f', own, 0.05), tone = clear(own, bg, 4.6, '#ffffff');
    return { bg, text: '#f7f7f9', soft: '#a3a3ae', tone, toneText: tone, faint: mix(bg, '#ffffff', 0.1), none: mix(bg, '#ffffff', 0.045), line: mix(bg, '#ffffff', 0.14), onTone: bg, clear: false, dark: true };
  }
  if (look === 'colour') {
    // A bright colour stays bright and carries dark words. Darkening yellow far enough for white ones makes mud.
    if (contrast(own, '#ffffff') < 2.9) { const deep = clear(mix(own, '#000000', 0.8), own, 7, '#000000'); return { bg: own, text: deep, soft: clear(mix(own, '#000000', 0.6), own, 4.7, '#000000'), tone: deep, toneText: deep, faint: mix(own, '#000000', 0.13), none: mix(own, '#000000', 0.055), line: mix(own, '#000000', 0.2), onTone: own, clear: false, dark: false }; }
    const bg = clear(own, '#ffffff', 4.7, '#000000');
    return { bg, text: '#ffffff', soft: mix(bg, '#ffffff', 0.84), tone: '#ffffff', toneText: '#ffffff', faint: mix(bg, '#ffffff', 0.2), none: mix(bg, '#ffffff', 0.09), line: mix(bg, '#ffffff', 0.26), onTone: bg, clear: false, dark: true };
  }
  if (look === 'soft') {
    const bg = mix('#ffffff', own, 0.2), deep = clear(mix(own, '#000000', 0.45), bg, 8.5, '#000000');
    return { bg, text: deep, soft: clear(mix(own, '#000000', 0.2), bg, 4.8, '#000000'), tone: clear(own, bg, 3.1, '#000000'), toneText: clear(own, bg, 4.6, '#000000'), faint: mix(bg, own, 0.2), none: mix(bg, own, 0.075), line: mix(bg, own, 0.32), onTone: '#ffffff', clear: false, dark: false };
  }
  const bg = '#fbfbfa', tone = clear(own, bg, 2.6, '#000000');
  return { bg, text: '#16161a', soft: '#63636e', tone, toneText: clear(own, bg, 4.6, '#000000'), faint: mix(bg, own, 0.15), none: '#f2f2f1', line: '#e4e4e6', onTone: contrast(tone, '#ffffff') > 2.2 ? '#ffffff' : '#16161a', clear: false, dark: false };
}
