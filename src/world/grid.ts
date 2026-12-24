/** Canvas px per art block (ART_SCALE). */
export const WORLD_P = 2;
/** Canvas px per tile. */
export const TILE = 32;

export interface Tile { tx: number; ty: number }
export interface Pt { x: number; y: number }
export interface View { w: number; h: number }
export interface Box { x: number; y: number; w: number; h: number }
export type Facing = 'down' | 'up' | 'left' | 'right';

/** Row-major walkability map; 1 = walkable. */
export interface WalkGrid { w: number; h: number; open: Uint8Array }

export function makeGrid(w: number, h: number, isOpenAt: (tx: number, ty: number) => boolean): WalkGrid {
  const open = new Uint8Array(w * h);
  for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) open[ty * w + tx] = isOpenAt(tx, ty) ? 1 : 0;
  return { w, h, open };
}

export function isOpen(g: WalkGrid, t: Tile): boolean {
  if (!Number.isInteger(t.tx) || !Number.isInteger(t.ty)) return false;
  if (t.tx < 0 || t.ty < 0 || t.tx >= g.w || t.ty >= g.h) return false;
  return g.open[t.ty * g.w + t.tx] === 1;
}

export const tileAt = (p: Pt): Tile => ({ tx: Math.floor(p.x / TILE), ty: Math.floor(p.y / TILE) });

export const tileCentre = (t: Tile): Pt => ({ x: t.tx * TILE + TILE / 2, y: t.ty * TILE + TILE / 2 });

export const chebyshev = (a: Tile, b: Tile): number => Math.max(Math.abs(a.tx - b.tx), Math.abs(a.ty - b.ty));
