import { rawBackupText } from '../store/backup';
import { readRawSave } from '../store/save';

/** Download `data` as a file: text of `type`, or a Blob as it is. Throws if the browser can't make the file. */
export function downloadFile(data: string | Blob, fileName: string, type = 'application/json'): void {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const pictureFiles = (blob: Blob, fileName: string): File[] => [new File([blob], fileName, { type: 'image/png' })];

const canShareFiles = (files: File[]): boolean => {
  try {
    return navigator.canShare?.({ files }) === true;
  } catch {
    return false;
  }
};

/** True when the phone can share a picture file through its share sheet. */
export function canSharePictures(): boolean {
  return canShareFiles(pictureFiles(new Blob([], { type: 'image/png' }), 'picture.png'));
}

/**
 * Share a PNG through the share sheet where the phone can, else download it. Closing the share sheet is
 * 'cancelled'; a share that fails any other way falls back to the download.
 */
export async function sharePicture(blob: Blob, fileName: string): Promise<'shared' | 'saved' | 'cancelled' | 'failed'> {
  const files = pictureFiles(blob, fileName);
  if (canShareFiles(files)) {
    try {
      await navigator.share({ files });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    downloadFile(blob, fileName);
    return 'saved';
  } catch {
    return 'failed';
  }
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
