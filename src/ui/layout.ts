import type { Pet } from '../core/types';
import { TUNING } from '../data';
import { HOP_RISE, OVERLAY_HOME, PEEK_DIP, SPARKLE_SPOTS, SWAY } from '../render/habits';
import { ADULT_SIZE } from '../render/sprites';
import { ADULT_OVERLAY_SCALE, drawsAdultArt, sizeScale, spriteSize } from '../render/petRenderer';
import type { PetBounds } from '../render/petRenderer';
import { SOFT_PET_REACH } from '../render/soft/softPetDraw';

/**
 * One pet canvas, in canvas px: its size, the ground line and the base: canvas px per art pixel for a
 * normal-sized baby (and for the backdrop). Babies draw at their M3 size (in the Coop, chonky babies excepted),
 * and adult art steps down to the largest base that fits (see `petScale`).
 */
export interface PetCanvas { w: number; h: number; ground: number; base: number }

export type PetCanvasKey = 'scene' | 'pet' | 'preview' | 'sparFight' | 'sparResult';

/** The single source of each pet canvas's geometry. */
export const PET_CANVASES: Record<PetCanvasKey, PetCanvas> = {
  // Twice M3's resolution (144 wide at base 2) in the same column width: babies are drawn as in M3 and zoomed
  // x2 (SCENE_ZOOM), and adult art, drawn unzoomed, can be 1.5x a baby with four side by side.
  scene: { w: 288, h: 200, ground: 156, base: 4 },
  // M3's width (shown at the column width, so babies look as they did), with headroom for a chonky adult (96 px)
  // and its heart or zzz 24 px above it. Its sway and sparkles are kept to the canvas (canvasBounds).
  pet: { w: 120, h: 128, ground: 114, base: 3 },
  // The preview canvas is shown at 2 CSS px per canvas px, as in M3, and holds a chonky adult at base 3.
  // Feet 8 px above the bottom, so a peeking chonky's dip stays inside; 16 px either side for sway and sparkles.
  preview: { w: 128, h: 128, ground: 120, base: 3 },
  sparFight: { w: 144, h: 84, ground: 64, base: 2 },
  sparResult: { w: 96, h: 96, ground: 96, base: 3 },
};

/** The Scene draws babies at base / SCENE_ZOOM, zoomed, since sizeScale adds 1 for chonky and takes 1 for small. */
export const SCENE_ZOOM = 2;
/** Scene: the first pet's feet sit this far below the grass line, and each later pet stands a row nearer. */
export const SCENE_FEET = 8;
export const SCENE_ROW_STEP = 8;
/** Spar fight: each fighter's outer edge stands this far in from its side of the arena. */
export const SPAR_EDGE = 22;

/** How far a still's art may reach past its box, in art px: at the top and each side, never below (the soft art's reach). */
export const STILL_REACH = SOFT_PET_REACH;

/** A still's canvas, in canvas px: its size, and where the still's box goes (its top left). */
export interface StillFrame { w: number; h: number; x: number; y: number }

/**
 * The canvas for a still (a pet, a species or a silhouette standing in a box `box` canvas px square, drawn at up to `px`
 * canvas px per art px): the box with STILL_REACH art px of room at its top and each side and none below, where it
 * stands, so no ear, tail, wing, antler or flame is cut at the canvas edge. Every still canvas whose box would
 * otherwise touch its edges is made by this (StillCanvas).
 */
export function stillCanvas(box: number, px: number): StillFrame {
  const room = STILL_REACH * px;
  return { w: box + 2 * room, h: box + room, x: room, y: room };
}

/** Where a pet's feet rest: in the Scene, `row` is the pet's place in the coop (later pets stand nearer). */
export function feetY(key: PetCanvasKey, row = 0): number {
  const c = PET_CANVASES[key];
  if (key === 'scene') return c.ground + SCENE_FEET + row * SCENE_ROW_STEP;
  if (key === 'pet') return c.ground + 2 * c.base;
  return c.ground;
}

/** Canvases drawn with drawPet, whose hops, peeks and overlays reach outside the sprite. */
const MOVES: Record<PetCanvasKey, boolean> = { scene: true, pet: true, preview: true, sparFight: false, sparResult: false };
/**
 * Moving canvases whose drawPet call is given bounds: the sprite's sway is kept to its room and the overlays to the
 * canvas (sceneBounds in the Scene, canvasBounds on the pet page), so only the sprite itself must fit across.
 */
const CLAMPED: Record<PetCanvasKey, boolean> = { scene: true, pet: true, preview: false, sparFight: false, sparResult: false };

/** The widest a fitted pet may be: in the Scene, the narrowest lane (a full coop), so every pet fits its lane. */
function roomW(key: PetCanvasKey): number {
  const { w } = PET_CANVASES[key];
  if (key === 'scene') return w / TUNING.coopSlots;
  if (key === 'sparFight') return w / 2 - SPAR_EDGE;
  return w;
}

export interface Reach { up: number; down: number; left: number; right: number }

/**
 * How far past its sprite box a moving pet reaches, in canvas px at base `b`: hop and peek, fidget and sway,
 * and its overlays (hearts, zzz, sparkles), which sit ADULT_OVERLAY_SCALE further out for adult art.
 */
export function reach(pet: Pet, b: number): Reach {
  const adult = drawsAdultArt(pet);
  const k = adult ? ADULT_OVERLAY_SCALE : 1;
  const side = adult ? ADULT_SIZE : 16;
  const spots = [[OVERLAY_HOME.dx, OVERLAY_HOME.dy], ...SPARKLE_SPOTS].map(([dx, dy]) => [Math.round(dx! * k), Math.round(dy! * k)]);
  const s = sizeScale(pet.genes.size, b);
  return {
    // a hop lifts the sprite (3), inside the overlay reach anyway (4, or 6 for adult art). A hat (soft/softHats.ts)
    // rises up to SOFT_HAT_RISE (3) over a hopping pet: inside an adult's overlay reach (6), and every canvas has that
    // room over a baby (softHats.test.ts sums it; the spar canvases, which draw no hats, aside)
    up: s * Math.max(HOP_RISE, ...spots.map(([, oy]) => -oy!)),
    down: s * Math.max(PEEK_DIP, ...spots.map(([, oy]) => oy! + 8 - side)),
    left: s * Math.max(SWAY, ...spots.map(([ox]) => -ox!)),
    right: s * Math.max(SWAY, ...spots.map(([ox]) => ox! + 8 - side)),
  };
}

/**
 * True when the pet at base `b` fits the canvas: top to toe (with reach) inside, and no wider than its room.
 * On the centred canvases the room must also hold the sideways reach (sway, fidget and overlays) on both sides.
 * In the Scene and on the pet page the sprite alone must fit across: there drawPet clamps the sway·s to the room
 * and the overlays to the canvas (sceneBounds, canvasBounds), so a pet with no slack just sways less.
 */
function fits(pet: Pet, key: PetCanvasKey, b: number, zoom = 1): boolean {
  const size = zoom * spriteSize(pet, b);
  const none: Reach = { up: 0, down: 0, left: 0, right: 0 };
  const r = MOVES[key] ? reach(pet, b) : none;
  const side = CLAMPED[key] ? 0 : zoom * Math.max(r.left, r.right);
  const lastRow = key === 'scene' ? TUNING.coopSlots - 1 : 0;
  return size + 2 * side <= roomW(key)
    && feetY(key) - size - zoom * r.up >= 0
    && feetY(key, lastRow) + zoom * r.down <= PET_CANVASES[key].h;
}

/** The largest b in base..0 that passes `ok`, or 0. */
function largest(base: number, ok: (b: number) => boolean): number {
  for (let b = base; b > 0; b--) if (ok(b)) return b;
  return 0;
}

/** The largest b ≤ base with spriteSize(pet, b) ≤ maxPx; 0 if none. */
export function fitBase(pet: Pet, base: number, maxPx: number): number {
  return largest(base, (b) => spriteSize(pet, b) <= maxPx);
}

/** How a pet is drawn on a canvas: drawPet at `base`, on a context scaled by `zoom`. */
export interface PetScale { base: number; zoom: number }

/**
 * How a pet is drawn on a canvas. Babies (and adults still drawn with baby art) keep their M3 size. Adult art
 * is drawn unzoomed at the largest base that fits a normal-sized adult, stepping down further if this one is
 * still too big, so a small adult stays smaller than a normal one wherever it can.
 */
export function petScale(pet: Pet, key: PetCanvasKey): PetScale {
  const c = PET_CANVASES[key];
  const zoom = key === 'scene' ? SCENE_ZOOM : 1;
  const m3: PetScale = { base: c.base / zoom, zoom };
  if (!drawsAdultArt(pet)) {
    // PF1 is relaxed in the Coop only: a baby too wide for its lane (a chonky one) is drawn unzoomed at the
    // largest base that fits, so it is never bigger than it will be as an adult.
    if (key !== 'scene' || fits(pet, key, m3.base, zoom)) return m3;
    return { base: largest(c.base, (b) => fits(pet, key, b)), zoom: 1 };
  }
  const normal: Pet = { ...pet, genes: { ...pet.genes, size: 'normal' } };
  return { base: largest(largest(c.base, (b) => fits(normal, key, b)), (b) => fits(pet, key, b)), zoom: 1 };
}

/** The base a pet is drawn at on an unzoomed canvas (every one but the Scene). */
export function petBase(pet: Pet, key: Exclude<PetCanvasKey, 'scene'>): number {
  return petScale(pet, key).base;
}

/** A pet's drawn width and height in canvas px. */
export function drawnSize(pet: Pet, key: PetCanvasKey): number {
  const { base, zoom } = petScale(pet, key);
  return zoom * spriteSize(pet, base);
}

/** How far past its drawn box a pet reaches on a canvas, in canvas px (see `reach`). */
export function drawnReach(pet: Pet, key: PetCanvasKey): Reach {
  const { base, zoom } = petScale(pet, key);
  const r = reach(pet, base);
  return { up: r.up * zoom, down: r.down * zoom, left: r.left * zoom, right: r.right * zoom };
}

/**
 * The narrowest the Scene is drawn, in CSS px: a 320 px screen less the app's 16 px and the panel's 8 px
 * padding on each side. Scene tap targets are sized for it.
 */
export const NARROWEST_SCENE_CSS = 320 - 2 * 16 - 2 * 8;
export const MIN_TAP_CSS = 44;
/** The smallest Scene tap target in canvas px: 44 CSS px on the narrowest screen. */
export const SCENE_MIN_TAP = Math.ceil((MIN_TAP_CSS * PET_CANVASES.scene.w) / NARROWEST_SCENE_CSS);

export interface Box { x: number; y: number; w: number; h: number }

/**
 * A pet's tap target in the Scene: its sprite box, grown evenly about its centre to at least SCENE_MIN_TAP,
 * then slid back inside its lane (if given), so no two pets' targets overlap.
 */
export function tapBox(x: number, y: number, size: number, lane?: Lane): Box {
  const side = Math.max(size, SCENE_MIN_TAP);
  const grow = (side - size) / 2;
  const bx = lane ? Math.min(lane.x + lane.w - side, Math.max(lane.x, x - grow)) : x - grow;
  return { x: bx, y: y - grow, w: side, h: side };
}

export interface Lane { x: number; w: number }

/**
 * Where a Scene pet `size` canvas px wide wanders in its lane: the whole lane, except that a lane at the canvas's edge
 * keeps the art clear of that edge (its reach past the box and a sway, STILL_REACH + SWAY art px of `unit` canvas px
 * each) as far as its slack allows. A full Coop's adults fill their lanes and have none to give.
 */
export function sceneWander(lane: Lane, size: number, unit: number): Lane {
  const room = (STILL_REACH + SWAY) * unit;
  let x0 = lane.x, x1 = lane.x + lane.w;
  if (x0 <= 0) x0 += Math.max(0, Math.min(room, x1 - x0 - size));
  if (x1 >= PET_CANVASES.scene.w) x1 -= Math.max(0, Math.min(room, x1 - x0 - size));
  return { x: x0, w: x1 - x0 };
}

/**
 * How far in from the canvas edge a Scene pet's art is drawn, in canvas px: positive at the left edge, negative at the
 * right. sceneWander keeps the art (its box, STILL_REACH art px of `unit` canvas px round it, and a sway) clear of an
 * edge as far as the lane's slack allows; where that is not far enough (a full Coop's adults fill their 72 px lanes, and
 * its babies leave 8), the pet is drawn the rest of the way in, its art reaching over the next lane's edge by as much.
 * Only where its art is painted moves: its lane, where it stands, its tap box and the canvas are as before.
 */
export function sceneInset(lane: Lane, size: number, unit: number): number {
  const reach = STILL_REACH * unit, sway = SWAY * unit, { w } = PET_CANVASES.scene;
  const range = sceneWander(lane, size, unit);
  let inset = 0;
  if (lane.x <= 0) inset += Math.max(0, reach - Math.max(lane.x, range.x - sway));
  if (lane.x + lane.w >= w) inset -= Math.max(0, Math.min(lane.x + lane.w, range.x + range.w + sway) + reach - w);
  return inset;
}

/** drawPet bounds for a Scene pet, in a context zoomed by `zoom`: the sprite keeps to its lane, overlays to the canvas. */
export function sceneBounds(lane: Lane, zoom: number): PetBounds {
  return { left: lane.x / zoom, right: (lane.x + lane.w) / zoom, overlayLeft: 0, overlayRight: PET_CANVASES.scene.w / zoom };
}

/** drawPet bounds for a pet alone on a canvas (the pet page): sprite and overlays both stay on the canvas. */
export function canvasBounds(key: PetCanvasKey): PetBounds {
  const { w } = PET_CANVASES[key];
  return { left: 0, right: w, overlayLeft: 0, overlayRight: w };
}

/** Pet `i` of `count` in the Scene wanders only inside its own lane, an equal slice of the width (PF12b). */
export function sceneLane(i: number, count: number): Lane {
  const w = PET_CANVASES.scene.w / count;
  return { x: i * w, w };
}
