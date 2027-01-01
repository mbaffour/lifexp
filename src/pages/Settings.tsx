import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Download, Plus } from 'lucide-react';
import { Devices } from '../components/Devices';
import { SyncCard } from '../components/SyncCard';
import { useSyncState } from '../sync/run';
import { broughtCode } from '../sync/server';
import { CategorySheet } from '../components/CategorySheet';
import { useToast } from '../components/Toast';
import { changeWeightUnit } from '../utils/actions';
import { plural } from '../utils/format';
import { CURRENCIES, currencyName, currencySign, myCurrency } from '../utils/region';
import { install, isApple, isInstalled, useInstallOffer } from '../utils/install';
import { badgeOn, canBadge, setBadge } from '../utils/badge';
import { prettyClock } from '../utils/dates';
import { db } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import type { Category, Settings as SettingsRecord, ThemeName, WeekStart, WeightUnit } from '../types';

const themes: { id: ThemeName; label: string; bg: string; fg: string }[] = [
  { id: 'system', label: 'Match device', bg: 'linear-gradient(90deg, #f6f6f8 50%, #0e0e11 50%)', fg: 'linear-gradient(90deg, #ffffff 50%, #1a1a1f 50%)' },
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
  const toast = useToast(), offer = useInstallOffer(), [editing, setEditing] = useState<Category | 'new' | null>(null), [badge, setBadged] = useState(badgeOn);
  const syncing = Boolean(useSyncState()), { hash } = useLocation(), loaded = Boolean(data?.profile);
  useEffect(() => { if (loaded && hash === '#sync') document.getElementById('sync')?.scrollIntoView({ block: 'start' }); }, [loaded, hash]);
  if (!data?.settings || !data.profile) return null;

  const uses = (id: string) => [data.habits, data.metricDefinitions, data.timeEntries, data.todoItems, data.timetableBlocks.filter((row) => !row.on || row.rule)].reduce((sum, rows) => sum + rows.filter((row) => row.categoryId === id).length, 0);
  // A long list of names nobody uses only hides the ones in use. One made or changed by hand stays in sight.
  const kept = (category: Category) => uses(category.id) > 0 || !category.description || category.updatedAt !== category.createdAt;
  const used = data.categories.filter(kept), spare = data.categories.filter((category) => !kept(category)), fold = used.length > 0 && spare.length > 3;
  const categoryRow = (category: Category) => (
    <button key={category.id} aria-label={`Edit ${category.name}`} onClick={() => setEditing(category)}>
      <span className="color-dot" style={{ background: category.color }} />
      <strong>{category.name}</strong>
      <small>{uses(category.id) ? plural(uses(category.id), 'item') : 'Not used yet'}</small>
    </button>
  );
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
          <label>Your name<input value={data.profile.displayName === 'Life Adventurer' ? '' : data.profile.displayName} placeholder="Your first name" autoComplete="given-name" onChange={(e) => updateProfile('displayName', e.target.value || 'Life Adventurer')} /></label>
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

      {isInstalled() ? null : (
        <section className="card">
          <header className="card-head"><h2>Put it on your home screen</h2></header>
          <p className="note">{offer ? 'It opens like any other app, full screen, and works offline.' : isApple() ? 'In Safari, tap Share, then Add to Home Screen. It opens full screen and works offline.' : 'In your browser menu, choose Install or Add to Home screen. It opens full screen and works offline.'}</p>
          {offer ? <button className="btn" onClick={async () => { if (await install()) toast('LifeXP is on your home screen.'); }}><Download size={16} /> Install LifeXP</button> : null}
        </section>
      )}

      <section className="card">
        <header className="card-head"><h2>Game and feedback</h2></header>
        <div className="toggle-list">
          <Toggle label="XP, levels and quests" hint="Turn off to track without points." checked={data.settings.xpEnabled} onChange={(value) => updateSetting('xpEnabled', value)} />
          <Toggle label="Sounds" hint="A short chime for level-ups, awards and quests." checked={data.settings.soundEnabled} onChange={(value) => updateSetting('soundEnabled', value)} />
          <Toggle label="Celebration sparks" hint="A small burst on level-ups and awards." checked={data.settings.confettiEnabled} onChange={(value) => updateSetting('confettiEnabled', value)} />
          {canBadge() ? <Toggle label="Number on the app icon" hint="What is left today, once LifeXP is on your home screen. For this device only." checked={badge} onChange={async (value) => { if (!(await setBadge(value))) toast('Allow notifications for LifeXP first, in your device settings.', 'warning'); setBadged(badgeOn()); }} /> : null}
          <Toggle label="Backup reminder" hint="A note on Today when your last backup is over two weeks old." checked={data.settings.backupReminderEnabled} onChange={(value) => updateSetting('backupReminderEnabled', value)} />
        </div>
      </section>

      {syncing || broughtCode() ? <SyncCard key={hash} demo={Boolean(data.settings.demo)} own={!data.settings.demo && [data.habitCompletions, data.metricLogs, data.timeEntries, data.todoItems, data.timetableBlocks, data.dayNotes, data.reports, data.rewards].some((rows) => rows.length)} /> : <Devices demo={Boolean(data.settings.demo)} />}

      <section className="card">
        <header className="card-head"><h2>Units and time</h2></header>
        <div className="settings-stack two">
          <label>Week starts on<select value={data.settings.weekStartsOn} onChange={(e) => updateSetting('weekStartsOn', e.target.value as WeekStart)}><option value="sunday">Sunday</option><option value="monday">Monday</option></select></label>
          <label>A new day starts at<select value={data.settings.dailyResetTime} onChange={(e) => updateSetting('dailyResetTime', e.target.value)}>{[...new Set(['00:00', '01:00', '02:00', '03:00', '04:00', '05:00', '06:00', data.settings.dailyResetTime])].sort().map((time) => <option key={time} value={time}>{time === '00:00' ? 'Midnight' : prettyClock(time)}</option>)}</select><small className="hint">Before then, what you log still counts for the day before.</small></label>
          <label>Weight unit<select value={data.settings.weightUnit} onChange={async (e) => { const unit = e.target.value as WeightUnit; if (await changeWeightUnit(unit)) toast(`Weight is now in ${unit}. Past entries are converted.`); }}><option value="lbs">lbs</option><option value="kg">kg</option></select></label>
          <label>Time format<select value={data.settings.timeFormat} onChange={(e) => updateSetting('timeFormat', e.target.value as '12h' | '24h')}><option value="12h">12 hour</option><option value="24h">24 hour</option></select></label>
          <label>Dates<select value={data.settings.dateFormat === 'MM/dd/yyyy' ? 'MMM d, yyyy' : data.settings.dateFormat} onChange={(e) => updateSetting('dateFormat', e.target.value as SettingsRecord['dateFormat'])}><option value="MMM d, yyyy">Nov 2, 2026</option><option value="d MMM yyyy">2 Nov 2026</option><option value="yyyy-MM-dd">2026-11-02</option></select></label>
          <label>Currency<select value={myCurrency()} onChange={(e) => updateSetting('currency', e.target.value)}>{[...new Set([myCurrency(), ...CURRENCIES])].map((code) => ({ code, name: currencyName(code) })).sort((a, b) => a.name.localeCompare(b.name)).map(({ code, name }) => <option key={code} value={code}>{name} ({currencySign(code)})</option>)}</select><small className="hint">For what you save by breaking a habit. It changes the sign, not the amounts.</small></label>
        </div>
      </section>

      <section className="card">
        <header className="card-head"><h2>Categories</h2><span className="count">{data.categories.length}</span><button className="btn small" onClick={() => setEditing('new')}><Plus size={15} /> New category</button></header>
        <div className="category-manager">{(fold ? used : data.categories).map(categoryRow)}</div>
        {fold ? <details className="resting"><summary>{spare.length} not used yet</summary><div className="category-manager">{spare.map(categoryRow)}</div></details> : null}
      </section>

      <section className="card">
        <div className="privacy-note">
          <strong>Privacy note</strong>
          <p>LifeXP has no accounts and no ads. Your records stay in this browser unless you save or send them yourself. There is no server that holds them.</p>
        </div>
      </section>
      {editing ? <CategorySheet category={editing === 'new' ? undefined : editing} all={data.categories} uses={editing === 'new' ? 0 : uses(editing.id)} onClose={() => setEditing(null)} /> : null}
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
