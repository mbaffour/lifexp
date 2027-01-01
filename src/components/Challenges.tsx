import { Link } from 'react-router-dom';
import { Check, Plus, Shuffle } from 'lucide-react';
import type { Progress } from '../hooks/useProgress';
import { useOnce } from '../hooks/useOnce';
import { useChallenge } from '../hooks/useChallenge';
import { doDare, swapDare } from '../utils/actions';
import { DARE_XP } from '../utils/challenges';
import { num } from '../utils/format';
import { buzz, playChime } from '../utils/sound';
import { DoneCheck } from './DoneCheck';
import { Icon } from './Icon';
import { useToast } from './Toast';

/** One small dare, the same all day. */
export function DareRow({ progress, sound }: { progress: Progress; sound: boolean }) {
  const toast = useToast(), once = useOnce(), { dare, xpEnabled } = progress;
  const done = () => once(async () => {
    const result = await doDare(dare);
    if (sound && result.claimed) playChime('quest');
    buzz(14);
    toast(result.message, 'success');
  });
  return (
    <div className={`row dare ${dare.done ? 'is-done' : ''}`}>
      <span className="row-icon"><Icon name="Zap" size={18} /></span>
      <span className="row-main"><strong>{dare.title}</strong><small>Dare of the day{xpEnabled && !dare.done ? ` · +${DARE_XP} XP` : ''}</small></span>
      <span className="row-side">
        {dare.done ? <span className="quest-state" role="img" aria-label="Done"><Check size={16} strokeWidth={3} /></span> : <>
          {dare.swapped ? null : <button type="button" className="icon-btn" aria-label="Another dare" title="Another dare" onClick={() => void once(() => swapDare(dare))}><Shuffle size={17} /></button>}
          <button type="button" className="btn small" aria-label={`Done: ${dare.title}`} onClick={() => void done()}>Did it</button>
        </>}
      </span>
    </div>
  );
}

/** The challenges going on, on Today: what each asks for now, and one tap to tick it. */
export function TodayChallenges({ progress, sound }: { progress: Progress; sound: boolean }) {
  const { challenges, xpEnabled } = progress, { tick, collect } = useChallenge(sound);
  return (
    <section className="card today-challenges">
      <header className="card-head"><h2>Challenges</h2><Link className="link push" to="/app/challenges">{challenges.length ? 'See all' : <><Plus size={15} /> Pick one</>}</Link></header>
      {challenges.map((state) => (
        <div key={state.row.id} className={`row ${state.today && !state.ready ? 'is-done' : ''}`}>
          <span className="row-icon"><Icon name={state.idea.icon} size={18} /></span>
          <span className="row-main">
            <strong><Link to="/app/challenges">{state.idea.title}</Link></strong>
            <small>{state.ready ? 'Finished. Well done.' : state.over ? 'Time is up. Start again any day.' : state.card || state.byLogs ? `${num(state.value)} of ${num(state.goal)}${state.idea.sum ? ` ${state.idea.sum.unit}` : state.card ? ' in a row' : ' days'}` : state.task}</small>
          </span>
          <span className="row-side">
            {state.ready ? <button type="button" className="btn small xp" aria-label={`Finish ${state.idea.title}`} onClick={() => void collect(state)}>{xpEnabled ? `Claim ${state.xp}` : 'Finish'}</button>
              : state.card || state.byLogs || state.over ? null
              : <DoneCheck small of={state.row} done={state.today} name={state.idea.title} onTick={() => tick(state)} />}
          </span>
        </div>
      ))}
      <DareRow progress={progress} sound={sound} />
    </section>
  );
}
