import { useState, type CSSProperties } from 'react';
import { getLevelInfo, rankIndexForLevel, ranks } from '../utils/gamification';
import { crestArt, crestSpin } from '../utils/art';

/** The level on its rank's crest, a 3D model rendered in Blender (see tools/art). */
export function RankCrest({ level, size = 56, title, spin = false }: { level: number; size?: number; title?: string; spin?: boolean }) {
  const index = rankIndexForLevel(level);
  const label = title ?? `Level ${level}, ${ranks[index]}`;
  // The still crest is always underneath, so a spin that cannot load leaves it in place.
  const [phase, setPhase] = useState<'wait' | 'spin' | 'rest'>(() => (spin && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'wait' : 'rest'));
  return (
    <span className={`rank-crest ${phase}`} style={{ '--crest': `${size}px` } as CSSProperties} role="img" aria-label={label}>
      <img src={crestArt(index)} alt="" width={320} height={320} />
      {phase !== 'rest' ? <img className="crest-load" src={crestSpin(index)} alt="" onLoad={() => setPhase((now) => (now === 'wait' ? 'spin' : now))} onError={() => setPhase('rest')} /> : null}
      {phase === 'spin' ? <i style={{ backgroundImage: `url(${crestSpin(index)})` }} onAnimationEnd={() => setPhase('rest')} /> : null}
      <b style={level > 99 ? { fontSize: '0.24em' } : undefined}>{level}</b>
    </span>
  );
}

export function RankCrestFromXP({ totalXP, size }: { totalXP: number; size?: number }) {
  return <RankCrest level={getLevelInfo(totalXP).level} size={size} />;
}
