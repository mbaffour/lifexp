import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, Flame, HeartPulse, ShieldCheck, Undo2 } from 'lucide-react';
import { initializeLifeXP } from '../db/lifexpDb';
import { COUNT_IDEAS, HABIT_IDEAS, QUIT_IDEAS, makeHabit } from '../data/ideas';
import { makeMetricDefinitions, makeStartCategories } from '../data/seed';
import { Icon } from '../components/Icon';
import { BringIn } from '../components/Devices';
import { quiet } from '../utils/undo';
import { useToast } from '../components/Toast';
import { startCounting } from '../utils/actions';
import { keepStorage } from '../utils/backup';
import { readNumber } from '../utils/format';
import { isCounter, shownName } from '../utils/insights';
import { currencySign, settingsFor } from '../utils/region';
import { UnitPick } from '../components/UnitPick';

const EVERYDAY = ['Weight', 'Sleep hours', 'Mood', 'Energy', 'Stress', 'Water intake', 'Food', 'Bloating', 'Caffeine', 'Screen time', 'Money spent'];

/** Everyday things to count with one tap. Kept apart from a habit of the same name by the mark in front. */
const COUNTS = ['Pees', 'Poops', 'Sex', 'Coffees', 'Headaches', 'Showers', 'Naps', 'Snacks'], counted = (name: string) => `count:${name}`;

export function Setup() {
  const toast = useToast();
  const [step, setStep] = useState<'hello' | 'pick' | 'join'>('hello');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [seeds] = useState(() => { const categories = makeStartCategories(); return { categories, habits: [...HABIT_IDEAS, ...QUIT_IDEAS].map((idea) => makeHabit(idea, categories)), metrics: makeMetricDefinitions(categories).filter((metric) => EVERYDAY.includes(metric.name)).sort((a, b) => EVERYDAY.indexOf(a.name) - EVERYDAY.indexOf(b.name)) }; });
  // Units, clock, week and money start as they are where the browser says this is. All are in Settings later.
  const [region] = useState(() => settingsFor()), [unit, setUnit] = useState(region.weightUnit), [cost, setCost] = useState('');
  const [picked, setPicked] = useState(new Set(['Drink water', 'Exercise', 'Weight', 'Mood']));
  const flip = (item: string) => setPicked((now) => { const next = new Set(now); if (!next.delete(item)) next.add(item); return next; });
  // In the order they were chosen, a millisecond apart, which is the order they are listed in afterwards.
  const began = Date.parse(seeds.habits[0].createdAt);
  const habits = [...picked].flatMap((item) => seeds.habits.find((habit) => habit.name === item) ?? []).map((habit, i) => ({ ...habit, createdAt: new Date(began + i).toISOString() }));
  const daily = readNumber(cost);
  const costWrong = picked.has('Smoking') && cost.trim() !== '' && !(daily >= 0);

  const start = async (mode: 'fresh' | 'demo') => {
    if (mode === 'fresh' && costWrong) return document.getElementById('smoking-cost')?.focus();
    setBusy(true);
    try {
      if (mode === 'demo') await initializeLifeXP('demo', undefined, undefined, name.trim());
      else await initializeLifeXP('fresh', seeds.categories, { habits: habits.map((habit) => (habit.name === 'Smoking' && daily > 0 ? { ...habit, costPerDay: daily } : habit)), metrics: seeds.metrics.filter((metric) => picked.has(metric.name)).map((metric) => metric.name), settings: { ...region, weightUnit: unit } }, name.trim());
    } catch {
      return toast('Your records are already here, so nothing was changed.', 'info');
    }
    if (mode === 'fresh') for (const name of COUNTS) if (picked.has(counted(name))) await quiet(() => startCounting(name));
    if (mode === 'fresh') void keepStorage();
    toast(mode === 'demo' ? 'Sample data loaded. Have a look around.' : 'All set. One tap is enough to start.');
  };
  // Today starts at its top, however far down the choices were.
  useLayoutEffect(() => () => window.scrollTo(0, 0), []);
  // The front page offers the sample directly.
  const wanted = useLocation().search.includes('sample'), navigate = useNavigate(), sampled = useRef(false);
  useEffect(() => {
    if (!wanted || sampled.current) return;
    sampled.current = true;
    navigate('/app', { replace: true });
    void start('demo');
  });
  const chip = (name: string, icon: string, color: string, hint?: string, key = name) => (
    <button type="button" key={key} aria-pressed={picked.has(key)} onClick={() => flip(key)}>
      {picked.has(key) ? <Check size={16} strokeWidth={3} /> : <Icon name={icon} size={16} style={{ color }} />}<span>{shownName(name)}{hint ? <small>{hint}</small> : null}</span>
    </button>
  );

  if (step === 'join') {
    return (
      <main className="setup-screen">
        <section className="setup-card">
          <h1>Bring your records here</h1>
          <p>On your other device, open LifeXP, go to Settings and press Send to a device. Get that file here, then pick it.</p>
          <div className="row-actions start"><BringIn primary /><button type="button" className="btn ghost" onClick={() => setStep('hello')}>Back</button></div>
        </section>
      </main>
    );
  }
  if (step === 'pick') {
    const build = seeds.habits.filter((habit) => habit.kind !== 'quit'), breaking = seeds.habits.filter((habit) => habit.kind === 'quit');
    return (
      <main className="setup-screen">
        <section className="setup-card picks">
          <h1>What do you want to keep an eye on?</h1>
          <p>Two or three is plenty. You can add your own, change these or drop them at any time.</p>
          <h2>Habits to build</h2>
          <p>No goals are set for you. Tap each time you do one, and watch how it changes.</p>
          <div className="ideas" role="group" aria-label="Habits to build">{build.map((habit) => chip(habit.name, habit.icon, habit.color, habit.tally ? undefined : 'Tick once a day'))}</div>
          <h2>Habits to break</h2>
          <div className="ideas" role="group" aria-label="Habits to break">{breaking.map((habit) => chip(habit.name, habit.icon, habit.color))}</div>
          {picked.has('Smoking') ? (
            <label className="setup-ask">What does a day of smoking cost you?
              <span className="money-input"><i aria-hidden="true">{currencySign(region.currency)}</i><input id="smoking-cost" inputMode="decimal" value={cost} aria-invalid={costWrong} onChange={(e) => setCost(e.target.value)} placeholder="Optional" /></span>
              <small className={costWrong ? 'form-error' : 'hint'}>{costWrong ? 'Type a number, such as 8.50.' : 'Then you see what you save without it.'}</small>
            </label>
          ) : null}
          <h2>Things to count</h2>
          <p>Each gets a button on Today. One tap adds one, as often as you like. Many more, and your own, are there too.</p>
          <div className="ideas" role="group" aria-label="Things to count">{COUNT_IDEAS.flatMap(([, ideas]) => ideas).filter(([name]) => COUNTS.includes(name)).map(([name, , icon, color]) => chip(name, icon, color, undefined, counted(name)))}{seeds.metrics.filter(isCounter).map((metric) => chip(metric.name, metric.icon, metric.color))}</div>
          <h2>Things to measure</h2>
          <div className="ideas" role="group" aria-label="Things to measure">{seeds.metrics.filter((metric) => !isCounter(metric)).map((metric) => chip(metric.name, metric.icon, metric.color))}</div>
          {picked.has('Weight') ? <div className="setup-ask row"><span>Weight in</span><UnitPick value={unit} onPick={setUnit} /></div> : null}
          {habits.length > 5 ? <p className="note" role="status">{habits.length} habits is a lot to begin with. People who start with a few tend to keep them.</p> : null}
          <div className="setup-actions sticky">
            <button className="btn primary lg" disabled={busy} onClick={() => start('fresh')}>{picked.size ? `Start with ${picked.size}` : 'Start empty'}</button>
            <button className="btn ghost lg" disabled={busy} onClick={() => setStep('hello')}>Back</button>
          </div>
        </section>
      </main>
    );
  }
  return (
    <main className="setup-screen">
      <section className="setup-card">
        <span className="brand-mark large">XP</span>
        <h1>Welcome to LifeXP</h1>
        <p>Habits, plans, time and the small numbers of your day, in one place that rewards you for showing up.</p>
        <ul className="setup-points">
          <li><Flame size={18} /> Habits on your schedule, not only daily ones</li>
          <li><Undo2 size={18} /> A missed day never sends you back to zero</li>
          <li><HeartPulse size={18} /> Weight, mood, sleep, poops and anything else you count</li>
          <li><ShieldCheck size={18} /> No account. Everything stays in this browser</li>
        </ul>
        <label className="setup-name">What should we call you?<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your first name (optional)" autoComplete="given-name" /></label>
        <div className="setup-actions">
          <button className="btn primary lg" disabled={busy} onClick={() => { setStep('pick'); window.scrollTo(0, 0); }}>Get started</button>
          <button className="btn ghost lg" disabled={busy} onClick={() => start('demo')}>Try it with sample data</button>
        </div>
        <button className="link-btn" disabled={busy} onClick={() => setStep('join')}>I already use LifeXP on another device</button>
      </section>
    </main>
  );
}
