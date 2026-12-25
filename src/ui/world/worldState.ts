import { signal } from '@preact/signals';
import type { CoopState, PetEntry } from '../../core/types';
import { YARD_SLOTS } from '../../data';
import { FETCH_MS, type Fetch } from '../../world/fetch';
import { isOpen, tileAt, type Facing, type Tile } from '../../world/grid';
import { roamAt, type RoamPose } from '../../world/roam';
import { walkerAt, type Walker } from '../../world/walker';
import { AREAS, arrivalFrom, type AreaKey } from '../../world/area';
import { STALL_THING } from '../../world/meadow';
import { KEEPER_START, POT_THING, YARD_THINGS, useTileOf, type WorldThing } from '../../world/yard';
import type { WorldIntent } from '../router';
import { comfortOf, readMedia } from '../comfort';
import { prefersReducedMotion } from '../components/PixelCanvas';

export type WorldPanel =
  | { kind: 'pet'; id: string } | { kind: 'nest' } | { kind: 'board' } | { kind: 'pets' } | { kind: 'places' }
  | { kind: 'report'; id: string } | { kind: 'keeper' }
  | { kind: 'bed'; slot: number } | { kind: 'forage'; slot: number } | { kind: 'pond' } | { kind: 'pot' } | { kind: 'toybox' }
  // v0.21.0: the Meadow and the Orchard, and decor right in the Yard: a spot's panel, and the list of spots.
  | { kind: 'meadow-pet'; id: string } | { kind: 'trip-pet'; id: string } | { kind: 'tree'; slot: number } | { kind: 'stall' }
  | { kind: 'decor'; slot: number } | { kind: 'decorate' };

/** The area the keeper is in. Module state, never saved: opening the app lands in the Yard. */
export const area = signal<AreaKey>('yard');
/** Module state, so leaving to another screen and coming back keeps the keeper where it was. */
export const keeper = signal<Walker>(walkerAt(KEEPER_START));
/** The open panel, if any. */
export const panel = signal<WorldPanel | null>(null);
/** A line in the pond, from Cast until Reel in, the bite getting away, or the pond panel closing. Never saved. */
export const fishing = signal<{ castAt: number } | null>(null);
/** The ball toss being fetched, if any: drawing only, never saved (see src/world/fetch.ts). */
export const fetching = signal<Fetch | null>(null);
/** The world's one status line, written by Feed all and the creator. It clears itself after STATUS_MS. */
export const worldStatus = signal('');
/** Bumped on every say(), so the same line said twice shows for its full time again. */
export const worldStatusAt = signal(0);
export const STATUS_MS = 4000;

/** Writes the world's status line. */
export function say(text: string): void {
  worldStatus.value = text;
  worldStatusAt.value = worldStatusAt.peek() + 1;
}

/** Less motion: the phone's setting or Slower games. The camera snaps and pets keep still. */
export function worldReduced(c: CoopState): boolean {
  return prefersReducedMotion() || comfortOf(c.settings, readMedia()).slow;
}

/**
 * Where a pet stands in an area (the Yard by default) at `t`: a home pet in the Yard, a resting pet in the Meadow, a pet
 * on an Orchard trip in the Orchard. A sleeping pet (or every pet, with less motion) keeps still.
 */
export function petPose(e: PetEntry, t: number, reduced: boolean, where: AreaKey = 'yard'): RoamPose {
  const a = AREAS[where];
  const id = e.pet.id;
  const at = (held?.id === id ? Math.min(t, held.since) : t) - (roamLag.get(id) ?? 0);
  return roamAt(e.pet.seed, at, reduced || e.life.sleeping, a.grid, a.roam);
}

/**
 * Drawing only, never saved: the pet whose panel is open holds still from `since`, and each pet's roam runs this
 * long behind the clock for the time it was held, so it walks on from where it stood rather than jumping.
 */
let held: { id: string; since: number } | null = null;
const roamLag = new Map<string, number>();

/** Holds pet `id` still from `t` (null: none); the pet held before walks on from where it stood. */
export function holdPet(id: string | null, t: number): void {
  if ((held?.id ?? null) === id) return;
  if (held && t > held.since) roamLag.set(held.id, (roamLag.get(held.id) ?? 0) + t - held.since);
  held = id === null ? null : { id, since: t };
}

/** Forgets every hold (a fresh world screen). */
export function resetHolds(): void {
  held = null;
  roamLag.clear();
}

/**
 * Starts a ball fetch. The run ends where the pet's own roam is at its end, so the pet's lag goes; a held pet holds
 * there once the run is over.
 */
export function startFetch(f: Fetch): void {
  roamLag.delete(f.petId);
  if (held?.id === f.petId) held = { id: f.petId, since: f.startAt + FETCH_MS };
  fetching.value = f;
}

/**
 * Moves the keeper into `to`, idle on its arrival tile from `from` (the current area by default), facing away from that
 * gate, and closes any open panel. The world screen clears any walk goal and snaps the camera when it sees the change.
 */
export function goToArea(to: AreaKey, from: AreaKey = area.peek()): void {
  const arrive = arrivalFrom(to, from);
  const gate = AREAS[to].gates.find((g) => g.arrive.tx === arrive.tx && g.arrive.ty === arrive.ty);
  const facing: Facing = gate && gate.tiles[0]!.tx < arrive.tx ? 'right' : 'left';
  area.value = to;
  keeper.value = walkerAt(arrive, facing);
  panel.value = null;
}

/** Enters `to` without placing the keeper: a jump into another area closes the open panel first. */
function enter(to: AreaKey): void {
  if (area.peek() === to) return;
  area.value = to;
  panel.value = null;
}

// S first, so the keeper stands in front of what it jumped to.
const BESIDE: readonly (readonly [number, number])[] = [
  [0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1],
];

/** The way from `from` to `to`; a diagonal faces up or down. */
export function facingTo(from: Tile, to: Tile): Facing {
  const dx = to.tx - from.tx;
  const dy = to.ty - from.ty;
  if (dy !== 0) return dy > 0 ? 'down' : 'up';
  return dx > 0 ? 'right' : 'left';
}

/**
 * Puts the keeper, idle and without walking, on the first open tile next to `target` (S, E, W, N, SE, SW, NE, NW),
 * facing it, in area `to` (the current one by default), trying the tiles in `order`, and says whether it did. With no
 * open tile beside it, the keeper stays put in its area and the open panel closes, so the caller opens nothing new.
 */
export function jumpBeside(target: Tile, to: AreaKey = area.peek(), order: readonly (readonly [number, number])[] = BESIDE): boolean {
  for (const [dx, dy] of order) {
    const t = { tx: target.tx + dx, ty: target.ty + dy };
    if (!isOpen(AREAS[to].grid, t)) continue;
    enter(to);
    keeper.value = walkerAt(t, facingTo(t, target));
    return true;
  }
  panel.value = null;
  return false;
}

// E and W first, so the keeper stands at a pet's side and never covers it from in front.
const PET_SIDE: readonly (readonly [number, number])[] = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1],
];

/** As jumpBeside, beside a pet: its side (E, then W) before below or above it. */
export function jumpBesidePet(target: Tile, to: AreaKey = area.peek()): boolean {
  return jumpBeside(target, to, PET_SIDE);
}

export const NEST_THING: WorldThing = YARD_THINGS.find((t) => t.use === 'nest')!;
export const BOARD_THING: WorldThing = YARD_THINGS.find((t) => t.use === 'board')!;

/** Beside a thing in area `to` (the current one by default), in front of it: on its use tile, facing it. */
export function jumpTo(thing: WorldThing, to: AreaKey = area.peek()): boolean {
  const use = useTileOf(thing);
  return jumpBeside({ tx: use.tx, ty: use.ty - 1 }, to);
}

/** A thing the keeper walks to and uses, in any area. */
export type UseThing = WorldThing & { use: NonNullable<WorldThing['use']> };

/** The panel a thing with a use opens: a bed's, bush's or fruit tree's with its slot. */
export function panelOf(thing: UseThing): WorldPanel {
  if (thing.use === 'bed' || thing.use === 'forage' || thing.use === 'tree') return { kind: thing.use, slot: thing.slot ?? 0 };
  return { kind: thing.use };
}

/** The keeper's tile as "tx,ty". */
export const keeperKey = (w: Walker): string => {
  const t = tileAt(w.pos);
  return `${t.tx},${t.ty}`;
};

/**
 * Where the keeper stands to decorate Yard spot `slot`: for a hilltop spot (on the closed bank), the first open tile
 * straight below it; for a ground spot, the first open tile at its side (E, W, then S, N and the diagonals), so the
 * keeper never covers the piece, else the spot. A placed piece never closes its tile, so the keeper may walk over it.
 */
export function decorStand(slot: number): Tile {
  const spot = AREAS.yard.decorTiles[slot]!;
  const grid = AREAS.yard.grid;
  if (YARD_SLOTS[slot] === 'back') {
    for (let ty = spot.ty + 1; ty < grid.h; ty++) if (isOpen(grid, { tx: spot.tx, ty })) return { tx: spot.tx, ty };
    return spot;
  }
  for (const [dx, dy] of PET_SIDE) {
    const t = { tx: spot.tx + dx, ty: spot.ty + dy };
    if (isOpen(grid, t)) return t;
  }
  return spot;
}

/** Puts the keeper, idle, in the Yard where it stands to decorate spot `slot`, facing the spot. */
export function jumpToDecor(slot: number): void {
  const stand = decorStand(slot);
  enter('yard');
  keeper.value = walkerAt(stand, facingTo(stand, AREAS.yard.decorTiles[slot]!));
}

/**
 * Opens the world where an old screen's address points (v0.21.0), once: `meadow` puts the keeper in the Meadow on its
 * Yard-gate arrival tile; `kitchen` at the Yard's cooking pot with its panel open; `decorate` in the Yard (where it was,
 * or on the Yard's arrival tile from another area) with the list of decor spots; `festival` at the Meadow's stall with
 * its panel open. The pot and the stall are reached as Places reaches them.
 */
export function applyIntent(intent: WorldIntent): void {
  if (intent === 'meadow') {
    goToArea('meadow', 'yard');
  } else if (intent === 'kitchen') {
    if (jumpTo(POT_THING, 'yard')) panel.value = { kind: 'pot' };
  } else if (intent === 'festival') {
    if (jumpTo(STALL_THING, 'meadow')) panel.value = { kind: 'stall' };
  } else {
    if (area.peek() !== 'yard') goToArea('yard');
    panel.value = { kind: 'decorate' };
  }
}
