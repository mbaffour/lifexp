import { useState } from 'react';
import { Flame, ListChecks, ShieldCheck, Trophy } from 'lucide-react';
import { db, initializeLifeXP } from '../db/lifexpDb';
import { useToast } from '../components/Toast';

export function Setup() {
  const toast = useToast();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const start = async (mode: 'fresh' | 'demo') => {
    setBusy(true);
    await initializeLifeXP(mode);
    if (name.trim()) await db.userProfile.update('local_profile', { displayName: name.trim(), updatedAt: new Date().toISOString() });
    toast(mode === 'demo' ? 'Sample data loaded. Have a look around.' : 'All set. Your first habit is one tap away.');
  };

  return (
    <main className="setup-screen">
      <section className="setup-card">
        <span className="brand-mark large">XP</span>
        <h1>Welcome to LifeXP</h1>
        <p>Habits, plans, time and the small numbers of your day, in one place that rewards you for showing up.</p>
        <ul className="setup-points">
          <li><Flame size={18} /> Streaks that forgive a missed day</li>
          <li><ListChecks size={18} /> Daily quests that change every day</li>
          <li><Trophy size={18} /> Levels, ranks and awards that unlock as you go</li>
          <li><ShieldCheck size={18} /> Everything stays in this browser</li>
        </ul>
        <label className="setup-name">What should we call you?<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your first name (optional)" autoComplete="given-name" /></label>
        <div className="setup-actions">
          <button className="btn primary lg" disabled={busy} onClick={() => start('fresh')}>Get started</button>
          <button className="btn ghost lg" disabled={busy} onClick={() => start('demo')}>Try it with sample data</button>
        </div>
      </section>
    </main>
  );
}
