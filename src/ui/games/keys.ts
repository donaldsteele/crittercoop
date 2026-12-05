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

const LANE_KEYS: Readonly<Record<string, 0 | 1 | 2>> = { ArrowLeft: 0, a: 0, A: 0, ArrowDown: 1, s: 1, S: 1, ArrowRight: 2, d: 2, D: 2 };

/** Dance Off's lane for ← ↓ → or A S D, else null. */
export const laneOfKey = (key: string): 0 | 1 | 2 | null => LANE_KEYS[key] ?? null;

const DROP: ReadonlySet<string> = new Set([' ', 'ArrowDown', 'Enter']);

/** Rock Stack drops on Space, ↓ or Enter. */
export const isDropKey = (key: string): boolean => DROP.has(key);

/** True when a key event belongs to a focused control (a button or link), which keeps its own Space and Enter. */
export function fromControl(e: Event): boolean {
  const t = e.target;
  return t instanceof HTMLElement && t.closest('button, a, input, textarea, select') !== null;
}

/** Visitors' choice for the keys 1 2 3 (0..2), else null. */
export const choiceOfKey = (key: string): 0 | 1 | 2 | null => (key === '1' ? 0 : key === '2' ? 1 : key === '3' ? 2 : null);

const PAD_KEYS: Readonly<Record<string, 0 | 1 | 2 | 3>> = { '1': 0, ArrowUp: 0, '2': 1, ArrowRight: 1, '3': 2, ArrowDown: 2, '4': 3, ArrowLeft: 3 };

/** Copy Me's pad for 1 2 3 4 or ↑ → ↓ ← (Leaf, Sky, Sun, Rose), else null. */
export const padOfKey = (key: string): 0 | 1 | 2 | 3 | null => PAD_KEYS[key] ?? null;

const HOLE_KEYS: Readonly<Record<string, number>> = {
  q: 0, Q: 0, w: 1, W: 1, e: 2, E: 2, a: 3, A: 3, s: 4, S: 4, d: 5, D: 5, '1': 0, '2': 1, '3': 2, '4': 3, '5': 4, '6': 5,
};

/** Burrow Bop's hole (0..5) for Q W E (top row), A S D (bottom row) or 1 to 6, else null. */
export const holeOfKey = (key: string): number | null => HOLE_KEYS[key] ?? null;

const TUFT_KEYS: Readonly<Record<string, number>> = {
  q: 0, Q: 0, w: 1, W: 1, e: 2, E: 2, a: 3, A: 3, s: 4, S: 4, d: 5, D: 5, z: 6, Z: 6, x: 7, X: 7, c: 8, C: 8,
  '1': 0, '2': 1, '3': 2, '4': 3, '5': 4, '6': 5, '7': 6, '8': 7, '9': 8,
};

/** Forage's tuft (0..8) for Q W E / A S D / Z X C (the grid's three rows) or 1 to 9, else null. */
export const tuftOfKey = (key: string): number | null => TUFT_KEYS[key] ?? null;

const ARROW_KEYS: Readonly<Record<string, 0 | 1 | 2 | 3>> = {
  ArrowLeft: 0, a: 0, A: 0, ArrowUp: 1, w: 1, W: 1, ArrowRight: 2, d: 2, D: 2, ArrowDown: 3, s: 3, S: 3,
};

/** Stir's arrow (0 left, 1 up, 2 right, 3 down) for ← ↑ → ↓ or W A S D, else null. */
export const arrowOfKey = (key: string): 0 | 1 | 2 | 3 | null => ARROW_KEYS[key] ?? null;
