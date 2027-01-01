import { Link } from 'react-router-dom';
import { ArrowRight, Check, DatabaseBackup, FileHeart, Gift, Import, Keyboard, Palette, TimerReset, WifiOff } from 'lucide-react';

const SOURCE = 'https://github.com/mbaffour/lifexp';

/** Pictures of the real app with its sample data, one for each look. Made by tools/shots.mjs. */
function Shot({ name, alt, wide = false, first = false }: { name: string; alt: string; wide?: boolean; first?: boolean }) {
  const [width, height] = wide ? [1280, 800] : [390, 780];
  return (
    <span className={`shot ${wide ? 'wide' : 'phone'}`}>
      {['light', 'dark'].map((look) => <img key={look} className={look} src={`${import.meta.env.BASE_URL}shots/${name}-${look}.webp`} alt={alt} width={width} height={height} loading={first ? 'eager' : 'lazy'} decoding="async" />)}
    </span>
  );
}

const STORIES: { title: string; words: string; points: string[]; shot: string; alt: string }[] = [
  {
    title: 'Habits that survive a bad day', shot: 'habits', alt: 'The Habits page with a streak and strength for each habit',
    words: 'Daily, three times a week, or every other day. Miss one and your strength dips a little. It never goes back to zero.',
    points: ['Days off for holidays and illness', 'Habits to break, with the money saved', 'Fix any past day'],
  },
  {
    title: 'The numbers you wonder about', shot: 'metric', alt: 'The analytics of one metric, with averages and a chart',
    words: 'Weight, sleep, mood, coffee, poops, or anything you name. See your averages, your usual times, and what tends to go together.',
    points: ['One tap for things you count', 'Patterns only when there is enough to go on', 'A clean page to print for a doctor'],
  },
  {
    title: 'Plans written the way you talk', shot: 'planner', alt: 'The Planner with to-dos for today',
    words: 'Type “bins every monday” and it repeats. What you did not get to waits quietly, and one tap moves it to today.',
    points: ['A timetable for any day', 'Timers that keep going when you leave', 'Focus sessions with breaks'],
  },
  {
    title: 'Worth looking back on', shot: 'review', alt: 'The Review page comparing this week with the last',
    words: 'Each week, month and year comes together on one page: what you did, what changed, and room for a few words of your own.',
    points: ['Compare with the time before', 'A picture to share, without private details', 'Your whole year at a glance'],
  },
];

const MORE = [
  [Keyboard, 'Quick add', 'Type “weight 181” or “focus 25” from any page.'],
  [Gift, 'Rewards you choose', 'XP turns into coins. You decide what they buy.'],
  [Import, 'Bring your history', 'Reads files from other apps, and any sheet with dates.'],
  [DatabaseBackup, 'Yours to take away', 'Back up everything, or export any list to a spreadsheet.'],
  [WifiOff, 'Works offline', 'Put it on your home screen and it opens like any app.'],
  [Palette, 'Quiet when you want', 'Eight looks, and a switch that hides the game completely.'],
  [TimerReset, 'Your day, your hours', 'Up late? The day ends when you say it does.'],
  [FileHeart, 'No judgement', 'It says what happened. It never scolds.'],
] as const;

export function Landing() {
  return (
    <main className="landing">
      <header className="landing-nav">
        <Link to="/" className="brand-block public"><span className="brand-mark">XP</span><strong>LifeXP</strong></Link>
        <nav>
          <Link to="/guide">Guide</Link>
          <a href={SOURCE} target="_blank" rel="noreferrer">GitHub</a>
        </nav>
        <Link className="btn small" to="/app">Open LifeXP</Link>
      </header>

      <section className="hero-section">
        <div className="hero-copy">
          <h1>Track your life. Level it up.</h1>
          <p>Habits, plans, time and the small numbers of your day, in one calm app that rewards you for showing up.</p>
          <div className="hero-actions">
            <Link className="btn primary" to="/app">Get started <ArrowRight size={18} /></Link>
            <Link className="btn" to="/app?sample">Try it with sample data</Link>
          </div>
          <ul className="hero-facts">{['Free', 'No account', 'Stays on your device'].map((fact) => <li key={fact}><Check size={15} strokeWidth={3} /> {fact}</li>)}</ul>
        </div>
        <div className="hero-shots">
          <Shot name="today-wide" alt="LifeXP on a computer, showing today's habits, quests and streak" wide first />
          <Shot name="today" alt="LifeXP on a phone, showing today's habits" first />
        </div>
      </section>

      {STORIES.map((story) => (
        <section key={story.title} className="story">
          <div>
            <h2>{story.title}</h2>
            <p>{story.words}</p>
            <ul>{story.points.map((point) => <li key={point}><Check size={16} strokeWidth={3} /> {point}</li>)}</ul>
          </div>
          <div className="story-shot"><Shot name={story.shot} alt={story.alt} /></div>
        </section>
      ))}

      <section className="section-band">
        <h2>The small things</h2>
        <ul className="more-grid">{MORE.map(([Mark, title, words]) => <li key={title}><Mark size={20} /><h3>{title}</h3><p>{words}</p></li>)}</ul>
      </section>

      <section className="privacy-section">
        <h2>Nobody else sees it</h2>
        <p>There is no account. What you log is kept in your browser, on your device, and leaves only when you save or send it yourself. To use another device too, pass it a file. That also means backups are up to you, so LifeXP reminds you.</p>
        <Link className="btn primary" to="/app">Get started <ArrowRight size={18} /></Link>
      </section>

      <footer className="landing-foot">
        <span>LifeXP</span>
        <Link to="/guide">Guide</Link><Link to="/feedback">Feedback</Link><a href={SOURCE} target="_blank" rel="noreferrer">Source on GitHub</a>
      </footer>
    </main>
  );
}
