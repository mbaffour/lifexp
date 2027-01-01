import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, FileInput, Send } from 'lucide-react';
import { db } from '../db/lifexpDb';
import { useOnce } from '../hooks/useOnce';
import type { CarryMe } from '../sync/track';
import { closeSheet } from '../utils/dom';
import { dateKey, prettyDate, prettyTime, todayKey } from '../utils/dates';
import { downloadBlob } from '../utils/export';
import { num } from '../utils/format';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

const carry = () => import('../sync/carry');
const WRONG: Record<string, string> = {
  own: 'This file was made on this device. Pick the one from your other device.',
  newer: 'This file is from a newer LifeXP. Reload this page to update, then try again.',
  broken: 'This is not a LifeXP file, or it is damaged. Nothing was changed.',
};
const canSend = (file: File) => { try { return Boolean(navigator.canShare?.({ files: [file] })); } catch { return false; } };
const when = (at: string) => (dateKey(at) === todayKey() ? `today at ${prettyTime(at)}` : `on ${prettyDate(at)}`);

/** The file is made while this opens, so a tap can hand it over at once, which phones insist on. */
function SendSheet({ onClose }: { onClose: () => void }) {
  const toast = useToast(), [ready, setReady] = useState<{ file: File; sent: () => Promise<unknown> }>(), [failed, setFailed] = useState(false);
  useEffect(() => { let here = true; carry().then(({ pack }) => pack()).then((made) => { if (here) setReady(made); }, () => { if (here) setFailed(true); }); return () => { here = false; }; }, []);
  const share = Boolean(ready && canSend(ready.file));
  const save = async (from: HTMLElement) => { if (!ready) return; downloadBlob(ready.file.name, ready.file, ready.file.type); await ready.sent(); toast('Saved with your downloads. Open it in LifeXP on your other device.'); closeSheet(from); };
  const send = async (from: HTMLElement) => {
    if (!ready) return;
    try { await navigator.share({ files: [ready.file] }); } catch (error) { if ((error as Error).name !== 'AbortError') await save(from); return; }
    await ready.sent();
    toast('On its way. Open it in LifeXP on your other device.');
    closeSheet(from);
  };
  return (
    <Sheet title="Send to your other device" onClose={onClose}>
      <ol className="send-steps">
        <li>{share ? 'Send the file to yourself, with AirDrop, Quick Share, a message or your cloud drive.' : 'Save the file, then get it to your other device: a cable, a message to yourself or your cloud drive.'}</li>
        <li>On the other device, save it, open LifeXP, go to Settings and press Bring in a file.</li>
        <li>To get what is new there back here, do the same the other way.</li>
      </ol>
      <p className="note">The file holds everything you log and is not locked, so send it only to yourself.</p>
      {failed ? <p className="form-error" role="alert">The file could not be made. Nothing was changed.</p> : null}
      <div className="sheet-actions">
        {share ? <button type="button" className="btn" onClick={(e) => void save(e.currentTarget)}><Download size={16} /> Save it instead</button> : null}
        <button type="button" className="btn primary" disabled={!ready} onClick={(e) => void (share ? send : save)(e.currentTarget)}>{share ? <Send size={16} /> : <Download size={16} />} {ready || failed ? (share ? 'Send the file' : 'Save the file') : 'Getting it ready…'}</button>
      </div>
    </Sheet>
  );
}

/** Pick the file another device made. */
export function BringIn({ primary, onDone }: { primary?: boolean; onDone?: () => void }) {
  const toast = useToast(), once = useOnce(), input = useRef<HTMLInputElement>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const take = (file?: File) => once(async () => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const taken = await (await carry()).takeIn(await file.text());
      toast(`${taken.from ? `Joined with ${taken.from}.` : 'The file was brought in.'} ${taken.added > 0 ? `${taken.added === 1 ? '1 new entry' : `${num(taken.added)} new entries`}.` : 'Everything is up to date.'}`, 'success', taken.undo);
      onDone?.();
    } catch (problem) { setError(WRONG[(problem as { problem?: string }).problem ?? ''] ?? 'That did not work, and nothing was changed.'); }
    setBusy(false);
  });
  return (
    <>
      <input ref={input} type="file" hidden accept=".txt,.json,text/plain,application/json" aria-label="LifeXP file from your other device" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ''; }} />
      <button type="button" className={`btn ${primary ? 'primary' : ''}`} disabled={busy} onClick={() => input.current?.click()}><FileInput size={16} /> {busy ? 'Joining…' : 'Bring in a file'}</button>
      {error ? <p className="form-error wide" role="alert">{error}</p> : null}
    </>
  );
}

export function Devices({ demo }: { demo: boolean }) {
  const [sending, setSending] = useState(false), me = useLiveQuery(() => db.carried.get('me') as Promise<CarryMe | undefined>, []);
  const last = [me?.sentAt ? `Last sent ${when(me.sentAt)}.` : '', me?.tookAt ? `Last brought in ${when(me.tookAt)}${me.tookFrom ? `, from ${me.tookFrom}` : ''}.` : ''].filter(Boolean).join(' ');
  return (
    <section className="card" id="sync">
      <header className="card-head"><h2>Your other devices</h2></header>
      <p className="note">Move everything between your phone, tablet and computer with one file. What you added, changed or deleted on either is joined, and nothing is counted twice. No account, and nothing in between.</p>
      {demo ? <p className="note">You are looking at sample data, which cannot be sent. A file you bring in takes its place.</p> : null}
      {last ? <p className="note">{last}</p> : null}
      <div className="row-actions start">
        {demo ? null : <button type="button" className="btn" onClick={() => setSending(true)}><Send size={16} /> Send to a device</button>}
        <BringIn />
      </div>
      {sending ? <SendSheet onClose={() => setSending(false)} /> : null}
    </section>
  );
}
