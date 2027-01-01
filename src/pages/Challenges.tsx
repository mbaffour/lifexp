import { useState } from 'react';
import { CalendarClock, Check, Dices, RotateCcw, Trash2 } from 'lucide-react';
import { DareRow } from '../components/Challenges';
import { Icon } from '../components/Icon';
import { RowMenu } from '../components/RowMenu';
import { ShareButton } from '../components/Share';
import { Sheet } from '../components/Sheet';
import { useToast } from '../components/Toast';
import { GROUPS, type ChallengeIdea, type Group } from '../data/challenges';
import { useChallenge } from '../hooks/useChallenge';
import { useLifeData } from '../hooks/useLifeData';
import { useProgress } from '../hooks/useProgress';
import { dropChallenge, markChallenge, startChallenge } from '../utils/actions';
import { MOST, choices, finished, ideaOf, lengthOf, pickedFor, worth, type ChallengeState } from '../utils/challenges';
import { addDaysToKey, dateKey, dayMonth, prettyDate, todayKey } from '../utils/dates';
import { num, plural } from '../utils/format';
import { fill } from '../utils/motion';
import { buzz } from '../utils/sound';

/** What starting one means, before it is started. */
function IdeaSheet({ idea, xp, onClose }: { idea: ChallengeIdea; xp: boolean; onClose: () => void }) {
  const toast = useToast();
  const begin = async () => {
    const made = await startChallenge(idea);
    if (typeof made === 'string') { toast(made, 'warning'); return false; }
    buzz(14);
    toast(`${idea.title} is on. ${idea.count || idea.sum ? 'Your logs count from today.' : 'Today counts.'}`);
  };
  const how = idea.cells ? 'Tap a square when you have done it. A row, a column or a diagonal wins. There is no hurry.'
    : idea.sum ? `Your logs count by themselves, from today until ${dayMonth(addDaysToKey(todayKey(), idea.sum.within - 1))}.`
    : idea.count ? 'Your logs tick it by themselves. The days need not be in a row.'
    : 'Tick it once a day. Missing a day costs nothing. It waits for you.';
  const list = idea.list ?? idea.cells;
  return (
    <Sheet title={idea.title} icon={<Icon name={idea.icon} size={18} />} onClose={onClose} onSubmit={begin}>
      <p>{idea.text}</p>
      <p className="note">{how}</p>
      {list ? <ol className={`challenge-list ${idea.cells ? 'squares' : ''}`}>{list.map((item) => <li key={item}>{item}</li>)}</ol> : null}
      <div className="sheet-actions"><span className="note">{lengthOf(idea)}{xp ? ` · ${worth(idea)} XP` : ''}</span><button className="btn primary">Start</button></div>
    </Sheet>
  );
}

function Going({ state, xp, sound }: { state: ChallengeState; xp: boolean; sound: boolean }) {
  const toast = useToast(), { tick, collect } = useChallenge(sound), { row, idea } = state, today = todayKey(), yesterday = addDaysToKey(today, -1);
  const drop = async () => { const back = await dropChallenge(row); toast(`${idea.title} dropped.`, 'info', back); };
  const again = async () => { await dropChallenge(row); await startChallenge(idea); toast(`${idea.title} starts again today.`); };
  const marks = row.marks ?? [], byHand = !state.card && !state.byLogs, missed = byHand && !state.ready && row.date <= yesterday && !marks.includes(yesterday);
  const unit = idea.sum ? ` ${idea.sum.unit}` : state.card ? ' in a row' : ' days';
  return (
    <article className={`card challenge ${state.ready ? 'ready' : ''}`}>
      <header>
        <span className="row-icon"><Icon name={idea.icon} size={18} /></span>
        <div className="row-main"><strong>{idea.title}</strong><small>{num(state.value)} of {num(state.goal)}{unit}{state.ends && !state.over && !state.ready ? ` · until ${dayMonth(state.ends)}` : ''}</small></div>
        <RowMenu label={`More for ${idea.title}`} items={[
          ...(missed ? [{ label: 'I did yesterday too', icon: <CalendarClock size={16} />, onSelect: () => void markChallenge(row.id, yesterday, true) }] : []),
          { label: 'Start over', icon: <RotateCcw size={16} />, onSelect: () => void again() },
          { label: 'Drop it', icon: <Trash2 size={16} />, danger: true, onSelect: () => void drop() },
        ]} />
      </header>
      {state.card ? (
        <div className="bingo" role="group" aria-label={`${idea.title} card`}>
          {state.card.map(({ square, text, on, inLine }) => <button type="button" key={square} className={`${on ? 'on' : ''} ${inLine ? 'line' : ''}`} aria-pressed={on} onClick={() => { if (!on) buzz(10); void markChallenge(row.id, `${square}@${today}`, !on); }}>{text}</button>)}
        </div>
      ) : <>
        <p className="challenge-task">{state.ready ? 'Every day done.' : state.over ? `Time is up at ${num(state.value)} of ${num(state.goal)}. That still happened. Start over when you like.` : state.task}</p>
        {state.goal <= 15 && !idea.sum ? <div className="challenge-dots" role="img" aria-label={`${state.value} of ${state.goal} days done`}>{Array.from({ length: state.goal }, (_, i) => <i key={i} className={i < state.value ? 'on' : ''} />)}</div>
          : <span className="bar"><span style={fill((state.value / state.goal) * 100)} /></span>}
      </>}
      {state.ready ? <button type="button" className="btn xp" aria-label={`Finish ${idea.title}`} onClick={() => void collect(state)}>{xp ? `Claim ${state.xp} XP` : 'Finish'}</button>
        : byHand ? <button type="button" className={`btn ${state.today ? 'done' : ''}`} aria-pressed={state.today} aria-label={`${idea.title}, today`} onClick={() => void tick(state)}>{state.today ? <><Check size={16} /> Done today</> : 'Done today?'}</button>
        : state.byLogs && !state.over ? <p className="note">{state.today ? 'Today counts.' : 'Your logs tick this by themselves.'}</p> : null}
    </article>
  );
}

export function Challenges() {
  const data = useLifeData(), progress = useProgress(data), toast = useToast();
  const [group, setGroup] = useState<Group | ''>(''), [open, setOpen] = useState<ChallengeIdea | null>(null);
  if (!data?.settings || !progress) return null;
  const { challenges, input, xpEnabled: xp } = progress, sound = data.settings.soundEnabled, past = finished(data.quests), free = choices(data.quests, input);
  const shown = group ? free.filter((idea) => idea.group === group) : pickedFor(data.quests, input), full = challenges.length >= MOST;
  const counts = new Map<string, number>();
  past.forEach((row) => counts.set(row.key ?? '', (counts.get(row.key ?? '') ?? 0) + 1));
  const surprise = () => (full ? toast(`${MOST} at once is plenty. Finish or drop one first.`, 'warning') : setOpen(free[Math.floor(Math.random() * free.length)]));
  return (
    <main className="page challenges">
      <section className="card"><DareRow progress={progress} sound={sound} /></section>

      {challenges.length ? <section aria-label="Going on"><div className="challenge-grid going">{challenges.map((state) => <Going key={state.row.id} state={state} xp={xp} sound={sound} />)}</div></section> : null}

      <section className="card">
        <header className="card-head"><h2>{challenges.length ? 'Take on another' : 'Take one on'}</h2><button type="button" className="btn small push" onClick={surprise}><Dices size={16} /> Surprise me</button></header>
        <p className="note">{full ? `You have ${MOST} going. Finish or drop one to start another.` : 'Miss a day and nothing is lost. A challenge waits for you.'}</p>
        <div className="ideas tags" role="group" aria-label="Kind">
          {(['', ...GROUPS] as const).filter((name) => !name || free.some((idea) => idea.group === name)).map((name) => <button type="button" key={name} aria-pressed={group === name} onClick={() => setGroup(name)}>{name || 'Picked for today'}{name ? <small>{free.filter((idea) => idea.group === name).length}</small> : null}</button>)}
        </div>
        <div className="challenge-grid">
          {shown.map((idea) => (
            <button type="button" key={idea.key} className="challenge-idea" onClick={() => setOpen(idea)}>
              <span className="row-icon"><Icon name={idea.icon} size={18} /></span>
              <span className="row-main"><strong>{idea.title}</strong><small>{idea.text}</small><small className="faint">{lengthOf(idea)}{xp ? ` · ${worth(idea)} XP` : ''}{counts.get(idea.key) ? ` · Finished ${plural(counts.get(idea.key)!, 'time')}` : ''}</small></span>
            </button>
          ))}
        </div>
      </section>

      {past.length ? (
        <section className="card">
          <header className="card-head"><h2>Finished</h2><span className="count">{plural(past.length, 'challenge')}</span></header>
          <ul className="list">
            {past.slice(0, 30).map((row) => {
              const idea = ideaOf(row.key), end = dateKey(row.doneAt ?? row.date), icon = idea?.icon ?? 'Flag';
              return (
                <li key={row.id} className="row">
                  <span className="row-icon"><Icon name={icon} size={18} /></span>
                  <span className="row-main"><strong>{row.title}</strong><small>{prettyDate(end)}{xp ? ` · ${num(row.xpReward)} XP` : ''}</small></span>
                  <span className="row-side"><ShareButton what={row.title} ask={() => ({ kind: 'award', eyebrow: 'Challenge finished', award: { id: row.id, name: row.title, description: idea?.text ?? '', icon, condition: 'challenge', unlockedAt: row.doneAt, xpReward: row.xpReward } })} /></span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {open ? <IdeaSheet key={open.key} idea={open} xp={xp} onClose={() => setOpen(null)} /> : null}
    </main>
  );
}
