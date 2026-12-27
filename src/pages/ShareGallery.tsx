import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Link2 } from 'lucide-react';
import { Icon } from '../components/Icon';
import { ShareSheet } from '../components/ShareSheet';
import { useLifeData } from '../hooks/useLifeData';
import { useProgress } from '../hooks/useProgress';
import type { ShareAsk } from '../share/ask';
import { lastChoice } from '../share/choice';
import { artFor, draw } from '../share/draw';
import { offersFor, type Offer } from '../share/gallery';
import type { Look } from '../share/ink';
import { pictureOf } from '../share/picture';

/** The real picture, small. */
function Thumb({ ask, look }: { ask: ShareAsk; look: Look }) {
  const canvas = useRef<HTMLCanvasElement>(null), picture = useMemo(() => pictureOf(ask), [ask]);
  useEffect(() => {
    let here = true;
    void artFor(picture).then((art) => { if (here && canvas.current) draw(canvas.current, picture, art, { shape: 'square', look, numbers: true, name: true, extra: true }, canvas.current.clientWidth * Math.min(3, window.devicePixelRatio || 1)); }, () => undefined);
    return () => { here = false; };
  }, [picture, look]);
  return <canvas ref={canvas} aria-hidden="true" />;
}

/** Every picture there is enough for right now, in one place. */
export function ShareGallery() {
  const data = useLifeData(), progress = useProgress(data);
  const [open, setOpen] = useState<ShareAsk | null>(null), [look, setLook] = useState<Look>(() => lastChoice().look);
  const offers = useMemo(() => (data?.settings && data.stats && progress ? offersFor(data, progress) : undefined), [data, progress]);
  if (!offers) return null;
  const row = (offer: Offer) => (
    <li key={offer.id} className="row">
      <button className="row-hit" aria-haspopup="dialog" onClick={() => setOpen(offer.ask)}>
        <span className="row-icon" style={offer.subject ? { color: offer.subject.color } : undefined}>{offer.subject ? <Icon name={offer.subject.icon} size={18} /> : <Link2 size={18} />}</span>
        <span className="row-main"><strong>{offer.name}</strong><small>{offer.note}</small></span>
        <ChevronRight size={16} className="faint" />
      </button>
    </li>
  );
  return (
    <main className="page share-page">
      <header className="subject-head">
        <Link className="icon-btn" to="/app/achievements" aria-label="Back to progress"><ChevronLeft size={20} /></Link>
        <h2>Share a picture</h2>
      </header>
      {offers.open.length ? (
        <ul className="share-grid" aria-label="Pictures">
          {offers.open.map((offer) => (
            <li key={offer.id}><button aria-haspopup="dialog" onClick={() => setOpen(offer.ask)}><Thumb ask={offer.ask} look={look === 'sticker' ? 'colour' : look} /><strong>{offer.name}</strong><small>{offer.note}</small></button></li>
          ))}
        </ul>
      ) : <section className="card"><div className="empty"><p>Log a few things for 3 days or more, and your first pictures show up here.</p><Link className="btn small" to="/app">Open Today</Link></div></section>}
      {offers.personal.length ? (
        <section className="card">
          <header className="card-head"><h2>Personal</h2></header>
          <p className="note">Most people keep these to themselves, so they are not shown above. Open one only if you mean to.</p>
          <ul className="list">{offers.personal.map(row)}</ul>
        </section>
      ) : null}
      {open ? <ShareSheet ask={open} onClose={() => { setOpen(null); setLook(lastChoice().look); }} /> : null}
    </main>
  );
}
