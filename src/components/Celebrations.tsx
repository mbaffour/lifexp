import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Achievement, Settings } from '../types';
import type { Progress } from '../hooks/useProgress';
import { FLAMES, reachedTierIds, TIERS } from '../utils/progression';
import { ranks, rankIndexForLevel } from '../utils/gamification';
import { dateKey, todayKey } from '../utils/dates';
import { buzz, playChime } from '../utils/sound';
import { medalArt } from '../utils/art';
import { arrivedAt } from '../sync/track';
import { RankCrest } from './RankCrest';
import { FlameMark } from './FlameMark';
import { Icon } from './Icon';
import { Share } from './Share';
import { isPrivateAward, type ShareAsk } from '../share/ask';
import { Share2 } from 'lucide-react';
import { num } from '../utils/format';
import { useToast } from './Toast';

const KEY = 'lifexp.seen.v1';
/** `flame` is missing in records written before flame stages existed. */
type Seen = { level: number; tiers: string[]; awards: string[]; flame?: number };

interface Moment {
  kind: 'level' | 'award' | 'tier' | 'flame';
  flame?: { id: string; index: number };
  level?: number;
  tier?: number;
  title: string;
  subtitle: string;
  icon?: string;
  also: string[];
  share: ShareAsk;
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
 * Only what is rare stops the day with a card: a level, a flame of a week or more, gold and up.
 * The rest is a message, so it never stands between somebody and their next log.
 * The first run records the current state silently.
 */
export function Celebrations({ progress, achievements, settings }: { progress: Progress; achievements: Achievement[]; settings: Settings }) {
  const [moment, setMoment] = useState<Moment | null>(null), toast = useToast();
  const level = progress.level.level;
  const flameIndex = progress.flame.index;
  const tierIds = useMemo(() => reachedTierIds(progress.tracks), [progress.tracks]);
  const unlocked = useMemo(() => achievements.filter((a) => a.unlockedAt), [achievements]);

  useEffect(() => {
    const seen = loadSeen();
    const awardIds = unlocked.map((a) => a.id);
    if (!seen) {
      saveSeen({ level, tiers: tierIds, awards: awardIds, flame: flameIndex });
      return;
    }
    const newAwards = unlocked.filter((a) => !seen.awards.includes(a.id) && dateKey(a.unlockedAt!) === todayKey());
    const newTiers = tierIds.filter((id) => !seen.tiers.includes(id));
    const leveled = level > seen.level;
    // The stage follows the streak down as well, so a rebuilt streak is celebrated again.
    const newFlame = seen.flame !== undefined && flameIndex > seen.flame ? FLAMES[flameIndex] : null;
    saveSeen({
      level: Math.max(level, seen.level),
      tiers: Array.from(new Set([...seen.tiers, ...tierIds])),
      awards: Array.from(new Set([...seen.awards, ...awardIds])),
      flame: flameIndex,
    });
    // It was celebrated on the device it happened on.
    if (Date.now() - arrivedAt() < 4000) return;
    // With XP off the game stays quiet, and nothing is saved up for later.
    if (!settings.xpEnabled || (!leveled && !newAwards.length && !newTiers.length && !newFlame)) return;

    const tierLabels = newTiers.map((id) => {
      const [trackId, index] = id.split(':');
      const track = progress.tracks.find((t) => t.id === trackId);
      return `${track?.name ?? trackId}: ${TIERS[Number(index)]}`;
    });
    const awardLabels = newAwards.map((a) => a.name);
    const flameLabel = newFlame ? [`${newFlame.name}: ${newFlame.min}-day streak`] : [];

    const rare = leveled || (newFlame && newFlame.min >= 7) || newTiers.some((id) => Number(id.split(':')[1]) >= 2);
    if (!rare) {
      const names = [...flameLabel, ...awardLabels, ...tierLabels.map((label) => label.replace(': ', ', '))], xp = newAwards.reduce((sum, award) => sum + award.xpReward, 0);
      const words = `${newAwards.length && names.length === newAwards.length ? (names.length === 1 ? 'Award' : 'Awards') : names.length === newTiers.length ? 'Mastery' : 'New'}: ${names.slice(0, 2).join(' and ')}${names.length > 2 ? `, and ${names.length - 2} more` : ''}.`;
      queueMicrotask(() => toast(xp ? `${words} +${xp} XP` : words, 'award'));
      if (settings.soundEnabled) playChime('award');
      return;
    }
    let next: Moment;
    if (leveled) {
      const rankUp = rankIndexForLevel(level) > rankIndexForLevel(seen.level);
      next = {
        kind: 'level',
        share: { kind: 'level', xp: progress.level.currentFloor + progress.level.xpIntoLevel },
        level,
        title: rankUp ? `New rank: ${ranks[rankIndexForLevel(level)]}` : `Level ${level}`,
        subtitle: rankUp
          ? `You reached level ${level}.`
          : `${num(progress.level.xpForThisLevel - progress.level.xpIntoLevel)} XP to level ${level + 1}.`,
        also: [...flameLabel, ...awardLabels, ...tierLabels],
      };
    } else if (newFlame) {
      const after = FLAMES[flameIndex + 1];
      next = {
        kind: 'flame',
        share: { kind: 'streak', current: progress.streak.current, best: progress.streak.best, active: progress.active, frozen: progress.streak.frozenDays },
        flame: { id: newFlame.id, index: flameIndex },
        title: newFlame.name,
        subtitle: `${progress.streak.current} days in a row. ${after ? `${after.name} at ${after.min} days.` : 'This is the top flame.'}`,
        also: [...awardLabels, ...tierLabels],
      };
    } else if (newAwards.length) {
      next = {
        kind: 'award',
        // Several at once: the picture is of one that gives nothing away, if there is one.
        share: { kind: 'award', award: newAwards.find((award) => !isPrivateAward(award)) ?? newAwards[0] },
        icon: newAwards[0].icon,
        title: newAwards.length === 1 ? newAwards[0].name : tierLabels.length ? `${newAwards.length + tierLabels.length} unlocked` : `${newAwards.length} awards unlocked`,
        subtitle: newAwards.length === 1 ? `${newAwards[0].description} +${newAwards[0].xpReward} XP` : `+${newAwards.reduce((s, a) => s + a.xpReward, 0)} XP in total`,
        also: [...(newAwards.length > 1 ? awardLabels : []), ...tierLabels],
      };
    } else {
      const [trackId, tier] = newTiers.reduce((most, id) => (Number(id.split(':')[1]) > Number(most.split(':')[1]) ? id : most)).split(':'), track = progress.tracks.find((item) => item.id === trackId)!;
      next = {
        kind: 'tier',
        share: { kind: 'tier', name: track.name, icon: track.icon, tier: Number(tier), value: track.value, unit: track.unit },
        tier: Math.max(...newTiers.map((id) => Number(id.split(':')[1]))),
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
  }, [level, flameIndex, tierIds, unlocked, progress, settings.soundEnabled, settings.xpEnabled, toast]);

  return (
    moment ? <CelebrationCard key={moment.title} moment={moment} confetti={settings.confettiEnabled} onClose={() => setMoment(null)} /> : null
  );
}

const SPARK_COLORS = ['var(--accent)', 'var(--xp)', 'var(--streak)', 'var(--success)'];

function CelebrationCard({ moment, confetti, onClose }: { moment: Moment; confetti: boolean; onClose: () => void }) {
  const button = useRef<HTMLButtonElement>(null), [sharing, setSharing] = useState(false);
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
  useEffect(() => { button.current?.focus(); }, []);
  useEffect(() => {
    // Escape closes what is on top, and while a picture is being chosen that is not this card.
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && !document.querySelector('dialog[open]') && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="celebrate-backdrop" onClick={onClose}>
      <div
        className="celebrate-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="celebrate-title"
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
            <div className="pop">
              <RankCrest level={moment.level} size={136} spin />
            </div>
          ) : moment.flame ? (
            <span className={`pop flame flame-xl lit flame-${moment.flame.id}`}>
              <FlameMark stage={moment.flame.index} size={60} />
            </span>
          ) : (
            <span className={`pop medal medal-art tone-${moment.tier ?? 2}`} style={{ backgroundImage: `url(${medalArt(moment.tier ?? 2)})` }}>
              <Icon name={moment.icon ?? 'Award'} size={46} />
            </span>
          )}
        </div>
        <p className="eyebrow">{moment.kind === 'level' ? 'Level up' : moment.kind === 'award' ? 'Award unlocked' : moment.kind === 'flame' ? 'Your flame grew' : 'Mastery'}</p>
        <h2 id="celebrate-title">{moment.title}</h2>
        <p className="celebrate-sub">{moment.subtitle}</p>
        {moment.also.length ? (
          <ul className="celebrate-also">
            {moment.also.slice(0, 5).map((item) => <li key={item}>{item}</li>)}
            {moment.also.length > 5 ? <li>and {moment.also.length - 5} more</li> : null}
          </ul>
        ) : null}
        <div className="celebrate-actions">
          <button className="btn" aria-haspopup="dialog" onClick={() => setSharing(true)}><Share2 size={16} /> Share</button>
          <button ref={button} className="btn primary" onClick={onClose}>Keep going</button>
        </div>
      </div>
      {sharing ? <div onClick={(event) => event.stopPropagation()}><Share ask={moment.share} onClose={() => setSharing(false)} /></div> : null}
    </div>
  );
}
