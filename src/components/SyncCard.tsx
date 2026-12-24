import { useEffect, useState } from 'react';
import { Copy, KeyRound, MonitorSmartphone, RefreshCw } from 'lucide-react';
import { useOnce } from '../hooks/useOnce';
import { showCode } from '../sync/code';
import { DEFAULT_SERVER, broughtCode, joinLink, readServer } from '../sync/server';
import { syncNow, useSyncDevices, useSyncState } from '../sync/run';
import type { SyncState } from '../sync/track';
import { closeSheet } from '../utils/dom';
import { prettyDate } from '../utils/dates';
import { plural } from '../utils/format';
import { JoinForm, ServerField } from './JoinForm';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

const GUIDE = 'https://github.com/mbaffour/lifexp/tree/main/sync-server#readme';
const engine = () => import('../sync/engine');

const PROBLEMS: Record<NonNullable<SyncState['problem']>, string> = {
  offline: 'No connection. What you log is kept here and sent later.',
  server: 'The sync server has a problem. Trying again by itself; nothing is lost.',
  gone: 'This code no longer opens anything. It was changed, or the synced copy was erased. Your records here are safe.',
  full: 'The synced copy is full, so new records stay on this device.',
  update: 'Another device has a newer LifeXP. Reload this page to update.',
  long: 'One of your notes is too long to sync. Everything else is up to date.',
  unfinished: 'Your other device is still sending its records.',
};

const ago = (at: string, now: number) => { const minutes = Math.floor((now - Date.parse(at)) / 60000); return minutes < 1 ? 'just now' : minutes < 60 ? `${plural(minutes, 'minute')} ago` : minutes < 60 * 20 ? `${plural(Math.floor(minutes / 60), 'hour')} ago` : prettyDate(at); };

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 15000); return () => window.clearInterval(timer); }, []);
  return now;
}

/** The square code another phone can scan. */
function Square({ text }: { text: string }) {
  const [cells, setCells] = useState<{ size: number; path: string }>();
  useEffect(() => {
    let here = true;
    void import('qrcode-generator').then(({ default: qrcode }) => {
      const code = qrcode(0, 'M');
      code.addData(text);
      code.make();
      const size = code.getModuleCount();
      let path = '';
      for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) if (code.isDark(y, x)) path += `M${x + 3} ${y + 3}h1v1h-1z`;
      if (here) setCells({ size: size + 6, path });
    });
    return () => { here = false; };
  }, [text]);
  return cells ? <svg className="qr" viewBox={`0 0 ${cells.size} ${cells.size}`} role="img" aria-label="Square code to scan with your other device" shapeRendering="crispEdges"><path fill="#fff" d={`M0 0h${cells.size}v${cells.size}H0z`} /><path fill="#000" d={cells.path} /></svg> : <span className="qr" />;
}

function AddDevice({ state, onClose }: { state: SyncState; onClose: () => void }) {
  const toast = useToast();
  const copy = async (text: string, what: string) => { try { await navigator.clipboard.writeText(text); toast(`${what} copied.`); } catch { toast('Copying is blocked here. Select the code and copy it by hand.', 'warning'); } };
  return (
    <Sheet title="Add a device" onClose={onClose}>
      <p className="note">Point the camera of your other phone or tablet at this square.</p>
      <Square text={joinLink(state.code, state.server)} />
      <p className="note">Or open LifeXP there, go to Settings, choose “I have a code” and type this. Do it this way too if LifeXP is on that phone’s home screen.</p>
      <p className="sync-code" translate="no">{showCode(state.code)}</p>
      {state.server === DEFAULT_SERVER ? null : <p className="note">Server address: <b className="break">{state.server}</b></p>}
      <p className="note">Treat it like a password. Whoever has it can read and change your records. If every device is lost, only this code brings them back, so write it down somewhere safe.</p>
      <div className="sheet-actions">
        <button type="button" className="btn" onClick={() => copy(showCode(state.code), 'Code')}><Copy size={16} /> Copy code</button>
        <button type="button" className="btn primary" onClick={(e) => closeSheet(e.currentTarget)}>Done</button>
      </div>
    </Sheet>
  );
}

export function SyncCard({ demo, own }: { demo: boolean; own: boolean }) {
  const state = useSyncState(), devices = useSyncDevices(), now = useNow(), toast = useToast(), once = useOnce();
  const [joining, setJoining] = useState(() => Boolean(broughtCode())), [adding, setAdding] = useState(false), [asking, setAsking] = useState<'stop' | 'code' | 'erase' | null>(null);
  const [server, setServer] = useState(DEFAULT_SERVER), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const work = (job: () => Promise<void>, failed: string) => once(async () => {
    setBusy(true); setError('');
    try { await job(); setAsking(null); } catch (problem) { setError((problem as { problem?: string }).problem === 'offline' ? 'There is no answer. Check the connection and try again.' : failed); }
    setBusy(false);
  });

  const start = () => {
    const at = readServer(server);
    if (!at) return setError('Type the address of your sync server first.');
    return work(async () => { await (await engine()).turnOn(at); setAdding(true); }, 'That did not work, and nothing was changed. Check the address and try again.');
  };
  const rename = async () => { const name = window.prompt('What do you call this device?', devices.find((device) => device.id === `device:${state?.device}`)?.name ?? ''); if (name !== null) await (await engine()).nameDevice(name); };
  const others = devices.filter((device) => device.id !== `device:${state?.device}`);

  if (!state || (joining && state)) {
    return (
      <section className="card" id="sync">
        <header className="card-head"><h2>Sync between devices</h2></header>
        {joining ? <JoinForm own={own} start={state?.server} onDone={() => setJoining(false)} onCancel={() => setJoining(false)} /> : (
          <>
            <p className="note">Keep your phone, tablet and computer the same. No account: your records are locked with a code that only your devices have, so the server in between cannot read them.</p>
            {DEFAULT_SERVER ? null : <div className="settings-stack"><ServerField value={server} onChange={(value) => { setServer(value); setError(''); }} /><p className="note">Sync needs a small server of your own, which is free. <a href={GUIDE} target="_blank" rel="noreferrer">How to set it up</a></p></div>}
            {demo ? <p className="note">You are looking at sample data. Start with your own records first, or connect to a device that has them.</p> : null}
            {error ? <p className="form-error" role="alert">{error}</p> : null}
            <div className="row-actions start">
              {demo ? null : <button className="btn" disabled={busy} onClick={start}><MonitorSmartphone size={16} /> {busy ? 'Turning on…' : 'Turn on sync'}</button>}
              <button className="btn" disabled={busy} onClick={() => setJoining(true)}><KeyRound size={16} /> I have a code</button>
            </div>
          </>
        )}
      </section>
    );
  }

  const ASK = {
    stop: { words: 'This device keeps its records but no longer shares them. Your other devices are not affected.', button: 'Stop on this device', go: () => work(async () => { await (await engine()).turnOff(); toast('Sync is off on this device.', 'info'); }, 'That did not work. Try again in a moment.') },
    code: { words: 'For when a device is lost or someone saw the code. The old code stops working everywhere, and you connect your other devices again with the new one.', button: 'Make a new code', go: () => work(async () => { await (await engine()).changeCode(); setAdding(true); }, 'That did not work. Try again in a moment.') },
    erase: { words: 'The copy on the server is erased and sync stops on every device. The records on your devices stay.', button: 'Erase the synced copy', go: () => work(async () => { await (await engine()).turnOff(true); toast('The synced copy is erased. Your records are still here.', 'info'); }, 'That did not work, so nothing was erased. Try again in a moment.') },
  };
  const ask = asking ? ASK[asking] : null;
  return (
    <section className="card" id="sync">
      <header className="card-head"><h2>Sync between devices</h2><button className="btn small" disabled={state.problem === 'gone'} onClick={() => once(syncNow)}><RefreshCw size={15} /> Sync now</button></header>
      <p className={`note sync-state ${state.problem && state.problem !== 'offline' ? 'warn' : ''}`} role="status">
        {state.problem ? PROBLEMS[state.problem] : state.syncedAt ? `Up to date, checked ${ago(state.syncedAt, now)}.` : 'Sending your records for the first time…'}
      </p>
      {state.problem === 'gone' ? <div className="row-actions start"><button className="btn" onClick={() => setJoining(true)}><KeyRound size={16} /> Enter the new code</button></div> : (
        <>
          <ul className="device-list">
            <li><b>{devices.find((device) => device.id === `device:${state.device}`)?.name ?? 'This device'}</b><small>This device · <button className="link-btn" onClick={rename}>Rename</button></small></li>
            {others.sort((a, b) => b.seen.localeCompare(a.seen)).map((device) => <li key={device.id}><b>{device.name}</b><small>Seen {ago(device.seen, now)}</small></li>)}
          </ul>
          <div className="row-actions start"><button className="btn" onClick={() => setAdding(true)}><MonitorSmartphone size={16} /> Add a device</button></div>
        </>
      )}
      <details className="more-options"><summary>Stop, change the code or erase</summary>
        <div className="row-actions start">
          <button className="btn small" aria-pressed={asking === 'stop'} onClick={() => { setAsking('stop'); setError(''); }}>Stop on this device</button>
          <button className="btn small" aria-pressed={asking === 'code'} onClick={() => { setAsking('code'); setError(''); }}>New code</button>
          <button className="btn small" aria-pressed={asking === 'erase'} onClick={() => { setAsking('erase'); setError(''); }}>Erase the synced copy</button>
        </div>
        {ask ? <div className="hint-box"><p>{ask.words}</p>{error ? <p className="form-error" role="alert">{error}</p> : null}<div className="row-actions start"><button className="btn danger" disabled={busy} onClick={ask.go}>{busy ? 'One moment…' : ask.button}</button><button className="btn ghost" disabled={busy} onClick={() => setAsking(null)}>Cancel</button></div></div> : null}
      </details>
      {adding ? <AddDevice state={state} onClose={() => setAdding(false)} /> : null}
    </section>
  );
}
