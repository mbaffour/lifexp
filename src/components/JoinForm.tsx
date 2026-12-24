import { useState } from 'react';
import { useOnce } from '../hooks/useOnce';
import { broughtCode, forgetCode, DEFAULT_SERVER, readServer } from '../sync/server';
import { readCode, showCode } from '../sync/code';
import { useToast } from './Toast';

const WRONG: Record<string, string> = {
  offline: 'There is no answer. Check the connection and try again.',
  gone: 'Nothing is synced under this code. Check it, or look on your other device: the code may have been changed.',
  unfinished: 'Your other device is still sending its records. Leave LifeXP open there for a moment, then try again.',
  update: 'Your other device has a newer LifeXP. Reload this page to update, then try again.',
};

export function ServerField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label>Address of your sync server<input value={value} inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="lifexp-sync.you.workers.dev" onChange={(e) => onChange(e.target.value)} /></label>
  );
}

/** Connect this device with a code from another one. `own` is true when there are records here already. */
export function JoinForm({ own, start, onDone, onCancel }: { own: boolean; start?: string; onDone?: () => void; onCancel: () => void }) {
  const toast = useToast(), once = useOnce(), brought = broughtCode();
  const [text, setText] = useState(brought ? showCode(brought.code) : ''), [server, setServer] = useState(brought?.server || start || DEFAULT_SERVER), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const join = () => once(async () => {
    const code = readCode(text), at = readServer(server);
    if (!code) return setError(text.trim() ? 'That code is not quite right. It has 27 letters and numbers.' : 'Type the code from your other device.');
    if (!at) return setError('Type the address of your sync server. It starts with https://');
    setBusy(true); setError('');
    try {
      await (await import('../sync/engine')).join(at, code);
      forgetCode();
      toast('Connected. Your devices now share the same records.');
      onDone?.();
    } catch (problem) {
      const kind = (problem as { problem?: string }).problem ?? '';
      setError(WRONG[kind] ?? 'That did not work, and nothing was changed. Try again in a moment.');
    }
    setBusy(false);
  });
  return (
    <form className="settings-stack join-form" onSubmit={(e) => { e.preventDefault(); void join(); }}>
      <label>Sync code<textarea className="code-input" rows={2} value={text} autoFocus={!brought} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="ABCD-EFGH-…" onChange={(e) => { setText(e.target.value); setError(''); }} /></label>
      {DEFAULT_SERVER && !brought?.server && !start ? null : <ServerField value={server} onChange={(value) => { setServer(value); setError(''); }} />}
      <p className="note">{own ? 'What you logged here is kept and joined with what is there. ' : 'This device will show the same records as your other one. '}Only use a code from your own device: whoever has it can read your records.</p>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="row-actions start">
        <button className="btn primary" disabled={busy}>{busy ? 'Connecting…' : 'Connect'}</button>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => { forgetCode(); onCancel(); }}>Cancel</button>
      </div>
    </form>
  );
}
