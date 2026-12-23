import { getLevelInfo, rankColors, rankIndexForLevel, ranks } from '../utils/gamification';

/** The level as a faceted crest, coloured by rank. */
export function RankCrest({ level, size = 56, title }: { level: number; size?: number; title?: string }) {
  const index = rankIndexForLevel(level);
  const color = rankColors[index];
  const label = title ?? `Level ${level}, ${ranks[index]}`;
  return (
    <svg className="rank-crest" viewBox="0 0 64 64" width={size} height={size} role="img" aria-label={label}>
      <path d="M32 2.5 58 17v30L32 61.5 6 47V17Z" fill={color} />
      <path d="M32 2.5 58 17 32 32 6 17Z" fill="#fff" opacity=".16" />
      <path d="M32 9.5 51.5 20.5v23L32 54.5 12.5 43.5v-23Z" fill="none" stroke="#fff" strokeOpacity=".38" strokeWidth="1.5" />
      <text x="32" y="39" textAnchor="middle" fontSize={level > 99 ? 15 : 19} fontWeight="750" fill="#fff" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {level}
      </text>
    </svg>
  );
}

export function RankCrestFromXP({ totalXP, size }: { totalXP: number; size?: number }) {
  return <RankCrest level={getLevelInfo(totalXP).level} size={size} />;
}
