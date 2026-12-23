import { motion } from 'framer-motion';
import { getLevelInfo } from '../utils/gamification';

export function XPBar({ totalXP, compact = false }: { totalXP: number; compact?: boolean }) {
  const level = getLevelInfo(totalXP);
  const toNext = Math.max(0, level.nextLevelXP - totalXP);
  return (
    <div className={`xp-card ${compact ? 'compact' : ''}`} aria-label={`Level ${level.level}, ${Math.round(level.progress)} percent to next level`}>
      <div className="xp-meta">
        <strong>{totalXP.toLocaleString()} XP</strong>
        <span>{toNext.toLocaleString()} to level {level.level + 1}</span>
      </div>
      <div className="xp-track">
        <motion.div
          className="xp-fill"
          initial={{ width: 0 }}
          animate={{ width: `${level.progress}%` }}
          transition={{ type: 'spring', stiffness: 90, damping: 18 }}
        />
      </div>
      {!compact ? (
        <div className="xp-meta faint">
          {level.nextRank ? <span>{level.nextRank} at level {level.nextRankLevel}</span> : <span>Top rank</span>}
        </div>
      ) : null}
    </div>
  );
}
