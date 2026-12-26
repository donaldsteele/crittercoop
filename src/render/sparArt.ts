import { PALETTE } from '../data';
import { ART_SCALE } from './sprites';
import { drawClouds, drawGround, drawHills, drawSky } from './scenery';

// Spar art: move icons and bursts (spar.png, 16×16 cells), event props (arena.png, 32×32
// cells) and the arena backdrop, which is drawn in code from palette colours. Both
// sheets are fixed-colour, like overlays.png, and are drawn without recolouring.

export type SparIcon = 'pounce' | 'guard' | 'trick' | 'flinch' | 'hit' | 'crit' | 'ribbon' | 'shield';
export type ArenaProp = 'thunder' | 'the-dark' | 'water' | 'loud-noises' | 'bugs' | 'ghosts';

/** Cell order of spar.png (128×16, each cell drawn 8 layout px square). */
export const SPAR_ICONS: readonly SparIcon[] = ['pounce', 'guard', 'trick', 'flinch', 'hit', 'crit', 'ribbon', 'shield'];
/** Cell order of arena.png (192×32, each cell drawn 16 layout px square). */
export const ARENA_PROPS: readonly ArenaProp[] = ['thunder', 'the-dark', 'water', 'loud-noises', 'bugs', 'ghosts'];

let icons: HTMLImageElement | null = null;
let props: HTMLImageElement | null = null;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

export async function preloadSparArt(): Promise<void> {
  [icons, props] = await Promise.all([loadImage('/sprites/spar.png'), loadImage('/sprites/arena.png')]);
}

/** Draws an icon with its top-left at (x, y), `scale` canvas pixels per art pixel. */
export function drawSparIcon(ctx: CanvasRenderingContext2D, icon: SparIcon, x: number, y: number, scale: number): void {
  if (!icons) return;
  const c = 8 * ART_SCALE;
  ctx.imageSmoothingEnabled = false; // pixel art stays crisp on a smooth canvas
  ctx.drawImage(icons, SPAR_ICONS.indexOf(icon) * c, 0, c, c, x, y, 8 * scale, 8 * scale);
}

const MAT = PALETTE[3]!; // sand
const MAT_EDGE = PALETTE[8]!; // butter: the mat's stitched border
const ROPE_LIGHT = PALETTE[6]!; // pink: the rope's twist
const POST = PALETTE[3]!;
const OUTLINE = PALETTE[0]!;
const ROPE = PALETTE[5]!; // rose
const CAP = PALETTE[6]!; // pink
const DARK = PALETTE[1]!; // deep plum, for the dark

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
 * The spar arena: sky, meadow ground, a sand mat and a rope ring between two posts, plus
 * the current event's prop. Everything is drawn in `p`-pixel blocks (p = h / 42, so an
 * 84-high canvas matches sprites at scale 2). With `reducedMotion` nothing moves.
 */
export function drawArena(
  ctx: CanvasRenderingContext2D, w: number, h: number, prop: ArenaProp | null, tMs: number, reducedMotion: boolean,
): void {
  const p = Math.max(1, Math.round(h / 42));
  const cols = Math.floor(w / p);
  const rows = Math.floor(h / p);
  const gy = Math.round((h * GROUND_AT) / p); // ground line, in blocks
  const t = reducedMotion ? 0 : tMs;
  const block = (x: number, y: number, bw: number, bh: number): void => ctx.fillRect(x * p, y * p, bw * p, bh * p);

  drawSky(ctx, w, h, gy * p, p);
  drawClouds(ctx, w, p, CLOUDS, t, reducedMotion);
  drawHills(ctx, w, gy * p, p);
  drawGround(ctx, w, h, gy * p, p, TUFTS);
  const fine = (fx: number, fy: number, fw: number, fh: number): void => ctx.fillRect((fx * p) / 2, (fy * p) / 2, (fw * p) / 2, (fh * p) / 2);

  // The ring: two posts with a sand mat between them and two sagging ropes.
  const postW = 3;
  const postH = 15;
  const left = 3;
  const right = cols - 3 - postW;
  const top = gy + 2 - postH;
  ctx.fillStyle = MAT;
  block(left + 1, gy + 1, right - left + 1, rows - gy - 3);
  // A stitched border half a block inside the mat's edge.
  ctx.fillStyle = MAT_EDGE;
  const mx = 2 * (left + 1), my = 2 * (gy + 1), mw = 2 * (right - left + 1), mh = 2 * (rows - gy - 3);
  for (let x = mx + 1; x < mx + mw - 1; x += 2) { fine(x, my + 1, 1, 1); fine(x, my + mh - 2, 1, 1); }
  for (let y = my + 3; y < my + mh - 2; y += 2) { fine(mx + 1, y, 1, 1); fine(mx + mw - 2, y, 1, 1); }
  // Two sagging ropes, each a rose line with a pink twist every block.
  for (const ry of [top + 3, top + 8]) {
    const span = right - (left + postW);
    const third = Math.floor(span / 3);
    const segs: [number, number, number][] = [[left + postW, ry, third], [left + postW + third, ry + 1, span - 2 * third], [right - third, ry, third]];
    for (const [x, y, n] of segs) {
      ctx.fillStyle = ROPE;
      block(x, y, n, 1);
      ctx.fillStyle = ROPE_LIGHT;
      for (let i = 0; i < n; i++) fine(2 * (x + i), 2 * y, 1, 1);
    }
  }
  for (const x of [left, right]) {
    ctx.fillStyle = OUTLINE;
    block(x, top, postW, postH);
    block(x - 1, top - 1, postW + 2, 3);
    ctx.fillStyle = POST;
    block(x + 1, top + 2, 1, postH - 3);
    fine(2 * x + 1, 2 * (top + 2), 1, 2 * (postH - 3)); // a lit left edge
    ctx.fillStyle = MAT_EDGE;
    fine(2 * (x + 1), 2 * (top + 2), 1, 2 * (postH - 3)); // and a highlight down the post
    ctx.fillStyle = CAP;
    block(x, top, postW, 1);
  }

  if (!prop) return;
  if (prop === 'the-dark') {
    // The lights flicker: a deep plum veil that briefly thickens every couple of seconds.
    ctx.save();
    ctx.globalAlpha = t % 2200 < 160 ? 0.5 : 0.32;
    ctx.fillStyle = DARK;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
  if (!props) return;
  const place = PLACES[prop];
  let x = Math.round(place.cx * cols) - 8;
  let y = place.onGround ? gy + place.top - 15 : place.top;
  const beat = Math.floor(t / 400);
  if (place.move === 'bob') y += beat % 2;
  if (place.move === 'shake') x += beat % 2;
  if (place.move === 'drift') y += [0, 1, 1, 0][Math.floor(t / 600) % 4]!;
  if (place.move === 'scuttle') x += [0, 1, 2, 3, 3, 2, 1, 0][Math.floor(t / 250) % 8]! - 1;
  const c = 16 * ART_SCALE;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(props, ARENA_PROPS.indexOf(prop) * c, 0, c, c, x * p, y * p, 16 * p, 16 * p);
}
