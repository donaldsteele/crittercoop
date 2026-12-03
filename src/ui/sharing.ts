import { useRef, useState } from 'preact/hooks';
import { sfx } from '../audio/sfx';
import { shareUrl } from '../core/sharecode';

/** The share code someone opened before they had a coop, kept through onboarding. */
export const PENDING_ADOPT_KEY = 'crittercoop.pendingAdopt';

/** Remember a code to adopt once onboarding is done. Silently skipped where sessionStorage is blocked. */
export function stashPendingAdopt(code: string): void {
  try {
    sessionStorage.setItem(PENDING_ADOPT_KEY, code);
  } catch {
    /* storage blocked: onboarding then lands on the pet as usual */
  }
}

/** Forget the pending code: the user left the adopt link before finishing onboarding. */
export function clearPendingAdopt(): void {
  try {
    sessionStorage.removeItem(PENDING_ADOPT_KEY);
  } catch {
    /* storage blocked: nothing was stashed */
  }
}

/** The pending code, if any; it is forgotten once taken. */
export function takePendingAdopt(): string | null {
  try {
    const code = sessionStorage.getItem(PENDING_ADOPT_KEY);
    sessionStorage.removeItem(PENDING_ADOPT_KEY);
    return code;
  } catch {
    return null;
  }
}

const PRODUCTION_ORIGIN = new URL(shareUrl('')).origin;

/** The adopt link for a code: the crittercoop.com share URL, or this origin's equivalent in dev and tests. */
export function adoptLink(code: string): string {
  if (typeof location === 'undefined' || location.origin === PRODUCTION_ORIGIN) return shareUrl(code);
  return `${location.origin}/#/adopt/${code}`;
}

/** Copy text to the clipboard. On failure, select `fallback`'s text so the user can copy it by hand. */
async function copyText(text: string, fallback: HTMLElement | null): Promise<boolean> {
  try {
    if (!navigator.clipboard) throw new Error('no clipboard');
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    if (fallback) {
      const range = document.createRange();
      range.selectNodeContents(fallback);
      const sel = getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    return false;
  }
}

/** A Copy link button's behaviour: put `ref` on the element showing the link, call `copy`, show `status`. */
export function useCopyLink<T extends HTMLElement>(link: string) {
  const ref = useRef<T>(null);
  const [status, setStatus] = useState<string | null>(null);
  const copy = async (): Promise<void> => {
    const ok = await copyText(link, ref.current);
    sfx.play(ok ? 'tap' : 'error');
    setStatus(ok ? 'Link copied!' : 'Copy the selected link.');
  };
  return { ref, status, copy };
}
