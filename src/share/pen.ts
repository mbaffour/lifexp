import type { Glyph } from './glyphs';
import type { Ink } from './ink';

const FONT = 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
/** How tall a digit is, as a share of the type size. */
export const CAP = 0.73;
export interface Box { x: number; y: number; w: number; h: number }
export interface Type { size: number; weight?: number; color?: string; align?: 'left' | 'center' | 'right'; max?: number; min?: number }
/** Letters as people see them, so an emoji is never cut in half. */
const letters = (text: string) => ('Segmenter' in Intl ? [...new Intl.Segmenter().segment(text)].map((part) => part.segment) : Array.from(text));

/** The few things a picture is made of. Sizes are in the picture's own pixels, whatever size it is drawn at. */
export class Pen {
  ctx: CanvasRenderingContext2D; ink: Ink; W: number; H: number; scale: number;
  constructor(ctx: CanvasRenderingContext2D, ink: Ink, W: number, H: number, scale: number) {
    this.ctx = ctx; this.ink = ink; this.W = W; this.H = H; this.scale = scale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (ink.clear) this.lift(true); else { ctx.fillStyle = ink.bg; ctx.fillRect(0, 0, W, H); }
  }
  /** On someone's own photo everything needs a dark edge, or white is lost on a bright sky. */
  lift(on: boolean) { const { ctx } = this; ctx.shadowColor = on ? 'rgba(0,0,0,0.62)' : 'transparent'; ctx.shadowBlur = on ? 20 * this.scale : 0; ctx.shadowOffsetY = on ? 2 * this.scale : 0; }
  private font(size: number, weight: number) {
    this.ctx.font = `${weight} ${size}px ${FONT}`;
    if ('letterSpacing' in this.ctx) this.ctx.letterSpacing = `${(size > 200 ? -0.045 : size > 90 ? -0.035 : size > 44 ? -0.02 : -0.005) * size}px`;
  }
  wide(text: string, size: number, weight = 500) { this.font(size, weight); return this.ctx.measureText(text).width; }
  /** The largest size up to `size` at which it fits. */
  fit(text: string, size: number, weight: number, max: number, min = 1) {
    let own = size;
    for (let i = 0; i < 6 && own > min; i += 1) { const wide = this.wide(text, own, weight); if (wide <= max) break; own = Math.max(min, own * Math.min(0.99, max / wide)); }
    return own;
  }
  cut(text: string, size: number, weight: number, max: number) {
    if (this.wide(text, size, weight) <= max) return text;
    const all = letters(text);
    while (all.length > 1 && this.wide(`${all.join('').trimEnd()}…`, size, weight) > max) all.pop();
    return `${all.join('').trimEnd()}…`;
  }
  /** One line. It gets smaller to fit, and only below `min` is it cut. */
  text(text: string, x: number, y: number, { size, weight = 500, color = this.ink.text, align = 'left', max = this.W, min = size * 0.6 }: Type) {
    const { ctx } = this, own = this.fit(text, size, weight, max, min), said = this.cut(text, own, weight, max);
    this.font(own, weight); ctx.fillStyle = color; ctx.textAlign = align;
    ctx.fillText(said, x, y);
    // A second pass deepens the shadow without thickening the letters.
    if (this.ink.clear) ctx.fillText(said, x, y);
    ctx.textAlign = 'left';
    return { w: ctx.measureText(said).width, size: own };
  }
  /** Words over a few lines, as large as they go in that many. */
  wrap(text: string, size: number, weight: number, max: number, lines: number, min: number) {
    for (let own = size; ; own = Math.max(min, own * 0.94)) {
      const out = [''];
      let broke = false;
      text.trim().split(/[^\S\u00a0]+/).forEach((word) => {
        const next = (out[out.length - 1] ? `${out[out.length - 1]} ${word}` : word);
        if (this.wide(next, own, weight) <= max) { out[out.length - 1] = next; return; }
        if (out[out.length - 1]) out.push('');
        // One word wider than the picture is broken where it has to be.
        let rest = word;
        while (this.wide(rest, own, weight) > max) {
          broke = true;
          const all = letters(rest); let n = all.length - 1;
          while (n > 1 && this.wide(all.slice(0, n).join(''), own, weight) > max) n -= 1;
          out[out.length - 1] = all.slice(0, n).join(''); out.push(''); rest = all.slice(n).join('');
        }
        out[out.length - 1] = rest;
      });
      if ((out.length <= lines && !broke) || own <= min) {
        const kept = out.slice(0, lines);
        if (out.length > lines) kept[lines - 1] = this.cut(`${kept[lines - 1]} ${out.slice(lines).join(' ')}`, own, weight, max);
        return { lines: kept, size: own };
      }
    }
  }
  box(x: number, y: number, w: number, h: number, r: number, color: string) {
    const { ctx } = this; if (w <= 0 || h <= 0) return;
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); ctx.fill();
  }
  dot(x: number, y: number, r: number, color: string) { const { ctx } = this; ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); ctx.fill(); }
  glyph(glyph: Glyph, x: number, y: number, size: number, color: string, { core = '#ffffff', weight = 2 } = {}) {
    const { ctx } = this;
    ctx.save(); ctx.translate(x, y); ctx.scale(size / 24, size / 24);
    glyph.forEach((part) => {
      ctx.globalAlpha = part.alpha;
      const is = (value: string) => (value.startsWith('var(--flame-core') ? core : value === 'currentColor' ? color : value);
      if (part.fill) { ctx.fillStyle = is(part.fill); ctx.fill(part.path); }
      if (part.stroke) { ctx.strokeStyle = is(part.stroke); ctx.lineWidth = weight; ctx.stroke(part.path); }
    });
    ctx.restore();
  }
}
