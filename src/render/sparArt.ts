import { PALETTE } from '../data';

// Spar art: move icons and bursts (spar.png, 8×8 cells), event props (arena.png, 16×16
// cells) and the arena backdrop, which is drawn in code from palette colours. Both
// sheets are fixed-colour, like overlays.png, and are drawn without recolouring.

export type SparIcon = 'pounce' | 'guard' | 'trick' | 'flinch' | 'hit' | 'crit' | 'ribbon' | 'shield';
export type ArenaProp = 'thunder' | 'the-dark' | 'water' | 'loud-noises' | 'bugs' | 'ghosts';

/** Cell order of spar.png (64×8). */
export const SPAR_ICONS: readonly SparIcon[] = ['pounce', 'guard', 'trick', 'flinch', 'hit', 'crit', 'ribbon', 'shield'];
/** Cell order of arena.png (96×16). */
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
  ctx.drawImage(icons, SPAR_ICONS.indexOf(icon) * 8, 0, 8, 8, x, y, 8 * scale, 8 * scale);
}

const SKY = PALETTE[10]!; // mint, as in the Coop scene
const CLOUD = PALETTE[2]!;
const GROUND = PALETTE[11]!;
const GRASS = PALETTE[12]!;
const MAT = PALETTE[3]!; // sand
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

  ctx.fillStyle = SKY;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = CLOUD;
  const drift = Math.floor(t / 1500);
  for (const [cx, cy] of CLOUDS) {
    const x = ((cx + drift) % (cols + 12)) - 10;
    block(x, cy, 9, 2);
    block(x + 2, cy - 1, 5, 1);
  }

  ctx.fillStyle = GROUND;
  ctx.fillRect(0, gy * p, w, h - gy * p);
  ctx.fillStyle = GRASS;
  block(0, gy, cols + 1, 1);
  for (const [fx, dy] of TUFTS) {
    const x = Math.round(fx * (cols - 3));
    block(x, gy + dy, 1, 1);
    block(x + 2, gy + dy, 1, 1);
    block(x + 1, gy + dy + 1, 1, 1);
  }

  // The ring: two posts with a sand mat between them and two sagging ropes.
  const postW = 3;
  const postH = 15;
  const left = 3;
  const right = cols - 3 - postW;
  const top = gy + 2 - postH;
  ctx.fillStyle = MAT;
  block(left + 1, gy + 1, right - left + 1, rows - gy - 3);
  ctx.fillStyle = ROPE;
  for (const ry of [top + 3, top + 8]) {
    const span = right - (left + postW);
    const third = Math.floor(span / 3);
    block(left + postW, ry, third, 1);
    block(left + postW + third, ry + 1, span - 2 * third, 1);
    block(right - third, ry, third, 1);
  }
  for (const x of [left, right]) {
    ctx.fillStyle = OUTLINE;
    block(x, top, postW, postH);
    block(x - 1, top - 1, postW + 2, 3);
    ctx.fillStyle = POST;
    block(x + 1, top + 2, 1, postH - 3);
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
  ctx.drawImage(props, ARENA_PROPS.indexOf(prop) * 16, 0, 16, 16, x * p, y * p, 16 * p, 16 * p);
}
