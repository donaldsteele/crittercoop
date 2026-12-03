import { rawBackupText } from '../store/backup';
import { readRawSave } from '../store/save';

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

/**
 * Download the stored save as IndexedDB holds it, for when it can't be read or the app has crashed. Only its
 * `schema` may change, so that a coop v0.1.0 can't read says 2 and v0.1.0 refuses it as newer: see rawBackupText.
 */
export async function downloadRawSave(): Promise<'downloaded' | 'empty' | 'failed'> {
  try {
    const raw = await readRawSave();
    if (raw === undefined) return 'empty';
    downloadFile(rawBackupText(raw), `crittercoop-save-${new Date().toISOString().slice(0, 10)}.json`);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}
