import { hash32 } from '../core/hash';
import { TILE, chebyshev, tileCentre, type Pt, type Tile, type WalkGrid } from './grid';
import { findPath } from './path';

// Art data, not frozen, never in a save: how pets wander the Yard (v0.19.0). Drawing only, with its own hash labels
// ('roam-home', 'roam', 'roam-phase', 'roam-rest'), so no random outcome anywhere else moves.

export const ROAM_WINDOW_MS = 20_000;
/** px per second. */
export const ROAM_SPEED = 40;
/** How far (Chebyshev tiles) a pet strays from its home tile. */
export const ROAM_PATCH = 4;

export interface RoamPose { pos: Pt; facing: 'left' | 'right'; moving: boolean }

/** Windows before time wraps: big epoch times are cut to this many windows first, so no precision is lost. */
const WRAP = 4096;
const PERIOD = ROAM_WINDOW_MS * WRAP;
const CACHE_MAX = 256;

/** The tile a pet heads for in window `k`: one within ROAM_PATCH of its home tile. */
export function roamSpot(seed: number, k: number, tiles: readonly Tile[]): Tile {
  const anchor = tiles[hash32('roam-home', seed >>> 0) % tiles.length]!;
  const cand = tiles.filter((t) => chebyshev(t, anchor) <= ROAM_PATCH);
  return cand[hash32('roam', seed >>> 0, k) % cand.length]!;
}

const paths = new WeakMap<WalkGrid, Map<string, Tile[] | null>>();

function pathOf(grid: WalkGrid, from: Tile, to: Tile): Tile[] | null {
  let cache = paths.get(grid);
  if (!cache) paths.set(grid, (cache = new Map()));
  const key = `${from.tx},${from.ty}>${to.tx},${to.ty}`;
  if (cache.has(key)) return cache.get(key)!;
  if (cache.size >= CACHE_MAX) cache.clear();
  const p = findPath(grid, from, to);
  cache.set(key, p);
  return p;
}

const sideOf = (dx: number, keep: 'left' | 'right'): 'left' | 'right' => (dx > 0 ? 'right' : dx < 0 ? 'left' : keep);

/**
 * Where a pet is at `tMs`. In window k it walks from spot(k − 1) to spot(k), every step taking the same time, then
 * rests at spot(k) until the next window. A `still` pet stands at its rest spot facing right.
 */
export function roamAt(seed: number, tMs: number, still: boolean, grid: WalkGrid, tiles: readonly Tile[]): RoamPose {
  if (still) return { pos: tileCentre(roamSpot(seed, hash32('roam-rest', seed), tiles)), facing: 'right', moving: false };
  const phase = hash32('roam-phase', seed) % ROAM_WINDOW_MS;
  const tw = ((tMs % PERIOD) + PERIOD) % PERIOD + phase;
  const k = Math.floor(tw / ROAM_WINDOW_MS);
  const local = tw - k * ROAM_WINDOW_MS;
  const from = roamSpot(seed, (k - 1 + WRAP) % WRAP, tiles);
  const to = roamSpot(seed, k % WRAP, tiles);
  const path = pathOf(grid, from, to);
  if (!path || path.length === 0) return { pos: tileCentre(to), facing: 'right', moving: false };
  const pts = [from, ...path];
  const walkMs = Math.min((path.length * TILE / ROAM_SPEED) * 1000, ROAM_WINDOW_MS - 2000);
  if (local >= walkMs) {
    let facing: 'left' | 'right' = 'right';
    for (let i = 1; i < pts.length; i++) facing = sideOf(pts[i]!.tx - pts[i - 1]!.tx, facing);
    return { pos: tileCentre(to), facing, moving: false };
  }
  const d = (local / walkMs) * path.length;
  const seg = Math.min(path.length - 1, Math.floor(d));
  const f = d - seg;
  let facing: 'left' | 'right' = 'right';
  for (let i = 1; i <= seg + 1; i++) facing = sideOf(pts[i]!.tx - pts[i - 1]!.tx, facing);
  const a = tileCentre(pts[seg]!);
  const b = tileCentre(pts[seg + 1]!);
  return { pos: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }, facing, moving: true };
}
