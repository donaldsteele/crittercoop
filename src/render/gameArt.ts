// Game art: the Match snack faces, the Snack Catch, Hop, Dance Off, Visitors, Burrow Bop and Kitchen sprites and the
// card back, each 16 layout px square. Since soft art phase 3 they are drawn in code (soft/softGameArt.ts); the old
// pixel sheet (games.png) is gone and its grid is kept in art/old/games.txt for the dev gallery's old-beside-new view.

import { drawSoftGameSprite } from './soft/softGameArt';

export type GameSprite = 'berry' | 'fish' | 'honey' | 'beetle' | 'cake' | 'puff' | 'pebble' | 'star' | 'log' | 'rock' | 'card' | 'heart' | 'note' | 'visitor' | 'mole' | 'bee' | 'hole' | 'bush' | 'berryGreen' | 'bobber' | 'tuft' | 'mushroom' | 'thorn' | 'stirPot' | 'stirArrow' | 'heartEmpty';

/**
 * The game sprites: the old sheet's 25 cells in its order (0..5 are the Match faces, in SNACK_FACES order), then the
 * empty heart Hop shows for a heart lost (the old game drew a faded full one).
 */
export const GAME_SPRITES: readonly GameSprite[] = ['berry', 'fish', 'honey', 'beetle', 'cake', 'puff', 'pebble', 'star', 'log', 'rock', 'card', 'heart', 'note', 'visitor', 'mole', 'bee', 'hole', 'bush', 'berryGreen', 'bobber', 'tuft', 'mushroom', 'thorn', 'stirPot', 'stirArrow', 'heartEmpty'];

/** Nothing to load since the sprites are drawn in code; kept for callers that still wait on it (the marketing scripts). */
export function preloadGameArt(): Promise<void> {
  return Promise.resolve();
}

/** Draws a sprite with its top-left at (x, y), 16 layout px square at `scale` canvas px per layout px. */
export function drawGameSprite(ctx: CanvasRenderingContext2D, key: GameSprite, x: number, y: number, scale: number): void {
  drawSoftGameSprite(ctx, key, x, y, 16 * scale);
}

/** The snack sprite for a Match face (0..5). */
export function faceSprite(face: number): GameSprite {
  const key = GAME_SPRITES[face];
  if (face < 0 || face > 5 || !key) throw new RangeError(`face ${face} is not 0..5`);
  return key;
}
