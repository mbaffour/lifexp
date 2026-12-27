import type { NextUp } from '../utils/progression';
import { Icon } from './Icon';
import { num } from '../utils/format';

export function NextUpRow({ next }: { next: NextUp }) {
  return (
    <div className="next-up">
      <span className="medal-sm"><Icon name={next.icon} size={18} /></span>
      <div>
        <small>Closest award</small>
        <strong>{next.name}</strong>
        <span className="bar"><span style={{ width: `${Math.min(100, next.pct)}%` }} /></span>
        <small>{next.detail}</small>
      </div>
      <span className="next-up-num">{num(next.value)}/{num(next.target)}</span>
    </div>
  );
}
