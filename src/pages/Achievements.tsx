import { Link } from 'react-router-dom';
import { Check, Images, Lock, Snowflake } from 'lucide-react';
import { useLifeData } from '../hooks/useLifeData';
import { useProgress } from '../hooks/useProgress';
import { FlameMark } from '../components/FlameMark';
import { Icon } from '../components/Icon';
import { NextUpRow } from '../components/NextUpRow';
import { medalArt } from '../utils/art';
import { RankCrest } from '../components/RankCrest';
import { ShareButton } from '../components/Share';
import { Rewards } from '../components/Rewards';
import { XPBar } from '../components/XPBar';
import { dateKey, prettyDate } from '../utils/dates';
import { num, plural, unitFor } from '../utils/format';
import { awardProgress, FLAMES, TIERS } from '../utils/progression';
import { ENOUGH } from '../share/ask';
import { LEVELS_PER_RANK, rankColors, ranks } from '../utils/gamification';

export function Achievements() {
  const data = useLifeData();
  const progress = useProgress(data);
  if (!data?.stats || !progress) return null;

  const { level, streak, tracks, ctx, flame, xpEnabled } = progress;
  const awards = data.achievements
    .map((achievement) => ({ achievement, progress: awardProgress(achievement, ctx) }))
    .sort((a, b) => Number(Boolean(b.achievement.unlockedAt)) - Number(Boolean(a.achievement.unlockedAt)) || (b.achievement.unlockedAt ?? '').localeCompare(a.achievement.unlockedAt ?? '') || (b.progress ? b.progress.value / b.progress.target : 0) - (a.progress ? a.progress.value / a.progress.target : 0) || a.achievement.xpReward - b.achievement.xpReward);
  const earned = awards.filter((a) => a.achievement.unlockedAt), toEarn = awards.filter((a) => !a.achievement.unlockedAt), unlocked = earned.length;
  const card = ({ achievement, progress: p }: (typeof awards)[number]) => {
    const isUnlocked = Boolean(achievement.unlockedAt);
    return (
      <article key={achievement.id} className={`award ${isUnlocked ? 'unlocked' : ''}`}>
        <span className="medal-sm"><Icon name={achievement.icon} size={20} /></span>
        <div>
          <strong>{achievement.name}</strong>
          <small>{achievement.description}</small>
          {isUnlocked ? (
            <small className="faint"><Check size={12} strokeWidth={3} /> {prettyDate(dateKey(achievement.unlockedAt!))}{xpEnabled ? ` · +${achievement.xpReward} XP` : ''}</small>
          ) : p ? (
            <>
              <span className="bar"><span style={{ width: `${(p.value / p.target) * 100}%` }} /></span>
              <small className="faint">{num(p.value)}/{num(p.target)}{xpEnabled ? ` · +${achievement.xpReward} XP` : ''}</small>
            </>
          ) : xpEnabled ? (
            <small className="faint">+{achievement.xpReward} XP</small>
          ) : null}
        </div>
        {isUnlocked ? <ShareButton what={achievement.name} ask={() => ({ kind: 'award', award: achievement })} /> : null}
      </article>
    );
  };
  const xpFromQuests = data.xpTransactions.filter((x) => x.sourceType === 'quest').reduce((s, x) => s + x.amount, 0);

  return (
    <main className="page">
      <section className={`card hero-progress ${xpEnabled ? '' : 'plain'}`}>
        {xpEnabled ? (
          <>
            <RankCrest level={level.level} size={104} />
            <div className="hero-progress-copy">
              <p className="eyebrow">{level.currentRank}</p>
              <h2>Level {level.level}</h2>
              {level.level > 1 ? <ShareButton what="your level" ask={() => ({ kind: 'level', xp: data.stats!.totalXP })} /> : null}
              <XPBar totalXP={data.stats.totalXP} />
            </div>
          </>
        ) : null}
        <dl className="hero-stats">
          <div><dt>Streak</dt><dd>{streak.current}<small> {unitFor(streak.current, 'days')}</small></dd></div>
          <div><dt>Best streak</dt><dd>{streak.best}<small> {unitFor(streak.best, 'days')}</small></dd></div>
          <div><dt>Freezes</dt><dd><Snowflake size={16} /> {streak.freezes}<small>/2</small></dd></div>
          {xpEnabled ? <div><dt>Coins</dt><dd>{num(data.stats.coins)}</dd></div> : null}
          <div><dt>Awards</dt><dd>{unlocked}<small>/{awards.length}</small></dd></div>
          {xpEnabled ? <div><dt>Quest XP</dt><dd>{num(xpFromQuests)}</dd></div> : null}
        </dl>
        {progress.nextUp ? <NextUpRow next={progress.nextUp} /> : null}
        <Link className="btn small share-all" to="/app/achievements/share"><Images size={16} /> Pictures to share</Link>
      </section>

      {xpEnabled ? <Rewards rewards={data.rewards} coins={data.stats.coins} xp={data.xpTransactions} /> : null}

      <section className="card">
        <header className="card-head"><h2>Flame</h2><span className="count">{flame.next ? `${plural(flame.next.min - streak.current, 'day')} to ${flame.next.name}` : 'Top flame'}</span>{streak.current >= ENOUGH ? <span className="push"><ShareButton what="your streak" ask={() => ({ kind: 'streak', current: streak.current, best: streak.best, active: progress.active, frozen: streak.frozenDays })} /></span> : null}</header>
        <ol className="flame-ladder">
          {FLAMES.map((f, index) => (
            <li key={f.id} className={`${index <= flame.index ? 'reached' : ''} ${index === flame.index ? 'current' : ''}`}>
              <span className={`flame flame-${f.id} ${index <= flame.index ? 'lit' : ''}`}><FlameMark stage={index} /></span>
              <strong>{f.name}</strong>
              <small>{f.min ? `${f.min} days` : 'Day one'}</small>
            </li>
          ))}
        </ol>
      </section>

      {xpEnabled ? <section className="card">
        <header className="card-head"><h2>Rank road</h2><span className="count">A new rank every {LEVELS_PER_RANK} levels</span></header>
        <ol className="rank-road" tabIndex={0} aria-label="Ranks, lowest first">
          {ranks.map((rank, index) => {
            const startLevel = index * LEVELS_PER_RANK + 1;
            const reached = level.rankIndex >= index;
            const currentRank = level.rankIndex === index;
            return (
              <li key={rank} className={`${reached ? 'reached' : ''} ${currentRank ? 'current' : ''}`}>
                <span className="road-crest" style={{ color: rankColors[index] }}>
                  {reached ? <RankCrest level={startLevel} size={44} title={`${rank}, from level ${startLevel}`} /> : <Lock size={16} />}
                </span>
                <strong>{rank}</strong>
                <small>Level {startLevel}</small>
              </li>
            );
          })}
        </ol>
      </section> : null}

      <section className="card">
        <header className="card-head"><h2>Mastery</h2><span className="count">Bronze, silver, gold, platinum</span></header>
        <div className="mastery-grid">
          {tracks.map((track) => {
            const floor = track.tier >= 0 ? track.thresholds[track.tier] : 0;
            const next = track.next;
            const pct = next ? Math.min(100, ((track.value - floor) / (next - floor)) * 100) : 100;
            return (
              <article key={track.id} className={`mastery tier-${track.tier}`}>
                <span className={`medal-sm ${track.tier >= 0 ? `medal-art tone-${track.tier}` : ''}`} style={track.tier >= 0 ? { backgroundImage: `url(${medalArt(track.tier)})` } : undefined}><Icon name={track.icon} size={20} /></span>
                <div>
                  <strong>{track.name}</strong>
                  <small>{track.tier >= 0 ? TIERS[track.tier] : 'Not started'} · {num(track.value)} {track.unit}</small>
                  <span className="bar"><span style={{ width: `${pct}%` }} /></span>
                  <small className="faint">{next ? `${num(next - track.value)} to ${TIERS[track.tier + 1]}` : 'Every tier reached'}</small>
                </div>
                {track.tier >= 0 ? <ShareButton what={`${track.name} mastery`} ask={() => ({ kind: 'tier', name: track.name, icon: track.icon, tier: track.tier, value: track.value, unit: track.unit })} /> : null}
                <span className="pips" aria-hidden="true">{TIERS.map((t, i) => <i key={t} className={i <= track.tier ? `on t${i}` : ''} />)}</span>
              </article>
            );
          })}
        </div>
      </section>

      <section className="card">
        <header className="card-head"><h2>Awards</h2><span className="count">{unlocked} of {awards.length} unlocked</span></header>
        <p className="note">Awards unlock by themselves when your logs meet them{xpEnabled ? ', and pay their XP once' : ''}.</p>
        {toEarn.length ? <><h3 className="award-part">Still to earn</h3><div className="award-grid">{toEarn.map(card)}</div></> : null}
        {earned.length ? <><h3 className="award-part">Earned</h3><div className="award-grid">{earned.slice(0, 3).map(card)}</div></> : null}
        {earned.length > 3 ? <details className="resting"><summary>{earned.length - 3} earned before</summary><div className="award-grid">{earned.slice(3).map(card)}</div></details> : null}
      </section>
    </main>
  );
}
