import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { addDaysToKey, lastNDays, todayKey } from '../utils/dates';
import { headline, type Subject } from '../utils/insights';
import { Icon } from './Icon';

/** Three weeks at a glance. Columns for what is counted, a line for what is measured. */
function Spark({ subject }: { subject: Subject }) {
  const from = addDaysToKey(todayKey(), -20);
  const known = new Map(subject.days.filter((day) => day.date >= from).map((day) => [day.date, day.value]));
  const keys = lastNDays(21), values = [...known.values()];
  if (values.length < 2) return <div className="spark empty-spark" />;
  const line = subject.way === 'measure', top = Math.max(...values), low = line ? Math.min(...values) : 0, span = top - low || 1;
  const y = (value: number) => 34 - ((value - low) / span) * 28;
  return (
    <svg className="spark" viewBox="0 0 210 40" preserveAspectRatio="none" aria-hidden="true">
      {line
        ? <polyline points={keys.flatMap((key, i) => (known.has(key) ? [`${i * 10 + 5},${y(known.get(key) as number)}`] : [])).join(' ')} fill="none" stroke={subject.color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        : keys.map((key, i) => { const value = known.get(key), height = value ? Math.max(4, (value / span) * 34) : 2; return <rect key={key} x={i * 10 + 1.5} y={38 - height} width="7" height={height} rx="1.5" fill={value ? subject.color : 'var(--surface-3)'} />; })}
    </svg>
  );
}

export function SubjectCard({ subject, action }: { subject: Subject; action?: ReactNode }) {
  const { value, note } = headline(subject);
  return (
    <article className={`subject-card ${subject.days.length ? '' : 'is-new'}`} style={{ '--tone': subject.color } as CSSProperties}>
      <header><span className="tone-icon"><Icon name={subject.icon} size={18} /></span><h3><Link to={subject.path}>{subject.name}</Link></h3>{action}</header>
      <p className="subject-value">{value}</p>
      <p className="subject-note">{note}</p>
      {subject.days.length ? <Spark subject={subject} /> : null}
    </article>
  );
}
