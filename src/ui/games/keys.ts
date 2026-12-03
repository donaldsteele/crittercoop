// Keys shared by the game shell and the game views.

/** Escape or P pauses a running game. */
export function isPauseKey(e: { key: string }): boolean {
  return e.key === 'Escape' || e.key === 'p' || e.key === 'P';
}

/**
 * Keys a game reads whose default action (scrolling the page) it must cancel. Each game calls preventDefault for
 * these itself; the shell never does, since Space must still press a focused button (Match's cards).
 */
export const GAME_KEYS: ReadonlySet<string> = new Set([' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
