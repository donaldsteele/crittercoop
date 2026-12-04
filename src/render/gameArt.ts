// Game art: the Match snack faces, Snack Catch and Hop sprites and the card back
// (games.png, 16×16 cells). Like expedition.png it is a fixed-colour sheet, drawn without recolouring.

export type GameSprite = 'berry' | 'fish' | 'honey' | 'beetle' | 'cake' | 'puff' | 'pebble' | 'star' | 'log' | 'rock' | 'card' | 'heart' | 'note' | 'visitor' | 'mole' | 'bee' | 'hole';

/** Cell order of games.png (272×16). Cells 0..5 are the Match faces, in SNACK_FACES order. */
export const GAME_SPRITES: readonly GameSprite[] = ['berry', 'fish', 'honey', 'beetle', 'cake', 'puff', 'pebble', 'star', 'log', 'rock', 'card', 'heart', 'note', 'visitor', 'mole', 'bee', 'hole'];

let sheet: HTMLImageElement | null = null;

export function preloadGameArt(url = '/sprites/games.png'): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { sheet = img; resolve(); };
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

/** Draws a sprite with its top-left at (x, y), `scale` canvas pixels per art pixel. */
export function drawGameSprite(ctx: CanvasRenderingContext2D, key: GameSprite, x: number, y: number, scale: number): void {
  if (!sheet) return;
  ctx.drawImage(sheet, GAME_SPRITES.indexOf(key) * 16, 0, 16, 16, x, y, 16 * scale, 16 * scale);
}

/** The snack sprite for a Match face (0..5). */
export function faceSprite(face: number): GameSprite {
  const key = GAME_SPRITES[face];
  if (face < 0 || face > 5 || !key) throw new RangeError(`face ${face} is not 0..5`);
  return key;
}
