import type { Gate } from './area';
import type { WorldThing } from './yard';

// Art data, not frozen, never in a save: the Meadow's layout (v0.21.0).
//
// An open, grassy field, 24 × 18 tiles, fenced like the Yard with a low bank along the back. Tufts and flowers grow in loose
// clusters, thickest near the edges; small groups of trees and three forage bushes sit near the edges and the festival stall stands near the middle top. Short
// path stubs lead in from the Yard gate (left edge, rows 9–10) and out to the Orchard gate (right edge, rows 9–10).
// The legend is YARD_LEGEND.

export const MEADOW_ROWS: readonly string[] = [
  '------------------------',
  '|^^^^^^^^^^^^^^^^^^^^^^|',
  '|vvvvvvvvvvvvvvvvvvvvvv|',
  '|..,,.**.....,,..**,.,.|',
  '|.,*,.**.,.......,**,..|',
  '|..,....,,......,...,..|',
  '|.,.......*,......,....|',
  '|**,...........,....**,|',
  '|*,*.,..........*...,**|',
  '<===..,.........,...===>',
  '<===........,.......===>',
  '|,**.....,........,.**,|',
  '|.*,..............,.*..|',
  '|.,......,.....,.......|',
  '|..,..**,.....,,**.....|',
  '|.,.,***,...,..,**,..,.|',
  '|..,..*,..,...,.,*,..,.|',
  '------------------------',
];

/** The festival stall, near the middle top: two tiles wide. */
export const STALL_THING: WorldThing = { id: 'stall', kind: 'stall', tx: 11, ty: 4, w: 2, h: 1, use: 'stall' };

/** The Meadow's three forage bushes, forage slots 5 to 7: bush slot i is `bush-(i+1)`, as in the Yard. */
export const MEADOW_BUSHES: readonly WorldThing[] = ([[4, 6], [18, 6], [8, 14]] as const).map(([tx, ty], i) => ({
  id: `bush-${i + 6}`, kind: 'bush', tx, ty, w: 2, h: 1, use: 'forage', slot: i + 5,
}));

export const MEADOW_THINGS: readonly WorldThing[] = [
  STALL_THING,
  ...MEADOW_BUSHES,
  { id: 'meadow-tree-1', kind: 'tree', tx: 2, ty: 3, w: 1, h: 1 },
  { id: 'meadow-tree-2', kind: 'tree', tx: 21, ty: 3, w: 1, h: 1 },
  { id: 'meadow-tree-3', kind: 'tree', tx: 2, ty: 14, w: 1, h: 1 },
  { id: 'meadow-tree-4', kind: 'tree', tx: 16, ty: 15, w: 1, h: 1 },
  // small groups near the edges, leaving the middle open
  { id: 'meadow-tree-5', kind: 'tree', tx: 4, ty: 3, w: 1, h: 1 },
  { id: 'meadow-tree-6', kind: 'tree', tx: 19, ty: 3, w: 1, h: 1 },
  { id: 'meadow-tree-7', kind: 'tree', tx: 4, ty: 15, w: 1, h: 1 },
  { id: 'meadow-tree-8', kind: 'tree', tx: 21, ty: 14, w: 1, h: 1 },
];

/** The Yard gate on the left edge and the Orchard gate on the right, both rows 9–10. Yard first: the way home. */
export const MEADOW_GATES: readonly Gate[] = [
  { tiles: [{ tx: 0, ty: 9 }, { tx: 0, ty: 10 }], to: 'yard', arrive: { tx: 1, ty: 9 } },
  { tiles: [{ tx: 23, ty: 9 }, { tx: 23, ty: 10 }], to: 'orchard', arrive: { tx: 22, ty: 9 } },
];
