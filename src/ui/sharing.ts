import { useRef, useState } from 'preact/hooks';
import { sfx } from '../audio/sfx';
import { decodeAnyCode, giftUrl, joinUrl, shareUrl, sparUrl, teamUrl, trophyUrl } from '../core/sharecode';
import type { SparPayload } from '../core/sharecode';
import type { CoopState, PetId } from '../core/types';

/** The share code someone opened before they had a coop, kept through onboarding. */
export const PENDING_ADOPT_KEY = 'crittercoop.pendingAdopt';
/** The spar code someone opened before they had a coop, kept through onboarding. */
export const PENDING_SPAR_KEY = 'crittercoop.pendingSpar';

/** Remember a code under `key` until onboarding is done. Silently skipped where sessionStorage is blocked. */
function stash(key: string, code: string): void {
  try {
    sessionStorage.setItem(key, code);
  } catch {
    /* storage blocked: onboarding then lands on the pet as usual */
  }
}

function forget(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* storage blocked: nothing was stashed */
  }
}

/** The code stashed under `key`, if any; it is forgotten once taken. */
function take(key: string): string | null {
  try {
    const code = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    return code;
  } catch {
    return null;
  }
}

/** Remember a code to adopt once onboarding is done. */
export const stashPendingAdopt = (code: string): void => stash(PENDING_ADOPT_KEY, code);
/** Forget the pending code: the user left the adopt link before finishing onboarding. */
export const clearPendingAdopt = (): void => forget(PENDING_ADOPT_KEY);
/** The pending adopt code, if any; it is forgotten once taken. */
export const takePendingAdopt = (): string | null => take(PENDING_ADOPT_KEY);

/** Remember a friend's spar code to open once onboarding is done. */
export const stashPendingSpar = (code: string): void => stash(PENDING_SPAR_KEY, code);
/** Forget the pending spar code: the user left the spar link before finishing onboarding. */
export const clearPendingSpar = (): void => forget(PENDING_SPAR_KEY);
/** The pending spar code, if any; it is forgotten once taken. */
export const takePendingSpar = (): string | null => take(PENDING_SPAR_KEY);

const PRODUCTION_ORIGIN = new URL(shareUrl('')).origin;
const inProduction = (): boolean => typeof location === 'undefined' || location.origin === PRODUCTION_ORIGIN;

/** The adopt link for a code: the crittercoop.com share URL, or this origin's equivalent in dev and tests. */
export function adoptLink(code: string): string {
  return inProduction() ? shareUrl(code) : `${location.origin}/#/adopt/${code}`;
}

/** The spar link for a code: the crittercoop.com spar URL, or this origin's equivalent in dev and tests. */
export function sparLink(code: string): string {
  return inProduction() ? sparUrl(code) : `${location.origin}/#/spar/${code}`;
}

/** The Game night entry link for a code, likewise. */
export function joinLink(code: string): string {
  return inProduction() ? joinUrl(code) : `${location.origin}/#/join/${code}`;
}

/** The Game night trophy link for a code, likewise. */
export function trophyLink(code: string): string {
  return inProduction() ? trophyUrl(code) : `${location.origin}/#/trophy/${code}`;
}

/** The gift link for a code, likewise. */
export function giftLink(code: string): string {
  return inProduction() ? giftUrl(code) : `${location.origin}/#/gift/${code}`;
}

/** The team trip link for a code, likewise. */
export function teamLink(code: string): string {
  return inProduction() ? teamUrl(code) : `${location.origin}/#/team/${code}`;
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

/** Your locked friend-spar code, kept so a reload or the camera opening a friend's link can't lose it. */
export const LOCKED_SPAR_KEY = 'crittercoop.lockedSpar';
/** A lock older than this is forgotten. */
export const LOCKED_SPAR_TTL_MS = 30 * 60_000;

export interface LockedSpar { code: string; petId: PetId; lockedAt: number }

export function saveLockedSpar(lock: LockedSpar): void {
  try {
    localStorage.setItem(LOCKED_SPAR_KEY, JSON.stringify(lock));
  } catch {
    /* storage blocked: the lock lasts only while this screen is open */
  }
}

export function clearLockedSpar(): void {
  try {
    localStorage.removeItem(LOCKED_SPAR_KEY);
  } catch {
    /* storage blocked: nothing was saved */
  }
}

/**
 * The saved lock, if it is fresh, decodes, and belongs to a pet in this coop's Coop (not the Meadow).
 * A stale or unusable lock is forgotten.
 */
export function loadLockedSpar(coop: CoopState, now: number): (LockedSpar & { payload: SparPayload }) | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(LOCKED_SPAR_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const lock = JSON.parse(raw) as Partial<LockedSpar>;
    if (typeof lock.code !== 'string' || typeof lock.petId !== 'string' || typeof lock.lockedAt !== 'number') throw new Error('bad lock');
    if (now - lock.lockedAt > LOCKED_SPAR_TTL_MS) throw new Error('expired');
    const d = decodeAnyCode(lock.code);
    if (!d.ok || d.kind !== 'spar' || d.payload.senderCoopId !== coop.coopId || d.payload.pet.id !== lock.petId) throw new Error('not ours');
    if (coop.pets[lock.petId]?.life.place !== 'coop') throw new Error('pet not in the Coop');
    return { code: lock.code, petId: lock.petId, lockedAt: lock.lockedAt, payload: d.payload };
  } catch {
    clearLockedSpar();
    return null;
  }
}
