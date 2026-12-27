import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Eye, EyeOff, RectangleHorizontal, RectangleVertical, Share2, Square } from 'lucide-react';
import { downloadBlob } from '../utils/export';
import type { ShareAsk } from '../share/ask';
import { keepChoice, lastChoice } from '../share/choice';
import { SHAPES, artFor, draw, sizeOf, type Art, type Choice } from '../share/draw';
import { LOOKS, inkFor } from '../share/ink';
import { pictureOf } from '../share/picture';
import { Sheet } from './Sheet';

const canSend = () => { try { return Boolean(navigator.canShare?.({ files: [new File(['x'], 'x.png', { type: 'image/png' })] })); } catch { return false; } };
const canCopy = () => typeof ClipboardItem !== 'undefined' && Boolean(navigator.clipboard?.write);
const SHAPE_ICONS = { story: RectangleVertical, square: Square, wide: RectangleHorizontal };
type Said = { words: string; bad?: boolean; done?: 'copy' | 'save' };

/** See the picture before it goes anywhere, choose how it looks, then save, copy or share it. */
export function ShareSheet({ ask, onClose }: { ask: ShareAsk; onClose: () => void }) {
  const picture = useMemo(() => pictureOf(ask), [ask]);
  const [choice, setChoice] = useState<Choice>(() => ({ ...lastChoice(), numbers: true, name: true, extra: true }));
  const [art, setArt] = useState<Art | null>(null), [room, setRoom] = useState({ w: 0, h: 0 }), [said, setSaid] = useState<Said | null>(null);
  const [send] = useState(canSend), [copies] = useState(canCopy);
  const view = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), ready = useRef<{ choice: Choice; blob: Promise<Blob>; file?: File } | null>(null), busy = useRef(false);
  const [W, H] = sizeOf(choice), wide = Math.max(1, Math.floor(Math.min(room.w, (room.h * W) / H)));

  useEffect(() => { let here = true; artFor(picture).then((own) => here && setArt(own), () => here && setSaid({ words: 'This picture could not be drawn. Close this and try again.', bad: true })); return () => { here = false; }; }, [picture]);
  useEffect(() => {
    const box = view.current; if (!box) return undefined;
    const watch = new ResizeObserver(([{ contentRect }]) => setRoom({ w: contentRect.width, h: contentRect.height }));
    watch.observe(box); return () => watch.disconnect();
  }, []);
  useEffect(() => { if (art && canvas.current && room.w) draw(canvas.current, picture, art, choice, wide * Math.min(3, window.devicePixelRatio || 1)); }, [art, picture, choice, wide, room.w]);

  /** The full size picture as a file. Made once for each choice, and kept. */
  const make = useCallback(() => {
    if (ready.current?.choice === choice) return ready.current;
    const blob = new Promise<Blob>((done, fail) => {
      if (!art) { fail(new Error('Not drawn yet')); return; }
      const full = document.createElement('canvas');
      draw(full, picture, art, choice);
      full.toBlob((made) => (made ? done(made) : fail(new Error('No picture'))), 'image/png');
    });
    const own: NonNullable<typeof ready.current> = { choice, blob };
    blob.then((made) => { own.file = new File([made], picture.file, { type: 'image/png' }); }, () => { if (ready.current === own) ready.current = null; });
    return (ready.current = own);
  }, [art, choice, picture]);
  // Ready before it is asked for. A share sheet only opens straight from a tap, so nothing may be drawn in between.
  useEffect(() => { if (!art) return undefined; const soon = window.setTimeout(() => void make(), 120); return () => window.clearTimeout(soon); }, [art, make]);
  useEffect(() => { if (!said || said.bad) return undefined; const later = window.setTimeout(() => setSaid(null), 2600); return () => window.clearTimeout(later); }, [said]);

  const pick = (more: Partial<Choice>) => { setSaid(null); setChoice((now) => { const next = { ...now, ...more }; keepChoice(next.shape, next.look); return next; }); };
  /** One at a time: a second tap while a share is open does nothing. */
  const alone = async (job: () => Promise<Said | null>) => { if (busy.current || !art) return; busy.current = true; try { setSaid(await job()); } finally { busy.current = false; } };
  const save = () => alone(async () => {
    try { downloadBlob(picture.file, await make().blob, 'image/png'); return { words: 'Picture saved.', done: 'save' }; }
    catch { return { words: 'The picture could not be saved. Try again, or pick another shape.', bad: true }; }
  });
  const copy = () => alone(async () => {
    const { blob } = make();
    try {
      // The promise itself goes in. Safari only allows copying inside the tap, before anything is waited for.
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return { words: 'Picture copied.', done: 'copy' };
    } catch {
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': await blob })]); return { words: 'Picture copied.', done: 'copy' }; }
      catch { return { words: 'Copying is not allowed here. Save the picture instead.', bad: true }; }
    }
  });
  const share = () => alone(async () => {
    try { const own = make(); await navigator.share({ files: [own.file ?? new File([await own.blob], picture.file, { type: 'image/png' })] }); return null; }
    catch (error) { return (error as Error).name === 'AbortError' ? null : { words: 'Sharing did not work here. Save the picture instead.', bad: true }; }
  });

  return (
    <Sheet title="Share a picture" onClose={onClose} onSubmit={async () => { await (send ? share() : save()); return false; }}>
      <div className="share-body">
        <div className={`share-view ${choice.look === 'sticker' ? 'photo' : ''}`} ref={view}>
          <canvas ref={canvas} className={choice.look === 'sticker' ? 'clear' : ''} style={{ width: wide, height: Math.round((wide * H) / W) }} role="img" aria-label={`Preview. ${choice.numbers && choice.name ? picture.alt : picture.kind === 'metric' || picture.kind === 'habit' ? 'Some of it is hidden.' : picture.alt}`} />
        </div>
        <div className="share-side">
          <div className="seg wide" role="group" aria-label="Shape">
            {SHAPES.map(([id, label]) => { const Shape = SHAPE_ICONS[id]; return <button type="button" key={id} className={choice.shape === id ? 'on' : ''} aria-pressed={choice.shape === id} onClick={() => pick({ shape: id })}><Shape size={15} /> {label}</button>; })}
          </div>
          <div className="share-looks" role="group" aria-label="Look">
            {LOOKS.map(([id, label]) => { const ink = inkFor(id, id === 'colour' && picture.wash ? picture.wash : picture.tone); return (
              <button type="button" key={id} aria-pressed={choice.look === id} className={choice.look === id ? 'on' : ''} onClick={() => pick({ look: id })}>
                <i className={id === 'sticker' ? 'checker' : ''} style={id === 'sticker' ? undefined : { background: ink.bg }}><b style={{ background: ink.tone }} /></i>{label}
              </button>
            ); })}
          </div>
          {picture.switches.length ? (
            <div className="share-switches" role="group" aria-label="On the picture">
              {picture.switches.map(([key, label]) => <button type="button" key={key} className={`btn small ${choice[key] ? '' : 'off'}`} aria-pressed={choice[key]} aria-label={`Show ${label.toLowerCase()}`} onClick={() => pick({ [key]: !choice[key] })}>{choice[key] ? <Eye size={15} /> : <EyeOff size={15} />} {label}</button>)}
            </div>
          ) : null}
          <p className={`share-said ${said?.bad ? 'bad' : ''}`} role="status">{said?.words ?? picture.note ?? (choice.look === 'sticker' ? 'See-through, to place over your own photo.' : 'Made on this device. Nothing is sent until you share it.')}</p>
          <div className="sheet-actions share-actions">
            {copies ? <button type="button" className="btn" disabled={!art} onClick={() => void copy()}>{said?.done === 'copy' ? <Check size={16} /> : <Copy size={16} />} Copy</button> : null}
            {send ? <button type="button" className="btn" disabled={!art} onClick={() => void save()}>{said?.done === 'save' ? <Check size={16} /> : <Download size={16} />} Save</button> : null}
            <button className="btn primary" data-focus>{send ? <><Share2 size={16} /> Share</> : <>{said?.done === 'save' ? <Check size={16} /> : <Download size={16} />} Save picture</>}</button>
          </div>
        </div>
      </div>
    </Sheet>
  );
}
