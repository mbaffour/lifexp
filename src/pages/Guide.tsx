import { Link } from 'react-router-dom';

const sections = [
  {
    title: 'What is LifeXP?',
    body: [
      'LifeXP is a privacy-first habit, time, planner, life metrics, and personal analytics tracker. The basic idea is simple: your real life already has quests, stats, streaks, bottlenecks, recovery days, and tiny wins. LifeXP gives you a clean place to see them.',
      'It is built for the serious stuff like research, writing, coding, finances, gym consistency, reading, routines, and focused work. It is also built for the ordinary but useful stuff: water, caffeine, sleep, mood, symptoms, weight, bathroom frequency, chores, screen time, and custom signals that only make sense to you.',
    ],
  },
  {
    title: 'Why I built it',
    body: [
      'Most tracking apps ask real life to be neater than it is. Some only care about habits. Some only care about fitness. Some are great for time tracking but awkward for body metrics. Some are beautiful until you want to export your data.',
      'LifeXP exists because a useful life tracker should be honest about the mess. A day can include a research block, a workout, a rough mood dip, three cups of coffee, one surprisingly productive coding sprint, laundry, a budget check-in, and yes, a quick note that your body is doing body things. That all belongs in the same personal map.',
    ],
  },
  {
    title: 'What you can track',
    body: [
      'You can track habits, to-do quests, daily timetable blocks, stopwatch sessions, Pomodoro sessions, focus sessions, routines, achievements, reviews, and flexible metrics. You choose what to start with, and two or three things is plenty. Everything else waits as an idea until you want it.',
      'The metric system is intentionally broad. Weight, poop frequency, sleep hours, bedtime, wake time, water intake, mood, energy, stress, focus, caffeine, alcohol, symptoms, medication, money spent, pages read, words written, coding hours, meditation, and custom metrics can all live side by side.',
      'In a hurry? Press Quick add, or Ctrl K on a keyboard, and type what happened, the way you would say it: did 2 loads of laundry, gave a presentation at lab meeting, ate twice and pooped once, weight 181, slept 7h30, call mum tomorrow at 5, focus 25. The box shows what it will do before you press Enter, and Undo is on the message that follows.',
      'Made a mistake? The round arrow at the top lists the last 50 things you did, each with its own Undo, and what you undid can be put back. It is still there after you close the app. You can also type undo in the box, or press Ctrl Z.',
      'Everything belongs to a category. Settings lets you rename them, change their colours, add your own, or remove one and move what was in it.',
    ],
  },
  {
    title: 'How habit tracking works',
    body: [
      'A habit can be for every day, for some days of the week, for a number of times a week, or for every few days. Give it an amount if it has one, such as 8 cups or 20 minutes. Tap to add, tap again to take it back. LifeXP only asks for a habit on the days it is due, and you can skip, pause, archive or delete it.',
      'The point is not to create a perfect streak machine. The point is to make consistency visible. Streaks, completion rates, history, and trends help you see which habits are becoming part of your actual life and which ones need a smaller next step. Strength climbs each time you do a habit and only dips when you miss, so one bad day never sets you back to zero. Going on holiday or feeling ill? Mark the days as time off and your streaks wait for you.',
      'You can also break a habit. LifeXP counts the days since, your best run and, if you like, the money saved. If you slip, log it with what set it off. You lose no XP, and your best run stays.',
      'Forgot something? Open any past day from Today or the Calendar to tick habits, add metrics and write a note. Past days count in your streaks and analytics, but earn no XP. Notes can be searched on the Calendar page.',
    ],
  },
  {
    title: 'How planner quests work',
    body: [
      'Type a to-do the way you would say it, such as Call the bank friday, or Bins every monday, and LifeXP understands the day and the repeat. An exclamation mark makes it high priority. A timetable block gives your day a shape, for today or any other day, and an empty day can copy an earlier one.',
      'To-dos from earlier days wait at the top as left over, and one tap moves them all to today. If something is not realistic anymore, move it, keep it for someday or skip it. The goal is to make planning feel like a flexible quest log, not a courtroom transcript.',
    ],
  },
  {
    title: 'How time tracking works',
    body: [
      'Start a timer, add time you already spent, or run a focus session with a break. Timers keep going when you leave the page or close the app. Started late? Move the start back. Forgot to stop? LifeXP asks when you really finished. Every entry can be edited.',
      'Time tracking is especially useful for questions like: How much research did I actually do this week? Am I spending enough time writing? Where did my evenings go? Do my coding sessions cluster around certain days? You do not need perfect data to get useful answers.',
    ],
  },
  {
    title: 'How life metrics work',
    body: [
      'The quickest way to keep a tally is “Tap to count” on Today. Press “Add or remove”, pick what you want to count, such as bathroom trips, coffees or sex, or write your own. Each gets a button, and one tap adds one, as often as it happens. Hold a button to add several at once or pick another time. “Add details” puts a time, a note or tags on the last one.',
      'Life metrics are flexible by design. Some metrics make sense once per day, like weight or sleep hours. Others make sense multiple times per day, like mood, symptoms, caffeine, water, or bathroom frequency. LifeXP supports event-style logs, daily summaries, or both.',
      'That means a poop can be logged each time, with its shape if you like, or entered as a daily total. Water can be logged cup by cup. Weight starts at your last weigh-in, so you only nudge it. If you forget, pick an earlier time and it goes on the right day. Mood can be checked throughout the day. Sleep can be compared with energy. The wording stays normal because this is private health and lifestyle data, not something to be weird about.',
    ],
  },
  {
    title: 'How XP and leveling work',
    body: [
      'LifeXP uses XP, levels, ranks, coins, quests, streaks, and achievements to make tracking more motivating. Completing habits, logging focused time, recording metrics, finishing planner quests, reviewing your day, writing down how a week went, and backing up your data can all become small wins.',
      'Every 10 XP also earns a coin. On the Progress page you decide what coins buy: a film night, a takeaway, a day out. You set the price, take the reward when you can afford it, and enjoy it.',
      'The Challenges page has dozens to take on. Some you tick once a day, some your logs tick by themselves, and bingo cards need four in a row. Up to five can go on at once. Missing a day costs nothing, and there is one small dare each day.',
      'The gamification is adjustable. You can turn off XP, sounds, confetti, or coins if you want a quieter analytics tool. The game layer is there to help momentum, not to boss you around.',
    ],
  },
  {
    title: 'How analytics and reviews work',
    body: [
      'Analytics are where the checkmarks turn into insight. Tap any metric or habit to see its averages, how it changed, its usual time and day, and what tends to go with it. The Analytics page puts everything you track side by side, with time by category, XP over time and an activity heatmap.',
      'The Review page looks back at a week, a month, a quarter, a half year, a year or any dates you pick. It shows what you did, how that compares with the time before, what stood out, and has room for your own words. You can print it, or share a picture. The picture never shows metrics, notes or habits to break.',
      'The Calendar can show all habits, one habit or one metric, by month or by year. Days with a stronger colour had more.',
      'The app is careful about wording. It should say a pattern appears associated with something, not that one thing magically caused another. Personal data is useful, but it should stay humble.',
      'Seeing a doctor? The health log, in the menu on the Review page, puts the metrics you choose on a plain page, with dates and times, to print or save as a PDF. It says what you logged and draws no conclusions.',
    ],
  },
  {
    title: 'How to export and back up your data',
    body: [
      'LifeXP should never trap your data. The Backup page can export a full JSON backup with your schema version, app version, profile, settings, habits, completions, time entries, to-dos, timetable blocks, metrics, achievements, XP transactions, quests, rewards, and reviews.',
      'You can also export individual CSV files for spreadsheet analysis. Imports show a preview before applying, support merge or replace mode, and create a safety backup before restore. If browser storage ever gets cleared, your backup is the lifeboat. Browsers can clear stored data when space runs low or after a long time away. LifeXP asks the browser to keep yours and reminds you to back up.',
      'Coming from another app? The Backup page can read CSV files laid out like Daylio or Loop Habit Tracker exports, or any sheet with a date column. You see what will come in first, and you can undo it.',
    ],
  },
  {
    title: 'Privacy and local storage',
    body: [
      'There are no accounts. Your data stays inside your browser unless you save or send it yourself.',
      'To use LifeXP on more than one device, open Settings and press Send to a device. It makes one file. Get it to your other device with AirDrop, Quick Share, a message to yourself or your cloud drive, and press Bring in a file there. What you added, changed or deleted on either is joined. Do the same the other way to bring both up to date. Running timers, the theme and sounds stay with each device. The file is not locked, so send it only to yourself.',
    ],
  },
  {
    title: 'How to request features',
    body: [
      'LifeXP is built to grow with real use. The Feedback page links to GitHub Issues for feature requests, UX improvements, questions, known issues, and the roadmap. Good feature requests explain the workflow, the pain point, and what a better version would let you do.',
    ],
  },
  {
    title: 'How to report bugs',
    body: [
      'Bug reports should include what happened, what you expected, the browser and device, and screenshots if possible. Please do not attach private exported data unless you anonymize it first.',
    ],
  },
  {
    title: 'Future plans',
    body: [
      'Future improvements could include deeper correlation tools, custom dashboard layouts, and more report templates.',
      'For now, the priority is the core promise: track your life, understand your patterns, keep your data, and make tiny actions feel visible.',
    ],
  },
];

export function Guide() {
  return (
    <main className="article-page">
      <nav className="landing-nav">
        <Link to="/" className="brand-block public">
          <span className="brand-mark">XP</span>
          <span>
            <strong>LifeXP</strong>
            <small>Track your life. Level it up.</small>
          </span>
        </Link>
        <Link className="btn ghost" to="/app">Launch LifeXP</Link>
      </nav>
      <article>
        <p className="micro">LifeXP guide</p>
        <h1>Why I Made LifeXP: Tracking My Life So I Can Level It Up</h1>
        <p className="lede">
          A privacy-first habit, time, planner, and life metrics tracker for people who want to understand
          where their days actually go.
        </p>
        <p className="lede">
          LifeXP was created to make personal tracking easier, more fun, and more honest. Tracking should produce insight,
          not just checkmarks, and motivation matters when real life gets noisy.
        </p>
        {sections.map((section) => (
          <section key={section.title}>
            <h2>{section.title}</h2>
            {section.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </section>
        ))}
        <p className="closing">Every tiny action counts. LifeXP helps you see them.</p>
      </article>
    </main>
  );
}
