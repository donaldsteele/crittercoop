import { signal } from '@preact/signals';
import type { CoopState, PetEntry } from '../../core/types';
import { isOpen, tileAt, type Facing, type Tile } from '../../world/grid';
import { roamAt, type RoamPose } from '../../world/roam';
import { walkerAt, type Walker } from '../../world/walker';
import { KEEPER_START, ROAM_TILES, YARD_GRID } from '../../world/yard';
import { comfortOf, readMedia } from '../comfort';
import { prefersReducedMotion } from '../components/PixelCanvas';

export type WorldPanel =
  | { kind: 'pet'; id: string } | { kind: 'nest' } | { kind: 'board' } | { kind: 'pets' } | { kind: 'places' }
  | { kind: 'report'; id: string } | { kind: 'keeper' };

/** Module state, so leaving to another screen and coming back keeps the keeper where it was. */
export const keeper = signal<Walker>(walkerAt(KEEPER_START));
/** The open panel, if any. */
export const panel = signal<WorldPanel | null>(null);
/** The world's one status line, written by Feed all and the creator. */
export const worldStatus = signal('');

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

/** The keeper's tile as "tx,ty". */
export const keeperKey = (w: Walker): string => {
  const t = tileAt(w.pos);
  return `${t.tx},${t.ty}`;
};
