import type { TileArt } from '../render/worldArt';
import type { Area } from './area';
import { TILE, makeGrid, tileAt, type Tile, type View, type WalkGrid } from './grid';

// Art data, not frozen, never in a save: the walkable Yard's layout (v0.19.0).
//
// A fenced yard, 24 × 18 tiles. A grassy bank runs along the back; the house stands just in front of it at the top
// centre with the nest on its left and the noticeboard on its right. A two-tile path leads from the door down to a
// the middle of the yard, where it bends off toward the lower right. Trees and bushes frame the edges and leave the middle open for the pets.
// From v0.20.0 a pond sits in the lower left, three garden beds in the lower right, and the cooking pot and toy box
// stand either side of the house. From v0.21.0 the right fence opens at rows 9–10: a gate into the Meadow.

export const YARD_ROWS: readonly string[] = [
  '------------------------',
  '|^^^^^^^^^^^^^^^^^^^^^^|',
  '|^^^^^^^^^^^^^^^^^^^^^^|',
  '|vvvvvvvvvvvvvvvvvvvvvv|',
  '|..,..............,....|',
  '|.........*....*.......|',
  '|....,.....==......,...|',
  '|..........==..........|',
  '|..,.......==.......,..|',
  '|.....,....==..........>',
  '|..........===.....,...>',
  '|.*,........===........|',
  '|............===....,..|',
  '|....,........==.......|',
  '|.wwww..,.......,....*.|',
  '|.~~~~.............,...|',
  '|......................|',
  '------------------------',
];

export const YARD_LEGEND: Readonly<Record<string, { art: TileArt; open: boolean }>> = {
  '.': { art: 'grass', open: true },
  ',': { art: 'tuft', open: true },
  '*': { art: 'flowers', open: true },
  '=': { art: 'path', open: true },
  '^': { art: 'bank', open: false },
  'v': { art: 'bank-edge', open: false },
  '-': { art: 'fence-h', open: false },
  '|': { art: 'fence-v', open: false },
  '~': { art: 'water', open: false },
  'w': { art: 'water-edge', open: false },
  // v0.21.0: gate tiles in an area's left ('<') or right ('>') edge, open; the walk takes the keeper through.
  '<': { art: 'gate', open: true },
  '>': { art: 'gate', open: true },
};

/**
 * Something standing in the yard. Its footprint (tx, ty, w × h tiles) is closed; its art's bottom centre sits on the
 * footprint's bottom centre, so its feet y is `(ty + h) * TILE`. A thing with a `use` is a spot the keeper walks to;
 * beds (0 to 2), bushes (0 to 4 in the Yard, 5 to 7 in the Meadow) and fruit trees (0 to 4) carry their save slot, append-only. Which tile a slot sits on is art data.
 */
export interface WorldThing {
  id: string;
  kind: 'house' | 'tree' | 'bush' | 'nest' | 'board' | 'bed' | 'pond' | 'pot' | 'toybox' | 'stall' | 'fruit-tree';
  tx: number; ty: number; w: number; h: number;
  use?: 'nest' | 'board' | 'bed' | 'pond' | 'pot' | 'toybox' | 'forage' | 'stall' | 'tree';
  slot?: number;
}

/** The pond: its footprint covers the yard's water tiles, which draw it; it has no thing art. */
export const POND_THING: WorldThing = { id: 'pond', kind: 'pond', tx: 2, ty: 14, w: 4, h: 2, use: 'pond' };
/** The cooking pot, left of the house, and the toy box, right of it. */
export const POT_THING: WorldThing = { id: 'pot', kind: 'pot', tx: 9, ty: 4, w: 1, h: 1, use: 'pot' };
export const TOYBOX_THING: WorldThing = { id: 'toybox', kind: 'toybox', tx: 14, ty: 4, w: 1, h: 1, use: 'toybox' };
/** The three garden beds, side by side in the lower right, indexed by slot. */
export const BED_THINGS: readonly WorldThing[] = [17, 18, 19].map((tx, slot) => ({ id: `bed-${slot + 1}`, kind: 'bed', tx, ty: 15, w: 1, h: 1, use: 'bed', slot }));
/** The five forage bushes, indexed by slot: bush slot i is `bush-(i+1)`. */
export const BUSH_THINGS: readonly WorldThing[] = ([[4, 4], [18, 4], [7, 15], [21, 13], [1, 12]] as const).map(([tx, ty], slot) => ({
  id: `bush-${slot + 1}`, kind: 'bush', tx, ty, w: 2, h: 1, use: 'forage', slot,
}));

export const YARD_THINGS: readonly WorldThing[] = [
  { id: 'house', kind: 'house', tx: 10, ty: 4, w: 4, h: 2 },
  { id: 'nest', kind: 'nest', tx: 7, ty: 5, w: 2, h: 1, use: 'nest' },
  { id: 'board', kind: 'board', tx: 15, ty: 5, w: 2, h: 1, use: 'board' },
  { id: 'tree-1', kind: 'tree', tx: 3, ty: 2, w: 1, h: 1 },
  { id: 'tree-2', kind: 'tree', tx: 20, ty: 2, w: 1, h: 1 },
  { id: 'tree-3', kind: 'tree', tx: 1, ty: 9, w: 1, h: 1 },
  { id: 'tree-4', kind: 'tree', tx: 22, ty: 7, w: 1, h: 1 }, // v0.21.0: moved up from 22,10 to clear the gate
  { id: 'tree-5', kind: 'tree', tx: 1, ty: 16, w: 1, h: 1 },
  { id: 'tree-6', kind: 'tree', tx: 20, ty: 15, w: 1, h: 1 },
  ...BUSH_THINGS,
  POND_THING,
  ...BED_THINGS,
  POT_THING,
  TOYBOX_THING,
];

/** One tile per YARD_SLOTS index: 0-1 on the bank (hilltop pieces), 2-9 on open ground. */
export const YARD_DECOR_TILES: readonly Tile[] = [
  { tx: 6, ty: 2 }, { tx: 17, ty: 2 },
  { tx: 4, ty: 7 }, { tx: 19, ty: 7 }, { tx: 6, ty: 10 }, { tx: 17, ty: 10 },
  { tx: 4, ty: 13 }, { tx: 19, ty: 13 }, { tx: 9, ty: 14 }, { tx: 14, ty: 14 },
];

/** Where notes appear, by the house. */
export const NOTE_TILES: readonly Tile[] = [{ tx: 9, ty: 6 }, { tx: 14, ty: 6 }, { tx: 10, ty: 7 }, { tx: 13, ty: 7 }];

export const KEEPER_START: Tile = { tx: 12, ty: 9 };

export const YARD_PX: View = { w: 768, h: 576 };

const inFootprint = (tx: number, ty: number): boolean =>
  YARD_THINGS.some((f) => tx >= f.tx && tx < f.tx + f.w && ty >= f.ty && ty < f.ty + f.h);

export const YARD_GRID: WalkGrid = makeGrid(24, 18, (tx, ty) => YARD_LEGEND[YARD_ROWS[ty]![tx]!]!.open && !inFootprint(tx, ty));

/** The open tile below a thing's footprint's bottom centre, where the keeper stands to use it. */
export function useTileOf(thing: WorldThing): Tile {
  return tileAt({ x: (thing.tx + thing.w / 2) * TILE, y: (thing.ty + thing.h) * TILE });
}

const HOUSE = YARD_THINGS.find((t) => t.kind === 'house')!;
/** The two tiles in front of the house door (the door is at the house's centre). */
const DOOR_TILES: readonly Tile[] = [
  { tx: HOUSE.tx + HOUSE.w / 2 - 1, ty: HOUSE.ty + HOUSE.h },
  { tx: HOUSE.tx + HOUSE.w / 2, ty: HOUSE.ty + HOUSE.h },
];

/** Open tiles with all 8 neighbours open, less the note tiles and the tiles in front of the door: where pets roam. */
export const ROAM_TILES: readonly Tile[] = (() => {
  const skip = new Set([...NOTE_TILES, ...DOOR_TILES].map((t) => `${t.tx},${t.ty}`));
  const out: Tile[] = [];
  const open = (tx: number, ty: number): boolean => tx >= 0 && ty >= 0 && tx < YARD_GRID.w && ty < YARD_GRID.h && YARD_GRID.open[ty * YARD_GRID.w + tx] === 1;
  for (let ty = 0; ty < YARD_GRID.h; ty++) for (let tx = 0; tx < YARD_GRID.w; tx++) {
    if (skip.has(`${tx},${ty}`)) continue;
    let all = true;
    for (let dy = -1; dy <= 1 && all; dy++) for (let dx = -1; dx <= 1; dx++) if (!open(tx + dx, ty + dy)) { all = false; break; }
    if (all) out.push({ tx, ty });
  }
  return out;
})();

/** The gate in the right fence, rows 9–10, into the Meadow; coming back, the keeper lands just inside it (row 9, level with the path). */
export const YARD_AREA: Area = {
  key: 'yard', rows: YARD_ROWS, legend: YARD_LEGEND, things: YARD_THINGS, grid: YARD_GRID, px: YARD_PX, roam: ROAM_TILES,
  gates: [{ tiles: [{ tx: 23, ty: 9 }, { tx: 23, ty: 10 }], to: 'meadow', arrive: { tx: 22, ty: 9 } }],
  decorTiles: YARD_DECOR_TILES,
};
