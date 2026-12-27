import { getLevelInfo } from '../utils/gamification';
import { fill } from '../utils/motion';
import { Count } from './Count';

export function XPBar({ totalXP, compact = false }: { totalXP: number; compact?: boolean }) {
  const level = getLevelInfo(totalXP);
  const toNext = Math.max(0, level.nextLevelXP - totalXP);
  return (
    <div className={`xp-card ${compact ? 'compact' : ''}`} aria-label={`Level ${level.level}, ${Math.round(level.progress)} percent to next level`}>
      <div className="xp-meta">
        <strong><Count value={totalXP} /> XP</strong>
        <span><Count value={toNext} /> to level {level.level + 1}</span>
      </div>
      <div className="xp-track">
        <div className="xp-fill" style={fill(level.progress)} />
      </div>
      {!compact ? (
        <div className="xp-meta faint">
          {level.nextRank ? <span>{level.nextRank} at level {level.nextRankLevel}</span> : <span>Top rank</span>}
        </div>
      ) : null}
    </div>
  );
}
