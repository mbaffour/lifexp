import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Trash2, Upload } from 'lucide-react';
import { db, exportAllData, forgetLocalState, importBackup, validateBackupPayload } from '../db/lifexpDb';
import { useLifeData } from '../hooks/useLifeData';
import { ImportCard } from '../components/ImportCard';
import { backUpNow, downloadBackup, keepStorage } from '../utils/backup';
import { backupSummary, downloadBlob, entriesCsv, habitHistoryCsv, toCsv } from '../utils/export';
import { useSyncState } from '../sync/run';
import { useToast } from '../components/Toast';
import type { BackupPayload } from '../types';
import { prettyDate, todayKey } from '../utils/dates';
import { num } from '../utils/format';

const TABLES: [keyof BackupPayload, string][] = [['habits', 'Habits'], ['habitCompletions', 'Habit entries'], ['metricDefinitions', 'Metrics'], ['metricLogs', 'Metric entries'], ['timeEntries', 'Time entries'], ['todoItems', 'To-dos'], ['timetableBlocks', 'Timetable'], ['dayNotes', 'Notes'], ['achievements', 'Awards'], ['rewards', 'Rewards'], ['reports', 'Reviews']];
const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches;

export function BackupRestore() {
  const data = useLifeData();
  const toast = useToast(), synced = Boolean(useSyncState());
  const [preview, setPreview] = useState<ReturnType<typeof backupSummary> | null>(null);
  const [payload, setPayload] = useState<BackupPayload | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [busy, setBusy] = useState(false), [kept, setKept] = useState<boolean>();
  useEffect(() => { void keepStorage().then(setKept); }, []);
  if (!data?.settings) return null;

  const exportBackup = async () => {
    await backUpNow();
    toast('Backup downloaded. Keep it somewhere safe, like your cloud drive.');
  };
  const exportEntries = async () => {
    const csv = entriesCsv(await exportAllData());
    if (!csv) return toast('Nothing logged to export yet.', 'info');
    downloadBlob(`lifexp-entries-${todayKey()}.csv`, csv, 'text/csv');
    toast('Your entries were exported.');
  };

  const importFile = async (file?: File) => {
    if (!file) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      toast('That file is not a valid LifeXP JSON backup.', 'warning');
      return;
    }
    try {
      const valid = validateBackupPayload(parsed);
      setPreview(backupSummary(valid));
      setPayload(valid);
    } catch (error) {
      setPreview(null);
      setPayload(null);
      toast(error instanceof Error ? error.message : 'That backup could not be imported.', 'warning');
    }
  };

  const applyImport = async () => {
    if (!payload) return;
    setBusy(true);
    try {
      await downloadBackup('lifexp-before-import');
      await importBackup(payload, mode);
      toast(mode === 'merge' ? 'Backup added to what is here.' : 'Backup restored.');
      setPayload(null);
      setPreview(null);
    } catch { toast('That did not work, so nothing was changed.', 'warning'); }
    setBusy(false);
  };

  const exportCsv = async (name: keyof BackupPayload, label: string) => {
    const backup = await exportAllData();
    const rows = backup[name];
    if (!Array.isArray(rows) || !rows.length) return toast(`No ${label.toLowerCase()} to export yet.`, 'info');
    downloadBlob(`lifexp-${name}.csv`, toCsv(rows as unknown as Record<string, unknown>[]), 'text/csv');
    toast(`${label} exported.`);
  };

  const exportHabitHistory = async () => {
    const backup = await exportAllData();
    const csv = habitHistoryCsv(backup.habitCompletions, backup.habits, backup.categories);
    if (!csv) return toast('No habit history to export yet.', 'info');
    downloadBlob(`lifexp-habit-history-${backup.exportedAt.slice(0, 10)}.csv`, csv, 'text/csv');
    toast('Habit history CSV exported.');
  };

  const clearAll = async () => {
    const phrase = window.prompt('This deletes everything LifeXP has saved in this browser. Type DELETE to go ahead.');
    if (phrase?.trim().toUpperCase() !== 'DELETE') return toast('Nothing was deleted.', 'info');
    await db.delete();
    forgetLocalState();
    window.location.reload();
  };

  const last = data.settings.lastBackupAt;
  return (
    <main className="page-grid">
      <section className="panel span-2">
        <div className="panel-title"><div><h2>Back up</h2><p>{synced ? 'Sync keeps your devices the same, mistakes included. A backup is a copy from today that you can go back to.' : 'Your records live only in this browser. A backup is one file with everything in it.'}</p></div></div>
        <div className="backup-hero">
          <div><strong>Last backup</strong><span>{last ? prettyDate(last) : 'Not yet'}</span></div>
          <button className="btn primary" onClick={exportBackup}><Download size={16} /> Download a backup</button>
        </div>
        <p className="note">{kept === undefined ? 'Checking how this browser keeps your data.' : kept ? 'This browser has agreed to keep your data, even when space runs low.' : 'This browser may clear your data when space runs low or after a long time away, so back up now and then. Adding LifeXP to your home screen helps.'}</p>
        {apple ? <p className="note">On an iPhone or iPad, add LifeXP to your home screen: tap Share, then Add to Home Screen. Safari can clear a site you have not opened for a week, and an app on the home screen keeps its own count.</p> : null}
      </section>

      <section className="panel">
        <div className="panel-title"><div><h3>Restore</h3><p>See what is in a backup before anything changes.</p></div></div>
        <label className="file-drop">
          <Upload size={24} />
          <span>Choose a LifeXP backup</span>
          <input type="file" accept="application/json,.json,.txt,text/plain" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {preview && payload ? (
          <div className="import-preview">
            <p>Backup from <b>{prettyDate(payload.exportedAt)}</b></p>
            <dl className="backup-counts">{preview.filter(([, count]) => count).map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{num(count)}</dd></div>)}</dl>
            <fieldset className="choice"><legend>What should happen?</legend>
              <label><input type="radio" name="mode" checked={mode === 'merge'} onChange={() => setMode('merge')} /><span><b>Add to what is here</b><small>Habits and metrics with the same name are joined up.</small></span></label>
              <label><input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} /><span><b>Replace what is here</b><small>{synced ? 'Every device you sync ends up exactly like the backup.' : 'This device ends up exactly like the backup.'}</small></span></label>
            </fieldset>
            <p className="note">A copy of what is here now is downloaded first, just in case.</p>
            <button className="btn primary" disabled={busy} onClick={applyImport}>Restore</button>
          </div>
        ) : null}
      </section>

      <ImportCard />

      <section className="panel span-2">
        <div className="panel-title"><div><h3>Spreadsheets</h3><p>Every habit, metric, session and note you logged, one line each.</p></div></div>
        <div className="row-actions">
          <button className="btn" onClick={exportEntries}><FileSpreadsheet size={16} /> My entries</button>
          <button className="btn" onClick={exportHabitHistory}><FileSpreadsheet size={16} /> Habit history</button>
        </div>
        <details className="more-options"><summary>Raw tables</summary>
          <div className="ideas">{TABLES.map(([name, label]) => <button type="button" key={name} onClick={() => exportCsv(name, label)}>{label}</button>)}</div>
        </details>
      </section>

      <section className="panel danger-zone">
        <div className="panel-title"><div><h3>Delete everything</h3><p>This cannot be undone. Download a backup first.{synced ? ' Only this device is emptied: your other devices and the synced copy stay.' : ''}</p></div></div>
        <button className="btn danger" onClick={clearAll}><Trash2 size={16} /> Clear all local data</button>
      </section>
    </main>
  );
}
