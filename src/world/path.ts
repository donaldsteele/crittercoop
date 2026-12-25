import { chebyshev, isOpen, type Tile, type WalkGrid } from './grid';

// Neighbour discovery order: N, E, S, W, NE, SE, SW, NW.
const DIRS: readonly (readonly [number, number])[] = [
  [0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1],
];

const octile = (a: Tile, b: Tile): number => {
  const dx = Math.abs(a.tx - b.tx);
  const dy = Math.abs(a.ty - b.ty);
  return 10 * Math.max(dx, dy) + 4 * Math.min(dx, dy);
};

interface Node { idx: number; g: number; h: number; order: number; parent: Node | null; done: boolean }

/** A* over 8 neighbours (costs 10/14, no corner cutting); ties on f then h go to the earlier-discovered node. */
function search(
  grid: WalkGrid,
  from: Tile,
  isGoal: (t: Tile) => boolean,
  heuristic: (t: Tile) => number,
): Tile[] | null {
  if (!isOpen(grid, from)) return null;
  const w = grid.w;
  const nodes = new Map<number, Node>();
  const open: Node[] = [];
  let order = 0;
  const start: Node = { idx: from.ty * w + from.tx, g: 0, h: heuristic(from), order: order++, parent: null, done: false };
  nodes.set(start.idx, start);
  open.push(start);
  while (open.length > 0) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) {
      const a = open[i]!;
      const b = open[bi]!;
      const fa = a.g + a.h;
      const fb = b.g + b.h;
      if (fa < fb || (fa === fb && (a.h < b.h || (a.h === b.h && a.order < b.order)))) bi = i;
    }
    const cur = open.splice(bi, 1)[0]!;
    cur.done = true;
    const ct: Tile = { tx: cur.idx % w, ty: Math.floor(cur.idx / w) };
    if (isGoal(ct)) {
      const out: Tile[] = [];
      for (let n: Node | null = cur; n && n.parent; n = n.parent) {
        out.push({ tx: n.idx % w, ty: Math.floor(n.idx / w) });
      }
      return out.reverse();
    }
    for (const [dx, dy] of DIRS) {
      const nt: Tile = { tx: ct.tx + dx, ty: ct.ty + dy };
      if (!isOpen(grid, nt)) continue;
      const diag = dx !== 0 && dy !== 0;
      if (diag && (!isOpen(grid, { tx: ct.tx + dx, ty: ct.ty }) || !isOpen(grid, { tx: ct.tx, ty: ct.ty + dy }))) continue;
      const ng = cur.g + (diag ? 14 : 10);
      const idx = nt.ty * w + nt.tx;
      const seen = nodes.get(idx);
      if (!seen) {
        const n: Node = { idx, g: ng, h: heuristic(nt), order: order++, parent: cur, done: false };
        nodes.set(idx, n);
        open.push(n);
      } else if (!seen.done && ng < seen.g) {
        seen.g = ng;
        seen.parent = cur;
      }
    }
  }
  return null;
}

/** Tiles after `from` up to and including `to`; [] when equal; null when `to` is closed or unreachable. */
export function findPath(g: WalkGrid, from: Tile, to: Tile): Tile[] | null {
  if (!isOpen(g, to)) return null;
  return search(g, from, (t) => t.tx === to.tx && t.ty === to.ty, (t) => octile(t, to));
}

/** Cheapest path to any open tile at Chebyshev distance 1..range from `goal` (never `goal`). */
export function findPathNear(g: WalkGrid, from: Tile, goal: Tile, range = 1): Tile[] | null {
  const cands: Tile[] = [];
  for (let ty = goal.ty - range; ty <= goal.ty + range; ty++) {
    for (let tx = goal.tx - range; tx <= goal.tx + range; tx++) {
      const t = { tx, ty };
      if (chebyshev(t, goal) >= 1 && chebyshev(t, goal) <= range && isOpen(g, t)) cands.push(t);
    }
  }
  if (cands.length === 0) return null;
  const d = chebyshev(from, goal);
  if (d >= 1 && d <= range && isOpen(g, from)) return [];
  const isCand = (t: Tile) => chebyshev(t, goal) >= 1 && chebyshev(t, goal) <= range;
  const h = (t: Tile) => Math.min(...cands.map((c) => octile(t, c)));
  return search(g, from, isCand, h);
}
