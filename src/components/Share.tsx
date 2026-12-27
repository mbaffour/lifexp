import { Suspense, lazy, useState, type ReactNode } from 'react';
import { Share2 } from 'lucide-react';
import type { ShareAsk } from '../share/ask';

/** The drawing code is only fetched for someone who shares something. */
const Later = lazy(() => import('./ShareSheet').then((module) => ({ default: module.ShareSheet })));
export function Share({ ask, onClose }: { ask: ShareAsk; onClose: () => void }) {
  return <Suspense fallback={null}><Later ask={ask} onClose={onClose} /></Suspense>;
}

/** The share icon beside the thing it shares. `what` finishes the sentence "Share ...". */
export function ShareButton({ ask, what, className = 'icon-btn', children }: { ask: () => ShareAsk; what: string; className?: string; children?: ReactNode }) {
  const [open, setOpen] = useState<ShareAsk | null>(null);
  return (
    <>
      <button type="button" className={`${className} share-open`} aria-haspopup="dialog" aria-label={`Share ${what}`} title={`Share ${what}`} onClick={() => setOpen(ask())}><Share2 size={16} />{children}</button>
      {open ? <Share ask={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
