import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { claimQuest } from '../db/lifexpDb';
import { clearHabitDay, logClean } from '../utils/actions';
import { dateKey, todayKey } from '../utils/dates';
import type { Habit, XPTransaction } from '../types';
import { hoursSince, milestoneName, openMilestones, quitInfo, type HabitDays, type OpenMilestone } from '../utils/habits';
import { money } from '../utils/region';
import { unitFor } from '../utils/format';
import { Icon } from './Icon';
import { ShareButton } from './Share';
import { SlipSheet } from './HabitCheck';
import { useToast } from './Toast';

/** A habit being broken: the days since it last happened, and how far to the next milestone. */
export function QuitRow({ habit, marks, xp, xpEnabled }: { habit: Habit; marks: HabitDays; xp: XPTransaction[]; xpEnabled: boolean }) {
  const toast = useToast();
  const [slip, setSlip] = useState(false);
  const info = quitInfo(habit, marks), open = xpEnabled ? openMilestones(habit, info, xp)[0] : undefined;
  const last = info.reached[info.reached.length - 1] ?? 0, pct = info.next ? ((info.days - last) / (info.next - last)) * 100 : 100;
  const claim = async ({ id, days, xp: worth }: OpenMilestone) => {
    const result = await claimQuest(id, worth, `${milestoneName(days)} without ${habit.name}`);
    toast(result.message, result.claimed ? 'success' : 'info');
  };
  const today = todayKey(), mark = marks.get(today), slipped = Boolean(mark?.slips);
  // On the first day hours say more than "0 days", where the moment it began is known.
  const hours = !info.days && !slipped && dateKey(habit.createdAt) === info.from && info.from === today ? hoursSince(habit.createdAt) : undefined;
  const good = async () => {
    if (mark?.clean) return clearHabitDay(habit);
    await logClean(habit);
    toast(`A good day without ${habit.name}.`, 'logged');
  };
  return (
    <li className="row quit-row">
      <span className="row-icon" style={{ color: habit.color }}><Icon name={habit.icon} size={18} /></span>
      <span className="row-main">
        <strong><Link to={`/app/habits/${habit.id}`}>{habit.name}</Link></strong>
        <span className="quit-days">{info.days ? <><b>{info.days}</b> {unitFor(info.days, 'days')} without</> : slipped ? 'A new start tomorrow' : hours ? <><b>{hours}</b> {unitFor(hours, 'hours')} so far</> : <b>Day one</b>}</span>
        <span className="bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
        <small>{info.next ? `Next: ${milestoneName(info.next)}` : 'Past every milestone'}{info.saved ? ` · ${money(info.saved)} saved` : ''}</small>
      </span>
      {open ? <button className="btn small xp" onClick={() => claim(open)}>Claim {open.xp}</button> : null}
      <button className="btn small" onClick={() => setSlip(true)} aria-label={`I slipped on ${habit.name}`}>I slipped</button>
      {info.days ? <ShareButton what={`${info.days} ${unitFor(info.days, 'days')} without ${habit.name}`} ask={() => ({ kind: 'subject', range: 0, subject: { id: habit.id, name: habit.name, icon: habit.icon, color: habit.color, unit: 'slips', way: 'event', weight: false, stool: false, path: `/app/habits/${habit.id}`, days: [], logs: [], quit: info } })} /> : null}
      {slipped ? null : <button className={`btn small good-day ${mark?.clean ? 'on' : ''}`} aria-pressed={Boolean(mark?.clean)} aria-label={mark?.clean ? `A good day without ${habit.name}. Untick` : `Today is going well without ${habit.name}`} onClick={() => void good()}><Check size={15} strokeWidth={3} /> Good day</button>}
      {slip ? <SlipSheet habit={habit} best={info.best} onClose={() => setSlip(false)} /> : null}
    </li>
  );
}
