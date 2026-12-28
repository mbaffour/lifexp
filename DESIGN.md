# LifeXP design

A calm personal tracker in the class of paid habit and planner apps. Neutral
surfaces, one accent colour, big plain numbers. Rewards are clear but quiet:
nothing glows, and the one burst of sparks (on level-ups and awards) can be
turned off in Settings.

## Tokens (`src/index.css`)

| Token | Use |
|:--|:--|
| `--accent` | The one main action on a view, and the person's own progress (XP bar, rings, charts). Set from Settings. |
| `--xp` / `--xp-soft` / `--xp-ink` | XP rewards: the `+40 XP` chips, claim buttons, unlocked awards. |
| `--streak` / `--streak-soft` | The daily streak and per-habit streaks. |
| `--steel` | Streak freezes. |
| `--streak-ink`, `--danger-ink`, `--steel-ink`, `--xp-ink` | The same colours for small text, which needs 4.5:1. |
| `--success` | Done: checks, finished quests. |
| `--danger` | Destructive actions. |
| `--bg`, `--surface`, `--surface-2`, `--surface-3`, `--surface-raised` | Page, cards, inputs and chips, tracks, menus and toasts. |
| `--text`, `--text-2`, `--text-3` | Reading, supporting, faint. |

`system` (Match device, the default) is light or dark as the device says. The
look is applied before the first paint, by the script in `index.html` and by
`src/utils/look.ts`, so change both together.

Themes (`light`, `dark`, `minimal` shown as Paper, `neon` shown as Midnight,
`forest`, `ocean`, `sunset`) only change the neutrals.

## Rules

- One primary button per view. Chosen tabs and segments are neutral, not accent.
- Sentence case. No uppercase labels, no gradients on surfaces, no glows.
- Lists are rows with hairlines inside one card. Actions a row does not need on
  its face go in its `⋯` menu (`RowMenu`).
- One tap logs: the round check (`.check`) on Today, Habits and Planner.
- The page title is in the top bar; a page does not repeat its own name.
- Icons are Lucide only.
- Days are local days. Turn a stored timestamp into a day with `dateKey()`, never
  with `.slice(0, 10)`, which gives the UTC day.
- Numbers read as English: use `num`, `unitFor`, `targetLabel` and `plural` (`src/utils/format.ts`), never `toLocaleString`. Read what is typed with `readNumber`, so "92,4" works.
- Dates read as English in the person's order: use `dayMonth`, `shortDay`, `longDay`, `prettyDate`, `daySpan` and `weekdayName` (`src/utils/dates.ts`), never `toLocaleDateString`. Money goes through `money()` (`src/utils/region.ts`).
- Units, clock, week, date order and currency are guessed from the browser's region once, for someone new. Nobody's settings change by themselves.
- A select shows what will be saved. If a default is worked out, work it out before it is shown. Look a category up with `categoryIn`, because new people start with nine and not nineteen.

## Quick add (`src/utils/quick.ts`)

Checked by `node tools/test-quick.mjs`.

- One box does everything: log, tick, plan, time, note, or go to a page. It opens with the button, Ctrl or ⌘ K, `/`, or `#/app?quick`.
- The row says exactly what Enter will do before it is pressed.
- Whatever is typed can always become a to-do, so nothing is lost.
- What is hidden or new can be started from here: "coffee" brings a hidden Caffeine back, "bloating 6" offers a new metric. A metric that takes words takes the words after its name.
- A log can be taken back from its own message. Use the `logged` toast for those.

## Import (`src/utils/importer.ts`)

Checked by `node tools/test-importer.mjs`.

- Daylio activities are things that happened, so they become metrics that count, never daily habits that then look missed.
- A thing they already have under nearly the same name is offered, never merged unasked. The same file twice adds nothing.

## Sync (`src/sync`)

Checked by `node tools/test-sync.mjs` and `node tools/test-sync-random.mjs`, which run several devices against the real server code.

- Never needed: the app works fully without it, and offline with it.
- Nothing readable leaves the device. Anything new that is sent goes through `lock`.
- Every write to a shared table is noted by `track.ts` in the same transaction, so writing code does not think about sync. A new table goes into `SHARED`; a new setting that belongs to the person goes into `SETTINGS`.
- Read and check inside one transaction. Records can change under you at any moment.
- Two devices, one record: joined field by field (`merge.ts`). Words are never thrown away.
- Totals are added up from the records after every arrival (`tidy.ts`), never sent. XP that is paid once must be in `ONCE`.
- Say plainly who can read what, and that the code is a password.

## Motion

Motion shows where something came from or went. If it does not, leave it out.

- 120 to 280 ms, `--ease` for arriving, `transform` and `opacity` only. (The progress ring and the tick draw a line, which is the one exception.) No bounce, no library.
- It never makes anyone wait: a tap shows at once and is saved behind it, and a new tap wins over a movement still going on.
- With reduced motion nothing moves. CSS is covered; anything in script asks `calm()` first.
- **Pages** (`App.tsx`, `turnPage`): the next page is fetched before the old one goes, so there is no loader in between. Tabs cross-fade; one habit, metric or day slides in and back out. Back returns to where the page was left.
- **Lists** (`Glide`): rows slide to a new place and fade when they come or go. After a tick the order holds for a moment (`useHeld`), so the next tap never lands on another row.
- **Sheets** (`useSheet`, or simply `Sheet`): up from the bottom, down again by Close, Escape, a tap beside it or a pull on the header. After something was typed or chosen, a pull only stretches it.
- **Numbers** that change through a tap use `Count`; bars use `fill()`; charts draw themselves once per page.
- Hover styles go in `@media (hover: hover)`, or they stick after a tap on a phone. Every button needs an `:active` state.

## Speed

- Pages load when they are opened, and the rest are fetched just after. Keep recharts out of the first download (`LazyCharts`).
- `useLifeData` is one shared copy of the records. A change reads only the rows it touched, and untouched tables keep the very same arrays, so what is worked out from them can be kept (`allMarks`, `asked`, `useProgress`). Never change these arrays or marks in place.

## Game layer (`src/utils/progression.ts`)

Everything is derived from the logs, so it cannot drift and restores with a backup.

- **Streak:** any logged action counts. One freeze is earned per 7 active days
  (up to 2) and covers one missed day. Today never breaks a streak.
- **Flame:** the streak flame changes at 7, 30 and 100 days (`FLAMES`). It is only a
  look: no XP. A stage reached again after a break is celebrated again.
- **Closest reward:** `nextUp` picks the one locked award or mastery tier with the
  highest share done. Today and Progress show only that one.
- **Habit streaks:** today never breaks one, and a skipped day or time off neither adds nor breaks. Weekly habits count in weeks.
- **Daily quests:** three per day, chosen by a date seed from a pool, one per
  kind of work where possible. Claiming one writes an XP transaction keyed
  `date:quest`, so it pays once and Undo reverses it. Finishing all three
  unlocks a perfect-day bonus; showing up on 5 days unlocks the weekly quest.
- **Awards:** the stored achievements unlock automatically when their
  condition is met, and pay their XP once.
- **Mastery:** six tracks with bronze, silver, gold and platinum tiers. No extra XP.
- **Celebrations:** level-ups, new awards and new tiers merge into one card per
  moment. What was already shown is kept in `localStorage` (`lifexp.seen.v1`).

## Habits (`src/utils/habits.ts`)

Checked by `node tools/test-habits.mjs`.

- **Ask only when due.** `isDue` decides. A habit that is not due can still be done.
- **Strength beside streak.** It dips on a miss and never resets. Totals never go down.
- **Each record keeps its own target,** so changing a habit does not rewrite the past. Old records without one count as done.
- **Habits to break** count days since. A slip starts the count again, takes no XP, keeps the best run, and is never called a failure.
- **Coming back** gets one card: time off, fill in days, or carry on. It counts the days and says nothing is lost.
- **A save runs once.** Forms save through `useOnce`, and anything that pays XP looks and pays in one transaction, so two quick taps cannot be paid twice.
- **Dates go through `isRealDay`** before they are saved or walked through. A field that acts while you type uses `DayInput`, because typing 2025 passes through the year 2.
- **Quests fit the person.** `fits` asks for the same kind of thing in the last two weeks. Someone brand new gets any.
- **Today's quests stay put** (`questPicks.ts`). What you do during the day never swaps one for another.
- **The day starts at the hour in Settings** (4 AM at first), so a log at 1 AM belongs to the evening before.
- Sheets put the focus on the field marked `data-focus`, so typing and Enter is enough.
- Holding a check for 650 ms fills a counted habit. Moving the finger away lets go. It is a shortcut only: taps and the row's menu do the same.

## Planner and time (`src/utils/todos.ts`, `src/utils/timer.ts`)

Checked by `node tools/test-todos.mjs`.

- **Left over, not overdue.** To-dos from earlier days sit at the top of Today, in grey, with one button that moves them all. No red and no counting of late days.
- **A repeat never comes back late.** The next date is always after today.
- **Quick add reads only the end of the line,** and says what it understood before anything is saved. A name is never damaged: what is not surely a day stays in it, and the row says so (`unreadDate`). A day that is over means its next time round. 9/20 follows the date format in Settings, unless only one reading is possible.
- **A to-do can have a time** (`dueTime`) and repeat every so many (`every`). Both are optional.
- **The timetable follows the person's day.** A block's date is the day it belongs to, so 1 AM sits after 11 PM and an end before the start is the next day. Sort with `byDayOrder`, count with `blockMinutes`, say it with `blockTimes`.
- **A repeating block is one record with a rule** (`src/utils/blocks.ts`). Its other days are worked out when read (`expandBlocks` in `useLifeData`) and saved only once something happens to them, always under the same id, so two devices agree. Changing one asks "only this one" or "this and later ones". Days that are over, done or changed by hand never change.
- **Timers live in local storage,** not in a page. `TimerBar` shows them everywhere and ends focus sessions when they should have ended, even if the app was closed.
- **Say it, do not block it.** An overlap is a line of text in the sheet, not a dialog.
- After four hours a timer asks when it really ended.
- Never fill in a number nobody gave, such as a focus score.

## Metrics and their analytics (`src/utils/insights.ts`)

The maths is pure and checked by `node tools/test-insights.mjs`. Keep these rules:

- **A day is one number.** What happens (`event`: coffees, poops) adds up. What is measured (`measure`: weight, mood) is averaged, never added. Daily totals (`daily`: sleep, pages) add up too.
- **Unknown is not zero.** A day with no poop logged counts as 0 only if something else was logged that day. A night with no sleep logged is left out. Today is left out of averages while it is still going.
- **Patterns need proof.** At least 10 days on each side, and a bar that rises with the number of pairs compared. Weight is left out, because a slow drift lines up with anything. Always say that together is not the same as because.
- **No verdicts.** Weight going up or down is stated the same way, with no praise, alarm or red and green.
- `+1` is only for things counted one at a time (`isTap`). Everything else opens the log sheet, which is the one place to log or edit.
- **A scale is words first** (`ScalePick`). One tap on a word is enough, the exact number stands below it, and the number is what is saved.
- **A number that looks like a slip is asked about once** (`oddReading`), in one plain line, with the likely number to tap. It is never refused.
- "Poop frequency" is shown as "Poops" and stays as it is in the database. Compare metric names with `nameKey`, show a value with `showValue`.
- Entries for a past day are saved with no XP, so filling in history never farms it.
- Metric cards use the metric's own colour mixed into the surface. Stool shapes are the only drawings besides Lucide icons.

## Review, calendar and rewards (`src/utils/review.ts`)

Checked by `node tools/test-review.mjs`.

- **Compare like with like.** A week that is still going is compared with the same days of the week before.
- **Count from the first record.** Someone who began in October did not miss January.
- **Arrows are grey.** More or less is said, never praised or blamed.
- **The shared picture is safe by default.** It never holds metrics, notes or habits to break, and habit names can be left off.
- **A calendar day is one colour, darker for more.** The number or words are always there too, so colour is never the only sign.
- **The person sets the price.** Coins only buy what they wrote down themselves. Nothing is for sale and nothing expires.
- With XP off, coins, levels, crests and rewards are not shown.
- `Icon` holds a fixed list. Add a name there before saving it in a record.
- Quarters and half years are named by their months. Up to 100 days are drawn by day, longer by month. The marks beside a habit are months once the whole period is over 62 days.
- Money leads with its total, everything else with its average.
- Today mentions one finished period at a time, the longest first.

## Sharing (`src/share`)

Checked by `node tools/test-share.mjs`.

- **A poster, not a screenshot.** One hero, wide margins, the subject's own colour, a small LifeXP mark, no web address.
- `ask.ts` says what is shared, `picture.ts` turns it into words and numbers, `draw.ts` lays it out. Add a kind in all three. Every kind has to work as Story, Square, Wide and Sticker.
- **Nothing private by accident.** Metrics are private unless their name is plainly everyday (water, steps, sleep). Those, habits to break and personal habits are only in a picture opened for exactly that thing. On the Share a picture page they come last, in words, with no preview. Notes are never in a picture.
- **Nothing thin.** Fewer than 3 days of data is not offered. People are only compared with their own past, never with others.
- The picture is made as soon as it is chosen, so Share opens straight from the tap. Where files cannot be shared, Save is the main button.
- Shape and look are remembered on the device. Hidden numbers and names are not: each picture starts with both shown.
- A sticker is white with a soft shadow on a see-through background, for any photo.
- Open it with `ShareButton` or `Share` from `components/Share.tsx`. The drawing code loads only then.

## Charts (`src/components/Charts.tsx`)

- `TimeChart` for values over time, `HeatCalendar` for activity by day, `ShareRing` for parts of one total (five at most, the rest as "Everything else").
- Point, tap or use the arrow keys to read a value. It shows in the figure above the chart, always in the same place.
- **Time is to scale.** A line parts at a long gap (`longGap`), with only a thin dashed line across it. A column nobody logged is a space, read as "Not logged".
- **Readings set the axis.** A goal far from them is named at the edge and does not flatten them.
- The dashed line is the average. On totals its value sits beside the total, never over the bars. No gradients, glow or second y-axis. Reduced motion turns the drawing-in off.
- Ideas came from looking at evilcharts.com, beui.dev, uiarc.dev and bencho.dev. No code from those sites is included.

## 3D art

- 3D is for rewards only: rank crests and earned medals. Charts, buttons and icons stay flat.
- Rendered in Blender by `tools/art/`. Transparent, no shadow, and readable in light and dark.
- A spin plays once, on a new rank or level, and lands on the still image. With reduced motion, or if the frames cannot load, only the still shows.
- The level number is live text over the crest, never part of the picture.

## Today
- What a person uses comes first: Quick log above the plan for people who log measures, and Start focus is the main button only for people who focus.
- Habits stand in the person's own order, under their own groups if they made any. A tick never moves the row under the thumb.
- Yesterday's open habits are one quiet line, asked once a day. Days of a "3 times a week" habit are never asked about.
- Somebody who only quits something sees their days without it, not an empty list. "Good day" counts the day and is never required. A slip is written down without blame, and the best run stays.
- Somebody who only measures things gets Quick log first, a count of what was logged, and no empty Habits card.
- Only what is rare stops the day with a card: a level, a flame of a week or more, gold and up. Other awards are a message, and never take the Undo of the log they came with.
- No average before there is a full day to average. A list of 8 or fewer has no search or filters.

## Order, tags and links
- Lists people arrange use `useArrange`: drag by the grip, or arrow keys on it. It scrolls near an edge, and saves when the row is let go.
- Tags are optional and never in the way of saving. They are the person's own words, so they are always treated as private in shared pictures.
- "What goes together" stays silent unless a link holds up. The tests in `tools/test-insights.mjs` use logs with no link in them and allow at most 1 in 20 to show anything. Wording says what happened together, never what causes what.
- Tapping a tag shows plain averages with it, the day after and without it (`tagEffects`), from 3 days each. It answers early, so it always says how many days it rests on and never claims a link.
- Stool shape is an effect of its own, beside how many there are.
- Deleting offers Undo. Only a whole metric with its entries asks first.
