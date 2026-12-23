import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { RankCrest } from '../components/RankCrest';
import { BarChart3, Code2, DatabaseBackup, Flame, LineChart, ListChecks, Lock, Sparkles, Timer, Trophy } from 'lucide-react';

const featureCards: Array<[string, string, typeof Flame]> = [
  ['Gamified habits', 'Complete habits, earn XP, keep streaks, and make boring consistency feel visible.', Flame],
  ['Planner quests', 'Build a timetable, attach to-dos, check off steps, and earn XP for following the plan.', ListChecks],
  ['Time tracking', 'Run timers, Pomodoros, focus sessions, manual entries, tags, and category summaries.', Timer],
  ['Life metrics', 'Track sleep, mood, water, caffeine, symptoms, weight, poop frequency, money, and custom data.', LineChart],
  ['Private storage', 'No accounts. No backend. Your data stays in IndexedDB until you export it.', Lock],
  ['Analytics', 'Charts, heatmaps, insights, weekly comparisons, and report-friendly summaries.', BarChart3],
  ['Portable data', 'Export JSON backups and CSVs so LifeXP never traps your history.', DatabaseBackup],
];

export function Landing() {
  return (
    <main className="landing">
      <header className="landing-nav">
        <Link to="/" className="brand-block public">
          <span className="brand-mark">XP</span>
          <strong>LifeXP</strong>
        </Link>
        <nav>
          <Link to="/guide">Guide</Link>
          <Link to="/feedback">Feedback</Link>
          <a href="https://github.com/mbaffour/lifexp" target="_blank" rel="noreferrer">GitHub</a>
        </nav>
      </header>

      <section className="hero-section">
        <div className="hero-copy">
          <p className="tagline">LifeXP</p>
          <h1>Track your life. Level it up.</h1>
          <p>
            Habits, plans, focus time and the small numbers of your day in one calm app. Every check earns XP, daily quests keep it
            fresh, and streaks forgive the odd missed day. Private by default: it all stays in your browser.
          </p>
          <div className="hero-actions">
            <Link className="btn primary" to="/app">Open LifeXP</Link>
            <Link className="btn" to="/guide">Read the guide</Link>
          </div>
          <div className="hero-links">
            <Link to="/feedback">Report a bug</Link>
            <Link to="/feedback">Request a feature</Link>
            <a href="https://github.com/mbaffour/lifexp" target="_blank" rel="noreferrer">
              <Code2 size={16} /> Source on GitHub
            </a>
          </div>
        </div>
        <motion.div className="hero-dashboard" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
          <div className="hero-dash-header">
            <RankCrest level={12} size={44} />
            <div>
              <strong>Level 12 · Tracker</strong>
              <small>540 XP to level 13</small>
            </div>
            <span className="coin">240 coins</span>
          </div>
          <div className="hero-xp"><span style={{ width: '68%' }} /></div>
          <div className="hero-grid">
            <div><Flame /><strong>9 day streak</strong><span>One freeze banked</span></div>
            <div><Timer /><strong>3h 20m</strong><span>Focused today</span></div>
            <div><ListChecks /><strong>2 of 3 quests</strong><span>Perfect day in reach</span></div>
            <div><Trophy /><strong>14 awards</strong><span>Gold in Habit hero</span></div>
          </div>
          <div className="mini-chart" aria-hidden="true">
            {[38, 70, 48, 86, 64, 92, 74].map((height, index) => <span key={index} style={{ height: `${height}%` }} />)}
          </div>
        </motion.div>
      </section>

      <section className="section-band">
        <div className="section-heading">
          <Sparkles size={28} />
          <h2>Built for messy, measurable real life</h2>
          <p>Research, gym consistency, reading, coding, to-do quests, timetable blocks, chores, finances, sleep, energy, caffeine, symptoms, and yes, tasteful body metrics.</p>
        </div>
        <div className="feature-grid">
          {featureCards.map(([title, copy, Icon]) => (
            <article key={String(title)} className="feature-card">
              <Icon size={22} />
              <h3>{title}</h3>
              <p>{copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="privacy-section">
        <div>
          <h2>Private by default. Exportable by design.</h2>
          <p>
            LifeXP runs entirely in your browser with IndexedDB. There is no remote backend, no account requirement, and no analytics pipeline
            collecting your personal logs. Export a full JSON backup or CSVs whenever you want.
          </p>
        </div>
        <Link className="btn primary" to="/app/backup">Open backup tools</Link>
      </section>
    </main>
  );
}
