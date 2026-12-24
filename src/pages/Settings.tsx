import { useToast } from '../components/Toast';
import { changeWeightUnit } from '../utils/actions';
import { prettyClock } from '../utils/dates';
import { db } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import type { Settings as SettingsRecord, ThemeName, WeekStart, WeightUnit } from '../types';

const themes: { id: ThemeName; label: string; bg: string; fg: string }[] = [
  { id: 'light', label: 'Light', bg: '#f6f6f8', fg: '#ffffff' },
  { id: 'dark', label: 'Dark', bg: '#0e0e11', fg: '#1a1a1f' },
  { id: 'minimal', label: 'Paper', bg: '#fafaf9', fg: '#ffffff' },
  { id: 'neon', label: 'Midnight', bg: '#0b0d1a', fg: '#151a2e' },
  { id: 'forest', label: 'Forest', bg: '#f2f6f1', fg: '#ffffff' },
  { id: 'ocean', label: 'Ocean', bg: '#eff6fb', fg: '#ffffff' },
  { id: 'sunset', label: 'Sunset', bg: '#fbf5ef', fg: '#ffffff' },
];
const accents = ['#6d5dfc', '#2563eb', '#0d9488', '#16a34a', '#ea580c', '#e11d48', '#c026d3', '#27272a'];

export function Settings() {
  const data = useLifeData();
  const toast = useToast();
  if (!data?.settings || !data.profile) return null;

  const updateSetting = async <K extends keyof SettingsRecord>(key: K, value: SettingsRecord[K]) => {
    await db.settings.update('settings', { [key]: value } as Partial<SettingsRecord>);
    // App applies the theme and accent to the page whenever settings change.
  };

  const updateProfile = async (key: string, value: string) => {
    await db.userProfile.update('local_profile', { [key]: value, updatedAt: new Date().toISOString() });
  };

  return (
    <main className="page">
      <section className="card">
        <header className="card-head"><h2>Profile</h2></header>
        <div className="settings-stack two">
          <label>Display name<input value={data.profile.displayName} onChange={(e) => updateProfile('displayName', e.target.value)} /></label>
          <label>Avatar<input value={data.profile.avatar} onChange={(e) => updateProfile('avatar', e.target.value)} maxLength={4} /></label>
        </div>
      </section>

      <section className="card">
        <header className="card-head"><h2>Appearance</h2></header>
        <p className="field-label">Theme</p>
        <div className="theme-grid" role="radiogroup" aria-label="Theme">
          {themes.map((theme) => (
            <button key={theme.id} role="radio" aria-checked={data.settings!.theme === theme.id} className={`theme-swatch ${data.settings!.theme === theme.id ? 'on' : ''}`} onClick={() => updateSetting('theme', theme.id)}>
              <span className="swatch-art" style={{ background: theme.bg }}><i style={{ background: theme.fg }} /><b style={{ background: data.settings!.accentColor }} /></span>
              <span>{theme.label}</span>
            </button>
          ))}
        </div>
        <p className="field-label">Accent</p>
        <div className="picker swatches" role="radiogroup" aria-label="Accent colour">
          {accents.map((color) => (
            <button key={color} role="radio" aria-checked={data.settings!.accentColor === color} aria-label={`Accent ${color}`} className={data.settings!.accentColor === color ? 'on' : ''} style={{ background: color }} onClick={() => updateSetting('accentColor', color)} />
          ))}
          <label className="custom-color" title="Custom colour"><input type="color" value={data.settings.accentColor} onChange={(e) => updateSetting('accentColor', e.target.value)} aria-label="Custom accent colour" /></label>
        </div>
      </section>

      <section className="card">
        <header className="card-head"><h2>Game and feedback</h2></header>
        <div className="toggle-list">
          <Toggle label="XP, levels and quests" hint="Turn off to track without points." checked={data.settings.xpEnabled} onChange={(value) => updateSetting('xpEnabled', value)} />
          <Toggle label="Sounds" hint="A short chime for level-ups, awards and quests." checked={data.settings.soundEnabled} onChange={(value) => updateSetting('soundEnabled', value)} />
          <Toggle label="Celebration sparks" hint="A small burst on level-ups and awards." checked={data.settings.confettiEnabled} onChange={(value) => updateSetting('confettiEnabled', value)} />
          <Toggle label="Backup reminder" hint="A note on Today when your last backup is over two weeks old." checked={data.settings.backupReminderEnabled} onChange={(value) => updateSetting('backupReminderEnabled', value)} />
        </div>
      </section>

      <section className="card">
        <header className="card-head"><h2>Units and time</h2></header>
        <div className="settings-stack two">
          <label>Week starts on<select value={data.settings.weekStartsOn} onChange={(e) => updateSetting('weekStartsOn', e.target.value as WeekStart)}><option value="sunday">Sunday</option><option value="monday">Monday</option></select></label>
          <label>A new day starts at<select value={data.settings.dailyResetTime} onChange={(e) => updateSetting('dailyResetTime', e.target.value)}>{[...new Set(['00:00', '01:00', '02:00', '03:00', '04:00', '05:00', '06:00', data.settings.dailyResetTime])].sort().map((time) => <option key={time} value={time}>{time === '00:00' ? 'Midnight' : prettyClock(time)}</option>)}</select><small className="hint">Before then, what you log still counts for the day before.</small></label>
          <label>Weight unit<select value={data.settings.weightUnit} onChange={async (e) => { const unit = e.target.value as WeightUnit; if (await changeWeightUnit(unit)) toast(`Weight is now in ${unit}. Past entries are converted.`); }}><option value="lbs">lbs</option><option value="kg">kg</option></select></label>
          <label>Time format<select value={data.settings.timeFormat} onChange={(e) => updateSetting('timeFormat', e.target.value as '12h' | '24h')}><option value="12h">12 hour</option><option value="24h">24 hour</option></select></label>
        </div>
      </section>

      <section className="card">
        <header className="card-head"><h2>Categories</h2><span className="count">{data.categories.length}</span></header>
        <div className="category-manager">
          {data.categories.map((category) => (
            <article key={category.id}>
              <span className="color-dot" style={{ background: category.color }} />
              <strong>{category.name}</strong>
              <small>{category.description}</small>
            </article>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="privacy-note">
          <strong>Privacy note</strong>
          <p>LifeXP has no remote backend and no real login. Your profile name, avatar, habits, timers, body metrics, reports, and backups stay in this browser unless you intentionally export them.</p>
        </div>
      </section>
    </main>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="toggle">
      <span><b>{label}</b>{hint ? <small>{hint}</small> : null}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
