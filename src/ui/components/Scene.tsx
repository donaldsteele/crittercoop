import type { Egg, PetEntry } from '../../core/types';
import { PALETTE } from '../../data';
import type { DecorPlacement } from '../../data';
import { drawBackDecor, drawSlotMarks, groundDecor, slotBox } from '../../render/decorArt';
import { drawExpeditionIcon } from '../../render/expeditionArt';
import { drawFestivalDeco } from '../../render/festivalArt';
import { drawEgg, drawPet } from '../../render/petRenderer';
import { drawClouds, drawGround, drawHills, drawSeasonHills, drawSeasonSky, drawSky, drawSun, yardLook } from '../../render/scenery';
import type { SeasonKey } from '../../data/seasons';
import { EDIT_LABEL } from '../decorText';
import { PET_CANVASES, drawnSize, feetY, petScale, sceneBounds, sceneLane, tapBox } from '../layout';
import type { Lane, PetScale } from '../layout';
import { now } from '../state';
import { wanderX } from '../wander';
import { PixelCanvas, prefersReducedMotion } from './PixelCanvas';

const STRAW = PALETTE[8]!;
const STRAW_DARK = PALETTE[7]!;

/** Clouds as [x, y] in blocks; they drift right and wrap. */
const CLOUDS: readonly (readonly [number, number])[] = [[6, 5], [40, 9]];
/** Grass tufts as [x fraction of width, rows below the ground line]. */
const TUFTS: readonly (readonly [number, number])[] = [[0.04, -1], [0.33, -1], [0.62, -1], [0.93, -1], [0.18, 2], [0.78, 3], [0.47, 4]];

/**
 * Sky with a horizon haze, sun, drifting clouds, far hills, and the meadow with grass, tufts and flowers. Laid out
 * in `p`-pixel blocks so the backdrop matches sprites drawn at scale `p`, with half-block detail like the 2× art.
 * Given a `festival` key, the week's bunting or lanterns hang in the sky, in front of the clouds and behind the hills.
 * Given a `season`, the yard wears that season's look: its drifting bits come before the festival decoration (so
 * the decoration is on top) and its hill touches come right after the hills. No season is today's summer yard.
 * Given `back` decor, the hilltop pieces are drawn after the festival decoration and before the hills.
 */
export function drawBackdrop(
  ctx: CanvasRenderingContext2D, w: number, h: number, groundY: number, p: number, tMs: number, reducedMotion: boolean,
  festival?: string, season?: SeasonKey, back?: readonly DecorPlacement[],
): void {
  const look = yardLook(season);
  drawSky(ctx, w, h, groundY, p, look);
  drawSun(ctx, Math.ceil(w / p) - 9, 1, p);
  drawClouds(ctx, w, p, CLOUDS, tMs, reducedMotion);
  drawSeasonSky(ctx, season, w, groundY, p, tMs, reducedMotion);
  drawFestivalDeco(ctx, festival, w, groundY, p, tMs, reducedMotion);
  drawBackDecor(ctx, back, w, groundY, p);
  drawHills(ctx, w, groundY, p, look);
  drawSeasonHills(ctx, season, w, groundY, p);
  drawGround(ctx, w, h, groundY, p, TUFTS, look);
}

const { w: W, h: H, ground: GROUND_Y, base: BASE } = PET_CANVASES.scene;
const SPRITE = 16;

interface Placed { entry: PetEntry; x: number; y: number; size: number; scale: PetScale; lane: Lane }

/**
 * Where each pet stands at `tMs`: each wanders inside its own lane, so no two pets overlap. Sleeping pets (and
 * everyone, with reduced motion) stay put.
 */
function place(pets: PetEntry[], tMs: number, reducedMotion: boolean): Placed[] {
  return pets.map((entry, i) => {
    const size = drawnSize(entry.pet, 'scene');
    const still = reducedMotion || entry.life.sleeping;
    const lane = sceneLane(i, pets.length);
    const x = lane.x + wanderX(entry.pet.seed, still ? 0 : tMs, lane.w, size);
    return { entry, x, y: feetY('scene', i) - size, size, scale: petScale(entry.pet, 'scene'), lane }; // later pets stand nearer
  });
}

/**
 * Draw a placed pet; a zoomed one (a baby) is drawn at its M3 base on a scaled-up context. A sway or fidget
 * never carries it out of its lane, and its heart, zzz or sparkle never leaves the canvas.
 */
function drawPlaced(ctx: CanvasRenderingContext2D, p: Placed, tMs: number, reducedMotion: boolean): void {
  const { base, zoom } = p.scale;
  const bounds = sceneBounds(p.lane, zoom);
  if (zoom === 1) {
    drawPet(ctx, p.entry, p.x, p.y, base, tMs, reducedMotion, bounds);
    return;
  }
  ctx.save();
  ctx.scale(zoom, zoom);
  drawPet(ctx, p.entry, p.x / zoom, p.y / zoom, base, tMs, reducedMotion, bounds);
  ctx.restore();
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

// Eggs, notes and the signpost are placed in BASE-pixel blocks from the ground line, as in M3.
/** Runaway notes lie on the ground from x = NOTE_X, NOTE_STEP apart. */
const NOTE_X = 20 * BASE; // clear of the 16-block signpost at the left edge
const NOTE_STEP = 20 * BASE;
const ICON = 16 * BASE;
const noteY = GROUND_Y + 5 * BASE - ICON;
const EGG_STEP = 20 * BASE;
const NEST_Y = GROUND_Y + 4 * BASE;

/** Edit mode checks the front row first, then the back row, then the hilltop. */
const EDIT_ORDER = [6, 7, 8, 9, 2, 3, 4, 5, 0, 1];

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
  /** The Decorate screen: spots are marked and a tap picks one (front row first) instead of opening a pet or note. */
  edit?: { selected?: number; onSlot: (slot: number) => void };
}

/** The Coop: a little meadow where up to 4 pets wander and eggs incubate. */
export function Scene({ pets, eggs, notes, awayCount, onPet, onNote, festival, season, decor, edit }: Props) {
  const draw = (ctx: CanvasRenderingContext2D): void => {
    const t = now();
    const reduced = prefersReducedMotion();
    drawBackdrop(ctx, W, H, GROUND_Y, BASE, t, reduced, festival, season, decor);
    for (const piece of groundDecor(decor, W, GROUND_Y, BASE, 'back')) piece.draw(ctx);
    eggs.forEach((egg, i) => {
      const x = W - EGG_STEP - i * EGG_STEP;
      drawEgg(ctx, egg, x, NEST_Y - SPRITE * BASE, BASE, t);
      drawNest(ctx, x - BASE, NEST_Y, SPRITE * BASE + 2 * BASE);
    });
    if (awayCount > 0) drawExpeditionIcon(ctx, 'signpost', 0, GROUND_Y + 3 * BASE - ICON, BASE);
    notes.forEach((_, i) => drawExpeditionIcon(ctx, 'note', NOTE_X + i * NOTE_STEP, noteY, BASE));
    const placed = place(pets, t, reduced);
    const front = groundDecor(decor, W, GROUND_Y, BASE, 'front');
    if (front.length === 0) {
      for (const p of placed) drawPlaced(ctx, p, t, reduced);
    } else {
      // Front-row pieces and pets by feet y, a piece first on a tie (sort is stable).
      const items = [
        ...front.map((f) => ({ feet: f.feet, draw: () => f.draw(ctx) })),
        ...placed.map((p) => ({ feet: p.y + p.size, draw: () => drawPlaced(ctx, p, t, reduced) })),
      ].sort((a, b) => a.feet - b.feet);
      for (const item of items) item.draw();
    }
    if (edit) drawSlotMarks(ctx, W, GROUND_Y, BASE, edit.selected);
  };

  const tap = (x: number, y: number): void => {
    if (edit) {
      const slot = EDIT_ORDER.find((i) => {
        const box = slotBox(i, W, GROUND_Y, BASE);
        return x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h;
      });
      if (slot !== undefined) edit.onSlot(slot);
      return;
    }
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
  const label = edit ? EDIT_LABEL : pets.length > 0 ? `The coop, with ${names}` : 'The coop';
  return <PixelCanvas width={W} height={H} label={label} class="scene notch" draw={draw} onTap={tap} />;
}
