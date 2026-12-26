// Game art: the Match snack faces, Snack Catch and Hop sprites and the card back
// (games.png, 32×32 cells drawn 16 layout px square). Like expedition.png it is a fixed-colour sheet, drawn without recolouring.

import { ART_SCALE } from './sprites';

export type GameSprite = 'berry' | 'fish' | 'honey' | 'beetle' | 'cake' | 'puff' | 'pebble' | 'star' | 'log' | 'rock' | 'card' | 'heart' | 'note' | 'visitor' | 'mole' | 'bee' | 'hole' | 'bush' | 'berryGreen' | 'bobber' | 'tuft' | 'mushroom' | 'thorn' | 'stirPot' | 'stirArrow';

/** Cell order of games.png (dynamic width × 32, each cell drawn 16 layout px square). Cells 0..5 are the Match faces, in SNACK_FACES order. */
export const GAME_SPRITES: readonly GameSprite[] = ['berry', 'fish', 'honey', 'beetle', 'cake', 'puff', 'pebble', 'star', 'log', 'rock', 'card', 'heart', 'note', 'visitor', 'mole', 'bee', 'hole', 'bush', 'berryGreen', 'bobber', 'tuft', 'mushroom', 'thorn', 'stirPot', 'stirArrow'];

let sheet: HTMLImageElement | null = null;

export function preloadGameArt(url = '/sprites/games.png'): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { sheet = img; resolve(); };
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

/** Draws a sprite with its top-left at (x, y), 16 layout px square at `scale` canvas px per layout px. */
export function drawGameSprite(ctx: CanvasRenderingContext2D, key: GameSprite, x: number, y: number, scale: number): void {
  if (!sheet) return;
  const c = 16 * ART_SCALE;
  ctx.imageSmoothingEnabled = false; // pixel art stays crisp on a smooth canvas
  ctx.drawImage(sheet, GAME_SPRITES.indexOf(key) * c, 0, c, c, x, y, 16 * scale, 16 * scale);
}

/** The snack sprite for a Match face (0..5). */
export function faceSprite(face: number): GameSprite {
  const key = GAME_SPRITES[face];
  if (face < 0 || face > 5 || !key) throw new RangeError(`face ${face} is not 0..5`);
  return key;
}
