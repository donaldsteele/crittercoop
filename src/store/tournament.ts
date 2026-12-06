import { isTournament } from '../core/tournament';
import type { Tournament } from '../core/tournament';

// The Game night tournament in progress, kept in its own localStorage key outside the main save so a locked
// screen or a closed app resumes where it left off. Every access is guarded: with storage blocked or missing,
// the tournament simply lasts only while the screen is open.

export const TOURNAMENT_KEY = 'crittercoop.gamenight.v1';
/** A tournament older than this is offered as "Resume or start over". */
export const TOURNAMENT_STALE_MS = 24 * 60 * 60_000;

/** The saved tournament, or null when there is none or it is unreadable or inconsistent. */
export function loadTournament(now: number): { t: Tournament; stale: boolean } | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(TOURNAMENT_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  let t: unknown;
  try {
    t = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isTournament(t)) return null;
  return { t, stale: now - t.createdAt > TOURNAMENT_STALE_MS };
}

export function saveTournament(t: Tournament): void {
  try {
    localStorage.setItem(TOURNAMENT_KEY, JSON.stringify(t));
  } catch {
    /* storage blocked: the tournament lasts only while the screen is open */
  }
}

export function clearTournament(): void {
  try {
    localStorage.removeItem(TOURNAMENT_KEY);
  } catch {
    /* storage blocked: nothing was saved */
  }
}
