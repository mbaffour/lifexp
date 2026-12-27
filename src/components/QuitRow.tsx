import { useState } from 'react';
import { Link } from 'react-router-dom';
import { claimQuest } from '../db/lifexpDb';
import type { Habit, XPTransaction } from '../types';
import { milestoneClaim, milestoneName, milestoneXP, openMilestone, quitInfo, type HabitDays } from '../utils/habits';
import { isClaimed } from '../utils/progression';
import { unitFor } from '../utils/format';
import { Icon } from './Icon';
import { ShareButton } from './Share';
import { SlipSheet } from './HabitCheck';
import { useToast } from './Toast';

/** A habit being broken: the days since it last happened, and how far to the next milestone. */
export function QuitRow({ habit, marks, xp, xpEnabled }: { habit: Habit; marks: HabitDays; xp: XPTransaction[]; xpEnabled: boolean }) {
  const toast = useToast();
  const [slip, setSlip] = useState(false);
  const info = quitInfo(habit, marks), open = xpEnabled ? openMilestone(habit, info, (id) => isClaimed(xp, id)) : undefined;
  const last = info.reached[info.reached.length - 1] ?? 0, pct = info.next ? ((info.days - last) / (info.next - last)) * 100 : 100;
  const claim = async (days: number) => {
    const result = await claimQuest(milestoneClaim(habit, info, days), milestoneXP(days), `${milestoneName(days)} without ${habit.name}`);
    toast(result.message, result.claimed ? 'success' : 'info');
  };
  return (
    <li className="row quit-row">
      <span className="row-icon" style={{ color: habit.color }}><Icon name={habit.icon} size={18} /></span>
      <span className="row-main">
        <strong><Link to={`/app/habits/${habit.id}`}>{habit.name}</Link></strong>
        <span className="quit-days"><b>{info.days}</b> {unitFor(info.days, 'days')} without</span>
        <span className="bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
        <small>{info.next ? `Next: ${milestoneName(info.next)}` : 'Past every milestone'}{info.saved ? ` · ${info.saved.toLocaleString(undefined, { maximumFractionDigits: 2 })} saved` : ''}</small>
      </span>
      {open ? <button className="btn small xp" onClick={() => claim(open)}>Claim {milestoneXP(open)}</button> : null}
      <button className="btn small" onClick={() => setSlip(true)} aria-label={`I slipped on ${habit.name}`}>I slipped</button>
      {info.days ? <ShareButton what={`${info.days} ${unitFor(info.days, 'days')} without ${habit.name}`} ask={() => ({ kind: 'subject', range: 0, subject: { id: habit.id, name: habit.name, icon: habit.icon, color: habit.color, unit: 'slips', way: 'event', weight: false, stool: false, path: `/app/habits/${habit.id}`, days: [], logs: [], quit: info } })} /> : null}
      {slip ? <SlipSheet habit={habit} best={info.best} onClose={() => setSlip(false)} /> : null}
    </li>
  );
}
