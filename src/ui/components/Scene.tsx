import type { Egg, PetEntry } from '../../core/types';
import type { DecorPlacement } from '../../data';
import { groundDecor } from '../../render/decorArt';
import { drawExpeditionIcon } from '../../render/expeditionArt';
import { drawFestivalDeco } from '../../render/festivalArt';
import { drawEgg, drawPet, sizeScale } from '../../render/petRenderer';
import { drawClouds, drawSeasonSky, yardLook } from '../../render/scenery';
import { drawSoftBackdrop, drawSoftNest, softBackdropKept, softBackdropReady, type BackdropParts } from '../../render/soft/softScene';
import type { SeasonKey } from '../../data/seasons';
import { PET_CANVASES, drawnSize, feetY, petScale, sceneBounds, sceneInset, sceneLane, sceneWander, tapBox } from '../layout';
import type { Lane, PetScale } from '../layout';
import { now } from '../state';
import { wanderX } from '../wander';
import { canvasDensity } from '../../render/soft/softCache';
import { PixelCanvas, prefersReducedMotion } from './PixelCanvas';

/** Clouds as [x, y] in blocks; they drift right and wrap. */
const CLOUDS: readonly (readonly [number, number])[] = [[6, 5], [40, 9]];
/** Grass tufts as [x fraction of width, rows below the ground line]. */
const TUFTS: readonly (readonly [number, number])[] = [[0.04, -1], [0.33, -1], [0.62, -1], [0.93, -1], [0.18, 2], [0.78, 3], [0.47, 4]];

/**
 * The yard, side on: sky with a horizon haze, the sun, drifting clouds, far hills, and the meadow with grass, tufts and
 * flowers, in the soft style (soft/softScene.ts). Laid out in `p`-pixel blocks, as before, so it matches pets drawn at
 * scale `p`. Everything still (sky, sun, hills, meadow, and the `back` decor's hilltop pieces standing on the hills,
 * their feet behind the near ridge) is one picture; over it each frame go the clouds, then the season's drifting bits,
 * then the festival's bunting or lanterns, given a `festival` key. Given a `season`, the yard wears that season's
 * look; no season is today's summer yard.
 */
export function drawBackdrop(
  ctx: CanvasRenderingContext2D, w: number, h: number, groundY: number, p: number, tMs: number, reducedMotion: boolean,
  festival?: string, season?: SeasonKey, back?: readonly DecorPlacement[],
): void {
  drawSoftBackdrop(ctx, w, h, groundY, yardLook(season), backdropParts(w, p, back));
  const canvas = (ctx as { canvas?: HTMLCanvasElement }).canvas;
  if (canvas) drawnAt.set(canvas, backingSize(canvas));
  drawClouds(ctx, w, p, CLOUDS, tMs, reducedMotion);
  drawSeasonSky(ctx, season, w, groundY, p, tMs, reducedMotion);
  drawFestivalDeco(ctx, festival, w, groundY, p, tMs, reducedMotion);
}

/** Each canvas drawBackdrop has drawn on, and its backing size then. */
const drawnAt = new WeakMap<HTMLCanvasElement, string>();
/** Each canvas backdropReady has been asked about, and whether an animation frame has begun since it was first asked. */
const framed = new WeakMap<HTMLCanvasElement, boolean>();
const backingSize = (c: HTMLCanvasElement): string => `${c.width}x${c.height}`;

/** What drawBackdrop's still picture holds besides the look: the sun's box at the top right, the tufts, the hilltop decor. */
function backdropParts(w: number, p: number, back?: readonly DecorPlacement[]): BackdropParts {
  return { p, sun: [Math.ceil(w / p) - 9, 1], tufts: TUFTS, ...(back ? { back } : {}) };
}

/**
 * Whether drawBackdrop with these arguments draws its still part as one blit, its picture painted; if not, paints a few
 * slices of it now and answers false (softScene's softBackdropReady). A canvas's ready: it holds its first frame until
 * then, so the picture's paint is spread over a few frames, never one long task with the pets' first paint.
 *
 * Until an animation frame has begun since a canvas first asked, it only looks (softBackdropKept): those asks come in
 * the task that renders the screen (PixelCanvas paints its first frame in a layout effect, and again when its measured
 * size comes in), which has enough to do, so the slices start in the frames after it. And it is always true for a canvas
 * drawBackdrop has drawn on at another backing size: the new size cleared it, so holding its frame would leave it blank,
 * and this frame paints the picture for the new size instead.
 */
export function backdropReady(ctx: CanvasRenderingContext2D, w: number, h: number, groundY: number, p: number, season?: SeasonKey, back?: readonly DecorPlacement[]): boolean {
  const canvas = (ctx as { canvas?: HTMLCanvasElement }).canvas;
  const was = canvas ? drawnAt.get(canvas) : undefined;
  if (was !== undefined && was !== backingSize(canvas!)) return true;
  const look = yardLook(season), parts = backdropParts(w, p, back);
  if (canvas && framed.get(canvas) !== true) {
    if (!framed.has(canvas)) {
      framed.set(canvas, false);
      requestAnimationFrame(() => framed.set(canvas, true));
    }
    return softBackdropKept(ctx, w, h, groundY, look, parts);
  }
  return softBackdropReady(ctx, w, h, groundY, look, parts);
}

const { w: W, h: H, ground: GROUND_Y, base: BASE } = PET_CANVASES.scene;
const SPRITE = 16;

/** A pet's place: where it stands (x, y) in its lane, and `inset`, how far further in its art is drawn (sceneInset). */
interface Placed { entry: PetEntry; x: number; y: number; size: number; scale: PetScale; lane: Lane; inset: number }

/**
 * Where each pet stands at `tMs`: each wanders inside its own lane, so no two pets' places or tap boxes overlap. (In a
 * full coop the outer pets' art is drawn in from the edge, by sceneInset, and may overlap a neighbour's by up to 6 px.)
 * Sleeping pets (and everyone, with reduced motion) stay put.
 */
function place(pets: PetEntry[], tMs: number, reducedMotion: boolean): Placed[] {
  return pets.map((entry, i) => {
    const size = drawnSize(entry.pet, 'scene');
    const still = reducedMotion || entry.life.sleeping;
    const lane = sceneLane(i, pets.length);
    const scale = petScale(entry.pet, 'scene');
    const unit = scale.zoom * sizeScale(entry.pet.genes.size, scale.base);
    const range = sceneWander(lane, size, unit);
    const x = range.x + wanderX(entry.pet.seed, still ? 0 : tMs, range.w, size);
    return { entry, x, y: feetY('scene', i) - size, size, scale, lane, inset: sceneInset(lane, size, unit) }; // later pets stand nearer
  });
}

/**
 * Draw a placed pet, its art `inset` in from the canvas edge; a zoomed one (a baby) is drawn at its M3 base on a
 * scaled-up context. A sway or fidget never carries it out of its (inset) lane, and its heart, zzz or sparkle never
 * leaves the canvas.
 */
function drawPlaced(ctx: CanvasRenderingContext2D, p: Placed, tMs: number, reducedMotion: boolean): void {
  const { base, zoom } = p.scale;
  const bounds = sceneBounds({ x: p.lane.x + p.inset, w: p.lane.w }, zoom);
  const x = p.x + p.inset;
  if (zoom === 1) {
    drawPet(ctx, p.entry, x, p.y, base, tMs, reducedMotion, bounds);
    return;
  }
  ctx.save();
  ctx.scale(zoom, zoom);
  drawPet(ctx, p.entry, x / zoom, p.y / zoom, base, tMs, reducedMotion, bounds);
  ctx.restore();
}

// Eggs, notes and the signpost are placed in BASE-pixel blocks from the ground line, as in M3.
/** Runaway notes lie on the ground from x = NOTE_X, NOTE_STEP apart. */
const NOTE_X = 20 * BASE; // clear of the 16-block signpost at the left edge
const NOTE_STEP = 20 * BASE;
const ICON = 16 * BASE;
const noteY = GROUND_Y + 5 * BASE - ICON;
const EGG_STEP = 20 * BASE;
const NEST_Y = GROUND_Y + 4 * BASE;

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
  /** This week's festival key: the yard puts up its decoration. Absent or unknown draws none. */
  festival?: string;
  /** The yard's season look. Absent is summer, as before v0.17.0. */
  season?: SeasonKey;
  /** The coop's decorations (yardPlacements). Absent or empty draws the yard as before v0.18.0. */
  decor?: readonly DecorPlacement[];
}

/** The Coop: a little meadow where up to 4 pets wander and eggs incubate. */
export function Scene({ pets, eggs, notes, awayCount, onPet, onNote, festival, season, decor }: Props) {
  const draw = (ctx: CanvasRenderingContext2D): void => {
    const t = now();
    const reduced = prefersReducedMotion();
    drawBackdrop(ctx, W, H, GROUND_Y, BASE, t, reduced, festival, season, decor);
    eggs.forEach((egg, i) => {
      const x = W - EGG_STEP - i * EGG_STEP;
      drawEgg(ctx, egg, x, NEST_Y - SPRITE * BASE, BASE, t);
      drawSoftNest(ctx, x - BASE, NEST_Y, SPRITE * BASE + 2 * BASE, BASE);
    });
    if (awayCount > 0) drawExpeditionIcon(ctx, 'signpost', 0, GROUND_Y + 3 * BASE - ICON, BASE);
    notes.forEach((_, i) => drawExpeditionIcon(ctx, 'note', NOTE_X + i * NOTE_STEP, noteY, BASE));
    const placed = place(pets, t, reduced);
    const ground = groundDecor(decor, W, GROUND_Y, BASE, undefined, canvasDensity(ctx));
    if (ground.length === 0) {
      for (const p of placed) drawPlaced(ctx, p, t, reduced);
    } else {
      // Ground pieces and pets by feet y, a piece first on a tie (sort is stable).
      const items = [
        ...ground.map((f) => ({ feet: f.feet, draw: () => f.draw(ctx) })),
        ...placed.map((p) => ({ feet: p.y + p.size, draw: () => drawPlaced(ctx, p, t, reduced) })),
      ].sort((a, b) => a.feet - b.feet);
      for (const item of items) item.draw();
    }
  };

  const tap = (x: number, y: number): void => {
    const hit = place(pets, now(), prefersReducedMotion())
      .reverse() // front-most first
      .find((p) => {
        const box = tapBox(p.x, p.y, p.size, p.lane); // at least 44 CSS px, even for a small baby on a narrow screen
        return x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h;
      });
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
  const ready = (ctx: CanvasRenderingContext2D): boolean => backdropReady(ctx, W, H, GROUND_Y, BASE, season, decor);
  return <PixelCanvas soft width={W} height={H} label={label} class="scene notch" draw={draw} ready={ready} onTap={tap} />;
}
