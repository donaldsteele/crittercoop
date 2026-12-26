import { SEASON_LOOKS, drawClouds } from './scenery';
import { drawSoftIcon } from './soft/softIcons';
import { drawArenaProp, drawDarkVeil, paintArenaRing } from './soft/softArena';
import { paintSoftBackdrop } from './soft/softScene';
import { canvasDensityOf, drawRectPicture } from './soft/softPetDraw';

// Spar art: the move icons and bursts, the six event props and the arena, all in the soft style since soft art phase 3
// (soft/softIcons.ts, soft/softArena.ts). The old pixel cells are kept for the dev gallery only (art/old/spar.txt and
// art/old/arena.txt).

export type SparIcon = 'pounce' | 'guard' | 'trick' | 'flinch' | 'hit' | 'crit' | 'ribbon' | 'shield';
export type ArenaProp = 'thunder' | 'the-dark' | 'water' | 'loud-noises' | 'bugs' | 'ghosts';

/** Every spar icon, in the old sheet's order (each drawn 8 layout px square). */
export const SPAR_ICONS: readonly SparIcon[] = ['pounce', 'guard', 'trick', 'flinch', 'hit', 'crit', 'ribbon', 'shield'];
/** Every arena prop, in the old sheet's order (art/old/arena.txt; each drawn 16 blocks square). */
export const ARENA_PROPS: readonly ArenaProp[] = ['thunder', 'the-dark', 'water', 'loud-noises', 'bugs', 'ghosts'];

/** The spar art is drawn, not loaded: resolves at once. Kept for the callers that wait on it. */
export async function preloadSparArt(): Promise<void> {}

/** Draws an icon with its top-left at (x, y), 8 layout px square at `scale`: one soft picture made at the size it lands. */
export function drawSparIcon(ctx: CanvasRenderingContext2D, icon: SparIcon, x: number, y: number, scale: number): void {
  drawSoftIcon(ctx, icon, x, y, 8 * scale);
}

/** The ground line as a fraction of the height, as in the M3 Coop scene (62 of 84). */
const GROUND_AT = 0.74;
const CLOUDS: readonly (readonly [number, number])[] = [[4, 4], [44, 7]];
const TUFTS: readonly (readonly [number, number])[] = [[0.02, -1], [0.97, -1], [0.3, 3], [0.7, 2], [0.12, 5], [0.88, 4]];

/**
 * Where each prop sits, in blocks: `cx` is a fraction of the width for the prop's centre;
 * `top` is blocks from the top of the canvas, or, if `onGround`, how far the prop's
 * bottom row sits below the ground line. `move` is how it animates.
 */
const PLACES: Record<ArenaProp, { cx: number; top: number; onGround?: boolean; move: 'bob' | 'shake' | 'scuttle' | 'drift' | 'none' }> = {
  thunder: { cx: 0.5, top: 1, move: 'bob' },
  'the-dark': { cx: 0.2, top: 1, move: 'none' },
  water: { cx: 0.5, top: 3, onGround: true, move: 'bob' },
  'loud-noises': { cx: 0.82, top: 2, move: 'shake' },
  bugs: { cx: 0.5, top: 4, onGround: true, move: 'scuttle' },
  ghosts: { cx: 0.5, top: 3, move: 'drift' },
};

/**
 * The spar arena: the summer yard's sky, hills and meadow, a sand mat and a rope ring between two posts (one picture
 * per size), the clouds drifting over it, and the current event's prop. Laid out in `p`-pixel blocks (p = h / 42, so
 * an 84-high canvas matches sprites at scale 2), as before. With `reducedMotion` nothing moves.
 */
export function drawArena(
  ctx: CanvasRenderingContext2D, w: number, h: number, prop: ArenaProp | null, tMs: number, reducedMotion: boolean,
): void {
  const p = Math.max(1, Math.round(h / 42));
  const cols = Math.floor(w / p);
  const gy = Math.round((h * GROUND_AT) / p); // ground line, in blocks
  const t = reducedMotion ? 0 : tMs;
  drawRectPicture(ctx, `arena:${w}x${h}`, 0, 0, w, h, (g) => {
    paintSoftBackdrop(g, w, h, gy * p, SEASON_LOOKS.summer, { p, tufts: TUFTS });
    paintArenaRing(g, w, h, p, gy);
  }, canvasDensityOf(ctx));
  drawClouds(ctx, w, p, CLOUDS, t, reducedMotion);

  if (!prop || !Object.hasOwn(PLACES, prop)) return;
  // The lights flicker: a deep plum veil that briefly thickens every couple of seconds.
  if (prop === 'the-dark') drawDarkVeil(ctx, w, h, t % 2200 < 160 ? 0.5 : 0.32);
  const place = PLACES[prop];
  let x = Math.round(place.cx * cols) - 8;
  let y = place.onGround ? gy + place.top - 15 : place.top;
  const beat = Math.floor(t / 400);
  if (place.move === 'bob') y += beat % 2;
  if (place.move === 'shake') x += beat % 2;
  if (place.move === 'drift') y += [0, 1, 1, 0][Math.floor(t / 600) % 4]!;
  if (place.move === 'scuttle') x += [0, 1, 2, 3, 3, 2, 1, 0][Math.floor(t / 250) % 8]! - 1;
  drawArenaProp(ctx, prop, x * p, y * p, 16 * p);
}
