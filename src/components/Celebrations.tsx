import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Achievement, Settings } from '../types';
import type { Progress } from '../hooks/useProgress';
import { reachedTierIds, TIERS } from '../utils/progression';
import { ranks, rankIndexForLevel } from '../utils/gamification';
import { buzz, playChime } from '../utils/sound';
import { RankCrest } from './RankCrest';
import { Icon } from './Icon';

const KEY = 'lifexp.seen.v1';
type Seen = { level: number; tiers: string[]; awards: string[] };

interface Moment {
  kind: 'level' | 'award' | 'tier';
  level?: number;
  title: string;
  subtitle: string;
  icon?: string;
  also: string[];
}

function loadSeen(): Seen | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Seen) : null;
  } catch {
    return null;
  }
}
function saveSeen(seen: Seen) {
  try {
    localStorage.setItem(KEY, JSON.stringify(seen));
  } catch {
    /* storage full or blocked: celebrations simply repeat */
  }
}

/**
 * Compares what the logs have earned with what was last shown, and shows one
 * card per moment: a level, new awards and new mastery tiers merge into one.
 * The first run records the current state silently.
 */
export function Celebrations({ progress, achievements, settings }: { progress: Progress; achievements: Achievement[]; settings: Settings }) {
  const [moment, setMoment] = useState<Moment | null>(null);
  const level = progress.level.level;
  const tierIds = useMemo(() => reachedTierIds(progress.tracks), [progress.tracks]);
  const unlocked = useMemo(() => achievements.filter((a) => a.unlockedAt), [achievements]);

  useEffect(() => {
    const seen = loadSeen();
    const awardIds = unlocked.map((a) => a.id);
    if (!seen) {
      saveSeen({ level, tiers: tierIds, awards: awardIds });
      return;
    }
    const newAwards = unlocked.filter((a) => !seen.awards.includes(a.id));
    const newTiers = tierIds.filter((id) => !seen.tiers.includes(id));
    const leveled = level > seen.level;
    saveSeen({
      level: Math.max(level, seen.level),
      tiers: Array.from(new Set([...seen.tiers, ...tierIds])),
      awards: Array.from(new Set([...seen.awards, ...awardIds])),
    });
    if (!leveled && !newAwards.length && !newTiers.length) return;

    const tierLabels = newTiers.map((id) => {
      const [trackId, index] = id.split(':');
      const track = progress.tracks.find((t) => t.id === trackId);
      return `${track?.name ?? trackId}: ${TIERS[Number(index)]}`;
    });
    const awardLabels = newAwards.map((a) => a.name);

    let next: Moment;
    if (leveled) {
      const rankUp = rankIndexForLevel(level) > rankIndexForLevel(seen.level);
      next = {
        kind: 'level',
        level,
        title: rankUp ? `New rank: ${ranks[rankIndexForLevel(level)]}` : `Level ${level}`,
        subtitle: rankUp
          ? `You reached level ${level}.`
          : `${(progress.level.xpForThisLevel - progress.level.xpIntoLevel).toLocaleString()} XP to level ${level + 1}.`,
        also: [...awardLabels, ...tierLabels],
      };
    } else if (newAwards.length) {
      next = {
        kind: 'award',
        icon: newAwards[0].icon,
        title: newAwards.length === 1 ? newAwards[0].name : `${newAwards.length} awards unlocked`,
        subtitle: newAwards.length === 1 ? `${newAwards[0].description} +${newAwards[0].xpReward} XP` : `+${newAwards.reduce((s, a) => s + a.xpReward, 0)} XP in total`,
        also: [...(newAwards.length > 1 ? awardLabels : []), ...tierLabels],
      };
    } else {
      next = {
        kind: 'tier',
        icon: progress.tracks.find((t) => t.id === newTiers[0].split(':')[0])?.icon,
        title: tierLabels.length === 1 ? tierLabels[0] : `${tierLabels.length} mastery tiers reached`,
        subtitle: 'Mastery tiers grow with everything you log.',
        also: tierLabels.length > 1 ? tierLabels : [],
      };
    }
    // The seen-state lives in localStorage; queue the card after this sync with it.
    queueMicrotask(() => setMoment((current) => (current ? { ...current, also: Array.from(new Set([...current.also, next.title, ...next.also])) } : next)));
    if (settings.soundEnabled) playChime(next.kind === 'level' ? 'level' : 'award');
    buzz(next.kind === 'level' ? [18, 60, 18] : 14);
  }, [level, tierIds, unlocked, progress, settings.soundEnabled]);

  return (
    <AnimatePresence>
      {moment ? <CelebrationCard moment={moment} confetti={settings.confettiEnabled} onClose={() => setMoment(null)} /> : null}
    </AnimatePresence>
  );
}

const SPARK_COLORS = ['var(--accent)', 'var(--xp)', 'var(--streak)', 'var(--success)'];

function CelebrationCard({ moment, confetti, onClose }: { moment: Moment; confetti: boolean; onClose: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const sparks = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => ({
        x: Math.round(Math.cos((i / 22) * Math.PI * 2) * (90 + (i % 4) * 22)),
        y: Math.round(Math.sin((i / 22) * Math.PI * 2) * (70 + (i % 3) * 20)),
        color: SPARK_COLORS[i % SPARK_COLORS.length],
        delay: (i % 5) * 0.02,
      })),
    [],
  );
  useEffect(() => {
    button.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <motion.div className="celebrate-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        className="celebrate-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="celebrate-title"
        initial={{ opacity: 0, y: 24, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 320, damping: 24 }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="celebrate-art">
          {confetti ? (
            <div className="sparks" aria-hidden="true">
              {sparks.map((s, i) => (
                <i key={i} style={{ '--x': `${s.x}px`, '--y': `${s.y}px`, background: s.color, animationDelay: `${s.delay}s` } as CSSProperties} />
              ))}
            </div>
          ) : null}
          {moment.kind === 'level' && moment.level ? (
            <motion.div initial={{ rotate: -8, scale: 0.6 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }}>
              <RankCrest level={moment.level} size={96} />
            </motion.div>
          ) : (
            <motion.span className={`medal medal-${moment.kind}`} initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }}>
              <Icon name={moment.icon ?? 'Award'} size={40} />
            </motion.span>
          )}
        </div>
        <p className="eyebrow">{moment.kind === 'level' ? 'Level up' : moment.kind === 'award' ? 'Award unlocked' : 'Mastery'}</p>
        <h2 id="celebrate-title">{moment.title}</h2>
        <p className="celebrate-sub">{moment.subtitle}</p>
        {moment.also.length ? (
          <ul className="celebrate-also">
            {moment.also.slice(0, 5).map((item) => <li key={item}>{item}</li>)}
            {moment.also.length > 5 ? <li>and {moment.also.length - 5} more</li> : null}
          </ul>
        ) : null}
        <button ref={button} className="btn primary block" onClick={onClose}>Keep going</button>
      </motion.div>
    </motion.div>
  );
}
