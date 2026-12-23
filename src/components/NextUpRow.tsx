import type { NextUp } from '../utils/progression';
import { Icon } from './Icon';

export function NextUpRow({ next }: { next: NextUp }) {
  return (
    <div className="next-up">
      <span className="medal-sm"><Icon name={next.icon} size={18} /></span>
      <div>
        <small>Closest reward</small>
        <strong>{next.name}</strong>
        <span className="bar"><span style={{ width: `${Math.min(100, next.pct)}%` }} /></span>
        <small>{next.detail}</small>
      </div>
      <span className="next-up-num">{next.value.toLocaleString()}/{next.target.toLocaleString()}</span>
    </div>
  );
}
