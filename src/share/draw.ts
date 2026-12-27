/** Draws a picture on a canvas, on the device. Nothing is sent anywhere, and no part of the app's own page is copied. */
import { getDay, parseISO } from 'date-fns';
import { rankColors } from '../utils/gamification';
import { flameGlyph, iconGlyph, type Glyph } from './glyphs';
import { inkFor, mix, type Look } from './ink';
import { CAP, Pen, type Box } from './pen';
import type { Amount, Cell, Fact, Picture } from './picture';

export type Shape = 'story' | 'square' | 'wide';
export const SHAPES: [Shape, string][] = [['story', 'Story'], ['square', 'Square'], ['wide', 'Wide']];
export interface Choice { shape: Shape; look: Look; numbers: boolean; name: boolean; extra: boolean }
export const sizeOf = ({ shape, look }: Pick<Choice, 'shape' | 'look'>): [number, number] =>
  look === 'sticker' ? { story: [900, 1200], square: [900, 900], wide: [1200, 420] }[shape] as [number, number] : { story: [1080, 1920], square: [1080, 1080], wide: [1200, 630] }[shape] as [number, number];

/* ---------- What has to be loaded before drawing ---------- */

const files = import.meta.glob<string>('../assets/art/large/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
const CRESTS = ['newcomer', 'initiate', 'builder', 'tracker', 'strategist', 'optimizer', 'champion', 'master', 'legend', 'life-architect'], MEDALS = ['bronze', 'silver', 'gold', 'platinum'];
export interface Art { icon?: Glyph; image?: HTMLImageElement }
export async function artFor(picture: Picture): Promise<Art> {
  const name = picture.kind === 'level' ? `crest-${CRESTS[picture.rankIndex]}` : picture.kind === 'award' ? `medal-${MEDALS[picture.tier]}` : '';
  // Without its font a picture would be drawn in another one and keep it.
  await document.fonts?.ready;
  let image: HTMLImageElement | undefined;
  if (name) { image = new Image(); image.src = files[`../assets/art/large/${name}.webp`]; await image.decode(); }
  return { image, icon: picture.kind === 'streak' ? flameGlyph(picture.stage) : picture.icon ? iconGlyph(picture.icon) : undefined };
}

/* ---------- Parts ---------- */

type Style = { p: Pen; shape: Shape; o: Choice; art: Art; M: number };

function mark({ p, shape, M }: Style, y: number, x = M) {
  const { ink } = p, s = shape === 'story' ? 50 : 40;
  p.box(x, y - s / 2, s, s, s * 0.28, ink.text);
  p.lift(false); p.text('XP', x + s / 2, y + s * 0.155, { size: s * 0.44, weight: 800, color: ink.bg, align: 'center' }); if (ink.clear) p.lift(true);
  p.text('LifeXP', x + s * 1.3, y + s * 0.235, { size: s * 0.64, weight: 650 });
}
const footY = ({ p, shape }: Style) => p.H - (shape === 'story' ? 150 : shape === 'square' ? 84 : 66);

/** The icon, the name and the dates, in the top left corner. Gives back where it ends. */
function head(st: Style, y: number, name: string, when: string, max: number) {
  const { p, shape, M, art, o } = st, { ink } = p, s = shape === 'story' ? 100 : shape === 'square' ? 84 : 72, x = art.icon && o.name ? M + s + 24 : M, room = max - (x - M);
  if (art.icon && o.name) { p.box(M, y, s, s, s * 0.3, ink.clear ? 'rgba(255,255,255,0.2)' : o.look === 'colour' ? ink.faint : ink.tone); p.glyph(art.icon, M + s * 0.24, y + s * 0.24, s * 0.52, o.look === 'colour' ? ink.text : ink.onTone, { weight: 2.2 }); }
  if (o.name) p.text(name, x, y + s * 0.43, { size: s * 0.48, weight: 700, max: room, min: s * 0.36 });
  p.text(when, x, y + s * (o.name ? 0.88 : 0.6), { size: s * 0.35, weight: 500, color: ink.soft, max: room });
  return y + s;
}

/** The number everything else serves. The unit sits beside it if there is room. Gives back the baseline and the width. */
/** The tail of a comma hangs below the line, so what comes next moves down for it. */
const tail = (value: string, size: number) => (value.includes(',') ? size * 0.1 : 0);
function hero({ p }: Style, { value, unit }: Amount, x: number, top: number, size: number, max: number, align: 'left' | 'center' = 'left') {
  const tight = /^[/%]/.test(unit), weight = 800, own = p.fit(value, size, weight, unit && unit.length <= 10 ? max * (tight ? 0.8 : 0.74) : max);
  const us = Math.max(40, own * (tight ? 0.34 : 0.24)), gap = own * (tight ? 0.03 : 0.09), wide = p.wide(value, own, weight), beside = Boolean(unit) && wide + gap + p.wide(unit, us, 650) <= max;
  const total = beside ? wide + gap + p.wide(unit, us, 650) : wide, from = align === 'center' ? x - total / 2 : x - own * 0.045, base = top + own * CAP;
  p.text(value, from, base, { size: own, weight });
  if (beside) p.text(unit, from + wide + gap, base, { size: us, weight: 650, color: p.ink.toneText });
  return { base: base + tail(value, own), size: own, rest: beside ? '' : unit };
}

function facts({ p, shape }: Style, list: Fact[], x: number, y: number, w: number, size = shape === 'story' ? 58 : shape === 'square' ? 48 : 38) {
  const step = w / Math.max(1, list.length);
  // Every value the same size, so the row reads as one line.
  const own = Math.min(...list.map(([, value]) => p.fit(value, size, 720, step - 50, size * 0.5)));
  list.forEach(([label, value], i) => {
    p.text(value, x + i * step, y + size * CAP, { size: own, weight: 720, max: step - 28 });
    p.text(label, x + i * step, y + size * CAP + size * 0.82, { size: size * 0.56, weight: 500, color: p.ink.soft, max: step - 24, min: size * 0.4 });
  });
}

/** Time from left to right, with room for gaps where nothing was logged. */
function chart({ p }: Style, points: { date: string; value: number; smooth?: number }[], line: boolean, box: Box) {
  const { ctx, ink } = p, time = (date: string) => parseISO(date).getTime(), first = time(points[0].date), last = time(points[points.length - 1].date), over = last - first || 1;
  if (!line) {
    const top = Math.max(...points.map((point) => point.value)) || 1, most = points.findIndex((point) => point.value === top), step = box.w / Math.max(4, Math.round(over / Math.min(...points.slice(1).map((point, i) => time(point.date) - time(points[i].date)), over)) + 1), bar = Math.min(150, step * 0.7), span = Math.min(box.w, Math.max(1, Math.round(over / 86400000) + 1) * 210);
    points.forEach((point, i) => {
      const x = box.x + (points.length < 2 ? 0 : ((time(point.date) - first) / over) * (span - bar)), h = point.value ? Math.max(Math.min(bar * 0.5, 14), (point.value / top) * box.h) : Math.max(4, bar * 0.16);
      p.box(x, box.y + box.h - h, bar, h, Math.min(bar * 0.3, 26), !point.value ? ink.faint : i === most || ink.clear ? ink.tone : mix(ink.bg, ink.tone, 0.5));
    });
    return;
  }
  const at = points.map((point) => point.smooth ?? point.value), every = points.map((point) => point.value), low = Math.min(...every), high = Math.max(...every), span = high - low;
  const X = (i: number) => box.x + ((time(points[i].date) - first) / over) * box.w, Y = (value: number) => (span ? box.y + box.h * (1 - (value - low) / span) : box.y + box.h / 2);
  if (points.length < 2) { p.box(box.x, box.y + box.h / 2 - 3, box.w, 6, 3, ink.faint); p.dot(box.x + box.w / 2, box.y + box.h / 2, 24, ink.tone); return; }
  // Curves that never go past a reading, so the line does not invent highs or lows.
  const slope = at.map((_, i) => { if (!i || i === at.length - 1) return 0; const a = (at[i] - at[i - 1]) / (X(i) - X(i - 1)), b = (at[i + 1] - at[i]) / (X(i + 1) - X(i)); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); });
  const trace = () => { ctx.beginPath(); ctx.moveTo(X(0), Y(at[0])); for (let i = 1; i < at.length; i += 1) { const d = (X(i) - X(i - 1)) / 3; ctx.bezierCurveTo(X(i - 1) + d, Y(at[i - 1] + slope[i - 1] * d), X(i) - d, Y(at[i] - slope[i] * d), X(i), Y(at[i])); } };
  if (points.some((point) => point.smooth !== undefined)) points.forEach((point, i) => p.dot(X(i), Y(point.value), 7, ink.clear ? ink.line : mix(ink.bg, ink.tone, 0.38)));
  trace(); ctx.strokeStyle = ink.tone; ctx.lineWidth = Math.max(8, Math.min(13, box.w / 90)); ctx.stroke();
  const end = at.length - 1;
  p.dot(X(end), Y(at[end]), 25, ink.clear ? 'rgba(255,255,255,0.4)' : ink.bg); p.dot(X(end), Y(at[end]), 17, ink.tone);
}

const shade = ({ ink }: Pen, share: number | null) => (share === null ? ink.none : share <= 0 ? ink.faint : ink.clear ? `rgba(255,255,255,${0.4 + share * 0.6})` : share >= 1 ? ink.tone : mix(ink.bg, ink.tone, 0.22 + share * 0.6));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Weeks as columns or as rows, whichever gives the larger squares. `cells` starts on the first day of a week. */
function weeks({ p }: Style, cells: Cell[], box: Box, { names = true, centre = false } = {}) {
  const n = Math.ceil(cells.length / 7), across = Math.min(box.w / n, (box.h - (names ? 44 : 0)) / 7), down = Math.min(box.w / 7, box.h / n), rows = down > across * 1.15;
  const step = Math.min(rows ? down : across, 150), gap = Math.max(3, step * 0.13), side = step - gap, wide = (rows ? 7 : n) * step - gap, tall = (rows ? n : 7) * step - gap;
  const x0 = centre ? box.x + (box.w - wide) / 2 : box.x, y0 = box.y + (names && !rows ? 44 : 0);
  let named = '', until = -Infinity;
  cells.forEach((cell, i) => {
    const week = Math.floor(i / 7), day = i % 7, x = x0 + (rows ? day : week) * step, y = y0 + (rows ? week : day) * step;
    p.box(x, y, side, side, side * 0.28, shade(p, cell.share));
    const month = cell.date.slice(0, 7);
    if (names && !rows && !day && month !== named) { named = month; if (x > until && x + 60 < x0 + wide + 20) { p.text(MONTHS[Number(month.slice(5)) - 1], x, y0 - 18, { size: 26, weight: 550, color: p.ink.soft }); until = x + 66; } }
  });
  return { h: tall + (y0 - box.y), w: wide };
}

/** Twelve small calendars. */
function months({ p }: Style, cells: Cell[], box: Box, cols: number, monday = false) {
  const { ink } = p, by = new Map<string, Cell[]>();
  cells.forEach((cell) => by.set(cell.date.slice(0, 7), [...(by.get(cell.date.slice(0, 7)) ?? []), cell]));
  const rows = Math.ceil(by.size / cols), gapX = box.w * (cols > 4 ? 0.028 : 0.05), colW = (box.w - gapX * (cols - 1)) / cols, label = Math.max(24, colW * 0.115), gapY = label * 1.1, rowMost = box.h / rows;
  const step = Math.min(colW / 6.86, (rowMost - label * 1.6 - gapY) / 6), rowH = Math.min(rowMost, label * 1.6 + step * 6 + gapY * 1.5), side = step * 0.86, used = step * 7 - (step - side), spare = cols > 1 ? (box.w - used * cols) / (cols - 1) : 0;
  [...by].forEach(([month, own], i) => {
    const x = box.x + (i % cols) * (used + spare), y = box.y + Math.floor(i / cols) * rowH, before = (getDay(parseISO(own[0].date)) + (monday ? 6 : 0)) % 7, any = own.some((cell) => cell.share !== null);
    p.text(MONTHS[Number(month.slice(5)) - 1], x, y + label * CAP, { size: label, weight: 650, color: any ? ink.text : ink.clear ? ink.soft : mix(ink.bg, ink.soft, 0.6) });
    own.forEach((cell, d) => { const at = before + d; p.box(x + (at % 7) * step, y + label * 1.5 + Math.floor(at / 7) * step, side, side, side * 0.28, shade(p, cell.share)); });
  });
}

/** One dot for each day. The days still to go before the next milestone are faint. */
function dots({ p }: Style, filled: number, of: number, box: Box, centre: boolean) {
  const count = Math.max(filled, of); let step = 0;
  for (let n = 1; n <= count; n += 1) step = Math.max(step, Math.min(box.w / n, box.h / Math.ceil(count / n)));
  step = Math.min(step, 116); const cols = Math.min(count, Math.floor(box.w / step + 0.001));
  const r = step * (step < 14 ? 0.4 : 0.37), rows = Math.ceil(count / cols), x0 = centre ? box.x + (box.w - cols * step) / 2 : box.x - step / 2 + r, y0 = centre ? box.y + (box.h - rows * step) / 2 : box.y;
  for (let i = 0; i < count; i += 1) p.dot(x0 + (i % cols) * step + step / 2, y0 + Math.floor(i / cols) * step + step / 2, r, i < filled ? p.ink.tone : p.ink.faint);
}

/** What a full bar means: 10 when the values are out of 10, else the larger of the two. */
const outOf = ({ high, low }: { high: { value: number; label: string }; low: { value: number } }) => Number(high.label.match(/\/(\d+)$/)?.[1]) || Math.max(high.value, low.value) || 1;

/** Every day of a year in one block, without months. For small places. */
function field({ p }: Style, cells: Cell[], box: Box) {
  let cols = 1, step = 0;
  for (let n = 1; n <= cells.length; n += 1) { const own = Math.min(box.w / n, box.h / Math.ceil(cells.length / n)); if (own > step) { step = own; cols = n; } }
  const side = step * 0.84, x0 = box.x + (box.w - cols * step) / 2, y0 = box.y + (box.h - Math.ceil(cells.length / cols) * step) / 2;
  cells.forEach((cell, i) => p.box(x0 + (i % cols) * step, y0 + Math.floor(i / cols) * step, side, side, side * 0.28, shade(p, cell.share)));
}

function hexagon(p: Pen, x: number, y: number, r: number, color: string) {
  const { ctx } = p; ctx.beginPath();
  for (let i = 0; i < 6; i += 1) ctx.lineTo(x + r * Math.sin((i * Math.PI) / 3), y - r * Math.cos((i * Math.PI) / 3));
  ctx.closePath(); ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = r * 0.24; ctx.strokeStyle = color; ctx.stroke();
}

type Of<K extends Picture['kind']> = Extract<Picture, { kind: K }>;

/* ---------- One layout for each kind ---------- */

function metric(st: Style, d: Of<'metric'>) {
  const key = (x: number, y: number, size: number) => { if (d.points.some((point) => point.smooth !== undefined)) st.p.text('Dots are days. The line is the 7-day average.', x, y, { size, color: st.p.ink.soft, max: 700 }); };
  const { p, shape, o, M } = st, { W } = p, foot = footY(st), full = W - M * 2;
  mark(st, foot);
  if (shape === 'wide') {
    const left = 470, x = 580;
    head(st, 58, d.name, d.when, o.numbers ? left : full);
    if (!o.numbers) { chart(st, d.points, d.line, { x: d.line ? 0 : M, y: 200, w: d.line ? W - M : full, h: 270 }); return; }
    const big = hero(st, d.hero, M, 200, 210, left);
    p.text([big.rest, d.heroNote].filter(Boolean).join(' '), M, big.base + 62, { size: 34, weight: 550, color: p.ink.soft, max: left });
    chart(st, d.points, d.line, { x, y: d.line ? 90 : 70, w: W - M - x, h: d.line ? 280 : 320 });
    key(x, 424, 22); facts(st, d.facts, x, 474, W - M - x + 24);
    return;
  }
  const story = shape === 'story', y = head(st, story ? 190 : 76, d.name, d.when, full);
  if (!o.numbers) { chart(st, d.points, d.line, { x: d.line ? 0 : M, y: y + (story ? 300 : 130), w: d.line ? W - M : full, h: foot - y - (story ? 660 : 290) }); return; }
  const big = hero(st, d.hero, M, y + (story ? 130 : 66), story ? 380 : 250, full), note = big.base + (story ? 92 : 66);
  p.text([big.rest, d.heroNote].filter(Boolean).join(' '), M, note, { size: story ? 50 : 38, weight: 550, color: p.ink.soft, max: full });
  const row = foot - (story ? 270 : 190), top = note + (story ? 130 : 62);
  chart(st, d.points, d.line, { x: d.line ? 0 : M, y: top, w: d.line ? W - M : full, h: row - top - (story ? 150 : 84) });
  key(M, row - (story ? 66 : 34), story ? 30 : 22); facts(st, d.facts, M, row, full + 24);
}

function habit(st: Style, d: Of<'habit'>) {
  const { p, shape, o, M } = st, { W } = p, foot = footY(st), full = W - M * 2;
  mark(st, foot);
  const grid = (box: Box, cols: number) => (d.year ? months(st, d.cells, box, cols, d.monday) : void weeks(st, d.cells, box, { names: true }));
  if (shape === 'wide') {
    if (!o.numbers) { head(st, 58, d.name, d.when, full); grid({ x: M, y: 170, w: full, h: foot - 170 - 50 }, 6); return; }
    const left = d.year ? 400 : 440, x = M + left + 60;
    head(st, 58, d.name, d.when, left);
    const big = hero(st, d.hero, M, 196, 200, left);
    p.text([big.rest, d.heroNote].filter(Boolean).join(' ') || ' ', M, big.base + 56, { size: 34, weight: 550, color: p.ink.soft, max: left });
    if (d.year) grid({ x, y: 66, w: W - M - x, h: 520 }, 4);
    else {
      const n = d.cells.length / 7, h = Math.min(380, ((W - M - x) / n) * 7 + 44);
      grid({ x, y: 60, w: W - M - x, h }, 4); facts(st, d.facts, x, 490, W - M - x + 24);
    }
    return;
  }
  const story = shape === 'story', y = head(st, story ? 190 : 76, d.name, d.when, full);
  if (!o.numbers) { const top = y + (story ? 150 : 56); grid({ x: M, y: top, w: full, h: foot - top - (story ? 150 : 76) }, story ? 3 : 4); return; }
  if (!story && !d.year && d.cells.length <= 13 * 7) {
    // Few weeks look best tall, with the number beside them.
    const n = d.cells.length / 7, top = y + 70, step = Math.min((foot + 20 - top) / n, 500 / 7), x = W - M - step * 7 + step * 0.13, left = x - M - 50, big = hero(st, d.hero, M, top, 230, left);
    const under = p.wrap(big.rest || d.heroNote, 44, 650, left, 2, 30);
    under.lines.forEach((line, i) => p.text(line, M, big.base + 66 + i * under.size * 1.2, { size: under.size, weight: 650, color: p.ink.toneText, max: left }));
    weeks(st, d.cells, { x, y: top, w: step * 7, h: step * n }, { names: false });
    const from = foot - 90 - d.facts.length * 92;
    d.facts.forEach(([label, value], i) => { p.text(value, M, from + i * 92 + 30, { size: 42, weight: 720, max: left }); p.text(label, M, from + i * 92 + 62, { size: 26, color: p.ink.soft, max: left }); });
    return;
  }
  if (!story) {
    const big = hero(st, d.hero, M, y + 58, d.year ? 200 : 210, full), note = d.year ? big.base : big.base + 60;
    if (d.year) p.text(d.heroNote, W - M, big.base, { size: 38, weight: 550, color: p.ink.soft, align: 'right', max: full * 0.4 });
    else p.text([big.rest, d.heroNote].filter(Boolean).join(' '), M, note, { size: 38, weight: 550, color: p.ink.soft, max: full });
    const row = foot - 172, top = note + 52;
    grid({ x: M, y: top, w: full, h: row - 52 - top }, d.year ? 6 : 4);
    facts(st, d.facts, M, row, full + 24);
    return;
  }
  const big = hero(st, d.hero, M, y + 110, d.year ? 260 : 360, full), note = big.base + (big.rest || d.heroNote ? 84 : 0);
  if (note > big.base) p.text([big.rest, d.heroNote].filter(Boolean).join(' '), M, note, { size: 50, weight: 550, color: p.ink.soft, max: full });
  const row = d.year ? foot : foot - 240, top = note + 100;
  grid({ x: M, y: top, w: full, h: row - top - 80 }, d.year ? 3 : 4);
  if (!d.year) facts(st, d.facts, M, row, full + 24);
}

function quit(st: Style, d: Of<'quit'>) {
  const { p, shape, o, M, art } = st, { W, ink } = p, foot = footY(st), full = W - M * 2, words = o.name ? `without ${d.name}` : 'without it';
  const list = [...(o.extra && d.saved ? [d.saved] : []), ...d.facts], unit = d.days === 1 ? 'day' : 'days', key = d.each === 'day' ? '' : `Each dot is a ${d.each}`;
  if (shape === 'wide') {
    mark(st, foot);
    const left = 520, x = M + left + 60;
    if (art.icon && o.name) { p.box(M, 58, 72, 72, 21.6, o.look === 'colour' ? ink.faint : ink.tone); p.glyph(art.icon, M + 17, 75, 38, o.look === 'colour' ? ink.text : ink.onTone, { weight: 2.2 }); }
    const big = hero(st, { value: d.days.toLocaleString(), unit }, M, o.name ? 156 : 110, 220, left);
    const said = p.wrap(words, 46, 650, left, 2, 32);
    said.lines.forEach((line, i) => p.text(line, M, big.base + 74 + i * said.size * 1.2, { size: said.size, weight: 650, max: left }));
    dots(st, d.dots, d.of, { x, y: 66, w: W - M - x, h: 350 }, false);
    facts(st, list, x, 480, W - M - x + 24);
    return;
  }
  const story = shape === 'story', centre = W / 2;
  mark(st, foot, (W - (story ? 164 : 131)) / 2);
  let y = story ? 200 : 70;
  if (art.icon && o.name) { const s = story ? 112 : 76; p.box(centre - s / 2, y, s, s, s * 0.3, o.look === 'colour' ? ink.faint : ink.tone); p.glyph(art.icon, centre - s * 0.27, y + s * 0.23, s * 0.54, o.look === 'colour' ? ink.text : ink.onTone, { weight: 2.1 }); y += s + (story ? 76 : 34); } else y += story ? 90 : 44;
  const size = story ? 460 : 280, own = p.fit(d.days.toLocaleString(), size, 800, full); y += own * CAP;
  p.text(d.days.toLocaleString(), centre, y, { size: own, weight: 800, align: 'center' }); y += tail(d.days.toLocaleString(), own);
  const said = p.wrap(`${unit} ${words}`, story ? 72 : 48, 650, full, 2, story ? 46 : 34); y += story ? 116 : 74;
  said.lines.forEach((line, i) => p.text(line, centre, y + i * said.size * 1.2, { size: said.size, weight: 650, color: ink.text, align: 'center', max: full }));
  y += (said.lines.length - 1) * said.size * 1.2;
  const row = foot - (story ? 270 : 178), top = y + (story ? 100 : 46);
  dots(st, d.dots, d.of, { x: M, y: top, w: full, h: row - top - (story ? 100 : 44) - (key ? 40 : 0) }, true);
  if (key) p.text(key, centre, row - (story ? 60 : 32), { size: story ? 32 : 26, weight: 500, color: ink.soft, align: 'center' });
  spread(st, list, row);
}

/** Facts in the middle of a centred picture. */
function spread({ p, shape, M }: Style, list: Fact[], y: number) {
  const size = shape === 'story' ? 58 : 46, step = Math.min(330, (p.W - M * 2) / Math.max(1, list.length));
  list.forEach(([label, value], i) => {
    const x = p.W / 2 + (i - (list.length - 1) / 2) * step;
    p.text(value, x, y + size * CAP, { size, weight: 720, align: 'center', max: step - 28 });
    p.text(label, x, y + size * 1.55, { size: size * 0.56, weight: 500, color: p.ink.soft, align: 'center', max: step - 24 });
  });
}

function weekRow({ p }: Style, d: Of<'streak'>, x: number, y: number, r: number, gap: number) {
  d.week.forEach((day, i) => {
    const at = x + i * (r * 2 + gap) + r, on = day.active || day.frozen;
    p.dot(at, y, r, on ? p.ink.tone : p.ink.faint);
    if (on) { const { ctx } = p; ctx.strokeStyle = p.ink.onTone; ctx.lineWidth = r * 0.2; ctx.beginPath(); if (day.active) { ctx.moveTo(at - r * 0.36, y + r * 0.04); ctx.lineTo(at - r * 0.08, y + r * 0.32); ctx.lineTo(at + r * 0.4, y - r * 0.28); } else { ctx.moveTo(at - r * 0.34, y); ctx.lineTo(at + r * 0.34, y); } ctx.stroke(); }
  });
}

function flame({ p, art, o }: Style, d: Of<'streak'>, cx: number, y: number, size: number) {
  const { ink } = p, body = ink.clear ? d.tone : o.look === 'colour' ? '#ffffff' : d.stage === 3 ? (ink.dark ? '#f7f7f9' : '#232329') : ink.tone;
  if (!art.icon) return;
  const flat = art.icon.map((part) => ({ ...part, alpha: 1 })), core = flat.filter((part) => part.fill?.startsWith('var')), x = cx - size / 2, { ctx } = p, side = o.look === 'colour' ? mix(ink.bg, body, 0.55) : ink.clear ? body : mix(ink.bg, body, 0.45);
  p.glyph(flat.slice(0, 1), x, y, size, body); p.glyph(flat.slice(1).filter((part) => !core.includes(part)), x, y, size, side);
  // Large, the core has to sit inside the flame, so it is lifted a little and kept within it.
  p.lift(false); ctx.save(); ctx.translate(x, y); ctx.scale(size / 24, size / 24); ctx.translate(12, 19); ctx.scale(0.82, 0.92); ctx.translate(-12, -20.9);
  ctx.fillStyle = d.stage === 3 ? '#f0b429' : o.look === 'colour' ? ink.bg : mix(body, d.stage === 2 ? '#ffffff' : '#ffd166', 0.72); core.forEach((part) => ctx.fill(part.path)); ctx.restore(); if (ink.clear) p.lift(true);
}

function streak(st: Style, d: Of<'streak'>) {
  const { p, shape, o, M } = st, { W, ink } = p, foot = footY(st), n = d.days.toLocaleString(), words = `${d.days === 1 ? 'day' : 'days'} in a row`;
  if (shape === 'wide') {
    mark(st, foot);
    flame(st, d, W - 290, 20, 560);
    const own = p.fit(n, 330, 800, 620), base = 70 + own * CAP;
    p.text(n, M - own * 0.045, base, { size: own, weight: 800 });
    const under = base + tail(n, own); p.text(words, M, under + 86, { size: 58, weight: 700, color: ink.toneText });
    if (o.extra && d.best > d.days) p.text(`Best streak ${d.best.toLocaleString()} days`, M, under + 140, { size: 32, weight: 550, color: ink.soft });
    weekRow(st, d, W - 540 + 30, foot, 19, 12);
    return;
  }
  const story = shape === 'story', cx = W / 2;
  mark(st, foot, (W - (story ? 164 : 131)) / 2);
  const size = story ? 860 : 500, top = story ? 130 : 6;
  flame(st, d, cx, top, size);
  const own = p.fit(n, story ? 400 : 260, 800, W - M * 2), base = top + size * 0.92 + (story ? 60 : 22) + own * CAP;
  p.text(n, cx, base, { size: own, weight: 800, align: 'center' });
  const under = base + tail(n, own); p.text(words, cx, under + (story ? 110 : 72), { size: story ? 72 : 50, weight: 700, color: ink.toneText, align: 'center' });
  const best = o.extra && d.best > d.days, r = story ? 40 : 25, gap = story ? 24 : 16, y = foot - (story ? 200 : 114);
  if (best && story) p.text(`Best streak ${d.best.toLocaleString()} days`, cx, under + 176, { size: 40, weight: 550, color: ink.soft, align: 'center' });
  weekRow(st, d, cx - (7 * r * 2 + 6 * gap) / 2, y, r, gap);
}

function crest(st: Style, level: number, cx: number, cy: number, size: number) {
  const { p, art } = st;
  if (!art.image) return;
  p.ctx.drawImage(art.image, cx - size / 2, cy - size / 2, size, size);
  const { ctx } = p; ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = size * 0.035 * p.scale; ctx.shadowOffsetY = size * 0.012 * p.scale;
  p.text(String(level), cx, cy + size * (level > 99 ? 0.095 : 0.122), { size: size * (level > 99 ? 0.26 : 0.335), weight: 780, color: '#ffffff', align: 'center' });
  ctx.restore(); if (p.ink.clear) p.lift(true);
}
function ranksRow({ p }: Style, index: number, cx: number, y: number, r: number, gap: number) {
  const x0 = cx - (10 * r * 2 + 9 * gap) / 2 + r;
  rankColors.forEach((color, i) => hexagon(p, x0 + i * (r * 2 + gap), y, r * 0.88, i <= index ? (p.ink.dark && i === 8 ? '#6b6b7a' : color) : p.ink.faint));
}

function level(st: Style, d: Of<'level'>) {
  const { p, shape, o, M } = st, { W, ink } = p, foot = footY(st);
  if (shape === 'wide') {
    mark(st, foot); crest(st, d.level, W - 300, p.H / 2, 560);
    const own = p.fit(d.rank, 120, 800, 590, 60);
    p.text(`Level ${d.level}`, M, 200, { size: 48, weight: 650, color: ink.toneText });
    p.text(d.rank, M - own * 0.04, 200 + 40 + own * CAP, { size: own, weight: 800, max: 600 });
    if (o.extra) p.text(`${d.xp} XP`, M, 200 + 40 + own * CAP + 70, { size: 38, weight: 550, color: ink.soft });
    ranksRow(st, d.rankIndex, M + 250, foot - 92, 19, 12);
    return;
  }
  const story = shape === 'story', cx = W / 2, size = story ? 860 : 560, cy = story ? 640 : 330;
  mark(st, foot, (W - (story ? 164 : 131)) / 2);
  crest(st, d.level, cx, cy, size);
  const own = p.fit(d.rank, story ? 170 : 110, 800, W - M * 2, 60), base = cy + size / 2 + (story ? 60 : 26) + own * CAP;
  p.text(d.rank, cx, base, { size: own, weight: 800, align: 'center' });
  p.text(`Level ${d.level}${o.extra ? `  ·  ${d.xp} XP` : ''}`, cx, base + (story ? 100 : 66), { size: story ? 56 : 40, weight: 600, color: ink.soft, align: 'center' });
  ranksRow(st, d.rankIndex, cx, foot - (story ? 220 : 120), story ? 32 : 24, story ? 20 : 16);
}

const MEDAL_INK = ['#4a2209', '#323a47', '#573a02', '#12504b'];
function medal({ p, art }: Style, tier: number, cx: number, cy: number, size: number) {
  if (art.image) p.ctx.drawImage(art.image, cx - size / 2, cy - size / 2, size, size);
  p.lift(false);
  if (art.icon) p.glyph(art.icon, cx - size * 0.17, cy - size * 0.17, size * 0.34, MEDAL_INK[tier], { weight: 1.9 });
  if (p.ink.clear) p.lift(true);
}
function award(st: Style, d: Of<'award'>) {
  const { p, shape, o, M } = st, { W, ink } = p, foot = footY(st);
  if (shape === 'wide') {
    mark(st, foot); medal(st, d.tier, W - 290, p.H / 2, 500);
    const room = 580, name = p.wrap(d.name, 92, 800, room, 3, 48), words = p.wrap(d.words, 36, 500, room, 2, 30), tall = name.lines.length * name.size * 1.04 + words.lines.length * words.size * 1.35 + 62;
    let y = Math.max(74, (foot - 40 - tall) / 2 + 10) + 30;
    p.text(o.extra && d.date ? `${d.eyebrow} ${d.date}` : d.eyebrow, M, y, { size: 32, weight: 650, color: ink.toneText, max: room });
    y += 24; name.lines.forEach((line) => { y += name.size * 1.04; p.text(line, M - name.size * 0.03, y - name.size * 0.12, { size: name.size, weight: 800, max: room }); });
    y += 10; words.lines.forEach((line) => { y += words.size * 1.35; p.text(line, M, y, { size: words.size, color: ink.soft, max: room }); });
    return;
  }
  const story = shape === 'story', cx = W / 2, size = story ? 760 : 470;
  mark(st, foot, (W - (story ? 164 : 131)) / 2);
  medal(st, d.tier, cx, story ? 620 : 300, size);
  let y = (story ? 620 : 300) + size / 2 + (story ? 110 : 62);
  p.text(d.eyebrow, cx, y, { size: story ? 46 : 34, weight: 650, color: ink.toneText, align: 'center' });
  const name = p.wrap(d.name, story ? 132 : 88, 800, W - M * 2, story ? 3 : 2, story ? 64 : 44); y += story ? 26 : 16;
  name.lines.forEach((line) => { y += name.size * 1.05; p.text(line, cx, y, { size: name.size, weight: 800, align: 'center', max: W - M * 2 }); });
  const words = p.wrap(d.words, story ? 48 : 36, 500, W - M * 2 - 60, 2, 30); y += story ? 40 : 18;
  words.lines.forEach((line) => { y += words.size * 1.3; p.text(line, cx, y, { size: words.size, color: ink.soft, align: 'center', max: W - M * 2 }); });
  if (o.extra && d.date) p.text(d.date, cx, foot - (story ? 110 : 60), { size: story ? 38 : 28, color: ink.soft, align: 'center' });
}

/** A year that has only just begun: the days so far, as large as they go. */
function firstDays(st: Style, d: Of<'year'>) {
  const { p, shape, o, M } = st, { W, ink } = p, foot = footY(st), full = W - M * 2, story = shape === 'story', wide = shape === 'wide', n = d.cells.length / 7;
  const every = d.cells.every((cell) => cell.share !== 0), said = every ? 'I showed up every day' : `${d.hero.value} ${d.hero.unit} ${d.heroNote}`;
  if (wide) {
    const head = p.wrap(d.heading, 92, 800, 460, 3, 50); let y = 70;
    head.lines.forEach((line) => { p.text(line, M - 3, y + head.size * CAP, { size: head.size, weight: 800, max: 470 }); y += head.size * 1.06; });
    if (o.numbers) { p.text(said, M, y + 40, { size: 36, weight: 600, color: ink.toneText, max: 460 }); p.text(`${d.facts[d.facts.length - 1][1]} things logged`, M, y + 90, { size: 30, weight: 500, color: ink.soft, max: 460 }); }
    const step = Math.min((W - M - 580) / n, (p.H - 160) / 7);
    weeks(st, d.cells, { x: W - M - step * n + step * 0.13, y: (p.H - step * 7 - 44) / 2, w: step * n, h: step * 7 + 44 }); return;
  }
  const head = p.wrap(d.heading, story ? 150 : 96, 800, full, 1, story ? 90 : 60); let y = story ? 190 : 76;
  head.lines.forEach((line) => { p.text(line, M - head.size * 0.04, y + head.size * CAP, { size: head.size, weight: 800, max: full }); y += head.size * 1.06; });
  if (o.numbers) { p.text(said, M, y + (story ? 44 : 34), { size: story ? 52 : 38, weight: 600, color: ink.toneText, max: full }); y += story ? 60 : 44; }
  const row = o.numbers ? foot - (story ? 220 : 160) : foot - (story ? 90 : 50), top = y + (story ? 70 : 34);
  weeks(st, d.cells, { x: M, y: top, w: full, h: row - top - (story ? 70 : 40) });
  if (o.numbers) facts(st, d.facts, M, row, full + 24, story ? 54 : 44);
}

function year(st: Style, d: Of<'year'>) {
  const { p, shape, o, M } = st, { W, ink } = p, foot = footY(st), full = W - M * 2;
  mark(st, foot);
  if (d.weeks) return firstDays(st, d);
  if (shape === 'wide') {
    p.text(d.heading, M, 104, { size: 60, weight: 780, max: o.numbers ? 640 : full });
    if (o.numbers) { const n = `${d.hero.value} ${d.hero.unit} ${d.heroNote}`; p.text(n, W - M, 102, { size: 36, weight: 600, color: ink.toneText, align: 'right', max: 480 }); }
    months(st, d.cells, { x: M, y: 160, w: full, h: foot - 160 - 24 }, 6, d.monday);
    return;
  }
  const story = shape === 'story', top = story ? 200 : 76, size = story ? 112 : 82;
  p.text(d.heading, M - size * 0.04, top + size * CAP, { size, weight: 800, max: full });
  let y = top + size * CAP + (story ? 80 : 54);
  if (o.numbers) p.text(`${d.hero.value} ${d.hero.unit} ${d.heroNote}`, M, y, { size: story ? 50 : 38, weight: 600, color: ink.toneText, max: full });
  else y -= story ? 60 : 40;
  y += story ? 90 : 54;
  const row = o.numbers && story ? foot - 220 : foot - (story ? 60 : 34);
  months(st, d.cells, { x: M, y, w: full, h: row - y }, story ? 3 : 4, d.monday);
  if (o.numbers && story) facts(st, d.facts, M, row, full + 24, 52);
  else if (o.numbers) p.text(d.facts[0].join(' '), W - M, foot + 9, { size: 28, weight: 550, color: ink.soft, align: 'right' });
}

function insight(st: Style, d: Of<'insight'>) {
  const { p, shape, o, M } = st, { W, ink } = p, foot = footY(st), full = W - M * 2, story = shape === 'story', wide = shape === 'wide';
  mark(st, foot);
  p.text('Seen together. One may not cause the other.', W - M, foot + (story ? 11 : 9), { size: story ? 30 : 25, color: ink.soft, align: 'right' });
  const room = wide ? 560 : full, said = `${d.before} ${d.cause}${d.after ? ` ${d.after}` : ','} my ${d.effect} is ${d.more ? 'higher' : 'lower'}.`;
  const words = p.wrap(said, story ? 150 : wide ? 72 : 96, 800, room, story ? 7 : wide ? 5 : 4, story ? 64 : 38), tall = words.lines.length * words.size * 1.12;
  const rows: [string, number, string][] = [[d.when, d.high.value, d.high.label], [d.other, d.low.value, d.low.label]], most = outOf(d);
  const x = wide ? M + room + 70 : M, w = wide ? W - M - x : full, bar = story ? 136 : wide ? 96 : 92, step = story ? 270 : wide ? 210 : 186, lead = story ? 56 : 44;
  const bars = step + lead + bar, gap = story ? 150 : 70, free = foot - (story ? 110 : 56) - (story ? 190 : 76);
  let y = wide ? Math.max(62, (foot - 40 - tall) / 2 + 10) : (story ? 190 : 76) + Math.max(0, (free - tall - gap - bars) / 2), at = wide ? 100 : Math.min(y + tall + gap, foot - (story ? 110 : 56) - bars);
  words.lines.forEach((line, i) => {
    p.text(line, M - words.size * 0.04, y + words.size * CAP, { size: words.size, weight: 800, max: room });
    // The finding itself is in colour.
    if (i === words.lines.length - 1) { const last = line.split(' ').pop()!; p.text(last, M - words.size * 0.04 + p.wide(line.slice(0, line.length - last.length), words.size, 800), y + words.size * CAP, { size: words.size, weight: 800, color: ink.toneText, max: room }); }
    y += words.size * 1.12;
  });
  rows.forEach(([label, value, amount], i) => {
    p.text(label, x, at + 26, { size: story ? 42 : 32, weight: 600, color: ink.soft, max: w });
    const wideBar = Math.max(bar, (Math.max(0, value) / most) * w), y0 = at + lead;
    p.box(x, y0, w, bar, bar * 0.28, ink.none); p.box(x, y0, wideBar, bar, bar * 0.28, i ? (ink.clear ? ink.faint : mix(ink.bg, ink.tone, 0.3)) : ink.tone);
    if (o.numbers) { const size = bar * 0.5, inside = p.wide(amount, size, 750) + 56 < wideBar; p.text(amount, inside ? x + bar * 0.3 : x + wideBar + 24, y0 + bar / 2 + size * 0.36, { size, weight: 750, color: !inside || i ? ink.text : ink.onTone }); }
    at += step;
  });
}

function review(st: Style, d: Of<'review'>) {
  const { p, shape, o, M } = st, { W, ink } = p, foot = footY(st), full = W - M * 2, story = shape === 'story', wide = shape === 'wide', left = wide ? 440 : full;
  mark(st, foot);
  const size = story ? 112 : wide ? 72 : 82, top = story ? 200 : wide ? 62 : 76;
  p.text(d.heading, M - size * 0.04, top + size * CAP, { size, weight: 800, max: left });
  let y = top + size * CAP + (story ? 74 : 50);
  p.text(d.when, M, y, { size: story ? 46 : 34, weight: 550, color: ink.soft, max: left });
  const bars = (box: Box) => {
    const most = Math.max(1, ...d.series.map((day) => day.value)), step = box.w / d.series.length, bar = Math.min(104, step * 0.76), peak = d.series.findIndex((day) => day.value === most), short = d.series.length <= 12, size = story ? 32 : 26, room = short ? box.h - size * 1.6 : box.h, few = d.series.length < 4;
    d.series.forEach((day, i) => {
      const x = few ? box.x + i * (bar + 24) : box.x + i * step + (i * (step - bar)) / Math.max(1, d.series.length - 1), h = day.value ? Math.max(bar * 0.4, (day.value / most) * room) : Math.max(5, bar * 0.12);
      p.box(x, box.y + room - h, bar, h, bar * 0.24, !day.value ? ink.faint : i === peak || ink.clear ? ink.tone : mix(ink.bg, ink.tone, 0.45));
      if (short) p.text(d.monthly ? MONTHS[Number(day.date.slice(5, 7)) - 1] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][getDay(parseISO(day.date))], x + bar / 2, box.y + box.h, { size, weight: 550, color: ink.soft, align: 'center', max: Math.max(bar + 10, 40) });
    });
  };
  const rows = (x: number, y0: number, w: number, step: number, n: number) => d.rows.slice(0, n).forEach((row, i) => {
    const base = y0 + i * step, size = story ? 38 : 29, end = o.numbers ? p.wide('100%', size, 650) + 26 : 0, from = w * 0.46;
    p.text(row.name, x, base + size * 0.36, { size, weight: 620, max: from - 24, min: size * 0.8 });
    p.box(x + from, base - size * 0.24, w - from - end, size * 0.48, size * 0.24, ink.faint); p.box(x + from, base - size * 0.24, Math.max(row.pct ? size * 0.48 : 0, ((w - from - end) * row.pct) / 100), size * 0.48, size * 0.24, ink.tone);
    if (o.numbers) p.text(`${row.pct}%`, x + w, base + size * 0.36, { size, weight: 650, color: ink.soft, align: 'right' });
  });
  const list = o.name ? d.rows : [];
  if (wide) {
    if (o.numbers) { const big = hero(st, d.hero, M, 206, 170, left); if (big.rest) p.text(big.rest, M, big.base + 54, { size: 38, weight: 600, color: ink.toneText }); }
    const x = M + left + 70, w = W - M - x, n = Math.min(4, list.length);
    if (o.numbers) { bars({ x, y: 70, w, h: 330 }); facts(st, d.facts.slice(0, 3), x, 480, w + 24); }
    else if (n) { bars({ x, y: 70, w, h: 240 }); rows(x, 372, w, 58, n); } else bars({ x, y: 70, w, h: 470 });
    return;
  }
  if (o.numbers) { const big = hero(st, d.hero, M, y + (story ? 90 : 44), story ? 270 : 170, full); y = big.base; if (big.rest) { y += story ? 70 : 50; p.text(big.rest, M, y, { size: story ? 50 : 38, weight: 600, color: ink.toneText }); } }
  const n = Math.min(story ? (o.numbers ? 4 : 6) : o.numbers ? 0 : 4, list.length), step = story ? 80 : 58, row = o.numbers ? foot - (story ? 260 : 172) : foot - (story ? 60 : 30), rowsTop = row - (n ? n * step + (story && o.numbers ? 70 : 20) : 0);
  const barTop = y + (story ? 90 : 56), room = rowsTop - barTop - (story ? 60 : 46);
  bars({ x: M, y: barTop, w: full, h: n ? Math.min(room, story ? 620 : 520) : room });
  if (n) rows(M, rowsTop + step * 0.5, full, step, n);
  if (o.numbers) facts(st, d.facts.slice(0, 3), M, row, full + 24);
}

/* ---------- Stickers: nothing behind them, for putting on a photo ---------- */

function sticker(st: Style, d: Picture) {
  const { p, shape, o } = st, { W, H, ink } = p, name = 'name' in d && o.name ? d.name : '', both = ({ value, unit }: Amount) => (/^[/%]/.test(unit) ? `${value}${unit}` : `${value} ${unit}`.trim());
  // "8 weeks in a row" is "8 weeks" with "in a row" under it.
  const parted = (hero: Amount, note: string): Fact => { const [, unit, rest] = hero.unit.match(/^(.*?) ?(in a row|done)$/) ?? []; return rest ? [rest, both({ value: hero.value, unit })] : [note, both(hero)]; };
  let title = name, stats: Fact[] = [];
  if (d.kind === 'metric') { if (o.numbers) stats = [[d.heroNote, both(d.hero)], ...d.facts.slice(0, 2)]; else title = title || d.when; }
  else if (d.kind === 'habit') { if (o.numbers) stats = [parted(d.hero, d.heroNote), ...d.facts.slice(0, 2)]; else title = title || d.when; }
  else if (d.kind === 'quit') { title = ''; stats = [[name ? `without ${name}` : 'without it', `${d.days.toLocaleString()} ${d.days === 1 ? 'day' : 'days'}`], ...(o.extra && d.saved ? [d.saved] : []), d.facts[0]]; }
  else if (d.kind === 'streak') stats = [['in a row', `${d.days.toLocaleString()} ${d.days === 1 ? 'day' : 'days'}`], ...(o.extra && d.best > d.days ? [['Best', d.best.toLocaleString()] as Fact] : [])];
  else if (d.kind === 'level') stats = [[`Level ${d.level}`, d.rank], ...(o.extra ? [['XP', d.xp] as Fact] : [])];
  else if (d.kind === 'award') { title = ''; stats = [[d.words, d.name]]; }
  else if (d.kind === 'year') { title = d.heading; if (o.numbers) stats = [[d.heroNote, both(d.hero)], d.facts[0]]; }
  else if (d.kind === 'insight') { title = `My ${d.effect} is ${d.more ? 'higher' : 'lower'}`; stats = o.numbers ? [[d.when, d.high.label], [d.other, d.low.label]] : [[d.when, d.more ? 'Higher' : 'Lower']]; }
  else { title = d.heading; if (o.numbers) stats = [parted(d.hero, d.heroNote || 'so far'), ...d.facts.slice(0, 2)]; }
  const [lead, ...more] = stats, art = ['streak', 'level', 'award'].includes(d.kind);
  const graphic = (box: Box) => {
    const side = Math.min(box.w, box.h), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    if (d.kind === 'streak') flame(st, d, cx, cy - side * 0.55, side * 1.1);
    else if (d.kind === 'level') crest(st, d.level, cx, cy, side * 1.06);
    else if (d.kind === 'award') medal(st, d.tier, cx, cy, side);
    else if (d.kind === 'metric') { const pad = d.line ? 26 : 0; chart(st, d.points, d.line, { x: box.x + pad, y: box.y + pad, w: box.w - pad * 2, h: box.h - pad * 2 }); }
    else if (d.kind === 'habit') { if (d.year) field(st, d.cells, box); else weeks(st, d.cells.slice(-7 * (box.w > box.h * 1.3 ? 13 : 7)), box, { names: false, centre: true }); }
    else if (d.kind === 'quit') dots(st, d.dots, d.of, box, true);
    else if (d.kind === 'year') if (d.weeks) weeks(st, d.cells, box, { names: false, centre: true }); else field(st, d.cells, box);
    else if (d.kind === 'review') { const most = Math.max(1, ...d.series.map((day) => day.value)), step = box.w / d.series.length; d.series.forEach((day, i) => { const h = Math.max(6, (day.value / most) * box.h); p.box(box.x + i * step + step * 0.14, box.y + box.h - h, step * 0.72, h, step * 0.2, day.value ? ink.tone : ink.faint); }); }
    else if (d.kind === 'insight') { const most = outOf(d), bar = Math.min(box.h * 0.36, 90); [d.high.value, d.low.value].forEach((value, i) => p.box(box.x, cy - bar * 1.15 + i * bar * 1.3, Math.max(bar, (value / most) * box.w), bar, bar * 0.28, i ? ink.faint : ink.tone)); }
  };
  if (shape === 'wide') {
    const pic = art ? 330 : 420, x = 40 + pic + 50, room = W - x - 40;
    graphic({ x: 40, y: art ? 45 : 70, w: pic, h: art ? 330 : 280 });
    if (title) p.text(title, x, 88, { size: 42, weight: 700, max: room });
    if (lead) { p.text(lead[1], x - 3, title ? 212 : 168, { size: 120, weight: 800, max: room, min: 60 }); p.text(lead[0], x, title ? 270 : 234, { size: 36, weight: 650, max: room }); }
    mark(st, 350, x);
    if (more.length) p.text(more.map(([label, value]) => `${label} ${value}`).join('   '), x + 200, 360, { size: 30, weight: 650, max: room - 200, min: 20 });
    return;
  }
  const cx = W / 2, room = W - 120, story = shape === 'story'; let y = 50;
  if (title && !art) { p.text(title, cx, y + 44, { size: 58, weight: 750, align: 'center', max: room }); y += 100; }
  const tall = story ? (more.length ? 190 * more.length : 0) : more.length ? 130 : 0, foot = H - 60, words = lead ? (story ? 280 : 250) : 0;
  graphic({ x: 80, y: y + 10, w: W - 160, h: foot - 70 - y - tall - words });
  y = foot - 50 - tall - words;
  if (lead) { p.text(lead[1], cx, y + 150, { size: 170, weight: 800, align: 'center', max: room, min: 70 }); p.text(lead[0], cx, y + 224, { size: 44, weight: 650, align: 'center', max: room, min: 26 }); }
  y += words;
  if (story) more.forEach(([label, value], i) => { p.text(value, cx, y + 70 + i * 190, { size: 92, weight: 780, align: 'center', max: room }); p.text(label, cx, y + 128 + i * 190, { size: 38, weight: 650, align: 'center', max: room }); });
  else more.forEach(([label, value], i) => { const at = cx + (i - (more.length - 1) / 2) * 390; p.text(value, at, y + 60, { size: 62, weight: 780, align: 'center', max: 360 }); p.text(label, at, y + 102, { size: 32, weight: 650, align: 'center', max: 360 }); });
  mark(st, foot, (W - 145) / 2);
}

/** Draws it `width` pixels wide, or full size. Everything it needs must be in `art` already, so this never waits. */
export function draw(canvas: HTMLCanvasElement, picture: Picture, art: Art, choice: Choice, width?: number) {
  const [W, H] = sizeOf(choice), scale = width ? Math.min(1, width / W) : 1, ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas');
  canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
  const allowed = (key: 'numbers' | 'name' | 'extra') => (picture.switches.some(([own]) => own === key) ? choice[key] : true), o: Choice = { ...choice, numbers: allowed('numbers'), name: allowed('name'), extra: allowed('extra') };
  // A unit such as "lbs" says what it was, so without the name of something private it goes too.
  if (picture.kind === 'metric' && picture.note && !o.name) picture = { ...picture, hero: { ...picture.hero, unit: '' } };
  const st: Style = { p: new Pen(ctx, inkFor(o.look, o.look === 'colour' && picture.wash ? picture.wash : picture.tone), W, H, scale), shape: o.shape, o, art, M: o.shape === 'story' ? 90 : o.shape === 'square' ? 80 : 60 };
  if (o.look === 'sticker') sticker(st, picture);
  else if (picture.kind === 'metric') metric(st, picture);
  else if (picture.kind === 'habit') habit(st, picture);
  else if (picture.kind === 'quit') quit(st, picture);
  else if (picture.kind === 'streak') streak(st, picture);
  else if (picture.kind === 'level') level(st, picture);
  else if (picture.kind === 'award') award(st, picture);
  else if (picture.kind === 'year') year(st, picture);
  else if (picture.kind === 'insight') insight(st, picture);
  else review(st, picture);
}
