import { backupSchema } from '../store/backup';
import { migrate, readRawSave } from '../store/save';

/** Download `text` as a file. Throws if the browser can't make the file. */
export function downloadFile(text: string, fileName: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The backup schema of a stored save, computed from its migrated coop; undefined if it doesn't migrate. */
function migratedBackupSchema(raw: unknown): 1 | 2 | undefined {
  try {
    return backupSchema(migrate(raw).coop);
  } catch {
    return undefined;
  }
}

/**
 * Download the stored save as IndexedDB holds it, for when it can't be read or the app has crashed. An object gets
 * the backup marker, so a save that is in fact fine can be restored from it. Only when the save migrates cleanly is
 * one field changed: `schema` becomes the backup schema of the migrated coop, so a coop v0.1.0 can't read says 2 and
 * v0.1.0 refuses it as newer. A save that fails to migrate is downloaded unchanged.
 */
export async function downloadRawSave(): Promise<'downloaded' | 'empty' | 'failed'> {
  try {
    const raw = await readRawSave();
    if (raw === undefined) return 'empty';
    const isPlainObject = typeof raw === 'object' && raw !== null && !Array.isArray(raw);
    const schema = migratedBackupSchema(raw);
    const text = JSON.stringify(isPlainObject ? { app: 'crittercoop', ...raw, ...(schema === undefined ? {} : { schema }) } : raw);
    downloadFile(text, `crittercoop-save-${new Date().toISOString().slice(0, 10)}.json`);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}
