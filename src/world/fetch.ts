import { chebyshev, isOpen, tileAt, tileCentre, type Pt, type Tile, type WalkGrid } from './grid';
import { findPath } from './path';
import { roamAt, type RoamPose } from './roam';

// Drawing only (v0.20.0), never saved: the ball toss flight and the pet's fetch run. It overrides where a pet is
// drawn for at most FETCH_MS, and ends exactly where roamAt puts the pet at that time.

export const FETCH_MS = 6000;
export const THROW_MS = 500;
export const PAUSE_MS = 400;
/** px per second. */
export const RUN_PX_PER_S = 96;

export interface Fetch { petId: string; startAt: number; from: Pt; ball: Pt; out: readonly Pt[]; back: readonly Pt[] }

const OFFSETS: readonly Tile[] = [{ tx: 0, ty: -3 }, { tx: -3, ty: 0 }, { tx: 3, ty: 0 }, { tx: 0, ty: 3 }];

/** The first roam tile 3 up, 3 left, 3 right, 3 down of the keeper; failing those, the roam tile nearest the keeper. */
export function ballTile(grid: WalkGrid, roam: readonly Tile[], keeperAt: Tile): Tile {
  for (const o of OFFSETS) {
    const t = { tx: keeperAt.tx + o.tx, ty: keeperAt.ty + o.ty };
    if (isOpen(grid, t) && roam.some((r) => r.tx === t.tx && r.ty === t.ty)) return t;
  }
  let best: Tile | null = null;
  for (const r of roam) if (!best || chebyshev(r, keeperAt) < chebyshev(best, keeperAt)) best = r;
  return best ?? keeperAt;
}

/** Tile-centre points of a walk from `from`; an unreachable goal gives an empty leg (the pet stays put). */
function leg(grid: WalkGrid, from: Tile, to: Tile): Pt[] {
  const path = findPath(grid, from, to);
  return path ? path.map(tileCentre) : [];
}

export function planFetch(
  grid: WalkGrid, roam: readonly Tile[], petId: string, petSeed: number, petPose: RoamPose,
  keeperPos: Pt, keeperAt: Tile, startAt: number, sleeping: boolean,
): Fetch {
  const bt = ballTile(grid, roam, keeperAt);
  const ball = tileCentre(bt);
  const out = [petPose.pos, ...leg(grid, tileAt(petPose.pos), bt)];
  const endPos = roamAt(petSeed, startAt + FETCH_MS, sleeping, grid, roam).pos;
  const back = [ball, ...leg(grid, bt, tileAt(endPos)), endPos];
  return { petId, startAt, from: keeperPos, ball, out, back };
}

const lengthOf = (pts: readonly Pt[]): number => {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  return d;
};

/** The point `d` px along the polyline (clamped), and the x direction of the segment it is on (0 if none). */
function along(pts: readonly Pt[], d: number): { pos: Pt; dx: number } {
  let rest = Math.max(0, d);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (rest <= len && len > 0) {
      const f = rest / len;
      return { pos: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }, dx: b.x - a.x };
    }
    rest -= len;
  }
  return { pos: pts[pts.length - 1]!, dx: 0 };
}

/** Facing after walking the whole polyline, starting from `keep`. */
function facingAfter(pts: readonly Pt[], keep: 'left' | 'right'): 'left' | 'right' {
  let f = keep;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i]!.x - pts[i - 1]!.x;
    if (dx > 0) f = 'right'; else if (dx < 0) f = 'left';
  }
  return f;
}

/** Facing while `d` px along the polyline. */
function facingAt(pts: readonly Pt[], d: number, keep: 'left' | 'right'): 'left' | 'right' {
  let f = keep;
  let rest = d;
  for (let i = 1; i < pts.length && rest > 0; i++) {
    const dx = pts[i]!.x - pts[i - 1]!.x;
    if (dx > 0) f = 'right'; else if (dx < 0) f = 'left';
    rest -= Math.hypot(dx, pts[i]!.y - pts[i - 1]!.y);
  }
  return f;
}

interface Timeline { outMs: number; backMs: number; pauseEnd: number }
function timeline(f: Fetch): Timeline {
  const outMs = (lengthOf(f.out) / RUN_PX_PER_S) * 1000;
  const backMs = (lengthOf(f.back) / RUN_PX_PER_S) * 1000;
  return { outMs, backMs, pauseEnd: THROW_MS + outMs + PAUSE_MS };
}

/** The pet's pose over a fetch: watches the throw, runs out, pauses, runs back, waits. Null once the fetch is over. Start facing is 'right' (Fetch carries no facing). */
export function fetchPose(f: Fetch, t: number): RoamPose | null {
  const e = t - f.startAt;
  if (e >= FETCH_MS) return null;
  const start: 'right' = 'right';
  const first = f.out[0]!;
  if (e < THROW_MS) return { pos: first, facing: start, moving: false };
  const { outMs, backMs, pauseEnd } = timeline(f);
  const faceOut = facingAfter(f.out, start);
  if (e < THROW_MS + outMs) {
    const d = ((e - THROW_MS) / 1000) * RUN_PX_PER_S;
    return { pos: along(f.out, d).pos, facing: facingAt(f.out, d, start), moving: true };
  }
  if (e < pauseEnd) return { pos: f.out[f.out.length - 1]!, facing: faceOut, moving: false };
  const d = ((e - pauseEnd) / 1000) * RUN_PX_PER_S;
  if (e < pauseEnd + backMs) return { pos: along(f.back, d).pos, facing: facingAt(f.back, d, faceOut), moving: true };
  return { pos: f.back[f.back.length - 1]!, facing: facingAfter(f.back, faceOut), moving: false };
}

export function ballPos(f: Fetch, t: number): { pos: Pt; lift: number } | null {
  const e = t - f.startAt;
  if (e >= FETCH_MS) return null;
  if (e < THROW_MS) {
    const p = Math.max(0, e) / THROW_MS;
    return { pos: { x: f.from.x + (f.ball.x - f.from.x) * p, y: f.from.y + (f.ball.y - f.from.y) * p }, lift: 24 * Math.sin(Math.PI * p) };
  }
  const { outMs, backMs, pauseEnd } = timeline(f);
  if (e < THROW_MS + outMs) return { pos: f.ball, lift: 0 };
  if (e >= pauseEnd + backMs) return null;
  const pose = fetchPose(f, t);
  return pose ? { pos: pose.pos, lift: 12 } : null;
}
