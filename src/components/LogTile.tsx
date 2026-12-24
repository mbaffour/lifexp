import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { isTap, logMetric } from '../utils/actions';
import { headline, isStool, type Subject } from '../utils/insights';
import type { MetricDefinition } from '../types';
import { Icon } from './Icon';
import { LogSheet } from './LogSheet';
import { useToast } from './Toast';

/** Log button for any metric: counted things take one tap, the rest open the sheet. */
export function LogButton({ metric, subject, className, children }: { metric: MetricDefinition; subject: Subject; className: string; children: ReactNode }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const tap = isTap(metric) && !isStool(metric.name);
  return (
    <>
      <button className={className} aria-label={`Log ${metric.name}`} title={`Log ${metric.name}`} onClick={async () => { if (!tap) return setOpen(true); const xp = await logMetric(metric, { value: 1 }); toast(xp ? `${metric.name} logged. +${xp} XP` : `${metric.name} logged.`, 'logged'); }}>{children}</button>
      {open ? <LogSheet metric={metric} last={subject.logs[subject.logs.length - 1]} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** One row on Today: the name opens its analytics, the plus logs it. */
export function LogTile({ metric, subject }: { metric: MetricDefinition; subject: Subject }) {
  const { value, note } = headline(subject);
  return (
    <div className="tap">
      <Link to={subject.path} className="tap-link">
        <span className="tap-icon" style={{ color: metric.color }}><Icon name={metric.icon} size={18} /></span>
        <span className="tap-text"><strong>{metric.name}</strong><small><b>{value}</b>{subject.way === 'event' && subject.goal === undefined ? null : ` ${note.toLowerCase()}`}</small></span>
      </Link>
      <LogButton metric={metric} subject={subject} className="tap-add"><Plus size={20} /></LogButton>
    </div>
  );
}
