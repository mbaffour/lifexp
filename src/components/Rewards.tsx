import { useState } from 'react';
import { Coins, Pencil, Plus, Trash2, Undo2 } from 'lucide-react';
import type { Reward, XPTransaction } from '../types';
import { removeReward, returnReward, saveReward, takeReward, type RewardDraft } from '../utils/actions';
import { useOnce } from '../hooks/useOnce';
import { addDaysToKey, dateKey, prettyDate, todayKey } from '../utils/dates';
import { plural } from '../utils/format';
import { buzz } from '../utils/sound';
import { closeSheet } from '../utils/dom';
import { Icon } from './Icon';
import { RowMenu } from './RowMenu';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

const IDEAS: RewardDraft[] = [
  { name: 'Fancy coffee', cost: 40, icon: 'Coffee' }, { name: 'Film night', cost: 60, icon: 'Clapperboard' }, { name: 'Takeaway', cost: 100, icon: 'UtensilsCrossed' },
  { name: 'A new book', cost: 150, icon: 'BookOpen' }, { name: 'A lie-in', cost: 50, icon: 'BedDouble' }, { name: 'A day out', cost: 400, icon: 'MapPin' },
];
const ICONS = ['Gift', 'Coffee', 'Clapperboard', 'UtensilsCrossed', 'BookOpen', 'BedDouble', 'MapPin', 'Gamepad2', 'Music', 'ShoppingBag', 'Bath', 'Plane'];

function RewardSheet({ reward, start, pace, onClose }: { reward?: Reward; start?: RewardDraft; pace: number; onClose: () => void }) {
  const toast = useToast(), first = reward ?? start;
  const [form, setForm] = useState({ name: first?.name ?? '', cost: String(first?.cost ?? 100), icon: first?.icon ?? 'Gift' }), [error, setError] = useState('');
  const cost = Math.round(Number(form.cost));
  const save = async () => {
    if (!form.name.trim()) { setError('Give it a name.'); return false; }
    if (!(cost >= 1 && cost <= 100000)) { setError('Pick a price of at least 1 coin.'); return false; }
    await saveReward({ name: form.name.trim(), cost, icon: form.icon }, reward);
    toast(reward ? 'Reward updated.' : `${form.name.trim()} is on your list.`);
    return true;
  };
  return (
    <Sheet title={reward ? 'Edit reward' : 'New reward'} onClose={onClose} onSubmit={save}>
      <label>What would you enjoy?<input data-focus="" value={form.name} placeholder="Film night" maxLength={60} onChange={(e) => { setError(''); setForm({ ...form, name: e.target.value }); }} /></label>
      <label>Price in coins<input type="number" inputMode="numeric" min="1" value={form.cost} onChange={(e) => { setError(''); setForm({ ...form, cost: e.target.value }); }} /></label>
      <p className="note" aria-live="polite">{cost > 0 && pace >= 1 ? `About ${plural(Math.max(1, Math.round(cost / pace)), 'day')} at the pace you earn now.` : 'Every 10 XP earns a coin.'}</p>
      <div className="icon-picks" role="group" aria-label="Icon">{ICONS.map((icon) => <button type="button" key={icon} className={form.icon === icon ? 'on' : ''} aria-pressed={form.icon === icon} aria-label={icon.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/ ?2$/, '')} onClick={() => setForm({ ...form, icon })}><Icon name={icon} size={18} /></button>)}</div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="sheet-actions">
        {reward ? <button type="button" className="btn danger" onClick={async (e) => { const button = e.currentTarget; await removeReward(reward); toast('Reward removed.', 'info'); closeSheet(button); }}><Trash2 size={16} /> Remove</button> : null}
        <button className="btn primary">Save</button>
      </div>
    </Sheet>
  );
}

/** Coins are worth what you say they are worth. */
export function Rewards({ rewards, coins, xp }: { rewards: Reward[]; coins: number; xp: XPTransaction[] }) {
  const toast = useToast(), today = todayKey(), [open, setOpen] = useState<{ reward?: Reward; start?: RewardDraft } | null>(null);
  const list = rewards.filter((row) => !row.archived).sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
  const taken = rewards.flatMap((reward) => reward.taken.map((item) => ({ ...item, reward }))).sort((a, b) => b.at.localeCompare(a.at));
  // Coins a day over the last two weeks, or since the first of them if that is more recent.
  const from = addDaysToKey(today, -13), recent = xp.filter((row) => dateKey(row.createdAt) >= from && row.amount > 0);
  const days = new Set(recent.map((row) => dateKey(row.createdAt))).size, pace = days ? recent.reduce((sum, row) => sum + row.amount, 0) / 10 / days : 0;
  const once = useOnce();
  const take = (reward: Reward) => once(async () => {
    if (!(await takeReward(reward))) return toast('Not enough coins yet.', 'warning');
    buzz(18);
    toast(`${reward.name}. You earned it. Enjoy.`);
  });
  const left = IDEAS.filter((idea) => !rewards.some((row) => row.name === idea.name)).slice(0, list.length ? 0 : 4);

  return (
    <section className="card rewards">
      <header className="card-head"><h2>Rewards</h2><span className="count coins"><Coins size={15} /> {plural(coins, 'coin')}</span><button className="btn small" onClick={() => setOpen({})}><Plus size={15} /> New reward</button></header>
      {!list.length ? <p className="note">Coins come with XP. Decide what they buy: something small you enjoy, at a price that feels fair.</p> : null}
      {left.length ? <div className="ideas">{left.map((idea) => <button type="button" key={idea.name} onClick={() => setOpen({ start: idea })}><Icon name={idea.icon} size={15} /> {idea.name}</button>)}</div> : null}
      {list.length ? (
        <ul className="list">
          {list.map((reward) => {
            const ready = coins >= reward.cost;
            return (
              <li key={reward.id} className="row reward">
                <span className="row-icon"><Icon name={reward.icon} size={18} /></span>
                <span className="row-main"><strong>{reward.name}</strong><small>{ready ? `${plural(reward.cost, 'coin')}${reward.taken.length ? `. Enjoyed ${plural(reward.taken.length, 'time')}` : ''}` : `${(reward.cost - coins).toLocaleString()} of ${plural(reward.cost, 'coin')} to go${pace >= 1 ? `, about ${plural(Math.max(1, Math.round((reward.cost - coins) / pace)), 'day')}` : ''}`}</small>{ready ? null : <span className="bar"><span style={{ width: `${(coins / reward.cost) * 100}%` }} /></span>}</span>
                <span className="row-side">
                  <RowMenu label={`More for ${reward.name}`} items={[{ label: 'Edit', icon: <Pencil size={16} />, onSelect: () => setOpen({ reward }) }, { label: 'Remove', icon: <Trash2 size={16} />, danger: true, onSelect: () => void removeReward(reward).then(() => toast('Reward removed.', 'info')) }]} />
                  <button className="btn small" disabled={!ready} aria-label={`Take ${reward.name} for ${plural(reward.cost, 'coin')}`} onClick={() => void take(reward)}>Take it</button>
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {taken.length ? (
        <details className="resting"><summary>Enjoyed so far ({taken.length})</summary>
          <ul className="list">{taken.slice(0, 20).map((item) => <li key={item.at + item.reward.id} className="row"><span className="row-main"><strong>{item.reward.name}</strong><small>{prettyDate(dateKey(item.at))} · {plural(item.cost, 'coin')}</small></span>{dateKey(item.at) === today ? <button className="btn small ghost" aria-label={`Give back ${item.reward.name}`} onClick={() => void returnReward(item.reward, item.at).then(() => toast('Coins returned.', 'info'))}><Undo2 size={15} /> Give back</button> : null}</li>)}</ul>
        </details>
      ) : null}
      {open ? <RewardSheet reward={open.reward} start={open.start} pace={pace} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}
