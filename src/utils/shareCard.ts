import { format, parseISO } from 'date-fns';
import { plural } from './format';
import type { Review } from './review';
import { spell } from './timer';

const W = 1080, H = 1350, PAD = 84;
const FONT = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** One line, cut with "…" if it will not fit. */
function fit(ctx: CanvasRenderingContext2D, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text;
  let cut = text;
  while (cut && ctx.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines = [''];
  text.split(' ').forEach((word) => { const next = `${lines[lines.length - 1]} ${word}`.trim(); if (ctx.measureText(next).width > width && lines[lines.length - 1]) lines.push(word); else lines[lines.length - 1] = next; });
  return lines;
}

/**
 * A picture of a review to send to someone. It is drawn here, on the device. Metrics, habits to
 * break and notes are never on it, and habit names only when asked for.
 */
export function drawReview(canvas: HTMLCanvasElement, review: Review, options: { names: boolean; dark: boolean; accent: string; xp: boolean }) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.width = W; canvas.height = H;
  const ink = options.dark ? { bg: '#111115', card: '#1b1b21', text: '#f3f3f6', soft: '#a8a8b4', line: '#2c2c35' } : { bg: '#f6f6f8', card: '#ffffff', text: '#17171c', soft: '#5b5b68', line: '#e7e7ec' };
  const type = (size: number, weight = 500, color = ink.text) => { ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = color; };
  const box = (x: number, y: number, w: number, h: number, r: number, color: string) => { ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, Math.max(0, w), Math.max(0, h), r); ctx.fill(); };
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.fillStyle = ink.bg; ctx.fillRect(0, 0, W, H);

  const { period, now, habits } = review;
  type(34, 600, options.accent);
  ctx.fillText(period.label.startsWith('This') || period.label.startsWith('Last') ? `${format(parseISO(period.start), 'MMM d')} to ${format(parseISO(period.through), 'MMM d')}` : period.span === 'month' ? format(parseISO(period.start), 'MMMM yyyy') : period.label, PAD, 128);
  type(78, 750);
  const title = wrap(ctx, review.title, W - PAD * 2).slice(0, 2);
  title.forEach((line, i) => ctx.fillText(line, PAD, 220 + i * 88));
  let y = 220 + title.length * 88 + 8;

  const facts: [string, string][] = [[now.habits.toLocaleString(), 'habits done'], [`${now.active} of ${review.days}`, 'active days'], ...(now.minutes ? [[spell(now.minutes), 'tracked'] as [string, string]] : []), ...(options.xp && now.xp ? [[now.xp.toLocaleString(), 'XP earned'] as [string, string]] : now.todos ? [[now.todos.toLocaleString(), 'to-dos done'] as [string, string]] : [])];
  const gap = 24, wide = (W - PAD * 2 - gap) / 2;
  facts.slice(0, 4).forEach(([value, label], i) => {
    const x = PAD + (i % 2) * (wide + gap), top = y + Math.floor(i / 2) * 184;
    box(x, top, wide, 160, 28, ink.card);
    type(58, 720); ctx.fillText(fit(ctx, value, wide - 64), x + 32, top + 82);
    type(29, 500, ink.soft); ctx.fillText(label, x + 32, top + 126);
  });
  y += Math.ceil(Math.min(4, facts.length) / 2) * 184 + 12;

  const room = H - 118 - y, rows = options.names ? habits.filter((line) => line.pct !== undefined).slice(0, Math.min(6, Math.floor((room - 40) / 76))) : [];
  if (rows.length) {
    box(PAD, y, W - PAD * 2, rows.length * 76 + 40, 28, ink.card);
    rows.forEach((line, i) => {
      const base = y + 66 + i * 76;
      type(31, 600); ctx.fillText(fit(ctx, line.habit.name, 370), PAD + 32, base);
      box(PAD + 430, base - 18, 330, 16, 8, ink.line);
      box(PAD + 430, base - 18, Math.max(line.pct ? 16 : 0, (330 * (line.pct ?? 0)) / 100), 16, 8, line.habit.color);
      type(31, 650, ink.soft); ctx.textAlign = 'right'; ctx.fillText(`${line.pct}%`, W - PAD - 32, base); ctx.textAlign = 'left';
    });
  } else {
    // Without names: a column a day, so the shape of it still shows.
    const height = Math.min(room, 420), top = Math.max(1, ...review.series.map((day) => day.value)), step = (W - PAD * 2 - 80) / review.series.length;
    box(PAD, y, W - PAD * 2, height, 28, ink.card);
    review.series.forEach((day, i) => {
      const tall = day.value ? Math.max(14, (day.value / top) * (height - 130)) : 6, bar = Math.min(64, step * 0.68);
      box(PAD + 40 + i * step + (step - bar) / 2, y + height - 74 - tall, bar, tall, Math.min(12, bar / 3), day.value ? options.accent : ink.line);
    });
    type(27, 500, ink.soft);
    ctx.fillText(`Habits done each ${review.monthly ? 'month' : 'day'}`, PAD + 40, y + height - 28);
  }
  box(PAD, H - 92, 44, 44, 12, options.accent);
  type(20, 800, '#ffffff'); ctx.textAlign = 'center'; ctx.fillText('XP', PAD + 22, H - 63); ctx.textAlign = 'left';
  type(29, 650); ctx.fillText('LifeXP', PAD + 60, H - 60);
}

export const shareWords = (review: Review) => `${review.period.label}: ${plural(review.now.habits, 'habit')} done on ${plural(review.now.active, 'day')}.`;
