import { isOpen, tileAt, tileCentre, type Facing, type Pt, type Tile, type WalkGrid } from './grid';

/** Canvas px per second; never scaled by Slower games. */
export const KEEPER_SPEED = 72;

export interface Walker { pos: Pt; path: readonly Tile[]; facing: Facing; walked: number }

export function walkerAt(t: Tile, facing: Facing = 'down'): Walker {
  return { pos: tileCentre(t), path: [], facing, walked: 0 };
}

export const startWalk = (w: Walker, path: readonly Tile[]): Walker => ({ ...w, path });

export function stepWalker(w: Walker, dtMs: number, speed = KEEPER_SPEED): Walker {
  if (w.path.length === 0) return w;
  let budget = (Math.min(dtMs, 100) / 1000) * speed;
  let { x, y } = w.pos;
  let facing = w.facing;
  let walked = w.walked;
  let i = 0;
  while (i < w.path.length && budget > 0) {
    const c = tileCentre(w.path[i]!);
    const dx = c.x - x;
    const dy = c.y - y;
    const d = Math.hypot(dx, dy);
    if (d > 0) facing = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
    if (d <= budget) {
      x = c.x;
      y = c.y;
      budget -= d;
      walked += d;
      i++;
    } else {
      x += (dx / d) * budget;
      y += (dy / d) * budget;
      walked += budget;
      budget = 0;
    }
  }
  return { pos: { x, y }, path: w.path.slice(i), facing, walked };
}

export const walkFrame = (w: Walker): 0 | 1 | 2 =>
  w.path.length === 0 ? 0 : ((1 + (Math.floor(w.walked / 12) % 2)) as 1 | 2);

const STEP: Record<Facing, readonly [number, number]> = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };

export function stepKey(g: WalkGrid, w: Walker, dir: Facing): Walker {
  const base = w.path.length > 0 ? w.path[0]! : tileAt(w.pos);
  const [dx, dy] = STEP[dir];
  const next: Tile = { tx: base.tx + dx, ty: base.ty + dy };
  return isOpen(g, next) ? { ...w, path: [next], facing: dir } : { ...w, facing: dir };
}
