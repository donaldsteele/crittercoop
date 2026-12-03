const CHANNEL = 'crittercoop';

// One channel object per tab for both posting and listening: a channel never receives its own
// posts, so a tab is only told about saves made by other tabs.
let channel: BroadcastChannel | undefined;

function getChannel(): BroadcastChannel | undefined {
  if (typeof BroadcastChannel === 'undefined') return undefined;
  channel ??= new BroadcastChannel(CHANNEL);
  return channel;
}

/** Tell other tabs a save landed. A no-op where BroadcastChannel is missing. */
export function announceSaved(revision: number): void {
  getChannel()?.postMessage({ type: 'saved', revision });
}

/** Listen for saves made by other tabs. Returns an unsubscribe function. */
export function onOtherTabSaved(cb: (revision: number) => void): () => void {
  const ch = getChannel();
  if (!ch) return () => {};
  const handler = (e: MessageEvent): void => {
    const d = e.data as { type?: unknown; revision?: unknown } | null;
    if (d && d.type === 'saved' && typeof d.revision === 'number') cb(d.revision);
  };
  ch.addEventListener('message', handler);
  return () => ch.removeEventListener('message', handler);
}
