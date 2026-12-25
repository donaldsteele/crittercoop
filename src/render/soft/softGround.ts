import type { SeasonKey } from '../../data/seasons';
import type { Area } from '../../world/area';
import { TILE, type Pt, type Tile, type View } from '../../world/grid';
import { drawPicture, hasPicture, picture, pictureFailed, pictureInSlices } from './softCache';
import {
  fillCircle, fillEllipse, fillRoundRect, linear, mix, radial, rgba, rng, shade, softDensity, softLook, type SoftLook,
} from './softKit';

// Art, not frozen, never in a save: the soft ground of the walkable world (soft art, phase 1). Each area's ground is one
// picture, painted once per area and season from the area's map: grass, the hill along the back, the path, ponds,
// tufts and flowers, fences and gates. The map's tiles decide where things are; nothing is drawn tile by tile, so no
// tile grid shows. Paths and ponds are smooth blobs traced around their tiles.

/** A seamless square of grass, in world px. The grass beyond an area is this patch repeated from the world's origin. */
export const GRASS_PATCH = 256;
/** How far an area's ground picture reaches past the area on each side, in world px: grass that matches the patch. */
export const GROUND_MARGIN = 8;

type Art = Area['legend'][string]['art'];
type Poly = Pt[];

const TAU = Math.PI * 2;

/** A small stable number for a string, to seed an area's scatter. */
export function seedOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const artAt = (area: Area, tx: number, ty: number): Art | undefined => {
  const ch = area.rows[ty]?.[tx];
  return ch === undefined ? undefined : area.legend[ch]?.art;
};
const colsOf = (area: Area): number => area.rows[0]!.length;

/** The 4-connected runs of tiles whose art is one of `arts`, each in reading order. */
function runsOf(area: Area, arts: readonly Art[]): Tile[][] {
  const w = colsOf(area), h = area.rows.length;
  const seen = new Uint8Array(w * h);
  const out: Tile[][] = [];
  const hit = (tx: number, ty: number): boolean => {
    const a = artAt(area, tx, ty);
    return a !== undefined && arts.includes(a);
  };
  for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
    if (seen[ty * w + tx] || !hit(tx, ty)) continue;
    const run: Tile[] = [];
    const todo: Tile[] = [{ tx, ty }];
    seen[ty * w + tx] = 1;
    while (todo.length) {
      const t = todo.pop()!;
      run.push(t);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = t.tx + dx, ny = t.ty + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[ny * w + nx] || !hit(nx, ny)) continue;
        seen[ny * w + nx] = 1;
        todo.push({ tx: nx, ty: ny });
      }
    }
    out.push(run.sort((a, b) => a.ty - b.ty || a.tx - b.tx));
  }
  return out;
}

// ---------- blobs: smooth outlines around runs of tiles ----------

/** A field sampled on a grid: the sum of a soft bump at each tile's centre. Its level sets are smooth blobs. */
interface Field { x0: number; y0: number; step: number; nx: number; ny: number; v: Float32Array }

const STEP = 2;
/** Bumps per tile side in a warped field. */
const SUB = 4;
/** Samples along a row of a warped field that share one list of the bumps near them. */
const WARP_RUN = 8;

/**
 * The field of a run of tiles. With a `warp`, each sample is taken at its point moved by the warp, so every level set
 * is pushed about by at most the warp's reach: an organic outline whose rings keep their widths.
 */
function sampleField(tiles: readonly Tile[], sigma: number, warp?: (x: number, y: number) => Pt): Field {
  const reach = Math.ceil(3 * sigma);
  const xs = tiles.map((t) => t.tx * TILE), ys = tiles.map((t) => t.ty * TILE);
  const x0 = Math.min(...xs) - reach - 2 * STEP, y0 = Math.min(...ys) - reach - 2 * STEP;
  const nx = Math.ceil((Math.max(...xs) + TILE + reach + 2 * STEP - x0) / STEP) + 1;
  const ny = Math.ceil((Math.max(...ys) + TILE + reach + 2 * STEP - y0) / STEP) + 1;
  const v = new Float32Array(nx * ny);
  const k = -1 / (2 * sigma * sigma);
  if (warp) {
    // a bump at each of SUB x SUB points in every tile: a smooth field even for a narrow bump, so the outline can hug the tiles
    const bumps: Pt[] = [];
    for (const t of tiles) for (let a = 0; a < SUB; a++) for (let b = 0; b < SUB; b++) bumps.push({ x: t.tx * TILE + ((a + 0.5) * TILE) / SUB, y: t.ty * TILE + ((b + 0.5) * TILE) / SUB });
    // scaled so the field is about 1 deep inside the run and a half on its edge
    const norm = (TILE / SUB) ** 2 / (2 * Math.PI * sigma * sigma);
    const r2 = reach * reach;
    // Each run of WARP_RUN samples along a row looks only at the bumps that can reach some point of it (in order, so
    // every sum is the same as over them all): a bump `reach` or more away either way adds nothing.
    const px = new Float64Array(nx), py = new Float64Array(nx);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const w = warp(x0 + i * STEP, y0 + j * STEP);
        px[i] = x0 + i * STEP + w.x;
        py[i] = y0 + j * STEP + w.y;
      }
      for (let i0 = 0; i0 < nx; i0 += WARP_RUN) {
        const i1 = Math.min(nx, i0 + WARP_RUN);
        let xa = Infinity, xb = -Infinity, ya = Infinity, yb = -Infinity;
        for (let i = i0; i < i1; i++) {
          xa = Math.min(xa, px[i]!); xb = Math.max(xb, px[i]!);
          ya = Math.min(ya, py[i]!); yb = Math.max(yb, py[i]!);
        }
        const near = bumps.filter((q) => q.x > xa - reach && q.x < xb + reach && q.y > ya - reach && q.y < yb + reach);
        for (let i = i0; i < i1; i++) {
          const x = px[i]!, y = py[i]!;
          let sum = 0;
          for (const q of near) {
            const dx = x - q.x, dy = y - q.y, d2 = dx * dx + dy * dy;
            if (d2 < r2) sum += Math.exp(d2 * k);
          }
          v[j * nx + i] = sum * norm;
        }
      }
    }
    return { x0, y0, step: STEP, nx, ny, v };
  }
  for (const t of tiles) {
    const cx = t.tx * TILE + TILE / 2, cy = t.ty * TILE + TILE / 2;
    const i0 = Math.max(0, Math.floor((cx - reach - x0) / STEP)), i1 = Math.min(nx - 1, Math.ceil((cx + reach - x0) / STEP));
    const j0 = Math.max(0, Math.floor((cy - reach - y0) / STEP)), j1 = Math.min(ny - 1, Math.ceil((cy + reach - y0) / STEP));
    for (let j = j0; j <= j1; j++) {
      const dy = y0 + j * STEP - cy;
      for (let i = i0; i <= i1; i++) {
        const dx = x0 + i * STEP - cx;
        v[j * nx + i]! += Math.exp((dx * dx + dy * dy) * k);
      }
    }
  }
  return { x0, y0, step: STEP, nx, ny, v };
}

/** The closed outlines where the field crosses `t` (marching squares), each loop as a list of points. */
function contours(f: Field, t: number): Poly[] {
  const { nx, ny, v, x0, y0, step } = f;
  const H = nx * ny;
  const pts = new Map<number, Pt>();
  const links = new Map<number, number[]>();
  const at = (i: number, j: number): number => v[j * nx + i]!;
  const cross = (id: number, ai: number, aj: number, av: number, bi: number, bj: number, bv: number): number => {
    if (!pts.has(id)) {
      const k = (t - av) / (bv - av);
      pts.set(id, { x: x0 + (ai + (bi - ai) * k) * step, y: y0 + (aj + (bj - aj) * k) * step });
    }
    return id;
  };
  const link = (a: number, b: number): void => {
    (links.get(a) ?? links.set(a, []).get(a)!).push(b);
    (links.get(b) ?? links.set(b, []).get(b)!).push(a);
  };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    const code = (a >= t ? 8 : 0) | (b >= t ? 4 : 0) | (c >= t ? 2 : 0) | (d >= t ? 1 : 0);
    if (code === 0 || code === 15) continue;
    const T = (): number => cross(j * nx + i, i, j, a, i + 1, j, b);
    const R = (): number => cross(H + j * nx + i + 1, i + 1, j, b, i + 1, j + 1, c);
    const B = (): number => cross((j + 1) * nx + i, i, j + 1, d, i + 1, j + 1, c);
    const L = (): number => cross(H + j * nx + i, i, j, a, i, j + 1, d);
    const mid = (a + b + c + d) / 4 >= t;
    switch (code) {
      case 1: case 14: link(L(), B()); break;
      case 2: case 13: link(B(), R()); break;
      case 3: case 12: link(L(), R()); break;
      case 4: case 11: link(T(), R()); break;
      case 6: case 9: link(T(), B()); break;
      case 7: case 8: link(L(), T()); break;
      case 5: if (mid) { link(L(), T()); link(B(), R()); } else { link(T(), R()); link(L(), B()); } break;
      case 10: if (mid) { link(T(), R()); link(L(), B()); } else { link(L(), T()); link(B(), R()); } break;
    }
  }
  const loops: Poly[] = [];
  const done = new Set<number>();
  for (const start of links.keys()) {
    if (done.has(start)) continue;
    const loop: Pt[] = [];
    let prev = -1, cur = start;
    for (;;) {
      done.add(cur);
      loop.push(pts.get(cur)!);
      const next = links.get(cur)!.find((n) => n !== prev && !done.has(n));
      if (next === undefined) break;
      prev = cur;
      cur = next;
    }
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

function polyArea(p: readonly Pt[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!, b = p[(i + 1) % p.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

/** The loop evenly respaced along its length, then softened, so it bends gently everywhere. */
function smoothLoop(p: readonly Pt[], spacing = 2.5): Poly {
  const n = p.length;
  const lens: number[] = [0];
  for (let i = 0; i < n; i++) {
    const a = p[i]!, b = p[(i + 1) % n]!;
    lens.push(lens[i]! + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = lens[n]!;
  const m = Math.max(12, Math.round(total / spacing));
  let out: Pt[] = [];
  let k = 0;
  for (let s = 0; s < m; s++) {
    const d = (s / m) * total;
    while (lens[k + 1]! < d) k++;
    const a = p[k]!, b = p[(k + 1) % n]!;
    const f = (d - lens[k]!) / Math.max(1e-6, lens[k + 1]! - lens[k]!);
    out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
  }
  for (let pass = 0; pass < 2; pass++) {
    out = out.map((q, i) => {
      const a = out[(i + m - 1) % m]!, c = out[(i + 1) % m]!;
      return { x: (a.x + 2 * q.x + c.x) / 4, y: (a.y + 2 * q.y + c.y) / 4 };
    });
  }
  return out.map((q) => ({ x: Math.round(q.x * 100) / 100, y: Math.round(q.y * 100) / 100 }));
}

/** The level `t` of a field as one blob: its biggest loop (any others are holes or specks). */
function blobAt(f: Field, t: number): Poly | undefined {
  const loops = contours(f, t);
  if (!loops.length) return undefined;
  let best = loops[0]!;
  for (const l of loops) if (Math.abs(polyArea(l)) > Math.abs(polyArea(best))) best = l;
  return smoothLoop(best);
}

/** A drawn path: its field, and whether it runs out of the area through a gate (and so ends at the fence line there). */
interface PathField { field: Field; outLeft: boolean; outRight: boolean }

/** A pond's field and the levels its rings are drawn at. */
interface WaterField { field: Field; levels: WaterLevels }
/** Levels of a pond's field: the dark grass rim, the sandy shore, the wet bank and the water itself (the blob). */
interface WaterLevels { rim: number; shore: number; bank: number; water: number }

/**
 * `make` for an area, worked out on first use and kept (the maps never change); `has` says whether it is yet. The
 * area's geometry is kept in pieces, so that working it out can be spread over short steps (nextGeometry).
 */
function keptPer<T>(make: (area: Area) => T): ((area: Area) => T) & { has(area: Area): boolean } {
  const kept = new WeakMap<Area, T>();
  return Object.assign((area: Area): T => {
    if (kept.has(area)) return kept.get(area)!;
    const v = make(area);
    kept.set(area, v);
    return v;
  }, { has: (area: Area): boolean => kept.has(area) });
}

/** A warp of up to WATER_WARP px either way, a few waves along each side, so a pond's shore is not a rounded rectangle. */
const WATER_WARP = 3;
function warpFor(seed: number): (x: number, y: number) => Pt {
  const r = rng(seed);
  const p1 = r() * TAU, p2 = r() * TAU, p3 = r() * TAU, p4 = r() * TAU;
  return (x, y) => ({
    x: WATER_WARP * (0.55 * Math.sin(y / 7 + p1) + 0.45 * Math.sin((x + y) / 10 + p2)),
    y: WATER_WARP * (0.55 * Math.sin(x / 12 + p3) + 0.45 * Math.cos((x - y) / 10 + p4)),
  });
}

/** The field between its samples (bilinear). */
function fieldAt(f: Field, x: number, y: number): number {
  const u = Math.max(0, Math.min(f.nx - 1.001, (x - f.x0) / f.step)), w = Math.max(0, Math.min(f.ny - 1.001, (y - f.y0) / f.step));
  const i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j;
  const at = (di: number, dj: number): number => f.v[(j + dj) * f.nx + i + di]!;
  return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
}

/** How far inside its own tiles a pond's outermost ring stays, so the grass round it is clear for spots and paths. */
const POND_MARGIN = 1;
/** How far from the rim's level toward the lowest tile centre's the water's edge lies. */
const POND_FILL = 0.95;

/**
 * The levels a pond's rings are drawn at, fitted to its tiles: the rim just above the field's highest value along a
 * line POND_MARGIN inside the run's outer edges (so the whole pond stays on its own tiles), and the water below its
 * lowest value at a tile centre (so it covers every water tile's middle), the shore and bank between.
 */
function pondLevels(run: readonly Tile[], f: Field): WaterLevels {
  const has = new Set(run.map((t) => `${t.tx},${t.ty}`));
  let edge = 0;
  for (const t of run) {
    const x0 = t.tx * TILE, y0 = t.ty * TILE;
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      if (has.has(`${t.tx + dx},${t.ty + dy}`)) continue;
      for (let k = 0; k <= TILE; k += 2) {
        const along = dx === 0 ? { x: x0 + k, y: y0 + (dy < 0 ? POND_MARGIN : TILE - POND_MARGIN) } : { x: x0 + (dx < 0 ? POND_MARGIN : TILE - POND_MARGIN), y: y0 + k };
        edge = Math.max(edge, fieldAt(f, along.x, along.y));
      }
    }
  }
  const middle = Math.min(...run.map((t) => fieldAt(f, t.tx * TILE + TILE / 2, t.ty * TILE + TILE / 2)));
  const rim = edge * 1.01;
  const water = rim + (middle - rim) * POND_FILL;
  return { rim, shore: rim + (water - rim) * 0.15, bank: rim + (water - rim) * 0.62, water };
}

const PATH_SIGMA = 17;
const WATER_SIGMA = 9;
/** Which of the warps the Yard's pond takes: the outline picked by eye. */
const POND_SEED = 2;

/** One field per run of path tiles: the blobs. */
const pathFields = keptPer((area: Area): Field[] => runsOf(area, ['path']).map((run) => sampleField(run, PATH_SIGMA)));

/** One field per run of path tiles, carried on through any gate it meets (cut at the fence line when drawn): what is drawn. */
const drawnFields = keptPer((area: Area): PathField[] => {
  const cols = colsOf(area);
  const runs = runsOf(area, ['path']);
  const gates = runsOf(area, ['gate']);
  const touches = (run: readonly Tile[], gate: readonly Tile[]): boolean =>
    run.some((t) => gate.some((u) => Math.abs(t.tx - u.tx) + Math.abs(t.ty - u.ty) === 1));
  /** Gate tiles and one tile beyond the area's edge past each. */
  const through = (gate: readonly Tile[]): Tile[] => gate.flatMap((u) => [u, { tx: u.tx === 0 ? -1 : cols, ty: u.ty }]);
  const out = (tiles: readonly Tile[]) => ({ outLeft: tiles.some((t) => t.tx < 0), outRight: tiles.some((t) => t.tx >= cols) });
  /**
   * A stub that comes in through a gate and stays in the gate's rows ends flush: each row is carried on to the stub's far
   * end, so it finishes in a round end rather than a slanted point.
   */
  const flush = (run: readonly Tile[], gs: readonly (readonly Tile[])[]): Tile[] => {
    const rows = new Set(gs.flat().map((u) => u.ty));
    if (!gs.length || !run.every((t) => rows.has(t.ty))) return [];
    const left = gs.some((gt) => gt[0]!.tx === 0);
    const far = left ? Math.max(...run.map((t) => t.tx)) : Math.min(...run.map((t) => t.tx));
    const extra: Tile[] = [];
    for (const ty of new Set(run.map((t) => t.ty))) {
      const xs = run.filter((t) => t.ty === ty).map((t) => t.tx);
      if (left) for (let tx = Math.max(...xs) + 1; tx <= far; tx++) extra.push({ tx, ty });
      else for (let tx = Math.min(...xs) - 1; tx >= far; tx--) extra.push({ tx, ty });
    }
    return extra;
  };
  return runs.map((run) => {
    const gs = gates.filter((gt) => touches(run, gt));
    const tiles = [...run, ...gs.flatMap(through), ...flush(run, gs)];
    return { field: sampleField(tiles, PATH_SIGMA), ...out(tiles) };
  });
});

/** One warped field per pond (connected group of water and water-edge tiles), with the levels of its rings. */
const waterFields = keptPer((area: Area): WaterField[] => {
  const seed = seedOf(area.key);
  return runsOf(area, ['water', 'water-edge']).map((run, i) => {
    const field = sampleField(run, WATER_SIGMA, warpFor(seed + 101 * i + POND_SEED));
    return { field, levels: pondLevels(run, field) };
  });
});

/** Levels of the path field: its soft shadow, edge, body (the blob) and lighter middle. */
const PATH_LEVELS = { shadow: 0.56, edge: 0.7, body: 0.84, middle: 1.3 } as const;

/** One closed, smooth polygon per connected run of path tiles. */
export function pathBlobs(area: Area): Poly[] {
  return pathFields(area).flatMap((f) => { const b = blobAt(f, PATH_LEVELS.body); return b ? [b] : []; });
}

/** One closed polygon with an organic outline per connected group of water and water-edge tiles. */
export function waterBlobs(area: Area): Poly[] {
  return waterFields(area).flatMap(({ field, levels }) => { const b = blobAt(field, levels.water); return b ? [b] : []; });
}

type Circle = readonly [x: number, y: number, r: number];

/**
 * A pond's drawn outlines, outside in: its dark grass rim, sandy shore, wet bank and the water; its lily pads, and the
 * stones round its shore (x, y, radius).
 */
export interface PondRings { rim: Poly; shore: Poly; bank: Poly; water: Poly; pads: readonly Circle[]; stones: readonly Circle[] }

/** The points a shore stone and its shadow reach, from its centre. */
const stoneReach = (r: number): readonly (readonly [number, number])[] => [[-r, 0], [r + 1, 2], [0, -r * 0.7], [1, r * 0.6 + 2], [r, r * 0.6 + 1]];

/** Four stones on the shore, each moved in toward the pond's middle until it and its shadow lie inside the rim. */
function shoreStones(rim: Poly, shore: Poly, water: Poly, seed: number): Circle[] {
  const r = rng(seed);
  const b = boxOf(water);
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const ring = smoothLoop(shore, 1);
  return [0.08, 0.42, 0.63, 0.86].map((a) => {
    const q = ring[Math.floor(a * ring.length) % ring.length]!;
    const sr = 3.4 + r() * 1.2;
    const p = { ...q };
    const fits = (): boolean => stoneReach(sr).every(([dx, dy]) => inPolygon({ x: p.x + dx, y: p.y + dy }, rim));
    for (let k = 0; k < 40 && !fits(); k++) {
      const d = Math.hypot(cx - p.x, cy - p.y) || 1;
      p.x += ((cx - p.x) / d) * 0.5;
      p.y += ((cy - p.y) / d) * 0.5;
    }
    return [p.x, p.y, sr] as const;
  });
}

/** Up to three lily pads, well inside the water and apart. */
function lilyPads(water: Poly, seed: number): [number, number, number][] {
  const r = rng(seed);
  const b = boxOf(water);
  const w = b.x1 - b.x0, h = b.y1 - b.y0;
  const pads: [number, number, number][] = [];
  for (let tries = 0; pads.length < 3 && tries < 60; tries++) {
    const pr = 6 + r() * 3;
    const x = b.x0 + w * (0.15 + r() * 0.7), y = b.y0 + h * (0.2 + r() * 0.6);
    const ok = [[0, 0], [pr + 3, 0], [-pr - 3, 0], [0, pr * 0.6 + 3], [0, -pr * 0.6 - 3]].every(([dx, dy]) => inPolygon({ x: x + dx!, y: y + dy! }, water));
    if (ok && pads.every(([px, py, q]) => Math.hypot(px - x, py - y) > q + pr + 4)) pads.push([x, y, pr]);
  }
  return pads;
}

const rings = new WeakMap<Area, PondRings[]>();

/**
 * The outlines each pond (connected group of water and water-edge tiles) is drawn with, kept. Every ring lies on the
 * pond's own tiles, so the grass round it (decor spots, the walk beside it) shows no shore.
 */
export function pondRings(area: Area): PondRings[] {
  let out = rings.get(area);
  if (out) return out;
  const seed = seedOf(area.key);
  out = waterFields(area).flatMap(({ field: f, levels: l }, idx) => {
    const rim = blobAt(f, l.rim), shore = blobAt(f, l.shore), bank = blobAt(f, l.bank);
    const water = blobAt(f, l.water);
    if (!rim || !shore || !bank || !water) return [];
    return [{ rim, shore, bank, water, pads: lilyPads(water, seed ^ (0x70d + idx * 977)), stones: shoreStones(rim, shore, water, seed ^ (0x5707 + idx * 31)) }];
  });
  rings.set(area, out);
  return out;
}

/** Whether `p` lies inside the closed polygon (even-odd). */
export function inPolygon(p: Pt, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** The polygon cut to a box (Sutherland-Hodgman). */
function clipToBox(poly: readonly Pt[], box: { x0: number; y0: number; x1: number; y1: number }): Poly {
  let out: Pt[] = [...poly];
  const edges: [(p: Pt) => boolean, (a: Pt, b: Pt) => Pt][] = [
    [(p) => p.x >= box.x0, (a, b) => ({ x: box.x0, y: a.y + ((b.y - a.y) * (box.x0 - a.x)) / (b.x - a.x) })],
    [(p) => p.x <= box.x1, (a, b) => ({ x: box.x1, y: a.y + ((b.y - a.y) * (box.x1 - a.x)) / (b.x - a.x) })],
    [(p) => p.y >= box.y0, (a, b) => ({ x: a.x + ((b.x - a.x) * (box.y0 - a.y)) / (b.y - a.y), y: box.y0 })],
    [(p) => p.y <= box.y1, (a, b) => ({ x: a.x + ((b.x - a.x) * (box.y1 - a.y)) / (b.y - a.y), y: box.y1 })],
  ];
  for (const [inside, cut] of edges) {
    const src = out;
    out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[(i + src.length - 1) % src.length]!, b = src[i]!;
      if (inside(b)) {
        if (!inside(a)) out.push(cut(a, b));
        out.push(b);
      } else if (inside(a)) out.push(cut(a, b));
    }
    if (!out.length) break;
  }
  return out;
}

function tracePoly(g: CanvasRenderingContext2D, poly: readonly Pt[]): void {
  g.beginPath();
  g.moveTo(poly[0]!.x, poly[0]!.y);
  for (let i = 1; i < poly.length; i++) g.lineTo(poly[i]!.x, poly[i]!.y);
  g.closePath();
}

function fillPoly(g: CanvasRenderingContext2D, poly: readonly Pt[], fill: string | CanvasGradient): void {
  tracePoly(g, poly);
  g.fillStyle = fill;
  g.fill();
}

function boxOf(poly: readonly Pt[]): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of poly) {
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
  }
  return { x0, y0, x1, y1 };
}

// ---------- the grass ----------

interface Mottle { x: number; y: number; rx: number; ry: number; light: boolean }
interface Blade { x: number; y: number; h: number; bend: number; lean: number; light: boolean }

/** The grass patch's scatter, the same in every season (only its colours change). Positions are within one patch. */
const TEXTURE = (() => {
  const r = rng(0x5eed9a55);
  const S = GRASS_PATCH;
  const mottles: Mottle[] = [];
  for (let i = 0; i < 12; i++) {
    const rx = 18 + r() * 30;
    mottles.push({ x: r() * S, y: r() * S, rx, ry: rx * 0.55, light: r() < 0.5 });
  }
  for (let i = 0; i < 26; i++) {
    const rx = 4 + r() * 6;
    mottles.push({ x: r() * S, y: r() * S, rx, ry: rx * 0.55, light: r() < 0.5 });
  }
  const blades: Blade[] = [];
  for (let i = 0; i < 300; i++) blades.push({ x: r() * S, y: r() * S, h: 3 + r() * 3, bend: (r() - 0.5) * 4, lean: (r() - 0.5) * 6, light: r() < 0.5 });
  return { mottles, blades };
})();

/** How many of the patch's blades show: few through winter's snow. */
const bladeShare = (look: SoftLook): number => (look.touch === 'snow' ? 0.3 : 1);

const mottleLight = (look: SoftLook): string => rgba(shade(look.grass[0], 0.22), look.touch === 'snow' ? 0.3 : 0.22);
const mottleDark = (look: SoftLook): string => rgba(look.blade[0], look.touch === 'snow' ? 0.07 : 0.13);

const mottleBox = (m: Mottle, dx: number, dy: number) => ({ x0: m.x + dx - m.rx, y0: m.y + dy - m.ry, x1: m.x + dx + m.rx, y1: m.y + dy + m.ry });
const bladeBox = (b: Blade, dx: number, dy: number) => ({
  x0: b.x + dx - 4, y0: b.y + dy - b.h - 1, x1: b.x + dx + 4, y1: b.y + dy + 1,
});

/** Mottles this wide or wider fade out at their rims, so none ever ends in a line a fence could line up with. */
const SOFT_MOTTLE = 14;

function drawMottle(g: CanvasRenderingContext2D, m: Mottle, dx: number, dy: number, look: SoftLook): void {
  const col = m.light ? mottleLight(look) : mottleDark(look);
  if (m.rx < SOFT_MOTTLE) {
    fillEllipse(g, m.x + dx, m.y + dy, m.rx, m.ry, col);
    return;
  }
  g.save();
  g.translate(m.x + dx, m.y + dy);
  g.scale(1, m.ry / m.rx);
  g.fillStyle = radial(g, 0, 0, 0, m.rx, [[0, col], [0.5, col], [1, rgba(col, 0)]]);
  g.beginPath();
  g.arc(0, 0, m.rx, 0, TAU);
  g.fill();
  g.restore();
}

function drawBlade(g: CanvasRenderingContext2D, b: Blade, dx: number, dy: number, look: SoftLook): void {
  const x = b.x + dx, y = b.y + dy;
  g.strokeStyle = b.light ? rgba(look.blade[1], 0.6) : rgba(look.blade[0], 0.55);
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(x + b.bend / 2, y - b.h * 0.6, x + b.lean / 2, y - b.h);
  g.stroke();
}

/**
 * The grass texture's elements that touch the world box `inside`, in world px: the patch repeated from the origin.
 * With `fit`, an element is drawn only if it lies wholly within `fit`; without, the caller's canvas clips it.
 */
function paintTexture(
  g: CanvasRenderingContext2D, look: SoftLook, inside: { x0: number; y0: number; x1: number; y1: number }, offset: Pt,
  fit?: { x0: number; y0: number; x1: number; y1: number },
): void {
  const S = GRASS_PATCH;
  const i0 = Math.floor((inside.x0 - 60) / S), i1 = Math.floor((inside.x1 + 60) / S);
  const j0 = Math.floor((inside.y0 - 60) / S), j1 = Math.floor((inside.y1 + 60) / S);
  const touches = (b: { x0: number; y0: number; x1: number; y1: number }): boolean =>
    b.x1 > inside.x0 && b.x0 < inside.x1 && b.y1 > inside.y0 && b.y0 < inside.y1
    && (!fit || (b.x0 >= fit.x0 && b.y0 >= fit.y0 && b.x1 <= fit.x1 && b.y1 <= fit.y1));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    for (const m of TEXTURE.mottles) if (touches(mottleBox(m, i * S, j * S))) drawMottle(g, m, i * S - offset.x, j * S - offset.y, look);
  }
  g.lineCap = 'round';
  const share = Math.round(TEXTURE.blades.length * bladeShare(look));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    for (let k = 0; k < share; k++) {
      const b = TEXTURE.blades[k]!;
      if (touches(bladeBox(b, i * S, j * S))) drawBlade(g, b, i * S - offset.x, j * S - offset.y, look);
    }
  }
}

/** The seamless grass patch, GRASS_PATCH square, for a look. */
function paintPatch(g: CanvasRenderingContext2D, look: SoftLook): void {
  const S = GRASS_PATCH;
  g.fillStyle = look.grass[1];
  g.fillRect(0, 0, S, S);
  paintTexture(g, look, { x0: 0, y0: 0, x1: S, y1: S }, { x: 0, y: 0 });
}

const patchKey = (look: SoftLook): string => `grass:${look.grass.join('')}`;

/**
 * The area's grass over its picture's box (the area and GROUND_MARGIN round it): the patch's own pixels (its picture
 * at `d`, the density the ground is painted at) where a patch picture can be made, else the texture painted in place.
 */
function paintBase(g: CanvasRenderingContext2D, area: Area, look: SoftLook, d: number): void {
  const S = GRASS_PATCH, M = GROUND_MARGIN;
  const box = { x0: -M, y0: -M, x1: area.px.w + M, y1: area.px.h + M };
  const pic = picture(patchKey(look), S, S, (p) => paintPatch(p, look), d);
  if (pic) {
    for (let j = Math.floor(box.y0 / S); j * S < box.y1; j++) for (let i = Math.floor(box.x0 / S); i * S < box.x1; i++) {
      const cx0 = Math.max(box.x0, i * S), cy0 = Math.max(box.y0, j * S);
      const cx1 = Math.min(box.x1, (i + 1) * S), cy1 = Math.min(box.y1, (j + 1) * S);
      if (cx1 <= cx0 || cy1 <= cy0) continue;
      g.drawImage(pic, (cx0 - i * S) * d, (cy0 - j * S) * d, (cx1 - cx0) * d, (cy1 - cy0) * d, cx0, cy0, cx1 - cx0, cy1 - cy0);
    }
    return;
  }
  g.fillStyle = look.grass[1];
  g.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
  paintTexture(g, look, box, { x: 0, y: 0 }, { x0: -16, y0: -16, x1: area.px.w + 16, y1: area.px.h + 16 });
}

// ---------- the hill along the back ----------

/** How far a lip tuft reaches from its point: its radius, its wobble and its highlight. */
const LIP_REACH = 9.5;

/** A horizontal run of hill in one row, in px, stretched over the fence tiles at its ends. */
interface Span { ty: number; x0: number; x1: number }

function hillSpans(area: Area, art: Art): Span[] {
  const w = colsOf(area);
  const out: Span[] = [];
  area.rows.forEach((_, ty) => {
    let tx = 0;
    while (tx < w) {
      if (artAt(area, tx, ty) !== art) { tx++; continue; }
      let end = tx;
      while (artAt(area, end + 1, ty) === art) end++;
      const fence = (x: number): boolean => artAt(area, x, ty) === 'fence-v';
      out.push({ ty, x0: (fence(tx - 1) ? tx - 1 : tx) * TILE, x1: (fence(end + 1) ? end + 2 : end + 1) * TILE });
      tx = end + 1;
    }
  });
  return out;
}

const HILL_CORNER = 26;
/** The cliff's height, from the hill's front edge to its foot. */
const CLIFF = 30;

/**
 * The hill along the back: a flat top over the bank rows, its front edge on the bank-edge row, a cliff face below that
 * edge with a grassy (or snowy) lip, and a soft shadow at its foot. It stays strictly inside the fence: its back edge
 * runs behind the back fence's lower rail and its sides behind the side fences' rails, so the lighter top never shows
 * past the fence and the grass beyond meets the area's grass as one field.
 */
function paintHill(g: CanvasRenderingContext2D, area: Area, look: SoftLook, seed: number): void {
  const W = area.px.w;
  const r = rng(seed ^ 0x41ff);
  const snow = look.touch === 'snow';
  for (const s of hillSpans(area, 'bank-edge')) {
    const mid = Math.floor((s.x0 + s.x1) / 2 / TILE);
    let topRow = s.ty;
    while (topRow > 0 && artAt(area, mid, topRow - 1) === 'bank') topRow--;
    const fenced = topRow > 0 && artAt(area, mid, topRow - 1) === 'fence-h';
    const yT = fenced ? fenceRowY(topRow - 1) + RAIL_LOW + 1.75 : topRow * TILE;
    const yC = s.ty * TILE + 4;
    const xa = s.x0 <= 0 ? fenceX(area, 0) + RAIL_MID : s.x0, xb = s.x1 >= W ? fenceX(area, colsOf(area) - 1) + RAIL_MID : s.x1;
    const fenceL = fenceX(area, 0), fenceR = fenceX(area, colsOf(area) - 1) + PICKET_W;
    const R = Math.min(HILL_CORNER, (yC - yT) / 2, (xb - xa) / 4);
    /** The hilltop's outline; moved down by dy, only its front (the rest would hide under the top anyway). */
    const top = (dy: number): void => {
      const y = dy === 0 ? yT : yC - R - 2;
      g.beginPath();
      g.moveTo(xa, y);
      g.lineTo(xb, y);
      g.lineTo(xb, yC - R + dy);
      g.quadraticCurveTo(xb, yC + dy, xb - R, yC + dy);
      g.lineTo(xa + R, yC + dy);
      g.quadraticCurveTo(xa, yC + dy, xa, yC - R + dy);
      g.closePath();
    };
    // the shadow at the cliff's foot, in soft steps that follow the round ends
    for (let k = 4; k >= 1; k--) {
      top(CLIFF + 4 * k);
      g.fillStyle = rgba(look.shadow, snow ? 0.06 : 0.09);
      g.fill();
    }
    // the cliff face: the hilltop moved down by the cliff's height, with cracks and light dabs, behind the top
    top(CLIFF);
    g.fillStyle = linear(g, 0, yC, 0, yC + CLIFF + 2, [[0, look.cliff[2]], [0.6, look.cliff[1]], [1, look.cliff[0]]]);
    g.fill();
    g.save();
    top(CLIFF);
    g.clip();
    g.lineCap = 'round';
    for (let x = xa + 6 + r() * 10; x < xb - 4; x += 14 + r() * 16) {
      g.strokeStyle = rgba(shade(look.cliff[0], -0.25), 0.35);
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(x, yC + 6);
      g.lineTo(x + (r() - 0.5) * 4, yC + 28);
      g.stroke();
    }
    for (let x = xa + r() * 20; x < xb - 18; x += 26 + r() * 28) {
      fillRoundRect(g, x, yC + 12 + r() * 10, 8 + r() * 8, 4, 2, rgba(shade(look.cliff[2], 0.35), 0.5));
    }
    g.restore();
    // the flat top
    top(0);
    g.fillStyle = linear(g, 0, yT, 0, yC, [[0, look.bankTop[1]], [1, look.bankTop[0]]]);
    g.fill();
    // soft light on the top, clear of the fence row
    const n = Math.round((xb - xa) / 46);
    const y0 = Math.max(yT + 12, topRow * TILE + 4);
    for (let i = 0; i < n && yC - 10 > y0; i++) {
      const rx = 14 + r() * 26, ry = 4 + r() * 6;
      const x = xa + R + rx + r() * Math.max(0, xb - xa - 2 * R - 2 * rx);
      const y = y0 + ry + r() * Math.max(0, yC - 8 - y0 - 2 * ry);
      fillEllipse(g, x, y, rx, ry, snow ? 'rgba(255,255,255,0.55)' : look.glow);
    }
    // the lip along the front edge, round the corners too
    const lip: Pt[] = [];
    const arc = (cx: number, cy: number, from: number, to: number): void => {
      const steps = Math.max(2, Math.round((Math.abs(to - from) * R) / 11));
      for (let k = 0; k <= steps; k++) {
        const a = from + ((to - from) * k) / steps;
        lip.push({ x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R });
      }
    };
    arc(xa + R, yC - R, Math.PI, Math.PI / 2);
    for (let x = xa + R + 11; x < xb - R - 5; x += 11) lip.push({ x, y: yC });
    arc(xb - R, yC - R, Math.PI / 2, 0);
    // round the corners the lip tucks in behind the side fence, never bulging out past it
    const inside = (p: Pt): boolean => p.x - LIP_REACH >= fenceL && p.x + LIP_REACH <= fenceR;
    lip.splice(0, lip.length, ...lip.filter(inside));
    const lipFill = snow ? '#f4f8fb' : look.bankTop[0];
    const lipHi = snow ? 'rgba(255,255,255,0.9)' : rgba(shade(look.bankTop[1], 0.3), 0.7);
    for (const p of lip) fillCircle(g, p.x + (r() - 0.5) * 2, p.y + 1, 6.5 + r() * 2, lipFill);
    for (const p of lip) fillCircle(g, p.x + 2, p.y - 2, 4, lipHi);
    if (snow) for (const p of lip) if (r() < 0.3) fillEllipse(g, p.x + 3, p.y + 7 + r() * 2, 1.6 + r() * 1.6, 2.6 + r() * 3, '#f4f8fb');
  }
}

// ---------- the path ----------

/**
 * A level of a drawn path, cut at the side fences' outer faces: a path through a gate reaches the gate's line and stops
 * there in a clean square end between the posts, and nothing of it lies past the fence.
 */
function pathLevel(area: Area, pf: PathField, t: number): Poly | undefined {
  let kept = levels.get(pf);
  if (!kept) levels.set(pf, (kept = new Map()));
  if (kept.has(t)) return kept.get(t);
  const p = blobAt(pf.field, t);
  const out = p && clipToBox(p, { x0: fenceX(area, 0), y0: 0, x1: fenceX(area, colsOf(area) - 1) + PICKET_W, y1: area.px.h });
  kept.set(t, out);
  return out;
}

/** Each drawn path's levels, kept (the maps never change). */
const levels = new WeakMap<PathField, Map<number, Poly | undefined>>();

/**
 * The next piece of the area's geometry (its fields, path levels, pond rings and tuft spots) not worked out yet, as
 * a step of its own, or none: working it all out at once is far longer than a slice of paint.
 */
function nextGeometry(area: Area): (() => void) | undefined {
  if (!pathFields.has(area)) return () => void pathFields(area);
  if (!drawnFields.has(area)) return () => void drawnFields(area);
  if (!waterFields.has(area)) return () => void waterFields(area);
  for (const pf of drawnFields(area)) {
    for (const t of Object.values(PATH_LEVELS)) if (!levels.get(pf)?.has(t)) return () => void pathLevel(area, pf, t);
  }
  if (!rings.has(area)) return () => void pondRings(area);
  if (!tufts.has(area)) return () => void tuftSpots(area);
  return undefined;
}

const pathFill = (colour: string, alpha = 1): string => rgba(colour, alpha);

function paintPaths(g: CanvasRenderingContext2D, area: Area, look: SoftLook, seed: number): void {
  const r = rng(seed ^ 0x9a7);
  const snow = look.touch === 'snow';
  const W = area.px.w;
  for (const pf of drawnFields(area)) {
    const shadow = pathLevel(area, pf, PATH_LEVELS.shadow), edge = pathLevel(area, pf, PATH_LEVELS.edge);
    const body = pathLevel(area, pf, PATH_LEVELS.body), middle = pathLevel(area, pf, PATH_LEVELS.middle);
    if (!shadow || !edge || !body) continue;
    fillPoly(g, shadow, pathFill(look.blade[0], snow ? 0.28 : 0.3));
    // in winter the snow banks up along the edges and the middle is trodden down to the path
    fillPoly(g, edge, pathFill(snow ? '#eef4f8' : mix(look.path[0], look.path[1], 0.3)));
    if (snow) fillPoly(g, body, pathFill(look.path[0], 0.55));
    fillPoly(g, snow && middle ? middle : body, pathFill(look.path[1]));
    if (middle && !snow) fillPoly(g, middle, pathFill(look.path[2]));
    // pebbles and grit, well inside the edge and clear of the fading ends
    const b = boxOf(body);
    const n = Math.round(Math.abs(polyArea(body)) / 450);
    const dark = rgba(shade(look.path[0], -0.06), 0.7), light = rgba(shade(look.path[2], 0.5), 0.8);
    for (let i = 0, tries = 0; i < n && tries < n * 20; tries++) {
      const x = b.x0 + r() * (b.x1 - b.x0), y = b.y0 + r() * (b.y1 - b.y0);
      if (x < 36 || x > W - 36) continue;
      if (![[0, 0], [5, 0], [-5, 0], [0, 4], [0, -4]].every(([dx, dy]) => inPolygon({ x: x + dx!, y: y + dy! }, snow && middle ? middle : body))) continue;
      i++;
      fillEllipse(g, x, y, 1.5 + r() * 2, 1 + r() * 1.2, r() < 0.5 ? dark : light);
    }
  }
}

/** Three flat stepping stones leading in through each gate that no path reaches, on a little worn grass. */
function paintSteps(g: CanvasRenderingContext2D, area: Area, look: SoftLook, seed: number): void {
  const r = rng(seed ^ 0x57e9);
  const snow = look.touch === 'snow';
  const stone = snow ? '#c3ccd4' : mix('#c4c0b4', look.path[1], 0.25), top = shade(stone, 0.3);
  for (const run of gateRuns(area)) {
    if (drawnFields(area).some((pf) => (run.right ? pf.outRight : pf.outLeft))) continue;
    const cy = (run.yA + run.yB) / 2;
    const inward = run.right ? -1 : 1;
    const edge = run.right ? area.px.w : 0;
    fillEllipse(g, edge + inward * 34, cy + 1, 30, 15, rgba(look.path[1], snow ? 0.18 : 0.28));
    [[14, -6], [33, 6], [53, -3]].forEach(([d, dy], i) => {
      const x = edge + inward * d!, y = cy + dy! + (r() - 0.5) * 3, rx = 7.5 - i * 0.5 + r(), ry = rx * 0.62;
      fillEllipse(g, x + 1.2, y + 1.8, rx, ry, rgba(look.shadow, 0.3));
      fillEllipse(g, x, y, rx, ry, stone);
      fillEllipse(g, x - rx * 0.2, y - ry * 0.25, rx * 0.6, ry * 0.45, top);
      if (snow) fillEllipse(g, x - rx * 0.1, y - ry * 0.35, rx * 0.7, ry * 0.4, '#f4f8fb');
    });
  }
}

// ---------- ponds ----------

function paintPonds(g: CanvasRenderingContext2D, area: Area, look: SoftLook, seed: number): void {
  const frozen = look.touch === 'snow';
  pondRings(area).forEach(({ rim, shore, bank, water, pads, stones }, idx) => {
    const r = rng(seed ^ (0x70d + idx * 977));
    fillPoly(g, rim, frozen ? rgba(look.blade[0], 0.35) : shade(look.grass[2], -0.12));
    fillPoly(g, shore, look.shore);
    fillPoly(g, bank, shade(look.path[0], -0.1));
    const b = boxOf(water);
    const w = b.x1 - b.x0, h = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    fillPoly(g, water, linear(g, b.x0, b.y0, b.x1, b.y1, [[0, look.water[2]], [0.5, look.water[1]], [1, look.water[0]]]));
    g.save();
    tracePoly(g, water);
    g.clip();
    fillEllipse(g, cx - w * 0.06, cy + h * 0.2, w * 0.55, h * 0.4, rgba(shade(look.water[0], -0.35), frozen ? 0.15 : 0.25));
    fillEllipse(g, b.x0 + w * 0.34, b.y0 + h * 0.26, w * 0.3, h * 0.13, `rgba(255,255,255,${frozen ? 0.5 : 0.35})`);
    fillEllipse(g, b.x0 + w * 0.66, b.y0 + h * 0.34, w * 0.11, h * 0.05, 'rgba(255,255,255,0.5)');
    if (frozen) {
      // a frozen sheen: broad pale streaks, a few fine cracks, snow blown up against the shore
      for (let i = 0; i < 3; i++) {
        const x = b.x0 + w * (0.2 + i * 0.28);
        g.beginPath();
        g.moveTo(x, b.y0 - 2);
        g.lineTo(x + 14, b.y0 - 2);
        g.lineTo(x - 10, b.y1 + 2);
        g.lineTo(x - 24, b.y1 + 2);
        g.closePath();
        g.fillStyle = 'rgba(255,255,255,0.22)';
        g.fill();
      }
      g.strokeStyle = 'rgba(255,255,255,0.7)';
      g.lineWidth = 1;
      g.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        let x = b.x0 + w * (0.15 + r() * 0.7), y = b.y0 + h * (0.25 + r() * 0.5);
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 3; k++) {
          x += (r() - 0.3) * 14;
          y += (r() - 0.5) * 9;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + r() * 0.6;
        const x = cx + Math.cos(a) * w * 0.46, y = cy + Math.sin(a) * h * 0.44;
        for (let k = 0; k < 3; k++) fillEllipse(g, x + (k - 1) * 6, y + (r() - 0.5) * 3, 6 + r() * 5, 3 + r() * 2, 'rgba(244,249,252,0.75)');
      }
    } else {
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.lineWidth = 1.4;
      for (const [x, y, rr] of [[b.x0 + w * 0.3, cy + h * 0.1, 9], [b.x0 + w * 0.3, cy + h * 0.1, 15], [b.x0 + w * 0.76, cy + h * 0.2, 7]] as const) {
        g.beginPath();
        g.ellipse(x, y, rr, rr * 0.42, 0, 0, TAU);
        g.stroke();
      }
    }
    g.restore();
    if (!frozen) {
      // lily pads, one in flower
      for (const [x, y, pr] of pads) {
        fillEllipse(g, x + 1, y + 2, pr, pr * 0.55, rgba(shade(look.water[0], -0.5), 0.3));
        g.beginPath();
        g.moveTo(x, y);
        g.ellipse(x, y, pr, pr * 0.55, 0, 0.5, 6.0);
        g.closePath();
        g.fillStyle = mix(look.leaf[1], look.leaf[2], 0.3);
        g.fill();
        fillEllipse(g, x - pr * 0.25, y - pr * 0.15, pr * 0.4, pr * 0.18, rgba(shade(look.leaf[3], 0.3), 0.6));
      }
      if (pads[0]) {
        const [x, y] = pads[0];
        for (let i = 0; i < 5; i++) {
          const a = i * (TAU / 5);
          fillEllipse(g, x + Math.cos(a) * 3, y - 3 + Math.sin(a) * 1.8, 2.6, 1.8, '#ffb3cf', a);
        }
        fillCircle(g, x, y - 3, 1.5, '#ffd36a');
      }
    }
    // reeds at either end, standing on the bank
    const ends = [...bank].sort((p, q) => p.x - q.x);
    const left = ends[Math.floor(ends.length * 0.02)]!, right = ends[Math.floor(ends.length * 0.98)]!;
    const stem = frozen ? shade(look.wood[1], 0.15) : shade(look.leaf[0], 0.08);
    for (const [x, y] of [[left.x + 6, left.y - 4], [left.x + 12, left.y + 3], [right.x - 6, right.y - 6]] as const) {
      g.strokeStyle = stem;
      g.lineWidth = 2;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x - 2, y - 14, x + 1, y - 24);
      g.stroke();
      fillRoundRect(g, x - 1.5, y - 31, 5, 10, 2.5, frozen ? shade(look.wood[0], 0.2) : '#8a5a3a');
      if (frozen) fillEllipse(g, x + 1, y - 31, 3, 1.8, '#f4f8fb');
    }
    // stones round the shore
    for (const [x, y, sr] of stones) {
      fillEllipse(g, x + 1, y + 2, sr, sr * 0.6, rgba(look.shadow, 0.3));
      fillEllipse(g, x, y, sr, sr * 0.7, frozen ? '#aebbc6' : '#b9c2c9');
      fillEllipse(g, x - 1.5, y - 1.5, sr * 0.5, sr * 0.3, frozen ? '#f4f8fb' : '#e6edf0');
    }
  });
}

// ---------- tufts, flowers, and the season's touch ----------

const GRASSY: readonly Art[] = ['grass', 'tuft', 'flowers'];

/** Whether a spot is open grass, clear of paths, water, the hill and fences by `pad` px. */
function onGrass(area: Area, x: number, y: number, pad: number): boolean {
  for (const [dx, dy] of [[-pad, -pad], [pad, -pad], [-pad, pad], [pad, pad], [0, 0]] as const) {
    const a = artAt(area, Math.floor((x + dx) / TILE), Math.floor((y + dy) / TILE));
    if (!a || !GRASSY.includes(a)) return false;
  }
  return true;
}

function tuft(g: CanvasRenderingContext2D, x: number, y: number, s: number, look: SoftLook): void {
  g.lineCap = 'round';
  g.lineWidth = 1.8 * s;
  for (let i = -3; i <= 3; i++) {
    g.strokeStyle = i % 2 ? shade(look.blade[0], 0.12) : shade(look.blade[1], -0.08);
    g.beginPath();
    g.moveTo(x + i * 1.6 * s, y);
    g.quadraticCurveTo(x + i * 2.4 * s, y - 6 * s, x + i * 3.4 * s, y - (9 + (3 - Math.abs(i))) * s);
    g.stroke();
  }
}

function flower(g: CanvasRenderingContext2D, x: number, y: number, col: string, s: number, look: SoftLook): void {
  g.strokeStyle = shade(look.blade[0], 0.08);
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(x, y + 5 * s);
  g.lineTo(x, y);
  g.stroke();
  for (let i = 0; i < 5; i++) {
    const a = i * (TAU / 5) - Math.PI / 2;
    fillCircle(g, x + Math.cos(a) * 2.6 * s, y + Math.sin(a) * 2.6 * s, 2.1 * s, col);
  }
  fillCircle(g, x, y, 1.6 * s, '#ffd95a');
}

/** A tuft of grass: its base, its size, and whether it stands on a flower tile (where it grows only in winter). */
export interface TuftSpot { tx: number; ty: number; x: number; y: number; s: number; flowers: boolean }

const tufts = new WeakMap<Area, TuftSpot[]>();

/**
 * Where the area's tufts stand, in tile order, kept: one on each tuft tile off the path, and one on each flower tile
 * (drawn there only when the season has no flowers). The same in every season, so a spot keeps its place when the
 * season turns.
 */
export function tuftSpots(area: Area): readonly TuftSpot[] {
  let out = tufts.get(area);
  if (out) return out;
  const r = rng(seedOf(area.key) ^ 0x7f1);
  const paths = drawnFields(area).flatMap((pf) => { const p = pathLevel(area, pf, PATH_LEVELS.edge); return p ? [p] : []; });
  const onPath = (x: number, y: number): boolean => paths.some((p) => inPolygon({ x, y }, p));
  out = [];
  for (let ty = 0; ty < area.rows.length; ty++) for (let tx = 0; tx < colsOf(area); tx++) {
    const art = artAt(area, tx, ty);
    const jx = (r() - 0.5) * 14, jy = (r() - 0.5) * 10, s = 0.85 + r() * 0.3;
    const x = tx * TILE + 16 + jx, y = ty * TILE + 22 + jy;
    if (art === 'tuft' && !onPath(x, y)) out.push({ tx, ty, x, y, s, flowers: false });
    if (art === 'flowers') out.push({ tx, ty, x, y, s: s * 0.8, flowers: true });
  }
  tufts.set(area, out);
  return out;
}

/** The tufts and flower clumps on the map's tuft and flower tiles, in rows `y0` up to `y1` (each tile has its own seed). */
function paintTilePlants(g: CanvasRenderingContext2D, area: Area, look: SoftLook, seed: number, y0: number, y1: number): void {
  const flowers = look.flowers;
  const cols = colsOf(area);
  const at = new Map(tuftSpots(area).map((t) => [t.ty * cols + t.tx, t]));
  area.rows.forEach((row, ty) => ty >= y0 && ty < y1 && [...row].forEach((ch, tx) => {
    const art = area.legend[ch]!.art;
    const pr = rng(seed + ty * 97 + tx * 13);
    const t = at.get(ty * cols + tx);
    if (art === 'tuft' && t) tuft(g, t.x, t.y, t.s, look);
    if (art === 'flowers' && flowers.length) {
      for (let i = 0; i < 7; i++) {
        flower(g, tx * TILE + 16 + (pr() - 0.5) * 30, ty * TILE + 15 + (pr() - 0.5) * 24, flowers[i % flowers.length]!, 0.8 + pr() * 0.3, look);
      }
    }
    if (art === 'flowers' && !flowers.length && t) tuft(g, t.x, t.y, t.s, look);
  }));
}

/** Little flowers scattered over the open grass (none in winter). */
function paintScatter(g: CanvasRenderingContext2D, area: Area, look: SoftLook, seed: number): void {
  const flowers = look.flowers;
  if (!flowers.length) return;
  // little flowers scattered over the open grass; spring has the most
  const W = area.px.w, H = area.px.h;
  const per = look.touch === 'blossom' ? 1 / 3200 : look.touch === 'leaves' ? 1 / 9000 : 1 / 5600;
  const n = Math.round(W * H * per);
  const fr = rng(seed ^ 0x5c1);
  for (let i = 0, tries = 0; i < n && tries < n * 20; tries++) {
    const x = 12 + fr() * (W - 24), y = 12 + fr() * (H - 24);
    const col = flowers[i % flowers.length]!, s = 0.6 + fr() * 0.2;
    if (!onGrass(area, x, y, 10)) continue;
    i++;
    flower(g, x, y, col, s, look);
  }
}

/** Where the trees stand: the middle of each tree's footprint's bottom edge. */
const treeFeet = (area: Area): Pt[] =>
  area.things.filter((t) => t.kind === 'tree' || t.kind === 'fruit-tree').map((t) => ({ x: (t.tx + t.w / 2) * TILE, y: (t.ty + t.h) * TILE }));

/** Spring's fallen petals and autumn's leaves: on the grass and the path, thickest under the trees. */
function paintFallen(g: CanvasRenderingContext2D, area: Area, look: SoftLook, seed: number): void {
  if (look.touch !== 'blossom' && look.touch !== 'leaves') return;
  const r = rng(seed ^ 0xfa11);
  const W = area.px.w, H = area.px.h;
  const water = waterBlobs(area);
  const spots: Pt[] = [];
  const free = (x: number, y: number): boolean => {
    const a = artAt(area, Math.floor(x / TILE), Math.floor(y / TILE));
    return !!a && (GRASSY.includes(a) || a === 'path' || a === 'gate') && !water.some((w) => inPolygon({ x, y }, w));
  };
  const scattered = Math.round((W * H) / (look.touch === 'leaves' ? 4200 : 5200));
  for (let i = 0, tries = 0; i < scattered && tries < scattered * 10; tries++) {
    const x = 10 + r() * (W - 20), y = 10 + r() * (H - 20);
    if (free(x, y)) { spots.push({ x, y }); i++; }
  }
  for (const t of treeFeet(area)) {
    for (let i = 0; i < 14; i++) {
      const a = r() * TAU, d = 6 + r() * 34;
      const x = t.x + Math.cos(a) * d, y = t.y + 6 + Math.sin(a) * d * 0.55;
      if (x > 10 && x < W - 10 && y > 10 && y < H - 10 && free(x, y)) spots.push({ x, y });
    }
  }
  if (look.touch === 'blossom') {
    const cols = [rgba(look.flowers[1] ?? '#ffc2d8', 0.92), 'rgba(255,238,246,0.92)', rgba(shade(look.flowers[1] ?? '#ffc2d8', -0.12), 0.85)];
    for (const p of spots) {
      const a = r() * Math.PI, col = cols[Math.floor(r() * 3)]!;
      fillEllipse(g, p.x + 0.5, p.y + 0.8, 2.5, 1.5, rgba(look.shadow, 0.12), a);
      fillEllipse(g, p.x, p.y, 2.5, 1.5, col, a);
    }
    return;
  }
  const cols = [look.leaf[1], look.leaf[2], look.leaf[3], look.leaf[0]];
  g.lineCap = 'round';
  for (const p of spots) {
    const a = r() * TAU, col = cols[Math.floor(r() * 3.3)]!, len = 4.2 + r() * 1.6, wid = len * 0.48;
    const leaf = (x: number, y: number): void => {
      const ux = Math.cos(a), uy = Math.sin(a);
      g.beginPath();
      g.moveTo(x - ux * len, y - uy * len);
      g.quadraticCurveTo(x - uy * wid * 1.4, y + ux * wid * 1.4, x + ux * len, y + uy * len);
      g.quadraticCurveTo(x + uy * wid * 1.4, y - ux * wid * 1.4, x - ux * len, y - uy * len);
      g.closePath();
    };
    leaf(p.x + 0.8, p.y + 1.2);
    g.fillStyle = rgba(look.shadow, 0.2);
    g.fill();
    leaf(p.x, p.y);
    g.fillStyle = col;
    g.fill();
    g.strokeStyle = rgba(shade(col, -0.32), 0.7);
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(p.x - Math.cos(a) * len * 0.8, p.y - Math.sin(a) * len * 0.8);
    g.lineTo(p.x + Math.cos(a) * len * 0.8, p.y + Math.sin(a) * len * 0.8);
    g.stroke();
  }
}

/** Winter's soft drifts: banked along the front fence, round the trees' feet, and here and there; then a little sparkle. */
function paintDrifts(g: CanvasRenderingContext2D, area: Area, look: SoftLook, seed: number): void {
  if (look.touch !== 'snow') return;
  const r = rng(seed ^ 0xd21f7);
  const W = area.px.w;
  const H = area.px.h;
  const shadow = rgba(look.blade[0], 0.2), body = '#eef4f8', lit = 'rgba(255,255,255,0.85)';
  /** A low lumpy mound of snow: a few humps, shaded on the lower right and lit on the upper left. */
  const mound = (x: number, y: number, w: number, hgt: number): void => {
    const humps = Math.max(2, Math.round(w / 9));
    const parts: [number, number, number][] = [];
    for (let i = 0; i < humps; i++) {
      const t = humps === 1 ? 0.5 : i / (humps - 1);
      const rx = w * (0.28 + r() * 0.12), ry = hgt * (0.7 + r() * 0.3) * (1 - Math.abs(t - 0.5) * 0.7);
      parts.push([x + (t - 0.5) * w * 0.9, y - ry * 0.3, Math.max(rx, ry)]);
    }
    for (const [px, py, rx] of parts) fillEllipse(g, px + 1.5, py + 2, rx, rx * 0.42, shadow);
    for (const [px, py, rx] of parts) fillEllipse(g, px, py, rx, rx * 0.42, body);
    for (const [px, py, rx] of parts) fillEllipse(g, px - rx * 0.25, py - rx * 0.14, rx * 0.5, rx * 0.18, lit);
  };
  const bottom = area.rows.length - 1;
  // banked along the front fence, each mound clear of the side fences (a mound reaches 0.85 of its width either side)
  const side0 = fenceX(area, 0) + PICKET_W + 2, side1 = fenceX(area, colsOf(area) - 1) - 2;
  for (let x = 44 + r() * 16; x < W - 44; x += 52 + r() * 40) {
    const w = 36 + r() * 24, h = 7 + r() * 3;
    if (artAt(area, Math.floor(x / TILE), bottom) === 'fence-h' && x - 0.85 * w >= side0 && x + 0.85 * w <= side1) mound(x, bottom * TILE + 4, w, h);
  }
  for (const t of treeFeet(area)) mound(t.x + 8, t.y + 4, 30 + r() * 10, 7);
  for (let i = 0, tries = 0; i < 5 && tries < 200; tries++) {
    const x = 40 + r() * (W - 80), y = 40 + r() * (H - 80);
    if (!onGrass(area, x, y, 18)) continue;
    i++;
    mound(x, y, 22 + r() * 18, 6 + r() * 3);
  }
  for (let i = 0; i < Math.round((W * H) / 3200); i++) {
    const x = 8 + r() * (W - 16), y = 8 + r() * (H - 16);
    fillCircle(g, x, y, 0.7 + r() * 0.5, 'rgba(255,255,255,0.95)');
  }
}

// ---------- fences and gates ----------

/** A picket's width; a side fence's rail runs down its middle. */
const PICKET_W = 7;
const RAIL_MID = 4.25;
/** The lower rail of a fence row, below the row's picket tops. */
const RAIL_LOW = 17;
/** Where a fence row's picket tops are. */
const fenceRowY = (ty: number): number => ty * TILE + (ty === 0 ? 4 : 6);

function picket(g: CanvasRenderingContext2D, x: number, y: number, h: number, look: SoftLook, snow: boolean): void {
  fillRoundRect(g, x + 1.5, y + 1.5, PICKET_W, h, [3.5, 3.5, 1, 1], rgba(look.shadow, 0.25));
  fillRoundRect(g, x, y, PICKET_W, h, [3.5, 3.5, 1, 1], look.fence[1]);
  fillRoundRect(g, x + 4.5, y + 2, 2.5, h - 2, [1, 2.5, 1, 0], look.fence[0]);
  if (snow) fillEllipse(g, x + 3.3, y + 0.6, 4.4, 2.4, '#fbfdff');
}

/** A run of gate tiles down one column: the gap runs from yA to yB. */
interface GateRun { tx: number; yA: number; yB: number; right: boolean }

function gateRuns(area: Area): GateRun[] {
  return runsOf(area, ['gate']).map((run) => {
    const ys = run.map((t) => t.ty);
    const tx = run[0]!.tx;
    return { tx, yA: Math.min(...ys) * TILE, yB: (Math.max(...ys) + 1) * TILE, right: tx >= colsOf(area) / 2 };
  });
}

/** The left x of a side fence's pickets in column tx: hugging the area's edge on the outer columns. */
function fenceX(area: Area, tx: number): number {
  const w = colsOf(area);
  return tx === 0 ? 4 : tx === w - 1 ? tx * TILE + 21 : tx * TILE + 12;
}

/** A gate run's two posts, as the y spans of their bodies: one at each end of the gap, on the fence's line. */
const postSpans = (run: GateRun): [number, number][] => [[run.yA - 20, run.yA + 14], [run.yB, run.yB + 34]];

function paintFences(g: CanvasRenderingContext2D, area: Area, look: SoftLook): void {
  const snow = look.touch === 'snow';
  const w = colsOf(area), h = area.rows.length;
  const rail = mix(look.fence[0], look.fence[1], 0.5);
  const railV = mix(look.fence[0], look.fence[1], 0.35);
  const runs = gateRuns(area);
  const rows = (pick: (ty: number) => boolean): void => {
    for (let ty = 0; ty < h; ty++) {
      if (!pick(ty)) continue;
      let tx = 0;
      while (tx < w) {
        if (artAt(area, tx, ty) !== 'fence-h') { tx++; continue; }
        let end = tx;
        while (artAt(area, end + 1, ty) === 'fence-h') end++;
        const x0 = tx * TILE, x1 = (end + 1) * TILE, y = fenceRowY(ty);
        fillRoundRect(g, x0, y + 8, x1 - x0, 3.5, 1, rail);
        fillRoundRect(g, x0, y + RAIL_LOW, x1 - x0, 3.5, 1, rail);
        if (snow) {
          fillRoundRect(g, x0, y + 6.8, x1 - x0, 2, 1, '#fbfdff');
          fillRoundRect(g, x0, y + 15.8, x1 - x0, 2, 1, '#fbfdff');
        }
        for (let x = x0 + 3; x + 7 <= x1; x += 11) picket(g, x, y, 24, look, snow);
        tx = end + 1;
      }
    }
  };
  // the back fence, then the side fences over it, then the front fence over them
  rows((ty) => ty < h / 2);
  for (let tx = 0; tx < w; tx++) {
    const posts = runs.filter((run) => run.tx === tx).flatMap(postSpans);
    let ty = 0;
    while (ty < h) {
      if (artAt(area, tx, ty) !== 'fence-v') { ty++; continue; }
      let end = ty;
      while (artAt(area, tx, end + 1) === 'fence-v') end++;
      let y0 = artAt(area, tx, ty - 1) === 'fence-h' ? ty * TILE - 6 : ty * TILE;
      let y1 = artAt(area, tx, end + 1) === 'fence-h' ? (end + 1) * TILE + 4 : (end + 1) * TILE;
      // the rail runs into a gate post, not past it
      for (const [a, b] of posts) {
        if (a < y1 && a + 6 > y0 && b > y1) y1 = a + 6;
        if (b > y0 && b - 6 < y1 && a < y0) y0 = b - 6;
      }
      const x = fenceX(area, tx);
      fillRoundRect(g, x + 2.5, y0, 3.5, y1 - y0, 1, railV);
      for (let y = y0; y < y1; y += 15) {
        if (posts.some(([a, b]) => y + 20 > a - 8 && y < b + 8)) continue;
        picket(g, x, y, 20, look, snow);
      }
      ty = end + 1;
    }
  }
  rows((ty) => ty >= h / 2);
}

/** At each gate: a post at each end of the gap, on the fence's line, and the open leaves swung inward against the fence. */
function paintGates(g: CanvasRenderingContext2D, area: Area, look: SoftLook): void {
  const snow = look.touch === 'snow';
  const body = look.wood[2], side = mix(look.wood[1], look.wood[2], 0.4), cap = shade(look.wood[2], 0.15), hi = shade(look.wood[2], 0.5);
  const leafA = body, leafB = shade(look.wood[2], 0.08);
  for (const run of gateRuns(area)) {
    const px = fenceX(area, run.tx);
    // the leaves lie face-on, from the post inward: leftward on the right edge, rightward on the left
    for (const [y, up] of [[run.yA - 8, true], [run.yB + 10, false]] as const) {
      const span = (a: number, wd: number): number => (run.right ? px + 3 + a : px + 3 - a - wd);
      fillEllipse(g, span(-36, 34) + 17, up ? y + 12 : y - 2, 19, 3.2, rgba(look.shadow, 0.16));
      for (let i = 0; i < 4; i++) fillRoundRect(g, span(-10 - i * 8, 6.5), up ? y - 12 : y - 22, 6.5, 22, [3, 3, 1, 1], i % 2 ? leafB : leafA);
      fillRoundRect(g, span(-36, 34), up ? y - 6 : y - 16, 34, 3, 1, side);
      fillRoundRect(g, span(-36, 34), up ? y + 2 : y - 8, 34, 3, 1, side);
      if (snow) for (let i = 0; i < 4; i++) fillEllipse(g, span(-10 - i * 8, 6.5) + 3.2, up ? y - 11.5 : y - 21.5, 3.9, 2, '#fbfdff');
    }
    for (const [y] of postSpans(run)) {
      fillRoundRect(g, px - 1, y + 2, 12, 34, 3, rgba(look.shadow, 0.25));
      fillRoundRect(g, px - 2, y, 11, 34, 3, body);
      fillRoundRect(g, px + 4, y + 2, 4, 30, 2, side);
      fillCircle(g, px + 3.5, y - 1, 6.5, cap);
      fillCircle(g, px + 2, y - 3, 2.4, hi);
      if (snow) fillEllipse(g, px + 3.5, y - 5, 6, 3, '#fbfdff');
    }
  }
}

// ---------- the whole ground ----------

/**
 * The whole area's ground at world scale, its top-left at the origin: grass with mottling and blades, the hill, the
 * path, ponds, tufts and flowers, the season's touch, fences and gates. The grass, out to GROUND_MARGIN past the area,
 * is the patch's own pixels, the same field as the grass beyond; everything else stays inside the area's box (the
 * fence and all within it), so nothing marks where the area's picture ends.
 */
export function paintGround(g: CanvasRenderingContext2D, area: Area, look: SoftLook, density: number = softDensity()): void {
  for (const layer of groundLayers(area, look, density)) layer(g);
}

/**
 * paintGround's layers, bottom first: each paints from its own seeds and leaves the context as it found it, so painting
 * them one after another on one context, at once or a few at a time, is paintGround. The plants come in three (the top
 * rows, the bottom rows, the scattered flowers) so that no layer is long: each is at most about 10 ms at density 2 on
 * a phone-like CPU (4x throttle), the grass patch included.
 */
export function groundLayers(area: Area, look: SoftLook, density: number = softDensity()): readonly ((g: CanvasRenderingContext2D) => void)[] {
  const seed = seedOf(area.key);
  const mid = area.rows.length >> 1;
  return [
    (g) => paintBase(g, area, look, density),
    (g) => paintHill(g, area, look, seed),
    (g) => paintPaths(g, area, look, seed),
    (g) => paintSteps(g, area, look, seed),
    (g) => paintPonds(g, area, look, seed),
    (g) => paintTilePlants(g, area, look, seed, 0, mid),
    (g) => paintTilePlants(g, area, look, seed, mid, area.rows.length),
    (g) => paintScatter(g, area, look, seed),
    (g) => paintFallen(g, area, look, seed),
    (g) => paintFences(g, area, look),
    (g) => paintGates(g, area, look),
    (g) => paintDrifts(g, area, look, seed),
  ];
}

/**
 * The ground under one frame, the camera's top-left at `cam`: the season's grass wherever the view reaches past the
 * area's picture (the patch repeated from the world's origin), then the area's cached ground picture over it.
 */
export function drawGround(ctx: CanvasRenderingContext2D, cam: Pt, view: View, season: SeasonKey | undefined, area: Area): void {
  const look = softLook(season);
  const S = GRASS_PATCH, M = GROUND_MARGIN;
  const W = area.px.w, H = area.px.h;
  const vx0 = cam.x, vy0 = cam.y, vx1 = cam.x + view.w, vy1 = cam.y + view.h;
  const covered = vx0 >= -M && vy0 >= -M && vx1 <= W + M && vy1 <= H + M;
  if (!covered) {
    for (let j = Math.floor(vy0 / S); j * S < vy1; j++) for (let i = Math.floor(vx0 / S); i * S < vx1; i++) {
      // a patch wholly under the area's picture is never seen
      if (i * S >= -M && j * S >= -M && (i + 1) * S <= W + M && (j + 1) * S <= H + M) continue;
      drawPicture(ctx, patchKey(look), S, S, i * S - cam.x, j * S - cam.y, (p) => paintPatch(p, look));
    }
  }
  const d = softDensity();
  drawPicture(ctx, groundKey(area, season), W + 2 * M, H + 2 * M, -M - cam.x, -M - cam.y, groundPaint(area, season, d), d);
}

const groundKey = (area: Area, season: SeasonKey | undefined): string => `ground:${area.key}:${season ?? 'summer'}`;
const groundPaint = (area: Area, season: SeasonKey | undefined, density: number) => (g: CanvasRenderingContext2D): void => {
  g.translate(GROUND_MARGIN, GROUND_MARGIN);
  paintGround(g, area, softLook(season), density);
};
/** groundPaint cut into slices: the first moves to the margin; the context keeps it for the rest. */
const groundSlices = (area: Area, season: SeasonKey | undefined, density: number): readonly ((g: CanvasRenderingContext2D) => void)[] => {
  const [base, ...rest] = groundLayers(area, softLook(season), density);
  return [(g) => {
    g.translate(GROUND_MARGIN, GROUND_MARGIN);
    base!(g);
  }, ...rest];
};

/** The bytes the area's ground picture holds at a density (its backing width × height × 4). */
export function groundBytes(area: Area, density: number = softDensity()): number {
  return Math.ceil((area.px.w + 2 * GROUND_MARGIN) * density) * Math.ceil((area.px.h + 2 * GROUND_MARGIN) * density) * 4;
}

/**
 * Whether the area's ground picture for the season, and the season's grass patch drawn round it, are ready: each kept,
 * or unable to be made just now (so there is nothing to wait for).
 */
export function groundReady(area: Area, season: SeasonKey | undefined, density: number = softDensity()): boolean {
  const ready = (key: string): boolean => hasPicture(key, density) || pictureFailed(key, density);
  return ready(groundKey(area, season)) && ready(patchKey(softLook(season)));
}

/**
 * One short step toward the area's ground picture for the season (as drawGround blits it): the next piece of the
 * area's geometry while any is left, then the season's grass patch when it is not made yet, then the ground's next
 * slice. True when the ground picture is ready (or cannot be made, so there is nothing to wait for).
 */
export function groundStep(area: Area, season: SeasonKey | undefined, density: number = softDensity()): boolean {
  if (hasPicture(groundKey(area, season), density)) return true;
  const geometry = nextGeometry(area);
  if (geometry) {
    geometry();
    return false;
  }
  const look = softLook(season);
  const patch = patchKey(look);
  if (!hasPicture(patch, density) && !pictureFailed(patch, density) && picture(patch, GRASS_PATCH, GRASS_PATCH, (p) => paintPatch(p, look), density)) {
    return hasPicture(groundKey(area, season), density);
  }
  const M = GROUND_MARGIN;
  return pictureInSlices(groundKey(area, season), area.px.w + 2 * M, area.px.h + 2 * M, groundSlices(area, season, density), density);
}

/**
 * The area's cached ground picture for the season, as drawGround blits it (painted on first use), at the screen's soft
 * density: its top-left is GROUND_MARGIN up and left of the area's. Undefined with no 2D context.
 */
export function groundPicture(area: Area, season: SeasonKey | undefined): HTMLCanvasElement | undefined {
  const d = softDensity();
  return picture(groundKey(area, season), area.px.w + 2 * GROUND_MARGIN, area.px.h + 2 * GROUND_MARGIN, groundPaint(area, season, d), d);
}
