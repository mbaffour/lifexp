import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Brain, Check, ChevronRight, Gift, Plus, Snowflake, Timer } from 'lucide-react';
import { TodayChallenges } from '../components/Challenges';
import { claimQuest } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { useHeld } from '../hooks/useHeld';
import { useProgress } from '../hooks/useProgress';
import { XPBar } from '../components/XPBar';
import { FlameMark } from '../components/FlameMark';
import { Icon } from '../components/Icon';
import { LogTile } from '../components/LogTile';
import { TallyCard } from '../components/Tally';
import { NextUpRow } from '../components/NextUpRow';
import { TimeChart } from '../components/LazyCharts';
import { ProgressRing } from '../components/ProgressRing';
import { RankCrest } from '../components/RankCrest';
import { useToast } from '../components/Toast';
import { NoteBox } from '../components/NoteBox';
import { HabitCheck } from '../components/HabitCheck';
import { Count } from '../components/Count';
import { DoneCheck } from '../components/DoneCheck';
import { Glide } from '../components/Glide';
import { QuitRow } from '../components/QuitRow';
import { TodayNudge } from '../components/TodayNudge';
import { dailySeries, firstRecord } from '../utils/analytics';
import { byGroup, quitInfo, allMarks, askLabel, contextOf, doneInWeek, isDue, isQuit, isTally, perWeek, streakOf, streakWords, doneDays } from '../utils/habits';
import { completeTodo, countersOf, finishBlock, moveTodos, quickMetrics, reopenBlock, reopenTodo, saveDayNote } from '../utils/actions';
import { blockTimes, byDayOrder } from '../utils/blocks';
import { spell, useFocus } from '../utils/timer';
import { Yesterday } from '../components/Yesterday';
import { HabitGroup } from '../components/HabitGroup';
import { dueOf, sortTodos } from '../utils/todos';
import { isCounter, subjectsOf } from '../utils/insights';
import { plural, unitFor } from '../utils/format';
import { fill } from '../utils/motion';
import { playChime } from '../utils/sound';
import { addDaysToKey, dateKey, prettyClock, todayKey, weekdayName } from '../utils/dates';
import type { Habit } from '../types';

export function Dashboard() {
  const data = useLifeData();
  const progress = useProgress(data);
  const toast = useToast();
  const [showAll, setShowAll] = useState(false), focus = useFocus();
  if (!data?.settings?.setupComplete || !data.stats || !progress) return null;

  const today = todayKey();
  const marks = allMarks(data.habits, data.habitCompletions), ctx = contextOf(data), dayOff = ctx.off.has(today);
  const markOf = (habit: Habit) => marks.get(habit.id)?.get(today);
  const tallies = data.habits.filter((habit) => habit.status === 'active' && isTally(habit)).sort((a, b) => (a.order ?? 1e6) - (b.order ?? 1e6) || a.createdAt.localeCompare(b.createdAt));
  const building = data.habits.filter((habit) => habit.status === 'active' && !isQuit(habit) && !isTally(habit)), breaking = data.habits.filter((habit) => habit.status === 'active' && isQuit(habit));
  const settled = (habit: Habit) => Boolean(markOf(habit)?.done || markOf(habit)?.skipped);
  const due = building.filter((habit) => markOf(habit)?.skipped || isDue(habit, marks.get(habit.id)!, today, ctx));
  const orderedHabits = [...due.filter((habit) => !settled(habit)), ...due.filter(settled)], resting = building.filter((habit) => !due.includes(habit));
  const habitsDone = due.filter((habit) => markOf(habit)?.done).length, habitsSettled = due.filter(settled).length;

  const groups = byGroup(due), grouped = groups.some(([name]) => name);
  const todos = data.todoItems.filter((todo) => dueOf(todo) === today && todo.status !== 'archived'), sorted = sortTodos(todos, today, dateKey), todayTodos = [...sorted.today, ...todos.filter((todo) => !sorted.today.includes(todo))];
  const leftOver = data.todoItems.filter((todo) => dueOf(todo) && dueOf(todo) < today && (todo.status === 'open' || todo.status === 'inProgress'));
  const todayBlocks = data.timetableBlocks.filter((block) => block.date === today).sort(byDayOrder);
  const planItems = todayBlocks.length + todayTodos.length;
  const planDone = todayBlocks.filter((b) => b.status !== 'planned').length + todayTodos.filter((t) => t.status === 'completed').length;

  const totalItems = due.length + planItems;
  const doneItems = habitsSettled + planDone;
  const dayPct = totalItems ? Math.round((doneItems / totalItems) * 100) : 0;

  const xpToday = data.xpTransactions.filter((xp) => dateKey(xp.createdAt) === today).reduce((sum, xp) => sum + xp.amount, 0);
  const minutesToday = data.timeEntries.filter((e) => dateKey(e.startTime) === today).reduce((s, e) => s + e.durationMinutes, 0);
  const series = dailySeries(7, data.xpTransactions, doneDays(data.habits, data.habitCompletions), data.timeEntries, data.metricLogs);
  const counters = countersOf(data.metricDefinitions), measures = quickMetrics(data.metricDefinitions.filter((metric) => !isCounter(metric)), data.metricLogs), tapMetrics = [...counters, ...measures];
  const subjects = new Map(subjectsOf({ ...data, habits: [], metricDefinitions: tapMetrics }).map((subject) => [subject.id, subject]));
  // What the person really uses comes first, and only somebody who focuses gets that as the main button.
  const recent = addDaysToKey(today, -13), logDays = new Set(data.metricLogs.filter((log) => log.date > addDaysToKey(today, -7)).map((log) => log.date)).size;
  const lately = data.timeEntries.filter((entry) => dateKey(entry.startTime) >= recent), focuses = !focus && lately.some((entry) => entry.timerMode === 'focus' || entry.timerMode === 'pomodoro');
  const logFirst = tapMetrics.length > 0 && (!planItems || logDays >= 3);
  const quits = breaking.map((habit) => ({ habit, info: quitInfo(habit, marks.get(habit.id)!) })).sort((a, b) => b.info.days - a.info.days), lead = totalItems || building.length ? undefined : quits[0];
  // Somebody who only measures things has no habits to finish, so the day counts what was logged.
  const measuring = !building.length && !breaking.length && tapMetrics.length + tallies.length > 0, logsToday = data.metricLogs.filter((log) => log.date === today), loggedTimes = logsToday.length + data.habitCompletions.filter((row) => row.date === today && !row.skipped && tallies.some((habit) => habit.id === row.habitId)).length, counting = measuring && !totalItems;
  const loggedToday = new Set(logsToday.map((log) => log.metricId)).size + tallies.filter((habit) => markOf(habit)?.count).length;
  const slippedToday = Boolean(lead && markOf(lead.habit)?.slips);
  const { streak, quests, perfect, weekly, level, flame } = progress;
  const questsDone = quests.filter((q) => q.done).length;

  const claim = async (claimId: string, xp: number, title: string, kind: 'quest' | 'perfect' = 'quest') => {
    const result = await claimQuest(claimId, xp, title);
    if (result.claimed && data.settings?.soundEnabled) playChime(kind === 'perfect' ? 'level' : 'quest');
    toast(result.message, result.claimed ? 'success' : 'info');
  };

  const streakLine = streak.activeToday
    ? `Today counts. ${streak.current} day${streak.current === 1 ? '' : 's'} and going.`
    : streak.current > 0
      ? streak.freezes
        ? `Log anything today to keep your ${streak.current}-day streak. A freeze covers you if you miss.`
        : `Log anything today to keep your ${streak.current}-day streak.`
      : 'Log anything today to start a streak.';

  const habitRow = (habit: Habit) => {
    const mark = markOf(habit), streak = streakOf(habit, marks.get(habit.id)!, ctx), times = perWeek(habit.frequency);
    const part = mark?.count && !mark.done;
    return (
      <li key={habit.id} className={`row ${mark?.done ? 'is-done' : ''} ${mark?.skipped ? 'is-skipped' : ''}`}>
        <span className="row-icon" style={{ color: habit.color }}><Icon name={habit.icon} size={18} /></span>
        <span className="row-main">
          <strong><Link to={`/app/habits/${habit.id}`}>{habit.name}</Link></strong>
          <small>
            {mark?.skipped ? 'Skipped today' : part ? `${mark.count} of ${habit.targetCount} ${unitFor(habit.targetCount, habit.unit)}` : mark?.done && mark.count > habit.targetCount && habit.targetCount > 1 ? `${mark.count} ${unitFor(mark.count, habit.unit)}, goal ${habit.targetCount}` : times ? `${doneInWeek(marks.get(habit.id)!, today, ctx)} of ${times} this week` : askLabel(habit)}
            {streak.current > 1 ? <span className="row-streak"> · {streakWords(streak)}</span> : null}
          </small>
        </span>
        {progress.xpEnabled && !mark?.done && habit.xpReward ? <span className="row-xp">+{habit.xpReward}</span> : null}
        <HabitCheck habit={habit} mark={mark} />
      </li>
    );
  };

  const tally = <TallyCard data={data} habits={tallies} marks={marks} counters={counters} subjects={subjects} />;
  const quickLog = measures.length ? (
    <section className="card">
      <header className="card-head">
        <h2>Quick log</h2>
        <Link className="link" to="/app/metrics">All metrics <ChevronRight size={15} /></Link>
      </header>
      <div className="tap-grid">
        {measures.map((metric) => <LogTile key={metric.id} metric={metric} subject={subjects.get(metric.id)!} />)}
      </div>
    </section>
  ) : null;

  return (
    <main className="page today">
      <div className="today-grid">
        <Glide as="div" className="today-main">
          <TodayNudge data={data} activeDays={progress.active.size} />
          <section className="card day-card">
            {lead ? (
              <ProgressRing value={lead.info.next ? Math.round((lead.info.days / lead.info.next) * 100) : 100} size={108} stroke={10} label={`${plural(lead.info.days, 'day')} without ${lead.habit.name}`}>
                <strong>{lead.info.days || (slippedToday ? 0 : 1)}</strong>
                <span>{lead.info.days || slippedToday ? unitFor(lead.info.days, 'days') : 'day one'}</span>
              </ProgressRing>
            ) : counting ? (
              <ProgressRing value={Math.min(100, Math.round((loggedToday / (tapMetrics.length + tallies.length)) * 100))} size={108} stroke={10} label={`${plural(loggedTimes, 'log')} today`}>
                <strong><Count value={loggedTimes} /></strong>
                <span>logged</span>
              </ProgressRing>
            ) : (
              <ProgressRing value={dayPct} size={108} stroke={10} label={`${dayPct}% of today done`}>
                <strong><Count value={dayPct} />%</strong>
                <span>today</span>
              </ProgressRing>
            )}
            <div className="day-copy">
              <h2>{lead ? (slippedToday ? 'A new start tomorrow' : lead.info.days ? `Without ${lead.habit.name}` : `Day one without ${lead.habit.name}`) : dayOff && doneItems >= totalItems ? 'A day off' : counting ? (loggedTimes ? `${plural(loggedToday, 'thing')} logged today` : 'Nothing logged yet today') : totalItems === 0 ? 'Nothing planned yet' : doneItems >= totalItems ? 'Everything done' : `${totalItems - doneItems} left today`}</h2>
              <p>{dayOff ? 'Nothing counts as missed today. Anything you log still counts.' : lead && !streak.activeToday ? (slippedToday ? `Your best is still ${plural(lead.info.best, 'day')}. That stays.` : 'Tick “Good day” to count today.') : streakLine}</p>
              <div className="day-facts">
                {progress.xpEnabled ? <span><b><Count value={xpToday} /></b> XP today</span> : null}
                {building.length ? <span><b>{habitsDone}</b>/{due.length} habits</span> : null}
                {minutesToday || lately.length ? <span><b>{spell(minutesToday)}</b> tracked</span> : null}
              </div>
            </div>
            <div className="day-actions">
              <Link className={`btn ${focuses ? 'primary' : ''}`} to="/app/focus"><Brain size={16} /> {focus ? 'Back to focus' : 'Start focus'}</Link>
              <Link className="btn" to="/app/time"><Timer size={16} /> Timer</Link>
            </div>
          </section>

          {counters.length || tallies.length ? tally : null}
          {measuring ? quickLog : null}
          {building.length || (!breaking.length && !measuring) ? <section className="card">
            <header className="card-head">
              <h2>Habits</h2>
              <span className="count">{habitsDone} of {due.length}</span>
              <Link className="link" to="/app/habits">Manage <ChevronRight size={15} /></Link>
            </header>
            <Yesterday habits={building} marks={marks} ctx={ctx} />
            {grouped ? groups.map(([name, own]) => <HabitGroup key={name} name={name || 'Any time'} done={own.filter((habit) => markOf(habit)?.done).length} of={own.length}><HabitRows habits={[...own.filter((habit) => !settled(habit)), ...own.filter(settled)]} row={habitRow} /></HabitGroup>)
              : orderedHabits.length ? <HabitRows habits={orderedHabits} limit={showAll ? undefined : 10} row={habitRow} /> : building.length ? <p className="note">{dayOff ? 'Day off, so nothing is due.' : 'Nothing due today.'}</p> : breaking.length ? null : (
              <Empty text="No habits yet. One small one is plenty." to="/app/habits" action="Add a habit" />
            )}
            {!grouped && !showAll && orderedHabits.length > 10 ? <button className="btn small" onClick={() => setShowAll(true)}>Show {orderedHabits.length - 10} more</button> : null}
            {resting.length ? <details className="resting"><summary>{resting.length} not due today</summary><ul className="list">{resting.map(habitRow)}</ul></details> : null}
          </section> : null}

          {breaking.length ? (
            <section className="card">
              <header className="card-head"><h2>Habits to break</h2></header>
              <ul className="list">{breaking.map((habit) => <QuitRow key={habit.id} habit={habit} marks={marks.get(habit.id)!} xp={data.xpTransactions} xpEnabled={progress.xpEnabled} />)}</ul>
            </section>
          ) : null}

          {counters.length || tallies.length ? null : tally}
          {logFirst && !measuring ? quickLog : null}

          <section className="card">
            <header className="card-head">
              <h2>Plan for today</h2>
              {planItems ? <span className="count">{planDone} of {planItems}</span> : null}
              <Link className="link" to="/app/planner">Planner <ChevronRight size={15} /></Link>
            </header>
            {leftOver.length ? <p className="left-over"><span>{plural(leftOver.length, 'to-do')} left over from earlier</span><button className="btn small" onClick={async () => { await moveTodos(leftOver, today); toast(`${plural(leftOver.length, 'to-do')} moved to today.`, 'info'); }}>Move to today</button></p> : null}
            {planItems ? (
              <Glide className="list">
                {todayBlocks.map((block) => {
                  const done = block.status === 'completed';
                  return (
                    <li key={block.id} className={`row ${done ? 'is-done' : ''} ${block.status === 'skipped' ? 'is-skipped' : ''}`}>
                      <span className="row-time">{prettyClock(block.startTime)}</span>
                      <span className="row-main">
                        <strong>{block.title}</strong>
                        <small>{blockTimes(block)}{block.status === 'skipped' ? ' · skipped' : ''}</small>
                      </span>
                      {progress.xpEnabled && !done ? <span className="row-xp">+{block.xpReward}</span> : null}
                      <DoneCheck of={block} done={done} name={block.title} disabled={block.status === 'skipped'} onTick={async () => { if (done) { await reopenBlock(block); toast(`${block.title} is open again.`, 'info'); } else toast(`${block.title} done. +${await finishBlock(block, 'completed')} XP`); }} />
                    </li>
                  );
                })}
                {todayTodos.map((todo) => {
                  const done = todo.status === 'completed';
                  return (
                    <li key={todo.id} className={`row ${done ? 'is-done' : ''}`}>
                      <span className={`row-flag p-${todo.priority}`} aria-hidden="true" />
                      <span className="row-main">
                        <strong>{todo.title}</strong>
                        <small>
                          {todo.checklist.length ? `${todo.completedChecklist.length}/${todo.checklist.length} steps · ` : ''}
                          {todo.dueTime ? `${prettyClock(todo.dueTime)} · ` : ''}
                          {todo.priority === 'normal' ? 'To-do' : `${todo.priority[0].toUpperCase()}${todo.priority.slice(1)} priority`}
                        </small>
                      </span>
                      {progress.xpEnabled && !done ? <span className="row-xp">+{todo.xpReward}</span> : null}
                      <DoneCheck of={todo} done={done} name={todo.title} onTick={async () => { if (done) { await reopenTodo(todo); toast(`${todo.title} is open again.`, 'info'); } else toast(`${todo.title} done. +${await completeTodo(todo)} XP`); }} />
                    </li>
                  );
                })}
              </Glide>
            ) : leftOver.length ? null : (
              <Empty text="No blocks or to-dos for today." to="/app/planner" action="Plan the day" />
            )}
          </section>

          {logFirst || measuring ? null : quickLog}

          <section className="card">
            <header className="card-head"><h2>Note for today</h2><Link className="link" to={`/app/day/${addDaysToKey(today, -1)}`}>Yesterday <ChevronRight size={15} /></Link></header>
            <NoteBox key={today} onSave={(text) => saveDayNote(today, { text })} text={data.dayNotes.find((note) => note.date === today)?.text ?? ''} label="How is today going?" rows={2} />
          </section>
        </Glide>

        <aside className="today-aside">
          {progress.xpEnabled ? <Link to="/app/achievements" className="card level-card">
            <RankCrest level={level.level} size={56} />
            <div className="level-copy">
              <p className="eyebrow">{level.currentRank}</p>
              <h2>Level {level.level}</h2>
            </div>
            <XPBar totalXP={data.stats.totalXP} />
            {progress.nextUp ? <NextUpRow next={progress.nextUp} /> : null}
          </Link> : null}

          <TodayChallenges progress={progress} sound={Boolean(data.settings?.soundEnabled)} />

          {progress.xpEnabled ? <section className="card">
            <header className="card-head">
              <h2>Daily quests</h2>
              <span className="count">{questsDone} of {quests.length}</span>
            </header>
            <ul className="quests">
              {quests.map((quest) => (
                <li key={quest.key} className={`quest ${quest.claimed ? 'claimed' : quest.done ? 'ready' : ''}`}>
                  <span className="quest-icon"><Icon name={quest.icon} size={17} /></span>
                  <span className="quest-main">
                    <strong>{quest.title}</strong>
                    <span className="bar"><span style={fill((quest.progress / quest.target) * 100)} /></span>
                  </span>
                  {quest.claimed ? (
                    <span className="quest-state"><Check size={16} strokeWidth={3} /></span>
                  ) : quest.done ? (
                    <button className="btn small xp" onClick={() => claim(quest.claimId, quest.xp, quest.title)}>Claim {quest.xp}</button>
                  ) : (
                    <span className="quest-state">{quest.progress}/{quest.target}</span>
                  )}
                </li>
              ))}
              <li className={`quest bonus ${perfect.claimed ? 'claimed' : perfect.ready ? 'ready' : ''}`}>
                <span className="quest-icon"><Gift size={17} /></span>
                <span className="quest-main">
                  <strong>Perfect day</strong>
                  <small>Finish all three for a bonus</small>
                </span>
                {perfect.claimed ? (
                  <span className="quest-state"><Check size={16} strokeWidth={3} /></span>
                ) : perfect.ready ? (
                  <button className="btn small xp" onClick={() => claim(perfect.claimId, perfect.xp, 'Perfect day', 'perfect')}>Claim {perfect.xp}</button>
                ) : (
                  <span className="quest-state">+{perfect.xp}</span>
                )}
              </li>
            </ul>
            <div className={`weekly ${weekly.claimed ? 'claimed' : ''}`}>
              <div>
                <p className="eyebrow">This week</p>
                <strong>{weekly.title}</strong>
              </div>
              {weekly.claimed ? (
                <span className="quest-state"><Check size={16} strokeWidth={3} /></span>
              ) : weekly.done ? (
                <button className="btn small xp" onClick={() => claim(weekly.claimId, weekly.xp, weekly.title)}>Claim {weekly.xp}</button>
              ) : (
                <span className="quest-state">{weekly.progress}/{weekly.target}</span>
              )}
            </div>
          </section> : null}

          <section className="card streak-card">
            <header className="card-head">
              <h2>Streak</h2>
              {streak.freezes ? <span className="freeze-pill" title="A freeze covers one missed day"><Snowflake size={13} /> {streak.freezes} freeze{streak.freezes > 1 ? 's' : ''}</span> : null}
            </header>
            <div className="streak-hero">
              <span className={`flame flame-${flame.id} ${streak.activeToday ? 'lit' : ''}`}><FlameMark stage={flame.index} /></span>
              <div>
                <strong>{streak.current}</strong>
                <span>{streak.current ? `${unitFor(streak.current, 'days')} · ${flame.name}` : 'days. Log one thing to light it.'}</span>
              </div>
            </div>
            <div className="week-dots" role="list" aria-label="This week">
              {streak.weekDays.map((d) => (
                <span
                  key={d.date}
                  role="listitem"
                  className={`wd ${d.active ? 'on' : ''} ${d.frozen ? 'frozen' : ''} ${d.isToday ? 'today' : ''} ${d.future ? 'future' : ''}`}
                  aria-label={`${d.date}${d.active ? ': active' : d.frozen ? ': covered by a freeze' : ''}`}
                >
                  <i>{d.frozen ? <Snowflake size={11} /> : d.active ? <Check size={11} strokeWidth={3.5} /> : null}</i>
                  <small>{weekdayName(d.date, 'letter')}</small>
                </span>
              ))}
            </div>
            <p className="note">{flame.next ? `${flame.next.name} at ${flame.next.min} days. ` : 'The top flame. '}Every 7 active days earns a freeze, up to 2.</p>
          </section>

          <section className="card">
            <header className="card-head">
              <h2>{progress.xpEnabled ? 'XP' : 'Habits'} this week</h2>
            </header>
            <TimeChart data={series.map((d) => ({ date: d.date, value: progress.xpEnabled ? d.xp : d.habits }))} kind="bars" unit={progress.xpEnabled ? 'XP' : 'done'} height={150} sum since={firstRecord(data.habitCompletions.map((row) => row.date), data.metricLogs.map((log) => log.date), data.xpTransactions.map((xp) => dateKey(xp.createdAt)))} />
          </section>
        </aside>
      </div>
    </main>
  );
}

/** The habits of today, what is left first. */
function HabitRows({ habits, limit, row }: { habits: Habit[]; limit?: number; row: (habit: Habit) => ReactNode }) {
  const order = useHeld(habits.map((habit) => habit.id)), byId = new Map(habits.map((habit) => [habit.id, habit]));
  return <Glide className="list" still={String(limit)}>{order.slice(0, limit).map((id) => row(byId.get(id)!))}</Glide>;
}

function Empty({ text, to, action }: { text: string; to: string; action: string }) {
  return (
    <div className="empty">
      <p>{text}</p>
      <Link className="btn small" to={to}><Plus size={15} /> {action}</Link>
    </div>
  );
}
