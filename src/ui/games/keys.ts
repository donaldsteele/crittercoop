// Keys shared by the game shell and the game views.
import type { SnackInput } from '../../core/games/snackCatch';

/** Escape or P pauses a running game. */
export function isPauseKey(e: { key: string }): boolean {
  return e.key === 'Escape' || e.key === 'p' || e.key === 'P';
}

/**
 * Keys whose default action (scrolling the page) is cancelled while a game runs. `useGameKeys` calls preventDefault
 * for these in every game, except when the key is aimed at a focused control, so Space still presses a focused
 * button (Match's cards, Pause, Resume).
 */
export const GAME_KEYS: ReadonlySet<string> = new Set([' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

const LEFT: ReadonlySet<string> = new Set(['ArrowLeft', 'a', 'A']);
const RIGHT: ReadonlySet<string> = new Set(['ArrowRight', 'd', 'D']);
const HOP: ReadonlySet<string> = new Set([' ', 'ArrowUp', 'w', 'W', 'Enter']);

/** Snack Catch input from the keys held: left −1, right +1, both or neither 0. A pointer's targetX passes through. */
export function snackInput(held: ReadonlySet<string>, targetX: number | null): SnackInput {
  let left = false;
  let right = false;
  for (const k of held) {
    if (LEFT.has(k)) left = true;
    if (RIGHT.has(k)) right = true;
  }
  return { dir: left === right ? 0 : left ? -1 : 1, targetX };
}

/** True for a key that moves Snack Catch's pet. */
export const isSnackKey = (key: string): boolean => LEFT.has(key) || RIGHT.has(key);

/** Space, ↑, W or Enter hops. */
export const isHopKey = (key: string): boolean => HOP.has(key);

/** True when a key event belongs to a focused control (a button or link), which keeps its own Space and Enter. */
export function fromControl(e: Event): boolean {
  const t = e.target;
  return t instanceof HTMLElement && t.closest('button, a, input, textarea, select') !== null;
}
