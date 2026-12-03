const CHANNEL = 'crittercoop';

const hasChannel = (): boolean => typeof BroadcastChannel !== 'undefined';

/** Tell other tabs a save landed. A no-op where BroadcastChannel is missing. */
export function announceSaved(revision: number): void {
  if (!hasChannel()) return;
  const ch = new BroadcastChannel(CHANNEL);
  ch.postMessage({ type: 'saved', revision });
  ch.close();
}

/** Listen for saves made by other tabs. Returns an unsubscribe function. */
export function onOtherTabSaved(cb: (revision: number) => void): () => void {
  if (!hasChannel()) return () => {};
  const ch = new BroadcastChannel(CHANNEL);
  ch.onmessage = (e: MessageEvent) => {
    const d = e.data as { type?: unknown; revision?: unknown } | null;
    if (d && d.type === 'saved' && typeof d.revision === 'number') cb(d.revision);
  };
  return () => ch.close();
}
