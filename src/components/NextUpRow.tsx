import type { NextUp } from '../utils/progression';
import { fill } from '../utils/motion';
import { Icon } from './Icon';

export function NextUpRow({ next }: { next: NextUp }) {
  return (
    <div className="next-up">
      <span className="medal-sm"><Icon name={next.icon} size={18} /></span>
      <div>
        <small>Closest award</small>
        <strong>{next.name}</strong>
        <span className="bar"><span style={fill(next.pct)} /></span>
        <small>{next.detail}</small>
      </div>
      <span className="next-up-num">{next.value.toLocaleString()}/{next.target.toLocaleString()}</span>
    </div>
  );
}
