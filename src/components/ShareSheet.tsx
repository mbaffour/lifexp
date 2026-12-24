import { useEffect, useRef, useState } from 'react';
import { Download, Share2 } from 'lucide-react';
import { downloadBlob } from '../utils/export';
import type { Review } from '../utils/review';
import { drawReview, shareWords } from '../utils/shareCard';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

const canSend = () => { try { return Boolean(navigator.canShare?.({ files: [new File(['x'], 'x.png', { type: 'image/png' })] })); } catch { return false; } };

/** See the picture before it goes anywhere. */
export function ShareSheet({ review, xp, onClose }: { review: Review; xp: boolean; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), toast = useToast();
  const [names, setNames] = useState(true), [dark, setDark] = useState(() => ['dark', 'neon'].includes(document.documentElement.dataset.theme ?? '')), [send] = useState(canSend);
  useEffect(() => {
    if (canvas.current) drawReview(canvas.current, review, { names, dark, xp, accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#6d5dfc' });
  }, [review, names, dark, xp]);
  const picture = () => new Promise<Blob>((done, fail) => canvas.current?.toBlob((blob) => (blob ? done(blob) : fail(new Error('no picture'))), 'image/png'));
  const name = `lifexp-${review.period.span}-${review.period.start}.png`;
  const save = async () => { downloadBlob(name, await picture(), 'image/png'); toast('Picture saved.'); };
  const share = async () => {
    try { await navigator.share({ files: [new File([await picture()], name, { type: 'image/png' })], text: shareWords(review) }); return true; }
    catch (error) { if ((error as Error).name !== 'AbortError') toast('Sharing did not work here. Save the picture instead.', 'warning'); return false; }
  };
  return (
    <Sheet title="Share a picture" onClose={onClose} onSubmit={async () => { if (send) return share(); await save(); return true; }}>
      <canvas ref={canvas} className="share-canvas" role="img" aria-label={`Picture of your review. ${shareWords(review)}`} />
      <label className="toggle"><span><b>Show habit names</b><small>Metrics, notes and habits to break are never on it.</small></span><input type="checkbox" role="switch" checked={names} onChange={(e) => setNames(e.target.checked)} /></label>
      <label className="toggle"><span><b>Dark picture</b></span><input type="checkbox" role="switch" checked={dark} onChange={(e) => setDark(e.target.checked)} /></label>
      <div className="sheet-actions">
        {send ? <button type="button" className="btn" onClick={() => void save()}><Download size={16} /> Save</button> : null}
        <button className="btn primary">{send ? <><Share2 size={16} /> Share</> : <><Download size={16} /> Save picture</>}</button>
      </div>
    </Sheet>
  );
}
