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
 * Download the stored save exactly as IndexedDB holds it, never checked or changed, for when it can't be read or
 * the app has crashed. An object gets the backup marker, so a save that is in fact fine can be restored from it.
 */
export async function downloadRawSave(): Promise<'downloaded' | 'empty' | 'failed'> {
  try {
    const raw = await readRawSave();
    if (raw === undefined) return 'empty';
    const isPlainObject = typeof raw === 'object' && raw !== null && !Array.isArray(raw);
    const text = JSON.stringify(isPlainObject ? { app: 'crittercoop', ...raw } : raw);
    downloadFile(text, `crittercoop-save-${new Date().toISOString().slice(0, 10)}.json`);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}
