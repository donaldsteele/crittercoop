import type { Egg, PetEntry } from '../../core/types';
import { PALETTE } from '../../data';
import { drawExpeditionIcon } from '../../render/expeditionArt';
import { drawEgg, drawPet, sizeScale } from '../../render/petRenderer';
import { now } from '../state';
import { wanderX } from '../wander';
import { PixelCanvas, prefersReducedMotion } from './PixelCanvas';

const SKY = PALETTE[10]!;
const CLOUD = PALETTE[2]!;
const SUN = PALETTE[7]!;
const GROUND = PALETTE[11]!;
const GRASS = PALETTE[12]!;
const STRAW = PALETTE[8]!;
const STRAW_DARK = PALETTE[7]!;

/** Clouds as [x, y] in blocks; they drift right and wrap. */
const CLOUDS: readonly (readonly [number, number])[] = [[6, 5], [40, 9]];
/** Grass tufts as [x fraction of width, rows below the ground line]. */
const TUFTS: readonly (readonly [number, number])[] = [[0.04, -1], [0.33, -1], [0.62, -1], [0.93, -1], [0.18, 2], [0.78, 3], [0.47, 4]];

/**
 * Sky, sun, drifting clouds, ground and grass tufts, drawn in `p`-pixel blocks so the
 * backdrop matches the pixel size of sprites drawn at scale `p`.
 */
export function drawBackdrop(
  ctx: CanvasRenderingContext2D, w: number, h: number, groundY: number, p: number, tMs: number, reducedMotion: boolean,
): void {
  const block = (x: number, y: number, bw: number, bh: number): void => ctx.fillRect(x * p, y * p, bw * p, bh * p);
  const cols = Math.ceil(w / p);
  ctx.fillStyle = SKY;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = SUN;
  const sx = cols - 9;
  block(sx + 1, 2, 4, 6);
  block(sx, 3, 6, 4);

  ctx.fillStyle = CLOUD;
  const drift = reducedMotion ? 0 : Math.floor(tMs / 1500);
  for (const [cx, cy] of CLOUDS) {
    const x = ((cx + drift) % (cols + 12)) - 10;
    block(x, cy, 9, 2);
    block(x + 2, cy - 1, 5, 1);
  }

  ctx.fillStyle = GROUND;
  ctx.fillRect(0, groundY, w, h - groundY);
  ctx.fillStyle = GRASS;
  ctx.fillRect(0, groundY, w, p);
  const gy = Math.round(groundY / p);
  for (const [fx, dy] of TUFTS) {
    const x = Math.round(fx * (cols - 3));
    block(x, gy + dy, 1, 1);
    block(x + 2, gy + dy, 1, 1);
    block(x + 1, gy + dy + 1, 1, 1);
  }
}

const W = 144;
const H = 84;
const GROUND_Y = 62;
const BASE = 2;
const SPRITE = 16;

interface Placed { entry: PetEntry; x: number; y: number; size: number }

/** Where each pet stands at `tMs`. Sleeping pets (and everyone, with reduced motion) stay put. */
function place(pets: PetEntry[], tMs: number, reducedMotion: boolean): Placed[] {
  return pets.map((entry, i) => {
    const size = SPRITE * sizeScale(entry.pet.genes.size, BASE);
    const still = reducedMotion || entry.life.sleeping;
    const x = wanderX(entry.pet.seed, still ? 0 : tMs, W, size);
    const baseline = GROUND_Y + 4 + i * 4; // later pets stand a little nearer
    return { entry, x, y: baseline - size, size };
  });
}

/** A straw nest `w` wide whose bottom edge is at `y`, drawn in BASE-pixel blocks. */
function drawNest(ctx: CanvasRenderingContext2D, x: number, y: number, w: number): void {
  const p = BASE;
  ctx.fillStyle = STRAW_DARK;
  ctx.fillRect(x, y - 2 * p, w, 2 * p);
  ctx.fillStyle = STRAW;
  ctx.fillRect(x + p, y - 3 * p, w - 2 * p, p);
  ctx.fillRect(x - p, y - p, p, p);
  ctx.fillRect(x + w, y - p, p, p);
}

/** Runaway notes lie on the ground from x = NOTE_X, NOTE_STEP apart. */
const NOTE_X = 40; // clear of the 32 px signpost at the left edge
const NOTE_STEP = 40;
const ICON = 16 * BASE;
const noteY = GROUND_Y + 10 - ICON;

interface Props {
  /** Pets at home; away and ran-away pets are not drawn. */
  pets: PetEntry[];
  /** Incubating eggs; they sit in nests on the right. */
  eggs: Egg[];
  /** Pets that ran away: each left a note on the ground. */
  notes: PetEntry[];
  /** Pets out on a trip; any at all puts up the signpost. */
  awayCount: number;
  onPet: (id: string) => void;
  onNote: (id: string) => void;
}

/** The Coop: a little meadow where up to 4 pets wander and eggs incubate. */
export function Scene({ pets, eggs, notes, awayCount, onPet, onNote }: Props) {
  const draw = (ctx: CanvasRenderingContext2D): void => {
    const t = now();
    const reduced = prefersReducedMotion();
    drawBackdrop(ctx, W, H, GROUND_Y, BASE, t, reduced);
    eggs.forEach((egg, i) => {
      const x = W - 40 - i * 40;
      drawEgg(ctx, egg, x, GROUND_Y + 8 - SPRITE * BASE, BASE, t);
      drawNest(ctx, x - BASE, GROUND_Y + 8, SPRITE * BASE + 2 * BASE);
    });
    if (awayCount > 0) drawExpeditionIcon(ctx, 'signpost', 0, GROUND_Y + 6 - ICON, BASE);
    notes.forEach((_, i) => drawExpeditionIcon(ctx, 'note', NOTE_X + i * NOTE_STEP, noteY, BASE));
    for (const p of place(pets, t, reduced)) drawPet(ctx, p.entry, p.x, p.y, BASE, t, reduced);
  };

  const tap = (x: number, y: number): void => {
    const hit = place(pets, now(), prefersReducedMotion())
      .reverse() // front-most first
      .find((p) => x >= p.x && x < p.x + p.size && y >= p.y && y < p.y + p.size);
    if (hit) {
      onPet(hit.entry.pet.id);
      return;
    }
    const note = notes.find((_, i) => {
      const nx = NOTE_X + i * NOTE_STEP;
      return x >= nx && x < nx + ICON && y >= noteY && y < noteY + ICON;
    });
    if (note) onNote(note.pet.id);
  };

  const names = pets.map((p) => p.pet.name).join(', ');
  const label = pets.length > 0 ? `The coop, with ${names}` : 'The coop';
  return <PixelCanvas width={W} height={H} label={label} class="scene notch" draw={draw} onTap={tap} />;
}
