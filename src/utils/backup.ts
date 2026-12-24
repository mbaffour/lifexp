import { db, exportAllData } from '../db/lifexpDb';
import { downloadBlob } from './export';

export async function downloadBackup(name = 'lifexp-backup') {
  const backup = await exportAllData();
  downloadBlob(`${name}-${backup.exportedAt.slice(0, 10)}.json`, JSON.stringify(backup, null, 2));
  return backup;
}
export async function backUpNow() {
  const backup = await downloadBackup();
  await db.settings.update('settings', { lastBackupAt: backup.exportedAt, backupSnoozedUntil: undefined });
}

/** Ask the browser not to clear this data when space runs low. It may say no, and that is worth knowing. */
export async function keepStorage() {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return Boolean(await navigator.storage?.persist?.());
  } catch { return false; }
}
