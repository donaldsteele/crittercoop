import { signal } from '@preact/signals';
import type { CoopState, PetEntry } from '../../core/types';
import type { Fetch } from '../../world/fetch';
import { isOpen, tileAt, type Facing, type Tile } from '../../world/grid';
import { roamAt, type RoamPose } from '../../world/roam';
import { walkerAt, type Walker } from '../../world/walker';
import { KEEPER_START, ROAM_TILES, YARD_GRID, YARD_THINGS, useTileOf, type WorldThing } from '../../world/yard';
import { comfortOf, readMedia } from '../comfort';
import { prefersReducedMotion } from '../components/PixelCanvas';

export type WorldPanel =
  | { kind: 'pet'; id: string } | { kind: 'nest' } | { kind: 'board' } | { kind: 'pets' } | { kind: 'places' }
  | { kind: 'report'; id: string } | { kind: 'keeper' }
  | { kind: 'bed'; slot: number } | { kind: 'forage'; slot: number } | { kind: 'pond' } | { kind: 'pot' } | { kind: 'toybox' };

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

/** Where a home pet stands in the yard at `t`. A sleeping pet (or every pet, with less motion) keeps still. */
export function petPose(e: PetEntry, t: number, reduced: boolean): RoamPose {
  return roamAt(e.pet.seed, t, reduced || e.life.sleeping, YARD_GRID, ROAM_TILES);
}

// S first, so the keeper stands in front of what it jumped to.
const BESIDE: readonly (readonly [number, number])[] = [
  [0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1],
];

/** The way from `from` to `to`; a diagonal faces up or down. */
function facingTo(from: Tile, to: Tile): Facing {
  const dx = to.tx - from.tx;
  const dy = to.ty - from.ty;
  if (dy !== 0) return dy > 0 ? 'down' : 'up';
  return dx > 0 ? 'right' : 'left';
}

/**
 * Puts the keeper, idle and without walking, on the first open tile next to `target` (S, E, W, N, SE, SW, NE, NW),
 * facing it. With no open tile beside it, the keeper stays put.
 */
export function jumpBeside(target: Tile): void {
  for (const [dx, dy] of BESIDE) {
    const t = { tx: target.tx + dx, ty: target.ty + dy };
    if (!isOpen(YARD_GRID, t)) continue;
    keeper.value = walkerAt(t, facingTo(t, target));
    return;
  }
}

export const NEST_THING: WorldThing = YARD_THINGS.find((t) => t.use === 'nest')!;
export const BOARD_THING: WorldThing = YARD_THINGS.find((t) => t.use === 'board')!;

/** Beside a thing, in front of it: on its use tile, facing it. */
export function jumpTo(thing: WorldThing): void {
  const use = useTileOf(thing);
  jumpBeside({ tx: use.tx, ty: use.ty - 1 });
}

/** A Yard thing the keeper walks to and uses. The Meadow's stall and the Orchard's trees (v0.21.0) get their panels later. */
export type UseThing = WorldThing & { use: Exclude<NonNullable<WorldThing['use']>, 'stall' | 'tree'> };

/** The panel a thing with a use opens: a bed's or bush's with its slot. */
export function panelOf(thing: UseThing): WorldPanel {
  if (thing.use === 'bed' || thing.use === 'forage') return { kind: thing.use, slot: thing.slot ?? 0 };
  return { kind: thing.use };
}

/** The keeper's tile as "tx,ty". */
export const keeperKey = (w: Walker): string => {
  const t = tileAt(w.pos);
  return `${t.tx},${t.ty}`;
};
