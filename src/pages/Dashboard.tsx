import { Link } from 'react-router-dom';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import { Brain, Check, ChevronRight, Gift, Plus, Snowflake, Timer } from 'lucide-react';
import { motion } from 'framer-motion';
import { claimQuest } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { useProgress } from '../hooks/useProgress';
import { XPBar } from '../components/XPBar';
import { Icon } from '../components/Icon';
import { ProgressRing } from '../components/ProgressRing';
import { RankCrest } from '../components/RankCrest';
import { useToast } from '../components/Toast';
import { dailySeries, streakForHabit } from '../utils/analytics';
import { tooltipStyle } from '../utils/chart';
import { completeTodo, finishBlock, isTapMetric, logHabit, logMetric } from '../utils/actions';
import { playChime } from '../utils/sound';
import { todayKey } from '../utils/dates';
import type { Habit } from '../types';

export function Dashboard() {
  const data = useLifeData();
  const progress = useProgress(data);
  const toast = useToast();
  if (!data?.settings?.setupComplete || !data.stats || !progress) return null;

  const today = todayKey();
  const doneHabitIds = new Set(data.habitCompletions.filter((c) => c.date === today && !c.skipped).map((c) => c.habitId));
  const skippedHabitIds = new Set(data.habitCompletions.filter((c) => c.date === today && c.skipped).map((c) => c.habitId));
  const activeHabits = data.habits.filter((habit) => habit.status === 'active');
  const habitsLeft = activeHabits.filter((h) => !doneHabitIds.has(h.id) && !skippedHabitIds.has(h.id));
  const orderedHabits = [...habitsLeft, ...activeHabits.filter((h) => doneHabitIds.has(h.id) || skippedHabitIds.has(h.id))];

  const todayTodos = data.todoItems.filter((todo) => (todo.dueDate === today || todo.scheduledDate === today) && todo.status !== 'archived');
  const todayBlocks = data.timetableBlocks.filter((block) => block.date === today).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const planItems = todayBlocks.length + todayTodos.length;
  const planDone = todayBlocks.filter((b) => b.status !== 'planned').length + todayTodos.filter((t) => t.status === 'completed').length;

  const totalItems = activeHabits.length + planItems;
  const doneItems = doneHabitIds.size + skippedHabitIds.size + planDone;
  const dayPct = totalItems ? Math.round((doneItems / totalItems) * 100) : 0;

  const xpToday = data.xpTransactions.filter((xp) => xp.createdAt.slice(0, 10) === today).reduce((sum, xp) => sum + xp.amount, 0);
  const minutesToday = data.timeEntries.filter((e) => e.startTime.slice(0, 10) === today).reduce((s, e) => s + e.durationMinutes, 0);
  const series = dailySeries(7, data.xpTransactions, data.habitCompletions, data.timeEntries, data.metricLogs).map((d) => ({
    ...d,
    day: new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' }),
  }));
  const tapMetrics = data.metricDefinitions.filter(isTapMetric).slice(0, 4);
  const { streak, quests, perfect, weekly, level } = progress;
  const questsDone = quests.filter((q) => q.done).length;

  const doHabit = async (habit: Habit) => {
    if (doneHabitIds.has(habit.id) && !window.confirm(`${habit.name} is already done today. Log it again?`)) return;
    const xp = await logHabit(habit);
    toast(`${habit.name} done. +${xp} XP`);
  };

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

  return (
    <motion.main className="page today" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
      <div className="today-grid">
        <div className="today-main">
          <section className="card day-card">
            <ProgressRing value={dayPct} size={108} stroke={10} label={`${dayPct}% of today done`}>
              <strong>{dayPct}%</strong>
              <span>today</span>
            </ProgressRing>
            <div className="day-copy">
              <h2>{totalItems === 0 ? 'Nothing planned yet' : doneItems >= totalItems ? 'Everything done' : `${totalItems - doneItems} left today`}</h2>
              <p>{streakLine}</p>
              <div className="day-facts">
                <span><b>{xpToday}</b> XP today</span>
                <span><b>{doneHabitIds.size}</b>/{activeHabits.length} habits</span>
                <span><b>{Math.round((minutesToday / 60) * 10) / 10}</b> h tracked</span>
              </div>
            </div>
            <div className="day-actions">
              <Link className="btn primary" to="/app/focus"><Brain size={16} /> Start focus</Link>
              <Link className="btn" to="/app/time"><Timer size={16} /> Timer</Link>
            </div>
          </section>

          <section className="card">
            <header className="card-head">
              <h2>Habits</h2>
              <span className="count">{doneHabitIds.size} of {activeHabits.length}</span>
              <Link className="link" to="/app/habits">Manage <ChevronRight size={15} /></Link>
            </header>
            {orderedHabits.length ? (
              <ul className="list">
                {orderedHabits.slice(0, 10).map((habit) => {
                  const done = doneHabitIds.has(habit.id);
                  const skipped = !done && skippedHabitIds.has(habit.id);
                  const habitStreak = streakForHabit(habit, data.habitCompletions).current;
                  return (
                    <li key={habit.id} className={`row ${done ? 'is-done' : ''} ${skipped ? 'is-skipped' : ''}`}>
                      <span className="row-icon" style={{ color: habit.color }}><Icon name={habit.icon} size={18} /></span>
                      <span className="row-main">
                        <strong>{habit.name}</strong>
                        <small>
                          {skipped ? 'Skipped today' : `${habit.targetCount} ${habit.unit}`}
                          {habitStreak > 1 ? <span className="row-streak"> · {habitStreak} day streak</span> : null}
                        </small>
                      </span>
                      <span className="row-xp">+{habit.xpReward}</span>
                      <button className={`check ${done ? 'on' : ''}`} onClick={() => doHabit(habit)} aria-label={done ? `${habit.name} done. Log again` : `Complete ${habit.name}`}>
                        <Check size={18} strokeWidth={3} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty text="No active habits yet." to="/app/habits" action="Add a habit" />
            )}
          </section>

          <section className="card">
            <header className="card-head">
              <h2>Plan for today</h2>
              <span className="count">{planDone} of {planItems}</span>
              <Link className="link" to="/app/planner">Planner <ChevronRight size={15} /></Link>
            </header>
            {planItems ? (
              <ul className="list">
                {todayBlocks.map((block) => {
                  const done = block.status === 'completed';
                  return (
                    <li key={block.id} className={`row ${done ? 'is-done' : ''} ${block.status === 'skipped' ? 'is-skipped' : ''}`}>
                      <span className="row-time">{block.startTime}</span>
                      <span className="row-main">
                        <strong>{block.title}</strong>
                        <small>{block.startTime} to {block.endTime}{block.status === 'skipped' ? ' · skipped' : ''}</small>
                      </span>
                      <span className="row-xp">+{block.xpReward}</span>
                      <button
                        className={`check ${done ? 'on' : ''}`}
                        disabled={block.status !== 'planned'}
                        onClick={async () => toast(`${block.title} done. +${await finishBlock(block, 'completed')} XP`)}
                        aria-label={done ? `${block.title} done` : `Complete ${block.title}`}
                      >
                        <Check size={18} strokeWidth={3} />
                      </button>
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
                          {todo.priority === 'normal' ? 'To-do' : `${todo.priority[0].toUpperCase()}${todo.priority.slice(1)} priority`}
                        </small>
                      </span>
                      <span className="row-xp">+{todo.xpReward}</span>
                      <button
                        className={`check ${done ? 'on' : ''}`}
                        disabled={done}
                        onClick={async () => toast(`${todo.title} done. +${await completeTodo(todo)} XP`)}
                        aria-label={done ? `${todo.title} done` : `Complete ${todo.title}`}
                      >
                        <Check size={18} strokeWidth={3} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty text="No blocks or to-dos for today." to="/app/planner" action="Plan the day" />
            )}
          </section>

          {tapMetrics.length ? (
            <section className="card">
              <header className="card-head">
                <h2>Quick log</h2>
                <Link className="link" to="/app/metrics">All metrics <ChevronRight size={15} /></Link>
              </header>
              <div className="tap-grid">
                {tapMetrics.map((metric) => {
                  const todayTotal = data.metricLogs
                    .filter((l) => l.metricId === metric.id && l.date === today)
                    .reduce((s, l) => s + (Number(l.value) || 0), 0);
                  return (
                    <button
                      key={metric.id}
                      className="tap"
                      onClick={async () => toast(`${metric.name} logged. +${await logMetric(metric, 1, 'Quick logged from Today')} XP`)}
                    >
                      <span className="tap-icon" style={{ color: metric.color }}><Icon name={metric.icon} size={18} /></span>
                      <span className="tap-text">
                        <strong>{metric.name}</strong>
                        <small><b>{todayTotal}</b> {metric.unit} today</small>
                      </span>
                      <Plus size={18} className="tap-plus" />
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>

        <aside className="today-aside">
          <Link to="/app/achievements" className="card level-card">
            <RankCrest level={level.level} size={56} />
            <div className="level-copy">
              <p className="eyebrow">{level.currentRank}</p>
              <h2>Level {level.level}</h2>
            </div>
            <XPBar totalXP={data.stats.totalXP} />
          </Link>

          <section className="card">
            <header className="card-head">
              <h2>Daily quests</h2>
              <span className="count">{questsDone} of {quests.length}</span>
            </header>
            {!progress.xpEnabled ? <p className="note">XP is turned off in Settings, so quests show progress only.</p> : null}
            <ul className="quests">
              {quests.map((quest) => (
                <li key={quest.key} className={`quest ${quest.claimed ? 'claimed' : quest.done ? 'ready' : ''}`}>
                  <span className="quest-icon"><Icon name={quest.icon} size={17} /></span>
                  <span className="quest-main">
                    <strong>{quest.title}</strong>
                    <span className="bar"><span style={{ width: `${(quest.progress / quest.target) * 100}%` }} /></span>
                  </span>
                  {quest.claimed ? (
                    <span className="quest-state"><Check size={16} strokeWidth={3} /></span>
                  ) : quest.done && progress.xpEnabled ? (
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
                ) : perfect.ready && progress.xpEnabled ? (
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
              ) : weekly.done && progress.xpEnabled ? (
                <button className="btn small xp" onClick={() => claim(weekly.claimId, weekly.xp, weekly.title)}>Claim {weekly.xp}</button>
              ) : (
                <span className="quest-state">{weekly.progress}/{weekly.target}</span>
              )}
            </div>
          </section>

          <section className="card streak-card">
            <header className="card-head">
              <h2>Streak</h2>
              {streak.freezes ? <span className="freeze-pill" title="A freeze covers one missed day"><Snowflake size={13} /> {streak.freezes} freeze{streak.freezes > 1 ? 's' : ''}</span> : null}
            </header>
            <div className="streak-hero">
              <span className={`flame ${streak.activeToday ? 'lit' : ''}`}><FlameMark /></span>
              <div>
                <strong>{streak.current}</strong>
                <span>day{streak.current === 1 ? '' : 's'} · best {streak.best}</span>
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
                  <small>{new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' })}</small>
                </span>
              ))}
            </div>
            <p className="note">You earn a freeze for every 7 active days, up to 2. Rest days are fine.</p>
          </section>

          <section className="card">
            <header className="card-head">
              <h2>XP this week</h2>
              <span className="count">{series.reduce((s, d) => s + d.xp, 0).toLocaleString()} XP</span>
            </header>
            <div className="chart-sm">
              <ResponsiveContainer width="100%" height={140}>
                <BarChart data={series} margin={{ top: 6, right: 0, left: 0, bottom: 0 }}>
                  <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'var(--text-3)' }} />
                  <Tooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={tooltipStyle} formatter={(value) => [`${value} XP`, 'Earned']} labelFormatter={(_, payload) => payload?.[0]?.payload?.date ?? ''} />
                  <Bar dataKey="xp" fill="var(--accent)" radius={[6, 6, 2, 2]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </aside>
      </div>
    </motion.main>
  );
}

function FlameMark() {
  return (
    <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
      <path d="M12 2.5c.6 3-1.2 4.6-2.6 6.2C8 10.3 7 11.8 7 14a5 5 0 0 0 10 0c0-2.1-.9-3.6-1.9-4.8-.3 1.2-1 2-2 2.3.5-3.3-.1-6.4-1.1-9Z" fill="currentColor" />
      <path d="M12 21a3 3 0 0 1-3-3c0-1.5 1-2.4 1.8-3.3.2 1 .8 1.6 1.6 1.8-.1-1 .3-2 .9-2.7.9 1 1.7 2.2 1.7 4.2a3 3 0 0 1-3 3Z" fill="#fff" opacity=".55" />
    </svg>
  );
}

function Empty({ text, to, action }: { text: string; to: string; action: string }) {
  return (
    <div className="empty">
      <p>{text}</p>
      <Link className="btn small" to={to}><Plus size={15} /> {action}</Link>
    </div>
  );
}
